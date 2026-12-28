-- Nutrition Lab integration: discarding a draft, a coach's own calculator presets, and targets that never leave a template.
--
-- 1. A plan that was never published can be discarded. Nothing is deleted: the plan is marked, disappears from every
--    read, refuses every write, and can be brought back. Its history stays.
-- 2. A coach's own calculator presets follow the person, not the device and not the workspace.
-- 3. A plan made from a template takes its food, not its calorie target (owner decision, 2026-12-25). The template
--    itself keeps what its author wrote.
--
-- Rollback: `supabase/cleanup/20270309000000_nutrition_lab_integration_down.sql`.

-- ---- 1. Discarding a draft ----

alter table public.plan_roots
  add column if not exists discarded_at timestamptz,
  add column if not exists discarded_by uuid references public.staff_profiles(user_id) on delete restrict;
alter table public.plan_roots
  add constraint plan_roots_discard_check check (
    (discarded_at is null) = (discarded_by is null)
    and (discarded_at is null or pg_catalog.isfinite(discarded_at))
  );
create index if not exists plan_roots_discarded_by_idx on public.plan_roots (discarded_by) where discarded_by is not null;
comment on column public.plan_roots.discarded_at is
  'Set when a plan that was never published is discarded. Such a plan is hidden and cannot be written until it is restored.';

-- Hidden from every ordinary read. A draft is seen only through a plan that is seen.
alter policy plan_roots_staff_read on public.plan_roots using (
  discarded_at is null
  and (select app_private.has_workspace_access(workspace_id, 'coaching_work'))
);
alter policy plan_drafts_staff_read on public.plan_drafts using (
  (select app_private.has_workspace_access(workspace_id, 'coaching_work'))
  and exists (
    select 1 from public.plan_roots r
    where r.workspace_id = plan_drafts.workspace_id and r.id = plan_drafts.plan_id and r.discarded_at is null
  )
);

-- What the rules say here holds for every way of writing, present and future.
CREATE OR REPLACE FUNCTION app_private.f19_guard_plan_root()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'plan_root_restricted' using errcode = '23503';
  end if;
  if (new.id, new.workspace_id, new.client_id, new.plan_kind, new.created_by, new.created_at)
    is distinct from
    (old.id, old.workspace_id, old.client_id, old.plan_kind, old.created_by, old.created_at) then
    raise exception 'plan_root_immutable' using errcode = '23514';
  end if;
  if new.discarded_at is not null and old.discarded_at is null and (
    exists (select 1 from public.plan_revisions r where r.workspace_id = new.workspace_id and r.plan_id = new.id)
    or exists (select 1 from public.plan_deliveries d where d.workspace_id = new.workspace_id and d.plan_id = new.id)
  ) then
    raise exception 'plan_published' using errcode = '23514';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION app_private.f19_guard_plan_draft()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'plan_draft_restricted' using errcode = '23503';
  end if;
  if (new.workspace_id, new.plan_id, new.created_by, new.created_at)
    is distinct from (old.workspace_id, old.plan_id, old.created_by, old.created_at)
    or new.draft_version <> old.draft_version + 1
    or new.updated_at <= old.updated_at
    or new.updated_by is null then
    raise exception 'invalid_plan_draft_update' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.plan_roots r
    where r.workspace_id = new.workspace_id and r.id = new.plan_id and r.discarded_at is not null
  ) then
    raise exception 'plan_draft_discarded' using errcode = '55000';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION app_private.f19_guard_plan_revision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then
    return old;
  end if;
  if tg_op <> 'INSERT' then
    raise exception 'plan_revision_immutable' using errcode = '23514';
  end if;
  if not exists (
    select 1
    from public.plan_roots p
    join public.plan_drafts d on d.workspace_id = p.workspace_id and d.plan_id = p.id
    where p.workspace_id = new.workspace_id and p.id = new.plan_id
      and p.discarded_at is null
      and p.plan_kind = new.plan_kind
      and d.draft_version = new.source_draft_version
      and d.content = new.content
  ) then
    raise exception 'plan_revision_snapshot_mismatch' using errcode = '23514';
  end if;
  return new;
