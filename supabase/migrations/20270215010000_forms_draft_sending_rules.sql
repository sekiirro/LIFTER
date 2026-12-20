-- Draft sending rules, safe deletion/deactivation, publish promotion, and separation
-- of intake delivery scheduling status from late-submission alert scheduling.

alter table app_private.form_assignment_policies
  add column if not exists active boolean not null default true;

create table if not exists app_private.form_draft_sending_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  form_id uuid not null,
  draft_revision integer not null check (draft_revision > 0),
  audience_kind text not null check (audience_kind in ('all_active_clients', 'new_clients', 'specific_clients')),
  specific_client_ids uuid[] not null default '{}',
  trigger_kind text not null check (trigger_kind in ('manual', 'joining', 'onboarding', 'renewal', 'recurring')),
  timing jsonb not null default '{}'::jsonb check (jsonb_typeof(timing) = 'object'),
  stop_conditions jsonb not null default '{"frozen":true,"inactive":true}'::jsonb
    check (
      jsonb_typeof(stop_conditions) = 'object'
      and stop_conditions->>'frozen' = 'true'
      and stop_conditions->>'inactive' = 'true'
    ),
  configured_by uuid not null references auth.users(id) on delete restrict,
  configured_at timestamptz not null default transaction_timestamp(),
  updated_at timestamptz not null default transaction_timestamp(),
  unique (workspace_id, form_id),
  foreign key (workspace_id, form_id) references public.forms(workspace_id, id) on delete restrict,
  check ((audience_kind = 'specific_clients') = (cardinality(specific_client_ids) > 0))
);

alter table app_private.form_draft_sending_rules enable row level security;
alter table app_private.form_draft_sending_rules force row level security;
revoke all on app_private.form_draft_sending_rules from public, anon, authenticated, service_role;

-- Enforce at occurrence insertion time that deactivated policies cannot materialize deliveries,
-- while preserving the guarded signature and body of materialize_intake_assignment_occurrence_core.
create or replace function app_private.guard_active_assignment_policy_occurrence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_active boolean;
begin
  select p.active into is_active
  from app_private.form_assignment_policies p
  where p.workspace_id = new.workspace_id
    and p.id = new.policy_id;
  if not coalesce(is_active, false) then
    raise exception 'assignment policy is deactivated' using errcode = '42501';
  end if;
  return new;
end
$$;

alter function app_private.guard_active_assignment_policy_occurrence() owner to postgres;
revoke all on function app_private.guard_active_assignment_policy_occurrence() from public, anon, authenticated, service_role;

drop trigger if exists form_assignment_occurrence_active_guard on app_private.form_assignment_occurrences;
create trigger form_assignment_occurrence_active_guard
  before insert on app_private.form_assignment_occurrences
  for each row execute function app_private.guard_active_assignment_policy_occurrence();

