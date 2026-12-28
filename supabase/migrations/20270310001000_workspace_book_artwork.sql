-- A workspace's own book design, made from a PDF the Platform Owner uploads (owner decisions, 2026-12-25).
--
-- Only the Platform Owner adds, sees or puts away such a design; every rule is kept here and in the storage policies, not in
-- the page. A design belongs to one workspace. The uploaded file is kept, readable by the Platform Owner alone. Clients and
-- staff only ever reach the pictures of the design their workspace has PUBLISHED, never a draft's.
-- Nothing here changes a file: a new upload is a new design with a new id.

create table app_private.po_book_artworks (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  id uuid not null unique default gen_random_uuid(),
  file_name text not null check (char_length(file_name) between 1 and 160 and file_name !~ '[[:cntrl:]/\\]'),
  -- Measured by the server when the file arrives, never announced by the page.
  file_sha256 text check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_bytes integer check (file_bytes between 1 and 8388608),
  pages jsonb not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default statement_timestamp(),
  -- null: its files have not all arrived, so nobody can choose it.
  ready_at timestamptz,
  put_away_at timestamptz,
  primary key (workspace_id, id)
);
create index po_book_artworks_created_by_idx on app_private.po_book_artworks (created_by);
alter table app_private.po_book_artworks enable row level security;
alter table app_private.po_book_artworks force row level security;
revoke all on app_private.po_book_artworks from public, anon, authenticated, service_role;

/* Two to four pages in one fixed order, each with the clear space on it, measured on a page of 120 by 200. `whole`: its picture
   has arrived and been measured too. */
create or replace function app_private.book_artwork_pages_valid(pages jsonb, whole boolean)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_page jsonb;
  v_area jsonb;
  v_roles text[] := '{}';
  v_role text;
  n numeric[];
