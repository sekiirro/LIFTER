-- Undoes 20270310001000_workspace_book_artwork.sql and 20270310000000_client_book_editions.sql, in that order.
-- What the second edition added is written back into the first one's words: the same design, colour and choices in the first
-- artwork, and Pulse where a workspace used its own design. The uploaded files, their pictures and their bucket stay, out of
-- everybody's reach. Audit rows stay.
begin;
drop policy if exists book_artwork_read on storage.objects;
drop policy if exists book_artwork_add on storage.objects;
drop policy if exists document_logo_published_read on storage.objects;

create function pg_temp.first_edition(cfg jsonb) returns jsonb language sql as $$
  select case when cfg->'schemaVersion' = '1'::jsonb then cfg else cfg || jsonb_build_object(
    'schemaVersion', 1,
    'nutrition', case when cfg->'nutrition'->>'templateId' = 'own' then (cfg->'nutrition') - 'edition' - 'artwork' || '{"templateId": "pulse"}'
      else (cfg->'nutrition') - 'edition' end,
    'workout', case when cfg->'workout'->>'templateId' = 'own' then (cfg->'workout') - 'edition' - 'artwork' || '{"templateId": "pulse"}'
      else (cfg->'workout') - 'edition' end) end;
$$;
update app_private.po_document_drafts set config = pg_temp.first_edition(config) where config->'schemaVersion' <> '1'::jsonb;
update app_private.po_document_publications set config = pg_temp.first_edition(config) where config->'schemaVersion' <> '1'::jsonb;