-- Allow saving reviewed delivery rules while a form is still a draft without allowing
-- draft rules to materialize or altering any prior published policy until publication.
create or replace function public.configure_form_draft_sending_rule(
  p_workspace_id uuid,
  p_form_id uuid,
  p_draft_revision integer,
  p_audience_kind text,
  p_specific_client_ids uuid[],
  p_trigger_kind text,
  p_timing jsonb,
  p_stop_conditions jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  latest_version public.form_versions%rowtype;
  rule_id uuid;
  ids uuid[] := coalesce(p_specific_client_ids, '{}');
begin
  if actor is null or p_workspace_id is null or p_form_id is null or p_draft_revision is null then
    return '{"status":"not_found"}'::jsonb;
  end if;

  role := app_private.current_staff_role();
  if role is null
    or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_workspace_id::text || ':' || p_form_id::text, 0)
  );

  role := app_private.current_staff_role();
  if role is null
    or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    raise exception 'assignment policy authorization changed while waiting';
  end if;

  select v.* into latest_version
  from public.form_versions v
  where v.workspace_id = p_workspace_id
    and v.form_id = p_form_id
  order by v.version_number desc
  limit 1;

  if not found or latest_version.status <> 'draft' then
    return '{"status":"not_found"}'::jsonb;
  end if;

  if p_audience_kind not in ('all_active_clients', 'new_clients', 'specific_clients')
    or p_trigger_kind not in ('manual', 'joining', 'onboarding', 'renewal', 'recurring')
    or p_timing is null
    or jsonb_typeof(p_timing) <> 'object'
    or coalesce(p_stop_conditions, '{}'::jsonb) <> '{"frozen":true,"inactive":true}'::jsonb
    or ((p_audience_kind = 'specific_clients') <> (cardinality(ids) > 0))
    or (p_timing ? 'client_deadline_days' and (p_timing->>'client_deadline_days') !~ '^[0-9]+$')
    or coalesce((p_timing->>'client_deadline_days')::integer, 3) not between 1 and 14
    or (
      p_trigger_kind = 'recurring'
      and (
        coalesce(p_timing->>'recurrence_interval_days', '') !~ '^[0-9]+$'
        or coalesce((p_timing->>'recurrence_interval_days')::integer, 0) not between 1 and 365
        or (p_timing->>'recurrence_starts_on') is null
        or (p_timing->>'recurrence_starts_on')::date is null
      )
    )
    or (p_trigger_kind <> 'recurring' and p_timing ? 'recurrence_interval_days')
    or exists (
      select 1
      from unnest(ids) x
      where not exists (
        select 1
        from public.clients c
        where c.workspace_id = p_workspace_id
          and c.id = x
          and c.approval_state = 'approved'
      )
    ) then
    return '{"status":"not_found"}'::jsonb;
  end if;

  insert into app_private.form_draft_sending_rules (
    workspace_id,
    form_id,
    draft_revision,
    audience_kind,
    specific_client_ids,
    trigger_kind,
    timing,
    stop_conditions,
    configured_by
  ) values (
    p_workspace_id,
    p_form_id,
    latest_version.version_number,
    p_audience_kind,
    ids,
    p_trigger_kind,
    p_timing,
    '{"frozen":true,"inactive":true}'::jsonb,
    actor
  )
  on conflict (workspace_id, form_id) do update set
    draft_revision = excluded.draft_revision,
    audience_kind = excluded.audience_kind,
    specific_client_ids = excluded.specific_client_ids,
    trigger_kind = excluded.trigger_kind,
    timing = excluded.timing,
    stop_conditions = excluded.stop_conditions,
    configured_by = excluded.configured_by,
    updated_at = transaction_timestamp()
  returning id into rule_id;

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    actor,
    'form.draft_assignment_policy_configured',
    'form_draft_sending_rules',
    rule_id,
    p_workspace_id,
    jsonb_build_object(
      'form_id', p_form_id,
      'draft_revision', latest_version.version_number,
      'audience_kind', p_audience_kind,
      'trigger_kind', p_trigger_kind
    )
  );

  return jsonb_build_object('status', 'configured', 'draftRevision', latest_version.version_number);
exception when others then
  return '{"status":"not_found"}'::jsonb;
end
$$;

alter function public.configure_form_draft_sending_rule(uuid, uuid, integer, text, uuid[], text, jsonb, jsonb) owner to postgres;
revoke all on function public.configure_form_draft_sending_rule(uuid, uuid, integer, text, uuid[], text, jsonb, jsonb) from public, anon, service_role;
grant execute on function public.configure_form_draft_sending_rule(uuid, uuid, integer, text, uuid[], text, jsonb, jsonb) to authenticated;