begin
  if jsonb_typeof(pages) is distinct from 'array' or jsonb_array_length(pages) not between 2 and 4 then return false; end if;
  for v_page in select value from jsonb_array_elements(pages) loop
    if jsonb_typeof(v_page) is distinct from 'object'
      or (select array_agg(k order by k) from jsonb_object_keys(v_page) k)
         is distinct from (case when whole then array['area', 'bytes', 'contentType', 'height', 'ink', 'role', 'sha256', 'width']
           else array['area', 'ink', 'role'] end) then return false; end if;
    v_role := v_page->>'role';
    v_area := v_page->'area';
    if whole and (v_page->>'contentType' not in ('image/webp', 'image/png')
      or coalesce(v_page->>'sha256', '') !~ '^[0-9a-f]{64}$'
      or jsonb_typeof(v_page->'bytes') <> 'number' or (v_page->>'bytes')::numeric not between 1 and 8388608
      or jsonb_typeof(v_page->'width') <> 'number' or (v_page->>'width')::numeric not between 900 and 2400
      or abs((v_page->>'height')::numeric / (v_page->>'width')::numeric - 5.0 / 3) > 0.01) then return false; end if;
    if v_page->>'ink' not in ('dark', 'light')
      or jsonb_typeof(v_area) is distinct from 'array' or jsonb_array_length(v_area) <> 4
      or exists (select 1 from jsonb_array_elements(v_area) a where jsonb_typeof(a) <> 'number') then return false; end if;
    n := array(select (a #>> '{}')::numeric from jsonb_array_elements(v_area) with ordinality t(a, i) order by i);
    if v_role <> 'last' and (n[1] < 8 or n[2] < 9 or n[1] + n[3] > 112 or n[2] + n[4] > 191
      or n[3] < (case v_role when 'inside' then 88 else 84 end)
      or n[4] < (case v_role when 'inside' then 140 else 60 end)) then return false; end if;
    v_roles := v_roles || v_role;
  end loop;
  return coalesce(v_roles in (array['cover', 'inside'], array['cover', 'opening', 'inside'], array['cover', 'opening', 'inside', 'last']), false);
exception when others then
  return false;
end;
$$;

alter table app_private.po_book_artworks add constraint po_book_artworks_whole_check
  check (ready_at is null or (file_sha256 is not null and file_bytes is not null and app_private.book_artwork_pages_valid(pages, true)));

create or replace function app_private.book_artwork_object(p_workspace uuid, p_id uuid, p_page integer, p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_workspace || '/' || p_id || case when p_page = 0 then '/original.pdf'
    else '/page-' || p_page || case p_type when 'image/png' then '.png' else '.webp' end end;
$$;

/* Every file of one design: 0 is the uploaded one, then its pages. */
create or replace function app_private.book_artwork_files(p app_private.po_book_artworks)
returns table (page integer, name text, content_type text, bytes integer)
language sql
stable
set search_path = ''
as $$
  select 0, app_private.book_artwork_object(p.workspace_id, p.id, 0, null), 'application/pdf', p.file_bytes
  union all
  select t.i::integer, app_private.book_artwork_object(p.workspace_id, p.id, t.i::integer, t.v->>'contentType'),
    t.v->>'contentType', (t.v->>'bytes')::integer
  from jsonb_array_elements(p.pages) with ordinality t(v, i);
$$;

/* The design a workspace's clients get now, for either kind of plan. */
create or replace function app_private.book_artwork_published(p_workspace uuid, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from app_private.po_document_publications p
    where p.workspace_id = p_workspace
      and p_id::text in (p.config->'nutrition'->>'artwork', p.config->'workout'->>'artwork')
  );
$$;

-- A slot may name such a design instead of one of the three. It has no colour of its own to choose.
create or replace function app_private.is_valid_document_slot_v2(slot jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(slot) <> 'object' then false
    when slot->>'templateId' = 'own' then
      (select array_agg(k order by k) from jsonb_object_keys(slot) as k)
        = array['accentColor', 'artwork', 'colorMode', 'edition', 'templateId']
      and slot->'edition' = '2'::jsonb
      and slot->>'colorMode' = 'workspace'
      and jsonb_typeof(slot->'accentColor') = 'null'
      and coalesce(slot->>'artwork', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    else
      (select array_agg(k order by k) from jsonb_object_keys(slot) as k)
        = array['accentColor', 'colorMode', 'edition', 'templateId']
      and (slot->'edition') in ('1'::jsonb, '2'::jsonb)
      and app_private.is_valid_document_slot(slot - 'edition')
  end;
$$;

/* The designs a configuration names have to be this workspace's own, whole, and not put away. */
create or replace function app_private.document_config_artworks_ready(p_workspace uuid, cfg jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1 from (values (cfg->'nutrition'), (cfg->'workout')) s(slot)
    where s.slot->>'templateId' = 'own' and not exists (
      select 1 from app_private.po_book_artworks a
      where a.workspace_id = p_workspace and a.id = (s.slot->>'artwork')::uuid
        and a.ready_at is not null and a.put_away_at is null
    )
  );
$$;

revoke all on function app_private.book_artwork_pages_valid(jsonb, boolean),
  app_private.book_artwork_object(uuid, uuid, integer, text),
  app_private.book_artwork_files(app_private.po_book_artworks),
  app_private.book_artwork_published(uuid, uuid),
  app_private.is_valid_document_slot_v2(jsonb),
  app_private.document_config_artworks_ready(uuid, jsonb)
  from public, anon, authenticated, service_role;

-- ------------------------------------------------------------------ the Platform Owner's acts

create or replace function public.po_book_artwork_begin(workspace_id uuid, file_name text, pages jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.assert_platform_owner_doc();
  v_id uuid;
begin
  if not exists (select 1 from public.workspaces w where w.id = po_book_artwork_begin.workspace_id) then
    raise exception 'invalid_workspace' using errcode = '22023';
  end if;
  if not app_private.book_artwork_pages_valid(po_book_artwork_begin.pages, false) then
    raise exception 'invalid_pages' using errcode = '22023';
  end if;
  insert into app_private.po_book_artworks as a (workspace_id, file_name, pages, created_by)
  values (po_book_artwork_begin.workspace_id, btrim(po_book_artwork_begin.file_name), po_book_artwork_begin.pages, v_uid)
  returning a.id into v_id;
  return v_id;
exception when check_violation or not_null_violation then
  raise exception 'invalid_file' using errcode = '22023';
end;
$$;

/* One file, as the server measured it: 0 is the uploaded PDF, then the pages. Answers where it goes. */
create or replace function public.po_book_artwork_expect(
  workspace_id uuid, artwork_id uuid, page integer, sha256 text, bytes integer, content_type text, width integer, height integer
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row app_private.po_book_artworks%rowtype;
begin
  perform app_private.assert_platform_owner_doc();
  select * into v_row from app_private.po_book_artworks a
    where a.workspace_id = po_book_artwork_expect.workspace_id and a.id = po_book_artwork_expect.artwork_id
    for update;
  if v_row.id is null or v_row.ready_at is not null
    or page is null or page not between 0 and jsonb_array_length(v_row.pages)
    or coalesce(sha256, '') !~ '^[0-9a-f]{64}$' or bytes is null or bytes not between 1 and 8388608
    or content_type is distinct from (case when page = 0 then 'application/pdf' when content_type = 'image/png' then 'image/png' else 'image/webp' end)
  then raise exception 'invalid_file' using errcode = '22023'; end if;
  if page = 0 then
    update app_private.po_book_artworks a set file_sha256 = po_book_artwork_expect.sha256, file_bytes = po_book_artwork_expect.bytes
      where a.workspace_id = v_row.workspace_id and a.id = v_row.id;
  else
    update app_private.po_book_artworks a set pages = jsonb_set(a.pages, array[(page - 1)::text], a.pages->(page - 1) || jsonb_build_object(
        'sha256', po_book_artwork_expect.sha256, 'bytes', po_book_artwork_expect.bytes, 'contentType', po_book_artwork_expect.content_type,
        'width', po_book_artwork_expect.width, 'height', po_book_artwork_expect.height))
      where a.workspace_id = v_row.workspace_id and a.id = v_row.id;
  end if;
  return app_private.book_artwork_object(v_row.workspace_id, v_row.id, page, content_type);
end;
$$;

create or replace function public.po_book_artwork_finish(workspace_id uuid, artwork_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.assert_platform_owner_doc();
  v_row app_private.po_book_artworks%rowtype;
begin
  select * into v_row from app_private.po_book_artworks a
    where a.workspace_id = po_book_artwork_finish.workspace_id and a.id = po_book_artwork_finish.artwork_id
    for update;
  if v_row.id is null then raise exception 'invalid_artwork' using errcode = '22023'; end if;
  if v_row.ready_at is not null then return true; end if;
  if v_row.file_bytes is null or not app_private.book_artwork_pages_valid(v_row.pages, true) then
    raise exception 'files_missing' using errcode = '55000';
  end if;
  -- All of it, at the size and of the kind that was announced, or none of it.
  if exists (
    select 1 from app_private.book_artwork_files(v_row) f
    where not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'book-artwork' and o.name = f.name
        and (o.metadata->>'size')::bigint = f.bytes and o.metadata->>'mimetype' = f.content_type
    )
  ) then raise exception 'files_missing' using errcode = '55000'; end if;
  update app_private.po_book_artworks a set ready_at = statement_timestamp()
    where a.workspace_id = v_row.workspace_id and a.id = v_row.id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (v_uid, 'po_document.design_added', 'po_book_artworks', v_row.id, v_row.workspace_id,
    jsonb_build_object('file_sha256', v_row.file_sha256, 'pages', jsonb_array_length(v_row.pages)));
  return true;
end;
$$;

create or replace function public.po_book_artworks_read(workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app_private.assert_platform_owner_doc();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'fileName', a.file_name, 'fileBytes', a.file_bytes, 'addedAt', a.created_at,
      'live', app_private.book_artwork_published(a.workspace_id, a.id),
      'pages', (select jsonb_agg(jsonb_build_object('role', t.v->'role', 'area', t.v->'area', 'ink', t.v->'ink') order by t.i)
        from jsonb_array_elements(a.pages) with ordinality t(v, i))
    ) order by a.created_at desc)
    from app_private.po_book_artworks a
    where a.workspace_id = po_book_artworks_read.workspace_id and a.ready_at is not null and a.put_away_at is null
  ), '[]'::jsonb);
end;
$$;

/* It leaves the studio. Its files stay: the owner decided to keep what was uploaded. */
create or replace function public.po_book_artwork_put_away(workspace_id uuid, artwork_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.assert_platform_owner_doc();
begin
  -- The same rows a save or a publication holds, in the same order, so it cannot be chosen while it goes.
  perform 1 from app_private.po_document_drafts d where d.workspace_id = po_book_artwork_put_away.workspace_id for update;
  perform 1 from app_private.po_document_publications p where p.workspace_id = po_book_artwork_put_away.workspace_id for update;
  if exists (
    select 1 from (
      select d.config from app_private.po_document_drafts d where d.workspace_id = po_book_artwork_put_away.workspace_id
      union all
      select p.config from app_private.po_document_publications p where p.workspace_id = po_book_artwork_put_away.workspace_id
    ) c
    where po_book_artwork_put_away.artwork_id::text in (c.config->'nutrition'->>'artwork', c.config->'workout'->>'artwork')
  ) then raise exception 'in_use' using errcode = '55006'; end if;
  update app_private.po_book_artworks a set put_away_at = statement_timestamp()
    where a.workspace_id = po_book_artwork_put_away.workspace_id and a.id = po_book_artwork_put_away.artwork_id
      and a.ready_at is not null and a.put_away_at is null;
  if not found then raise exception 'invalid_artwork' using errcode = '22023'; end if;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (v_uid, 'po_document.design_put_away', 'po_book_artworks', po_book_artwork_put_away.artwork_id,
    po_book_artwork_put_away.workspace_id, '{}'::jsonb);
  return true;
end;
$$;

-- Unchanged but for the check that a chosen design is there.
create or replace function public.po_document_draft_save(
  workspace_id uuid,
  expected_revision bigint,
  config jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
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
  if not app_private.is_valid_document_config(po_document_draft_save.config)
    or not app_private.document_config_artworks_ready(po_document_draft_save.workspace_id, po_document_draft_save.config) then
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
$$;

create or replace function public.po_document_publish(
  workspace_id uuid,
  expected_revision bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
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

  -- A design may have been put away since it was chosen.
  if not app_private.document_config_artworks_ready(po_document_publish.workspace_id, v_draft.config) then
    raise exception 'invalid_draft' using errcode = '22023';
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
$$;

-- ------------------------------------------------------------------ whoever may hold the book

/* The Platform Owner: any design. Everybody else: only one their own workspace has published. null says nothing about why. */
create or replace function public.book_artwork_read(artwork_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row app_private.po_book_artworks%rowtype;
begin
  if auth.uid() is null then return null; end if;
  select * into v_row from app_private.po_book_artworks a where a.id = book_artwork_read.artwork_id and a.ready_at is not null;
  if v_row.id is null or not (
    coalesce(app_private.is_platform_owner(), false)
    or (app_private.workspace_look_visible(v_row.workspace_id)
      and app_private.book_artwork_published(v_row.workspace_id, v_row.id))
  ) then return null; end if;
  return jsonb_build_object('id', v_row.id, 'workspaceId', v_row.workspace_id, 'pages', (
    select jsonb_agg(jsonb_build_object(
      'role', t.v->'role', 'area', t.v->'area', 'ink', t.v->'ink', 'contentType', t.v->'contentType', 'bytes', t.v->'bytes',
      'object', app_private.book_artwork_object(v_row.workspace_id, v_row.id, t.i::integer, t.v->>'contentType')
    ) order by t.i) from jsonb_array_elements(v_row.pages) with ordinality t(v, i)));
end;
$$;

create or replace function app_private.book_artwork_object_visible(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_bucket = 'book-artwork' and exists (
    select 1 from app_private.po_book_artworks a
    cross join lateral app_private.book_artwork_files(a) f
    where a.id::text = split_part(p_name, '/', 2) and f.name = p_name
      and (coalesce(app_private.is_platform_owner(), false)
        or (f.page > 0 and a.ready_at is not null
          and app_private.workspace_look_visible(a.workspace_id)
          and app_private.book_artwork_published(a.workspace_id, a.id)))
  );
$$;
/* Only the Platform Owner, only a file that was announced, only while the design is not finished. Nothing may replace a file. */
create or replace function app_private.book_artwork_object_expected(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_bucket = 'book-artwork' and coalesce(app_private.is_platform_owner(), false) and exists (
    select 1 from app_private.po_book_artworks a
    cross join lateral app_private.book_artwork_files(a) f
    where a.id::text = split_part(p_name, '/', 2) and f.name = p_name and a.ready_at is null
  );
$$;

revoke all on function public.po_book_artwork_begin(uuid, text, jsonb),
  public.po_book_artwork_expect(uuid, uuid, integer, text, integer, text, integer, integer),
  public.po_book_artwork_finish(uuid, uuid), public.po_book_artworks_read(uuid), public.po_book_artwork_put_away(uuid, uuid),
  public.book_artwork_read(uuid),
  app_private.book_artwork_object_visible(text, text), app_private.book_artwork_object_expected(text, text)
  from public, anon, service_role;
grant execute on function public.po_book_artwork_begin(uuid, text, jsonb),
  public.po_book_artwork_expect(uuid, uuid, integer, text, integer, text, integer, integer),
  public.po_book_artwork_finish(uuid, uuid), public.po_book_artworks_read(uuid), public.po_book_artwork_put_away(uuid, uuid),
  public.book_artwork_read(uuid),
  app_private.book_artwork_object_visible(text, text), app_private.book_artwork_object_expected(text, text)
  to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('book-artwork', 'book-artwork', false, 8388608, array['application/pdf', 'image/webp', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists book_artwork_read on storage.objects;
create policy book_artwork_read on storage.objects for select to authenticated
  using (app_private.book_artwork_object_visible(bucket_id, name));
drop policy if exists book_artwork_add on storage.objects;
create policy book_artwork_add on storage.objects for insert to authenticated
  with check (app_private.book_artwork_object_expected(bucket_id, name));