CREATE OR REPLACE FUNCTION app_private.is_valid_document_config(cfg jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select
    jsonb_typeof(cfg) = 'object'
    and (select array_agg(k order by k) from jsonb_object_keys(cfg) as k)
        = array['localeMode', 'nutrition', 'schemaVersion', 'showCover', 'useWorkspaceLogo', 'workout']
    and jsonb_typeof(cfg->'schemaVersion') = 'number'
    and (cfg->>'schemaVersion')::int = 1
    and app_private.is_valid_document_slot(cfg->'nutrition')
    and app_private.is_valid_document_slot(cfg->'workout')
    and jsonb_typeof(cfg->'useWorkspaceLogo') = 'boolean'
    and jsonb_typeof(cfg->'showCover') = 'boolean'
    and (cfg->>'localeMode') in ('client', 'en', 'ar');
$function$
;

CREATE OR REPLACE FUNCTION public.po_document_draft_read(workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_draft app_private.po_document_drafts%rowtype;
  v_pub app_private.po_document_publications%rowtype;
  v_default jsonb := jsonb_build_object(
    'schemaVersion', 1,
    'nutrition', jsonb_build_object('templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'workout', jsonb_build_object('templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'useWorkspaceLogo', true,
    'showCover', true,
    'localeMode', 'client'
  );
begin
  perform app_private.assert_platform_owner_doc();
  if not exists (select 1 from public.workspaces w where w.id = po_document_draft_read.workspace_id) then
    raise exception 'invalid_workspace' using errcode = '22023';
  end if;
  select * into v_draft from app_private.po_document_drafts d where d.workspace_id = po_document_draft_read.workspace_id;
  select * into v_pub from app_private.po_document_publications p where p.workspace_id = po_document_draft_read.workspace_id;
  return jsonb_build_object(
    'revision', coalesce(v_draft.revision, 0),
    'config', coalesce(v_draft.config, v_pub.config, v_default),
    'hasDraft', v_draft.workspace_id is not null,
    'published', case
      when v_pub.workspace_id is not null then jsonb_build_object(
        'sequence', v_pub.sequence,
        'config', v_pub.config,
        'publishedAt', v_pub.published_at
      )
      else null
    end
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.po_document_draft_save(workspace_id uuid, expected_revision bigint, config jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_current bigint := 0;
  v_next bigint;
begin
  v_uid := app_private.assert_platform_owner_doc();
  if expected_revision is null or expected_revision < 0 then
    raise exception 'invalid_revision' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = po_document_draft_save.workspace_id) then
    raise exception 'invalid_workspace' using errcode = '22023';
  end if;
  if not app_private.is_valid_document_config(po_document_draft_save.config) then
    raise exception 'invalid_config' using errcode = '22023';
  end if;

  select d.revision into v_current
  from app_private.po_document_drafts d
  where d.workspace_id = po_document_draft_save.workspace_id
  for update;

  v_current := coalesce(v_current, 0);
  if v_current <> expected_revision then
    raise exception 'stale_revision' using errcode = '40001';
  end if;

  v_next := v_current + 1;
  insert into app_private.po_document_drafts (workspace_id, revision, config, updated_by, updated_at)
  values (po_document_draft_save.workspace_id, v_next, po_document_draft_save.config, v_uid, statement_timestamp())
  on conflict on constraint po_document_drafts_pkey do update
    set revision = excluded.revision,
        config = excluded.config,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;

  return v_next;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.po_document_publish(workspace_id uuid, expected_revision bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_draft app_private.po_document_drafts%rowtype;
  v_seq bigint := 0;
  v_next bigint;
begin
  v_uid := app_private.assert_platform_owner_doc();
  select * into v_draft
  from app_private.po_document_drafts d
  where d.workspace_id = po_document_publish.workspace_id
  for update;

  if v_draft.workspace_id is null then
    raise exception 'invalid_draft' using errcode = '22023';
  end if;
  if v_draft.revision <> expected_revision then
    raise exception 'stale_revision' using errcode = '40001';
  end if;

  select p.sequence into v_seq
  from app_private.po_document_publications p
  where p.workspace_id = po_document_publish.workspace_id
  for update;

  v_next := coalesce(v_seq, 0) + 1;
  insert into app_private.po_document_publications (workspace_id, sequence, config, published_by, published_at)
  values (po_document_publish.workspace_id, v_next, v_draft.config, v_uid, statement_timestamp())
  on conflict on constraint po_document_publications_pkey do update
    set sequence = excluded.sequence,
        config = excluded.config,
        published_by = excluded.published_by,
        published_at = excluded.published_at;

  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (
    v_uid,
    'po_document.published',
    'po_document_publications',
    po_document_publish.workspace_id,
    po_document_publish.workspace_id,
    jsonb_build_object(
      'sequence', v_next,
      'nutrition_template', v_draft.config->'nutrition'->>'templateId',
      'workout_template', v_draft.config->'workout'->>'templateId'
    )
  );

  return v_next;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.po_document_reset(workspace_id uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_next bigint := 1;
  v_default jsonb := jsonb_build_object(
    'schemaVersion', 1,
    'nutrition', jsonb_build_object('templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'workout', jsonb_build_object('templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'useWorkspaceLogo', true,
    'showCover', true,
    'localeMode', 'client'
  );
begin
  v_uid := app_private.assert_platform_owner_doc();
  if not exists (select 1 from public.workspaces w where w.id = po_document_reset.workspace_id) then
    raise exception 'invalid_workspace' using errcode = '22023';
  end if;
  select coalesce(max(d.revision), 0) + 1 into v_next
  from app_private.po_document_drafts d
  where d.workspace_id = po_document_reset.workspace_id;

  insert into app_private.po_document_drafts (workspace_id, revision, config, updated_by, updated_at)
  values (po_document_reset.workspace_id, v_next, v_default, v_uid, statement_timestamp())
  on conflict on constraint po_document_drafts_pkey do update
    set revision = excluded.revision,
        config = excluded.config,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;

  delete from app_private.po_document_publications p
  where p.workspace_id = po_document_reset.workspace_id;

  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (
    v_uid,
    'po_document.reset',
    'po_document_drafts',
    po_document_reset.workspace_id,
    po_document_reset.workspace_id,
    jsonb_build_object('revision', v_next)
  );

  return v_next;
end;
$function$
;

drop function public.po_book_artwork_begin(uuid, text, jsonb);
drop function public.po_book_artwork_expect(uuid, uuid, integer, text, integer, text, integer, integer);
drop function public.po_book_artwork_finish(uuid, uuid);
drop function public.po_book_artworks_read(uuid);
drop function public.po_book_artwork_put_away(uuid, uuid);
drop function public.book_artwork_read(uuid);
drop function app_private.book_artwork_object_visible(text, text);
drop function app_private.book_artwork_object_expected(text, text);
drop function app_private.document_config_artworks_ready(uuid, jsonb);
drop function app_private.book_artwork_published(uuid, uuid);
drop function app_private.book_artwork_files(app_private.po_book_artworks);
drop function app_private.book_artwork_object(uuid, uuid, integer, text);
drop table app_private.po_book_artworks;
drop function app_private.book_artwork_pages_valid(jsonb, boolean);
drop function app_private.is_valid_document_slot_v2(jsonb);
drop function app_private.default_document_config();
drop function app_private.book_logo_read_allowed(text, text);
drop function public.workspace_book_brand_read(uuid);
commit;