-- Reactivate a previously deactivated policy row when reconfigured on a published version.
create or replace function public.activate_configured_form_sending_rule(
  p_workspace_id uuid,
  p_form_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
begin
  if actor is null or p_workspace_id is null or p_form_id is null then
    return;
  end if;
  role := app_private.current_staff_role();
  if role is null
    or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return;
  end if;

  update app_private.form_assignment_policies
  set active = true,
      updated_at = transaction_timestamp()
  where workspace_id = p_workspace_id
    and form_id = p_form_id
    and active = false;

  delete from app_private.form_draft_sending_rules
  where workspace_id = p_workspace_id
    and form_id = p_form_id;
end
$$;

alter function public.activate_configured_form_sending_rule(uuid, uuid) owner to postgres;
revoke all on function public.activate_configured_form_sending_rule(uuid, uuid) from public, anon, service_role;
grant execute on function public.activate_configured_form_sending_rule(uuid, uuid) to authenticated;

-- Safe rule deletion: hard-delete unused rules; deactivate rules referenced by assignments/occurrences.
-- Supports p_scope = 'draft_only' (discard pending draft delivery rule) or 'all' (remove/deactivate rule).
create or replace function public.remove_form_sending_rule(
  p_workspace_id uuid,
  p_form_id uuid,
  p_scope text default 'all'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  policy_row app_private.form_assignment_policies%rowtype;
  draft_row app_private.form_draft_sending_rules%rowtype;
  has_history boolean;
begin
  if actor is null or p_workspace_id is null or p_form_id is null
    or coalesce(p_scope, 'all') not in ('all', 'draft_only') then
    return '{"status":"not_found"}'::jsonb;
  end if;

  role := app_private.current_staff_role();
  if role is null
    or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_workspace_id::text || ':' || p_form_id::text, 0)
  );

  delete from app_private.form_draft_sending_rules d
  where d.workspace_id = p_workspace_id
    and d.form_id = p_form_id
  returning * into draft_row;

  if draft_row.id is not null then
    insert into public.audit_events (
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      actor,
      'form.draft_assignment_policy_deleted',
      'form_draft_sending_rules',
      draft_row.id,
      p_workspace_id,
      jsonb_build_object('form_id', p_form_id, 'draft_revision', draft_row.draft_revision)
    );
  end if;

  if coalesce(p_scope, 'all') = 'draft_only' then
    return case when draft_row.id is not null then '{"status":"deleted"}'::jsonb else '{"status":"not_found"}'::jsonb end;
  end if;

  select * into policy_row
  from app_private.form_assignment_policies p
  where p.workspace_id = p_workspace_id
    and p.form_id = p_form_id
  for update;

  if not found then
    if draft_row.id is not null then
      return '{"status":"deleted"}'::jsonb;
    end if;
    return '{"status":"not_found"}'::jsonb;
  end if;

  select (
    exists (
      select 1 from public.form_assignments a
      where a.workspace_id = p_workspace_id and a.policy_id = policy_row.id
    )
    or exists (
      select 1 from app_private.form_assignment_occurrences o
      where o.workspace_id = p_workspace_id and o.policy_id = policy_row.id
    )
  ) into has_history;

  if has_history then
    update app_private.form_assignment_policies
    set active = false,
        configured_by = actor,
        updated_at = transaction_timestamp()
    where id = policy_row.id;

    insert into public.audit_events (
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      actor,
      'form.assignment_policy_deactivated',
      'form_assignment_policies',
      policy_row.id,
      p_workspace_id,
      jsonb_build_object('form_id', p_form_id, 'version_number', policy_row.version_number)
    );
    return '{"status":"deactivated"}'::jsonb;
  end if;

  delete from app_private.form_assignment_policies
  where id = policy_row.id;

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    actor,
    'form.assignment_policy_deleted',
    'form_assignment_policies',
    policy_row.id,
    p_workspace_id,
    jsonb_build_object('form_id', p_form_id, 'version_number', policy_row.version_number)
  );
  return '{"status":"deleted"}'::jsonb;
end
$$;

