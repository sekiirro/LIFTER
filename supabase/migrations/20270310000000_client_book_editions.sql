-- Client books, edition 2.
--
-- 1. A configuration may say which edition of the artwork it was published with. Version 1 rows have none and keep the
--    first edition: new artwork never changes a book nobody published again.
-- 2. A workspace that never published anything gets LIFTER's book in the current edition (owner decision, 2026-12-25).
--    That needs no row: having none is what it means. Somebody who once published and then went back to LIFTER's book has
--    decided, so that decision is written down here and stays in the first edition.
-- 3. The name, colour and logo of a workspace, readable by everybody who may hold one of its books. branding_current_read
--    refuses clients, so their own downloads lost the workspace's colour.

insert into app_private.po_document_publications (workspace_id, sequence, config, published_by, published_at)
select distinct on (a.workspace_id) a.workspace_id, 1,
  jsonb_build_object(
    'schemaVersion', 1,
    'nutrition', jsonb_build_object('templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'workout', jsonb_build_object('templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'useWorkspaceLogo', true, 'showCover', true, 'localeMode', 'client'
  ),
  a.actor_user_id, a.occurred_at
from public.audit_events a
join public.workspaces w on w.id = a.workspace_id
where a.action = 'po_document.reset'
  and exists (select 1 from public.audit_events b
    where b.workspace_id = a.workspace_id and b.action = 'po_document.published')
order by a.workspace_id, a.occurred_at desc
on conflict (workspace_id) do nothing;

create or replace function app_private.is_valid_document_slot_v2(slot jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    jsonb_typeof(slot) = 'object'
    and (select array_agg(k order by k) from jsonb_object_keys(slot) as k)
        = array['accentColor', 'colorMode', 'edition', 'templateId']
    and (slot->'edition') in ('1'::jsonb, '2'::jsonb)
    and app_private.is_valid_document_slot(slot - 'edition');
$$;
revoke all on function app_private.is_valid_document_slot_v2(jsonb)
  from public, anon, authenticated, service_role;

-- What a workspace has while nobody has chosen anything.
create or replace function app_private.default_document_config()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'schemaVersion', 2,
    'nutrition', jsonb_build_object('edition', 2, 'templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'workout', jsonb_build_object('edition', 2, 'templateId', 'pulse', 'colorMode', 'workspace', 'accentColor', null),
    'useWorkspaceLogo', true, 'showCover', true, 'localeMode', 'client'
  );
$$;
revoke all on function app_private.default_document_config()
  from public, anon, authenticated, service_role;

create or replace function app_private.is_valid_document_config(cfg jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    jsonb_typeof(cfg) = 'object'
    and (select array_agg(k order by k) from jsonb_object_keys(cfg) as k)
        = array['localeMode', 'nutrition', 'schemaVersion', 'showCover', 'useWorkspaceLogo', 'workout']
    and case cfg->'schemaVersion'
      when '1'::jsonb then
        app_private.is_valid_document_slot(cfg->'nutrition')
        and app_private.is_valid_document_slot(cfg->'workout')
      when '2'::jsonb then
        app_private.is_valid_document_slot_v2(cfg->'nutrition')
        and app_private.is_valid_document_slot_v2(cfg->'workout')
      else false
    end
    and jsonb_typeof(cfg->'useWorkspaceLogo') = 'boolean'
    and jsonb_typeof(cfg->'showCover') = 'boolean'
    and (cfg->>'localeMode') in ('client', 'en', 'ar');
$$;

-- Unchanged but for what a workspace starts with.
create or replace function public.po_document_draft_read(workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_draft app_private.po_document_drafts%rowtype;
  v_pub app_private.po_document_publications%rowtype;
  v_default jsonb := app_private.default_document_config();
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
$$;

create or replace function public.po_document_reset(workspace_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_next bigint := 1;
  v_default jsonb := app_private.default_document_config();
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
$$;

create or replace function public.workspace_book_brand_read(workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_color text;
  v_fields jsonb;
  v_version uuid;
begin
  if auth.uid() is null or not (
    coalesce(app_private.is_platform_owner(), false)
    or app_private.workspace_look_visible(workspace_book_brand_read.workspace_id)
  ) then
    return null;
  end if;
  select w.name into v_name from public.workspaces w
    where w.id = workspace_book_brand_read.workspace_id;
  if v_name is null then return null; end if;
  select v.id, v.fields into v_version, v_fields
    from app_private.branding_current_publications c
    join app_private.branding_published_versions v
      on v.workspace_id = c.workspace_id and v.id = c.version_id
    where c.workspace_id = workspace_book_brand_read.workspace_id;
  -- What Appearance publishes comes first; the older branding colour is kept for workspaces that only have that.
  select t.color into v_color from app_private.po_theme_publications t
    where t.workspace_id = workspace_book_brand_read.workspace_id;
  return jsonb_build_object(
    'name', v_name,
    'color', coalesce(v_color, v_fields->>'color'),
    'logo', (
      select jsonb_build_object('object', a.object_name, 'contentType', a.content_type, 'byteSize', a.byte_size)
      from app_private.branding_published_assets a
      where a.workspace_id = workspace_book_brand_read.workspace_id
        and a.version_id = v_version and a.slot = 'logo'
    )
  );
end;
$$;
revoke all on function public.workspace_book_brand_read(uuid) from public, anon, service_role;
grant execute on function public.workspace_book_brand_read(uuid) to authenticated;

create or replace function app_private.book_logo_read_allowed(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_bucket = 'branding-validated' and exists (
    select 1
    from app_private.branding_current_publications c
    join app_private.branding_published_assets a
      on a.workspace_id = c.workspace_id and a.version_id = c.version_id
    where a.slot = 'logo' and a.object_name = p_name
      and app_private.workspace_look_visible(c.workspace_id)
  );
$$;
revoke all on function app_private.book_logo_read_allowed(text, text) from public, anon, service_role;
grant execute on function app_private.book_logo_read_allowed(text, text) to authenticated;
do $$
begin
  if to_regclass('storage.objects') is not null and not exists (
    select 1 from pg_policies where schemaname = 'storage' and policyname = 'document_logo_published_read'
  ) then
    create policy document_logo_published_read on storage.objects for select to authenticated
      using (app_private.book_logo_read_allowed(bucket_id, name));
  end if;
end $$;
