-- Document Engine workspace-scoped configuration (PO-exclusive write, runtime published read).
-- Follows the exact app_private.po_theme_* optimistic-concurrency draft/publish pattern.
-- Historical branding policy (Option A): exports always read the latest PUBLISHED config only.

create table if not exists app_private.po_document_drafts (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  revision bigint not null default 0 check (revision >= 0),
  config jsonb not null,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default statement_timestamp()
);

create table if not exists app_private.po_document_publications (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  sequence bigint not null default 1 check (sequence >= 1),
  config jsonb not null,
  published_by uuid references auth.users(id),
  published_at timestamptz not null default statement_timestamp()
);

alter table app_private.po_document_drafts enable row level security;
alter table app_private.po_document_drafts force row level security;
alter table app_private.po_document_publications enable row level security;
alter table app_private.po_document_publications force row level security;

revoke all on app_private.po_document_drafts, app_private.po_document_publications
  from public, anon, authenticated, service_role;

-- Strict closed-key JSON validator matching lib/documents/validation.ts.
create or replace function app_private.is_valid_document_slot(slot jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    jsonb_typeof(slot) = 'object'
    and (select array_agg(k order by k) from jsonb_object_keys(slot) as k)
        = array['accentColor', 'colorMode', 'templateId']
    and (slot->>'templateId') in ('pulse', 'spectrum', 'elite')
    and (slot->>'colorMode') in ('workspace', 'template', 'custom')
    and (
      ((slot->>'colorMode') = 'custom' and jsonb_typeof(slot->'accentColor') = 'string' and (slot->>'accentColor') ~ '^#[0-9A-Fa-f]{6}$')
      or ((slot->>'colorMode') <> 'custom' and jsonb_typeof(slot->'accentColor') = 'null')
    );
$$;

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
    and jsonb_typeof(cfg->'schemaVersion') = 'number'
    and (cfg->>'schemaVersion')::int = 1
    and app_private.is_valid_document_slot(cfg->'nutrition')
    and app_private.is_valid_document_slot(cfg->'workout')
    and jsonb_typeof(cfg->'useWorkspaceLogo') = 'boolean'
    and jsonb_typeof(cfg->'showCover') = 'boolean'
    and (cfg->>'localeMode') in ('client', 'en', 'ar');
$$;

revoke all on function app_private.is_valid_document_slot(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function app_private.is_valid_document_config(jsonb)
  from public, anon, authenticated, service_role;

-- PO-only helper guard (matches po_theme_* authorization).
create or replace function app_private.assert_platform_owner_doc()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

revoke all on function app_private.assert_platform_owner_doc()
  from public, anon, authenticated, service_role;

-- PO-only draft + published read for Theme Studio Documents tab.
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
$$;

-- PO-only draft save with optimistic concurrency (40001 on stale revision).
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
$$;

-- PO-only publish draft -> live publication (never alters plan records).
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

-- PO-only reset draft & publication to system default (Pulse).
create or replace function public.po_document_reset(workspace_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- Minimal runtime read: returns ONLY the latest PUBLISHED config (never drafts!).
-- Scoped to callers authorized for the workspace (PO, active member, or own client).
create or replace function public.document_config_current_read(workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_allowed boolean := false;
  v_cfg jsonb;
begin
  if v_uid is null then
    return null;
  end if;
  select (
    app_private.is_platform_owner()
    or exists (
      select 1 from public.workspace_memberships wm
      where wm.user_id = v_uid
        and wm.workspace_id = document_config_current_read.workspace_id
        and wm.revoked_at is null
    )
    or exists (
      select 1 from public.clients c
      where c.auth_user_id = v_uid
        and c.workspace_id = document_config_current_read.workspace_id
    )
  ) into v_allowed;

  if not v_allowed then
    return null;
  end if;

  select p.config into v_cfg
  from app_private.po_document_publications p
  where p.workspace_id = document_config_current_read.workspace_id;

  return v_cfg;
end;
$$;

revoke all on function public.po_document_draft_read(uuid) from public, anon, service_role;
revoke all on function public.po_document_draft_save(uuid, bigint, jsonb) from public, anon, service_role;
revoke all on function public.po_document_publish(uuid, bigint) from public, anon, service_role;
revoke all on function public.po_document_reset(uuid) from public, anon, service_role;
revoke all on function public.document_config_current_read(uuid) from public, anon, service_role;

grant execute on function public.po_document_draft_read(uuid) to authenticated;
grant execute on function public.po_document_draft_save(uuid, bigint, jsonb) to authenticated;
grant execute on function public.po_document_publish(uuid, bigint) to authenticated;
grant execute on function public.po_document_reset(uuid) to authenticated;
grant execute on function public.document_config_current_read(uuid) to authenticated;