alter function public.remove_form_sending_rule(uuid, uuid, text) owner to postgres;
revoke all on function public.remove_form_sending_rule(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.remove_form_sending_rule(uuid, uuid, text) to authenticated;

-- Apply any reviewed draft sending rule onto the newly published revision upon publish,
-- without mutating historical assignments or previously published form versions.
create or replace function app_private.publish_workspace_form(
  p_workspace_id uuid,
  p_form_id uuid,
  p_request_id uuid,
  p_actor_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version public.form_versions%rowtype;
  draft_rule app_private.form_draft_sending_rules%rowtype;
  applied_policy_id uuid;
  policy_version text;
  next_revision integer;
  hash text;
  cached jsonb;
  result jsonb;
begin
  if p_workspace_id is null or p_form_id is null or p_request_id is null or p_actor_user_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-builder-request:' || p_workspace_id::text || ':' || p_actor_user_id::text || ':' || p_request_id::text, 0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(), 'author_forms')
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
  ) then return null; end if;
  hash := pg_catalog.md5(p_form_id::text);
  cached := app_private.f15_builder_cached_result(p_workspace_id, p_actor_user_id, p_request_id, 'publish', hash);
  if cached is not null then return cached; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-form:' || p_workspace_id::text || ':' || p_form_id::text, 0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(), 'author_forms')
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
  ) then return null; end if;
  select v.* into current_version
  from public.form_versions v
  where v.workspace_id = p_workspace_id and v.form_id = p_form_id
  order by v.version_number desc
  limit 1
  for update;
  if not found then return jsonb_build_object('status', 'missing'); end if;
  if current_version.status <> 'draft' then return jsonb_build_object('status', 'invalid'); end if;
  if not app_private.f15_valid_builder_definition(current_version.definition, true) then
    return jsonb_build_object('status', 'invalid');
  end if;
  select p.version into policy_version
  from app_private.terms_policy_versions p
  where p.policy_kind = 'terms' and p.status = 'published'
  order by p.created_at desc, p.version desc
  limit 1;
  if policy_version is null then return jsonb_build_object('status', 'policy_required'); end if;

  select coalesce(max(v.version_number), 0) + 1
  into next_revision
  from public.form_versions v
  where v.workspace_id = p_workspace_id and v.form_id = p_form_id;

  insert into public.form_versions (
    workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at
  ) values (
    p_workspace_id, p_form_id, next_revision, policy_version, current_version.definition, 'published', clock_timestamp()
  );

  select * into draft_rule
  from app_private.form_draft_sending_rules d
  where d.workspace_id = p_workspace_id and d.form_id = p_form_id
  for update;

  if found then
    insert into app_private.form_assignment_policies (
      workspace_id, form_id, version_number, audience_kind, specific_client_ids,
      trigger_kind, timing, stop_conditions, configured_by, active
    ) values (
      p_workspace_id, p_form_id, next_revision, draft_rule.audience_kind, draft_rule.specific_client_ids,
      draft_rule.trigger_kind, draft_rule.timing, draft_rule.stop_conditions, p_actor_user_id, true
    )
    on conflict (workspace_id, form_id) do update set
      version_number = excluded.version_number,
      audience_kind = excluded.audience_kind,
      specific_client_ids = excluded.specific_client_ids,
      trigger_kind = excluded.trigger_kind,
      timing = excluded.timing,
      stop_conditions = excluded.stop_conditions,
      configured_by = excluded.configured_by,
      configured_at = case
        when app_private.form_assignment_policies.audience_kind is distinct from excluded.audience_kind
          then transaction_timestamp()
        else app_private.form_assignment_policies.configured_at
      end,
      updated_at = transaction_timestamp(),
      active = true
    returning id into applied_policy_id;

    delete from app_private.form_draft_sending_rules where id = draft_rule.id;

    insert into public.audit_events (
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      p_actor_user_id,
      'form.assignment_policy_applied_on_publish',
      'form_assignment_policies',
      applied_policy_id,
      p_workspace_id,
      jsonb_build_object(
        'form_id', p_form_id,
        'version_number', next_revision,
        'audience_kind', draft_rule.audience_kind,
        'trigger_kind', draft_rule.trigger_kind
      )
    );
  end if;

  result := jsonb_build_object(
    'status', 'ok',
    'formId', p_form_id,
    'revision', next_revision,
    'definition', current_version.definition,
    'formStatus', 'published'
  );
  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    p_actor_user_id,
    'form.published',
    'forms',
    p_form_id,
    p_workspace_id,
    jsonb_build_object('form_id', p_form_id, 'version_number', next_revision)
  );
  perform app_private.f15_builder_store_result(p_workspace_id, p_actor_user_id, p_request_id, 'publish', hash, result);
  return result;