end $function$;

alter table public.plan_audit_events drop constraint plan_audit_events_action_check;
alter table public.plan_audit_events add constraint plan_audit_events_action_check check (
  action = any (array['plan.created', 'plan.draft_created', 'plan.draft_updated', 'plan.revision_published',
    'plan.draft_discarded', 'plan.draft_restored'])
);
alter table public.plan_audit_events drop constraint plan_audit_events_check;
alter table public.plan_audit_events add constraint plan_audit_events_check check (
  (action = 'plan.created' and draft_version is null and revision_number is null)
  or (action = 'plan.draft_created' and draft_version = 1 and revision_number is null)
  or (action = 'plan.draft_updated' and draft_version > 1 and revision_number is null)
  or (action = 'plan.revision_published' and draft_version > 0 and revision_number > 0)
  or (action in ('plan.draft_discarded', 'plan.draft_restored') and draft_version > 0 and revision_number is null)
);

create or replace function public.discard_plan_draft(p_plan_id uuid, p_expected_draft_version bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  root public.plan_roots%rowtype;
  current_version bigint;
begin
  -- One answer for a plan that is not there and for one that may not be touched.
  if actor is null or p_plan_id is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into root from public.plan_roots where id = p_plan_id for update;
  if not found or root.plan_kind <> 'nutrition'
    or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_expected_draft_version is null or p_expected_draft_version < 1 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if root.discarded_at is not null then
    return pg_catalog.jsonb_build_object('status', 'ok');
  end if;
  if exists (select 1 from public.plan_revisions r where r.workspace_id = root.workspace_id and r.plan_id = root.id)
    or exists (select 1 from public.plan_deliveries d where d.workspace_id = root.workspace_id and d.plan_id = root.id) then
    return pg_catalog.jsonb_build_object('status', 'published');
  end if;
  select d.draft_version into current_version from public.plan_drafts d
    where d.workspace_id = root.workspace_id and d.plan_id = root.id for update;
  -- Somebody else wrote in it after this coach last saw it.
  if current_version is distinct from p_expected_draft_version then
    return pg_catalog.jsonb_build_object('status', 'stale_version', 'version', current_version);
  end if;
  update public.plan_roots set discarded_at = pg_catalog.clock_timestamp(), discarded_by = actor
    where workspace_id = root.workspace_id and id = root.id;
  insert into public.plan_audit_events (workspace_id, plan_id, actor_user_id, action, draft_version)
    values (root.workspace_id, root.id, actor, 'plan.draft_discarded', current_version);
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;
revoke all on function public.discard_plan_draft(uuid, bigint) from public, anon, service_role;
grant execute on function public.discard_plan_draft(uuid, bigint) to authenticated;

create or replace function public.restore_plan_draft(p_plan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  root public.plan_roots%rowtype;
begin
  if actor is null or p_plan_id is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into root from public.plan_roots where id = p_plan_id for update;
  if not found or root.plan_kind <> 'nutrition'
    or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if root.discarded_at is null then
    return pg_catalog.jsonb_build_object('status', 'ok');
  end if;
  update public.plan_roots set discarded_at = null, discarded_by = null
    where workspace_id = root.workspace_id and id = root.id;
  insert into public.plan_audit_events (workspace_id, plan_id, actor_user_id, action, draft_version)
    select root.workspace_id, root.id, actor, 'plan.draft_restored', d.draft_version
    from public.plan_drafts d where d.workspace_id = root.workspace_id and d.plan_id = root.id;
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;
revoke all on function public.restore_plan_draft(uuid) from public, anon, service_role;
grant execute on function public.restore_plan_draft(uuid) to authenticated;

-- A discarded draft is not a plan that waits to be published.
CREATE OR REPLACE FUNCTION public.staff_client_directory(p_workspace_id uuid, p_search text DEFAULT NULL::text, p_approval_state text DEFAULT NULL::text, p_subscription_status text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_assignment text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  needle text;
  rows jsonb;
  more boolean;
  actor uuid := auth.uid();
  can_assign boolean;
  code_needle text;
  username_needle text;
  sampled timestamptz := statement_timestamp();
begin
  if p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  can_assign := actor is not null and (
    app_private.is_platform_owner()
    or exists (
      select 1 from public.workspace_memberships m
      join public.staff_profiles p on p.user_id = m.user_id
      where m.workspace_id = p_workspace_id and m.user_id = actor
        and m.revoked_at is null and p.role = 'workspace_owner'
    )
  );
  if p_subscription_status = 'home_expiry' and not can_assign then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  code_needle := case when can_assign then app_private.normalize_client_code(p_search) end;
  if can_assign and p_assignment is not null
    and p_assignment not in ('assigned', 'unassigned') then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000
    or (p_search is not null and char_length(p_search) > 100)
    or (p_approval_state is not null
      and p_approval_state not in ('pending-approval', 'approved', 'rejected'))
    or (p_subscription_status is not null and p_subscription_status not in
      ('awaiting_activation', 'future', 'active', 'frozen', 'expired', 'refunded', 'expiring', 'home_expiry')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  username_needle := case when nullif(btrim(p_search), '') is not null then
    '%' || replace(replace(replace(lower(normalize(btrim(p_search), NFKC)), chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
  end;
  with matched as (
    select c.id, c.name, c.approval_state,
      app_private.f22_subscription_core(c.workspace_id, c.id) as summary,
      case when can_assign then app_private.format_client_code(c.client_code) end as client_code,
      case when can_assign and c.approval_state = 'approved' then
        case when app_private.current_assigned_trainer(c.workspace_id, c.id) is null
          then 'unassigned' else 'assigned' end
      end as assignment,
      (select count(*)::integer from public.plan_roots p
        where p.workspace_id = c.workspace_id and p.client_id = c.id
          and p.discarded_at is null
          and not exists (select 1 from public.plan_revisions r
            where r.workspace_id = p.workspace_id and r.plan_id = p.id)) as plans_waiting,
      (select count(*)::integer from public.food_replacement_requests q
        where q.workspace_id = c.workspace_id and q.client_id = c.id
          and q.status = 'open') as pending_replacements,
      (select count(*)::integer from app_private.form_submissions s
       join public.form_assignments a
         on a.workspace_id = s.workspace_id and a.id = s.assignment_id
       join app_private.form_assignment_policies p
         on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
       where s.workspace_id = c.workspace_id and a.client_id = c.id
         and s.submitted_at >= now() - interval '7 days') as new_check_ins
    from public.clients c
    where c.workspace_id = p_workspace_id
      and (needle is null or c.name ilike needle or c.email_normalized ilike needle
        or c.phone_e164 like needle or c.username_normalized ilike username_needle
        or (code_needle is not null and c.client_code = code_needle))
      and (p_approval_state is null or c.approval_state = p_approval_state)
  ), bucketed as (
    select m.*,
      case
        when m.summary->>'status' = 'expired' then 'expired'
        when m.summary->>'status' in ('future', 'active', 'frozen')
          and app_private.f23_cairo_date_start(
            nullif(m.summary->>'effective_end_exclusive', '')::date) >= sampled
          and app_private.f23_cairo_date_start(
            nullif(m.summary->>'effective_end_exclusive', '')::date) < sampled + interval '72 hours'
          then 'expiring'
        else null
      end as expiry_bucket
    from matched m
  ), assigned as (
    select m.* from bucketed m
    where not can_assign or p_assignment is null or m.assignment = p_assignment
  ), filtered as (
    select m.* from assigned m
    where p_subscription_status is null
      or (p_subscription_status = 'expiring' and m.expiry_bucket = 'expiring')
      or (p_subscription_status = 'home_expiry' and
        (m.summary->>'status' = 'expired' or
          (m.summary->>'status' = 'active' and m.expiry_bucket = 'expiring')))
      or (p_subscription_status not in ('expiring', 'home_expiry')
        and m.summary->>'status' = p_subscription_status
        and (p_subscription_status <> 'refunded' or m.summary->>'refund_scope' = 'full'))
    order by m.name, m.id offset p_offset limit p_limit + 1
  ), numbered as (
    select row_number() over (order by f.name, f.id) as rn, f.* from filtered f
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'client_id', n.id, 'name', n.name, 'approval_state', n.approval_state,
      'subscription_status', n.summary->>'status', 'refund_scope', n.summary->>'refund_scope',
      'expiry_bucket', n.expiry_bucket,
      'plans_waiting_for_delivery', n.plans_waiting,
      'pending_food_replacements', n.pending_replacements,
      'new_check_ins', n.new_check_ins)
      || case when p_subscription_status = 'home_expiry' then jsonb_build_object(
        'subscription_id', n.summary->>'subscription_id',
        'effective_expiry', app_private.f23_cairo_date_start(
          nullif(n.summary->>'effective_end_exclusive', '')::date),
        'expiry_state', case when n.summary->>'status' = 'expired'
          then 'expired' else 'expiring' end)
        else '{}'::jsonb end
      || case when can_assign then jsonb_build_object('assignment', n.assignment,
        'client_code', n.client_code) else '{}'::jsonb end order by n.rn)
      filter (where n.rn <= p_limit), '[]'::jsonb), count(*) > p_limit
    into rows, more from numbered n;
  return jsonb_build_object('status', 'ok', 'clients', rows, 'has_more', more);
end $function$;

-- ---- 2. A coach's own calculator presets ----

create table public.coach_calculator_presets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  goals jsonb not null default '{}'::jsonb,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint coach_calculator_presets_goals_check check (
    jsonb_typeof(goals) = 'object' and pg_catalog.octet_length(goals::text) <= 4096
  )
);
alter table public.coach_calculator_presets enable row level security;
alter table public.coach_calculator_presets force row level security;
revoke all on table public.coach_calculator_presets from public, anon, authenticated;
grant select on table public.coach_calculator_presets to authenticated;
create policy coach_calculator_presets_select on public.coach_calculator_presets
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.save_coach_calculator_presets(p_goals jsonb, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved public.coach_calculator_presets%rowtype;
begin
  if actor is null or app_private.current_staff_role() is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_goals is null or jsonb_typeof(p_goals) <> 'object' or pg_catalog.octet_length(p_goals::text) > 4096
    or p_expected_version is null or p_expected_version < 0
    or exists (
      select 1 from pg_catalog.jsonb_each(p_goals) as goal(name, setting)
      where goal.name not in ('cut-hard', 'cut', 'recomp', 'maintain', 'bulk', 'method')
        or jsonb_typeof(goal.setting) <> 'object'
    ) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_expected_version = 0 then
    insert into public.coach_calculator_presets (user_id, goals) values (actor, p_goals)
      on conflict (user_id) do nothing returning * into saved;
  else
    update public.coach_calculator_presets
      set goals = p_goals, version = version + 1, updated_at = pg_catalog.clock_timestamp()
      where user_id = actor and version = p_expected_version returning * into saved;
  end if;
  if saved.user_id is null then
    select * into saved from public.coach_calculator_presets where user_id = actor;
    return pg_catalog.jsonb_build_object('status', 'stale_version', 'version', coalesce(saved.version, 0),
      'goals', coalesce(saved.goals, '{}'::jsonb));
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'version', saved.version, 'goals', saved.goals);
end;
$$;
revoke all on function public.save_coach_calculator_presets(jsonb, integer) from public, anon, service_role;
grant execute on function public.save_coach_calculator_presets(jsonb, integer) to authenticated;

-- ---- 3. A template gives its food, not its target ----

create or replace function app_private.nutrition_without_targets(p_document jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_document -> 'dayTypes') = 'array' then pg_catalog.jsonb_set(p_document, '{dayTypes}', (
      select coalesce(pg_catalog.jsonb_agg(case when jsonb_typeof(kind.v) = 'object' and kind.v ? 'targets'
          then pg_catalog.jsonb_set(kind.v, '{targets}', 'null'::jsonb) else kind.v end order by kind.n), '[]'::jsonb)
      from pg_catalog.jsonb_array_elements(p_document -> 'dayTypes') with ordinality as kind(v, n)))
    else p_document end
$$;
revoke all on function app_private.nutrition_without_targets(jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.load_nutrition_template_version(p_plan_id uuid, p_template_kind text, p_template_id uuid, p_version integer, p_operation_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid(); root public.plan_roots%rowtype; draft public.plan_drafts%rowtype;
  source_document jsonb; copied_document jsonb; id_map jsonb; source_schema_version integer;
  request_hash text; result jsonb; replay jsonb; source_status text;
begin
  if actor is null or p_plan_id is null then raise exception 'not_permitted' using errcode = '42501'; end if;
  select * into root from public.plan_roots where id=p_plan_id;
  if not found or root.plan_kind<>'nutrition'
    or not app_private.has_workspace_access(root.workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_template_kind is null or p_template_kind not in ('global','workspace')
    or p_template_id is null or p_version is null or p_version<1 or p_operation_key is null then
    raise exception 'invalid_nutrition_template_load' using errcode = '22023';
  end if;
  if p_template_kind='global' and not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  request_hash := 'sha256:' || encode(extensions.digest(convert_to(jsonb_build_object(
    'operation','load_template_version','plan_id',p_plan_id,'template_kind',p_template_kind,
    'template_id',p_template_id,'version',p_version
  )::text,'UTF8'),'sha256'),'hex');
  replay := app_private.nutrition_template_start_operation(actor,'plan.nutrition_template_load',p_operation_key,request_hash);
  if replay is not null then
    select * into root from public.plan_roots where id=p_plan_id;
    if not found or root.plan_kind<>'nutrition'
      or not app_private.has_workspace_access(root.workspace_id,'coaching_work')
      or (p_template_kind='global' and not app_private.is_platform_owner()) then
      raise exception 'not_permitted' using errcode = '42501';
    end if;
    return replay;
  end if;

  select * into root from public.plan_roots where id=p_plan_id for update;
  if not found or root.plan_kind<>'nutrition'
    or not app_private.has_workspace_access(root.workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into draft from public.plan_drafts
    where workspace_id=root.workspace_id and plan_id=root.id for update;
  if not found or not app_private.has_workspace_access(root.workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if draft.content <> '{}'::jsonb then raise exception 'nutrition_draft_not_empty' using errcode = '22023'; end if;

  if p_template_kind='global' then
    select t.status,v.document,v.schema_version into source_status,source_document,source_schema_version
      from public.nutrition_global_templates t
      join public.nutrition_global_template_versions v on v.template_id=t.id
      where t.id=p_template_id and v.version=p_version
      for key share of t;
  else
    select t.status,v.document,v.schema_version into source_status,source_document,source_schema_version
      from public.nutrition_workspace_templates t
      join public.nutrition_workspace_template_versions v
        on v.workspace_id=t.workspace_id and v.template_id=t.id
      where t.workspace_id=root.workspace_id and t.id=p_template_id and v.version=p_version
      for key share of t;
  end if;
  if not found or source_status<>'active' then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_template_kind='global' and not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not app_private.has_workspace_access(root.workspace_id,'coaching_work') then raise exception 'not_permitted' using errcode = '42501'; end if;
  id_map := app_private.nutrition_template_collect_ids(source_document);
  copied_document := app_private.nutrition_without_targets(app_private.nutrition_template_remap_ids(source_document,id_map));
  update public.plan_drafts set draft_version=draft.draft_version+1,content=copied_document,
    updated_by=actor,updated_at=greatest(pg_catalog.clock_timestamp(),draft.updated_at+interval '1 microsecond')
    where workspace_id=root.workspace_id and plan_id=root.id;
  result := jsonb_build_object('loaded',true,'draft_version',draft.draft_version+1,
    'template_kind',p_template_kind,'template_id',p_template_id,'version',p_version);
  perform app_private.nutrition_template_finish_operation(actor,p_operation_key,result);
  perform app_private.nutrition_template_write_audit(actor,'plan.nutrition_template_load',
    'plan_drafts',p_plan_id,root.workspace_id,jsonb_build_object('version',p_version,'template_kind',p_template_kind));
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.copy_plan_to_draft(p_workspace_id uuid, p_target_client_id uuid, p_create_mode text, p_source_id uuid, p_operation_key uuid, p_template_version integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  fingerprint bytea;
  prior app_private.plan_operation_keys%rowtype;
  v_plan_kind text;
  v_source_content jsonb;
  v_copied_content jsonb;
  v_new_plan_id uuid;
  v_tpl_current_ver integer;
  v_target_version integer;
  v_doc jsonb;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  if p_target_client_id is null
    or p_source_id is null
    or p_operation_key is null
    or p_create_mode is null
    or p_create_mode not in ('template', 'existing_plan')
    or (p_create_mode = 'existing_plan' and p_template_version is not null)
    or (p_template_version is not null and p_template_version < 1) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  perform 1 from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_target_client_id
    for key share;
  if not found then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  fingerprint := extensions.digest(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_object(
        'operation', 'copy_plan',
        'workspace_id', p_workspace_id,
        'target_client_id', p_target_client_id,
        'create_mode', p_create_mode,
        'source_id', p_source_id,
        'template_version', p_template_version
      )::text,
      'UTF8'
    ),
    'sha256'
  );

  insert into app_private.plan_operation_keys (
    workspace_id, actor_user_id, operation_key, operation_type, request_fingerprint
  ) values (
    p_workspace_id, actor, p_operation_key, 'create_plan', fingerprint
  )
  on conflict (workspace_id, actor_user_id, operation_key) do nothing;

  if not found then
    select * into prior
    from app_private.plan_operation_keys k
    where k.workspace_id = p_workspace_id
      and k.actor_user_id = actor
      and k.operation_key = p_operation_key
    for update;

    if prior.operation_type <> 'create_plan'
      or prior.request_fingerprint <> fingerprint then
      raise exception 'key_conflict' using errcode = '23505';
    end if;
    if prior.plan_id is null then
      raise exception 'unavailable' using errcode = '55000';
    end if;
    return prior.plan_id;
  end if;

  if p_create_mode = 'existing_plan' then
    perform 1 from public.plan_roots r
      where r.workspace_id = p_workspace_id and r.id = p_source_id
      for key share;
    if not found then
      raise exception 'not_permitted' using errcode = '42501';
    end if;

    select rev.plan_kind, rev.content
    into v_plan_kind, v_source_content
    from public.plan_revisions rev
    where rev.workspace_id = p_workspace_id
      and rev.plan_id = p_source_id
    order by rev.revision_number desc
    limit 1;

    if not found then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
  else
    select t.current_version
    into v_tpl_current_ver
    from public.workout_workspace_templates t
    where t.workspace_id = p_workspace_id
      and t.id = p_source_id
      and t.lifecycle_state = 'active'
    for key share;

    if found then
      v_target_version := coalesce(p_template_version, v_tpl_current_ver);
      select v.document
      into v_doc
      from public.workout_workspace_template_versions v
      where v.workspace_id = p_workspace_id
        and v.template_id = p_source_id
        and v.version = v_target_version;

      if not found then
        raise exception 'invalid_input' using errcode = '22023';
      end if;

      v_plan_kind := 'workout';
      v_source_content := v_doc;
    else
      select t.current_version
      into v_tpl_current_ver
      from public.nutrition_workspace_templates t
      where t.workspace_id = p_workspace_id
        and t.id = p_source_id
        and t.status = 'active'
      for key share;

      if found then
        v_target_version := coalesce(p_template_version, v_tpl_current_ver);
        select v.document
        into v_doc
        from public.nutrition_workspace_template_versions v
        where v.workspace_id = p_workspace_id
          and v.template_id = p_source_id
          and v.version = v_target_version;

        if not found then
          raise exception 'invalid_input' using errcode = '22023';
        end if;

        v_plan_kind := 'nutrition';
        v_source_content := app_private.nutrition_template_remap_ids(
          v_doc,
          app_private.nutrition_template_collect_ids(v_doc)
        );
      elsif app_private.is_platform_owner() then
        select t.current_version
        into v_tpl_current_ver
        from public.workout_global_templates t
        where t.id = p_source_id
          and t.lifecycle_state = 'active'
        for key share;

        if found then
          v_target_version := coalesce(p_template_version, v_tpl_current_ver);
          select v.document
          into v_doc
          from public.workout_global_template_versions v
          where v.template_id = p_source_id
            and v.version = v_target_version;

          if not found then
            raise exception 'invalid_input' using errcode = '22023';
          end if;

          v_plan_kind := 'workout';
          v_source_content := v_doc;
        else
          select t.current_version
          into v_tpl_current_ver
          from public.nutrition_global_templates t
          where t.id = p_source_id
            and t.status = 'active'
          for key share;

          if not found then
            raise exception 'not_permitted' using errcode = '42501';
          end if;

          v_target_version := coalesce(p_template_version, v_tpl_current_ver);
          select v.document
          into v_doc
          from public.nutrition_global_template_versions v
          where v.template_id = p_source_id
            and v.version = v_target_version;

          if not found then
            raise exception 'invalid_input' using errcode = '22023';
          end if;

          v_plan_kind := 'nutrition';
          v_source_content := app_private.nutrition_template_remap_ids(
            v_doc,
            app_private.nutrition_template_collect_ids(v_doc)
          );
        end if;
      else
        raise exception 'not_permitted' using errcode = '42501';
      end if;
    end if;
  end if;

  v_copied_content := app_private.f19_sanitize_copied_content(v_source_content);

  if p_create_mode = 'template' and v_plan_kind = 'nutrition' then
    v_copied_content := app_private.nutrition_without_targets(v_copied_content);
  end if;

  if p_create_mode = 'existing_plan' and v_plan_kind = 'nutrition' then
    v_copied_content := coalesce((
      select app_private.nutrition_for_other_client(
        app_private.nutrition_template_remap_ids(v_copied_content, app_private.nutrition_template_collect_ids(v_copied_content)),
        array(select word from pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(c.name), '[^[:alnum:]]+') as word
          where pg_catalog.length(word) >= 3))
      from public.plan_roots r join public.clients c on c.workspace_id = r.workspace_id and c.id = r.client_id
      where r.workspace_id = p_workspace_id and r.id = p_source_id and r.client_id <> p_target_client_id), v_copied_content);
  end if;

  insert into public.plan_roots (
    workspace_id, client_id, plan_kind, created_by
  ) values (
    p_workspace_id, p_target_client_id, v_plan_kind, actor
  )
  returning id into v_new_plan_id;

  insert into public.plan_drafts (
    workspace_id, plan_id, content, created_by, updated_by
  ) values (
    p_workspace_id, v_new_plan_id, v_copied_content, actor, actor
  );

  update app_private.plan_operation_keys k
  set plan_id = v_new_plan_id
  where k.workspace_id = p_workspace_id
    and k.actor_user_id = actor
    and k.operation_key = p_operation_key;

  return v_new_plan_id;
end;
$function$;

-- Names of clients the caller may coach. The clients table itself is closed to signed-in roles, and Nutrition Lab needs
-- the name for one thing: to take it out of what leaves a client's plan (a template, a recent meal).
create or replace function public.nutrition_client_names(p_workspace_id uuid, p_client_ids uuid[])
returns table (client_id uuid, name text)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_client_ids is null or pg_catalog.cardinality(p_client_ids) > 200 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select c.id, c.name
    from public.clients c
    where c.workspace_id = p_workspace_id and c.id = any (p_client_ids);
end
$function$;
revoke all on function public.nutrition_client_names(uuid, uuid[]) from public, anon, service_role;
grant execute on function public.nutrition_client_names(uuid, uuid[]) to authenticated;