end
$$;

alter function app_private.publish_workspace_form(uuid, uuid, uuid, uuid) owner to postgres;
revoke all on function app_private.publish_workspace_form(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Separate intake delivery scheduler status from the late-submission alert scheduler ('lifter-f15-alerts'),
-- and include draft sending rules + deactivated historical rule indicators.
create or replace function public.read_forms_sending_rules(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  policies jsonb;
  draft_rules jsonb;
  inactive_form_ids jsonb;
  clients jsonb;
  intake_scheduler_active boolean;
  alerts_scheduler_active boolean;
begin
  if actor is null or p_workspace_id is null
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return '{"status":"not_found"}'::jsonb;
  end if;

  role := app_private.current_staff_role();
  if role is null
    or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'formId', p.form_id,
        'versionNumber', p.version_number,
        'audienceKind', p.audience_kind,
        'specificClientIds', to_jsonb(p.specific_client_ids),
        'triggerKind', p.trigger_kind,
        'timing', p.timing,
        'stopConditions', p.stop_conditions,
        'configuredAt', p.configured_at,
        'updatedAt', p.updated_at,
        'active', p.active
      ) order by p.form_id
    ), '[]'::jsonb
  ) into policies
  from app_private.form_assignment_policies p
  where p.workspace_id = p_workspace_id
    and p.active = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'formId', d.form_id,
        'draftRevision', d.draft_revision,
        'audienceKind', d.audience_kind,
        'specificClientIds', to_jsonb(d.specific_client_ids),
        'triggerKind', d.trigger_kind,
        'timing', d.timing,
        'stopConditions', d.stop_conditions,
        'configuredAt', d.configured_at,
        'updatedAt', d.updated_at
      ) order by d.form_id
    ), '[]'::jsonb
  ) into draft_rules
  from app_private.form_draft_sending_rules d
  where d.workspace_id = p_workspace_id;

  select coalesce(
    jsonb_agg(p.form_id order by p.form_id),
    '[]'::jsonb
  ) into inactive_form_ids
  from app_private.form_assignment_policies p
  where p.workspace_id = p_workspace_id
    and p.active = false;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name, c.id),
    '[]'::jsonb
  ) into clients
  from public.clients c
  where c.workspace_id = p_workspace_id
    and c.approval_state = 'approved';

  -- True only if a dedicated background intake delivery scheduler job exists and is active.
  select exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-intake-delivery'
      and j.username = current_user
      and j.active
  ) into intake_scheduler_active;

  -- Separate late-submission/trainer-overdue alert evaluator cron check.
  select exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-alerts'
      and j.username = current_user
      and j.active
  ) into alerts_scheduler_active;

  return jsonb_build_object(
    'status', 'ok',
    'policies', policies,
    'draftRules', draft_rules,
    'deactivatedFormIds', inactive_form_ids,
    'approvedClients', clients,
    'schedulerActive', intake_scheduler_active,
    'alertsSchedulerActive', alerts_scheduler_active
  );
exception when others then
  return '{"status":"not_found"}'::jsonb;
end
$$;

alter function public.read_forms_sending_rules(uuid) owner to postgres;
revoke all on function public.read_forms_sending_rules(uuid) from public, anon, service_role;
grant execute on function public.read_forms_sending_rules(uuid) to authenticated;
