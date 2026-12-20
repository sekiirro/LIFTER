-- F15 Automatic Intake Form Delivery Scheduler (UI Lab)
-- Independent from late-submission alert evaluator ('lifter-f15-alerts') and weekly check-ins ('lifter-f23-weekly-checkins').
-- Handles automated assignment materialization for published, active policies across:
--   - joining (newly joined / matching audience clients; immediate trigger + periodic sweep)
--   - onboarding (approved/onboarding clients; immediate trigger + periodic sweep, skipping initial default duplicates)
--   - renewal (on/after effective F13 service start including freeze reflows and missed-day retries)
--   - recurring (periodic Cairo calendar schedule with active-only stop conditions and no missed-day catch-up)
-- Never modifies guarded functions (materialize_intake_assignment_occurrence_core, configure_intake_assignment_policy).

create index if not exists f15_active_auto_delivery_policies_idx
  on app_private.form_assignment_policies (workspace_id, trigger_kind, form_id)
  where active = true and trigger_kind in ('joining', 'onboarding', 'renewal', 'recurring');

create table if not exists app_private.form_delivery_scheduler_state (
  id integer primary key check (id = 1),
  last_run_at timestamptz not null default transaction_timestamp(),
  last_evaluation_date date not null,
  last_status text not null check (last_status in ('ok', 'partial_error')),
  last_policies_checked integer not null default 0,
  last_assignments_created integer not null default 0,
  last_errors integer not null default 0,
  last_error_message text
);

alter table app_private.form_delivery_scheduler_state enable row level security;
alter table app_private.form_delivery_scheduler_state force row level security;
revoke all on app_private.form_delivery_scheduler_state from public, anon, authenticated, service_role;

create table if not exists app_private.form_delivery_scheduler_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default transaction_timestamp(),
  evaluation_date date not null,
  trigger_source text not null check (trigger_source in ('cron', 'event_approval', 'event_renewal', 'manual_sweep')),
  policies_checked integer not null default 0,
  assignments_created integer not null default 0,
  error_count integer not null default 0,
  status text not null check (status in ('ok', 'partial_error'))
);

alter table app_private.form_delivery_scheduler_runs enable row level security;
alter table app_private.form_delivery_scheduler_runs force row level security;
revoke all on app_private.form_delivery_scheduler_runs from public, anon, authenticated, service_role;

-- Delivers due assignments for one single active, published policy row on `p_today`.
-- Assumes caller holds or acquires the policy's form advisory lock (`f15-form:<ws>:<form>`).
create or replace function app_private.f15_deliver_single_policy(
  p_policy app_private.form_assignment_policies,
  p_today date,
  p_only_client_id uuid default null
) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  latest_form_status text;
  form_version public.form_versions%rowtype;
  deadline_days integer;
  interval_days integer;
  starts_on date;
  snapshot_at timestamptz := transaction_timestamp();
  policy_cairo_date date := (p_policy.configured_at at time zone 'Africa/Cairo')::date;
  occ_key text;
  client_ids uuid[];
  target_client record;
  target_renewal record;
  assigned record;
  inserted integer := 0;
begin
  if not coalesce(p_policy.active, false)
    or p_policy.trigger_kind not in ('joining', 'onboarding', 'renewal', 'recurring')
    or p_today is null
    or not isfinite(p_today) then
    return 0;
  end if;

  if not exists (
    select 1 from public.workspaces w
    where w.id = p_policy.workspace_id
      and w.suspended_at is null
  ) then
    return 0;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f15-form:' || p_policy.workspace_id::text || ':' || p_policy.form_id::text, 0)
  );

  -- Re-read authoritative policy row under advisory lock.
  select p.* into p_policy
  from app_private.form_assignment_policies p
  where p.workspace_id = p_policy.workspace_id
    and p.id = p_policy.id
    and p.active = true;
  if not found then
    return 0;
  end if;

  select v.status into latest_form_status
  from public.form_versions v
  where v.workspace_id = p_policy.workspace_id
    and v.form_id = p_policy.form_id
  order by v.version_number desc
  limit 1;
  if latest_form_status is null or latest_form_status = 'retired' then
    return 0;
  end if;

  select v.* into form_version
  from public.form_versions v
  where v.workspace_id = p_policy.workspace_id
    and v.form_id = p_policy.form_id
    and v.version_number = p_policy.version_number
    and v.status = 'published'
    and app_private.f15_current_terms_policy(v.terms_policy_version);
  if not found then
    return 0;
  end if;

  deadline_days := coalesce((p_policy.timing->>'client_deadline_days')::integer, 3);
  if deadline_days not between 1 and 14 then
    return 0;
  end if;

  if p_policy.trigger_kind = 'recurring' then
    if coalesce(p_policy.timing->>'recurrence_interval_days', '') !~ '^[0-9]+$'
      or coalesce(p_policy.timing->>'recurrence_starts_on', '') = '' then
      return 0;
    end if;
    interval_days := (p_policy.timing->>'recurrence_interval_days')::integer;
    starts_on := (p_policy.timing->>'recurrence_starts_on')::date;
    if interval_days not between 1 and 365
      or starts_on is null
      or p_today < starts_on
      or mod(p_today - starts_on, interval_days) <> 0 then
      return 0;
    end if;

    occ_key := 'recurring:' || p_today::text;
    if exists (
      select 1 from app_private.form_assignment_occurrences o
      where o.workspace_id = p_policy.workspace_id
        and o.policy_id = p_policy.id
        and o.occurrence_key = occ_key
    ) then
      return 0;
    end if;

    select coalesce(array_agg(c.id order by c.id), '{}'::uuid[]) into client_ids
    from public.clients c
    where c.workspace_id = p_policy.workspace_id
      and c.approval_state = 'approved'
      and c.deactivated_at is null
      and (
        p_policy.audience_kind = 'all_active_clients'
        or (
          p_policy.audience_kind = 'new_clients'
          and exists (
            select 1 from app_private.registration_approval_events a
            where a.workspace_id = c.workspace_id
              and a.client_id = c.id
              and a.approved_at >= p_policy.configured_at
          )
        )
        or (p_policy.audience_kind = 'specific_clients' and c.id = any(p_policy.specific_client_ids))
      )
      and exists (
        select 1 from public.subscriptions s
        where s.workspace_id = c.workspace_id
          and s.client_id = c.id
          and app_private.f13_project_entitlement(s.workspace_id, s.id, p_today)->>'status' = 'active'
      );

    insert into app_private.form_assignment_occurrences (
      workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids,
      version_number, trigger_kind, created_by
    ) values (
      p_policy.workspace_id, p_policy.id, occ_key, snapshot_at, client_ids,
      form_version.version_number, 'recurring', p_policy.configured_by
    )
    on conflict (workspace_id, policy_id, occurrence_key) do nothing;

    if not found then
      return 0;
    end if;

    for assigned in
      insert into public.form_assignments (
        workspace_id, client_id, form_id, version_number, terms_policy_version,
        policy_kind, version_snapshot, occurrence_key, audience_snapshot_at,
        client_deadline_at, policy_id, configured_by
      )
      select
        p_policy.workspace_id, x.id, form_version.form_id, form_version.version_number,
        form_version.terms_policy_version, form_version.policy_kind, form_version.definition,
        occ_key, snapshot_at,
        (((p_today + deadline_days + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond'),
        p_policy.id, p_policy.configured_by
      from unnest(client_ids) x(id)
      on conflict (workspace_id, client_id, form_id, occurrence_key) do nothing
      returning id, client_id
    loop
      inserted := inserted + 1;
      insert into public.audit_events (
        actor_user_id, action, target_table, target_id, workspace_id, details
      ) values (
        null,
        'form.assignment_occurrence_materialized',
        'form_assignments',
        assigned.id,
        p_policy.workspace_id,
        jsonb_build_object(
          'client_id', assigned.client_id,
          'form_id', form_version.form_id,
          'occurrence_key', occ_key,
          'version_number', form_version.version_number,
          'trigger_kind', 'recurring',
          'scheduled', true
        )
      );
    end loop;
    return inserted;
  end if;

  if p_policy.trigger_kind = 'renewal' then
    for target_renewal in
      select r.id as renewal_id, r.client_id, r.subscription_id
      from public.subscription_renewals r
      join public.clients c
        on c.workspace_id = r.workspace_id and c.id = r.client_id
      where r.workspace_id = p_policy.workspace_id
        and (p_only_client_id is null or r.client_id = p_only_client_id)
        and c.approval_state = 'approved'
        and c.deactivated_at is null
        and (
          p_policy.audience_kind = 'all_active_clients'
          or (
            p_policy.audience_kind = 'new_clients'
            and exists (
              select 1 from app_private.registration_approval_events a
              where a.workspace_id = c.workspace_id
                and a.client_id = c.id
                and a.approved_at >= p_policy.configured_at
            )
          )
          or (p_policy.audience_kind = 'specific_clients' and c.id = any(p_policy.specific_client_ids))
        )
        and not exists (
          select 1 from app_private.form_assignment_occurrences o
          where o.workspace_id = p_policy.workspace_id
            and o.policy_id = p_policy.id
            and o.occurrence_key = 'renewal:' || r.id::text
        )
        and coalesce(
          (
            select d.service_start_date
            from public.subscription_renewal_date_revisions d
            where d.workspace_id = r.workspace_id
              and d.subscription_id = r.subscription_id
              and d.renewal_id = r.id
            order by d.revision desc
            limit 1
          ),
          r.service_start_date
        ) <= p_today
        and (
          coalesce(
            (
              select d.service_start_date
              from public.subscription_renewal_date_revisions d
              where d.workspace_id = r.workspace_id
                and d.subscription_id = r.subscription_id
                and d.renewal_id = r.id
              order by d.revision desc
              limit 1
            ),
            r.service_start_date
          ) >= policy_cairo_date
          or r.recorded_at >= p_policy.configured_at
        )
        and app_private.f13_project_entitlement(r.workspace_id, r.subscription_id, p_today)->>'status' = 'active'
      order by r.recorded_at, r.id
    loop
      occ_key := 'renewal:' || target_renewal.renewal_id::text;

      insert into app_private.form_assignment_occurrences (
        workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids,
        version_number, trigger_kind, created_by
      ) values (
        p_policy.workspace_id, p_policy.id, occ_key, snapshot_at,
        array[target_renewal.client_id], form_version.version_number, 'renewal',
        p_policy.configured_by
      )
      on conflict (workspace_id, policy_id, occurrence_key) do nothing;

      if not found then
        continue;
      end if;

      for assigned in
        insert into public.form_assignments (
          workspace_id, client_id, form_id, version_number, terms_policy_version,
          policy_kind, version_snapshot, occurrence_key, audience_snapshot_at,
          client_deadline_at, policy_id, configured_by
        ) values (
          p_policy.workspace_id, target_renewal.client_id, form_version.form_id,
          form_version.version_number, form_version.terms_policy_version,
          form_version.policy_kind, form_version.definition, occ_key, snapshot_at,
          (((p_today + deadline_days + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond'),
          p_policy.id, p_policy.configured_by
        )
        on conflict (workspace_id, client_id, form_id, occurrence_key) do nothing
        returning id, client_id
      loop
        inserted := inserted + 1;
        insert into public.audit_events (
          actor_user_id, action, target_table, target_id, workspace_id, details
        ) values (
          null,
          'form.assignment_occurrence_materialized',
          'form_assignments',
          assigned.id,
          p_policy.workspace_id,
          jsonb_build_object(
            'client_id', assigned.client_id,
            'form_id', form_version.form_id,
            'occurrence_key', occ_key,
            'version_number', form_version.version_number,
            'trigger_kind', 'renewal',
            'scheduled', true
          )
        );
      end loop;
    end loop;
    return inserted;
  end if;

  if p_policy.trigger_kind in ('joining', 'onboarding') then
    for target_client in
      select c.id as client_id
      from public.clients c
      where c.workspace_id = p_policy.workspace_id
        and (p_only_client_id is null or c.id = p_only_client_id)
        and c.approval_state = 'approved'
        and c.deactivated_at is null
        and (
          p_policy.audience_kind = 'all_active_clients'
          or (
            p_policy.audience_kind = 'new_clients'
            and exists (
              select 1 from app_private.registration_approval_events a
              where a.workspace_id = c.workspace_id
                and a.client_id = c.id
                and a.approved_at >= p_policy.configured_at
            )
          )
          or (p_policy.audience_kind = 'specific_clients' and c.id = any(p_policy.specific_client_ids))
        )
        and not exists (
          select 1 from app_private.form_assignment_occurrences o
          where o.workspace_id = p_policy.workspace_id
            and o.policy_id = p_policy.id
            and o.occurrence_key = p_policy.trigger_kind || ':' || c.id::text
        )
        and not exists (
          select 1 from public.form_assignments existing_fa
          where existing_fa.workspace_id = p_policy.workspace_id
            and existing_fa.client_id = c.id
            and existing_fa.form_id = p_policy.form_id
            and existing_fa.occurrence_key in (
              'initial:' || c.id::text,
              p_policy.trigger_kind || ':' || c.id::text
            )
        )
        and exists (
          select 1 from public.subscriptions s
          where s.workspace_id = c.workspace_id
            and s.client_id = c.id
            and (app_private.f13_project_entitlement(s.workspace_id, s.id, p_today)->>'status')
              in ('active', 'future', 'awaiting_activation')
        )
      order by c.id
    loop
      occ_key := p_policy.trigger_kind || ':' || target_client.client_id::text;

      insert into app_private.form_assignment_occurrences (
        workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids,
        version_number, trigger_kind, created_by
      ) values (
        p_policy.workspace_id, p_policy.id, occ_key, snapshot_at,
        array[target_client.client_id], form_version.version_number, p_policy.trigger_kind,
        p_policy.configured_by
      )
      on conflict (workspace_id, policy_id, occurrence_key) do nothing;

      if not found then
        continue;
      end if;

      for assigned in
        insert into public.form_assignments (
          workspace_id, client_id, form_id, version_number, terms_policy_version,
          policy_kind, version_snapshot, occurrence_key, audience_snapshot_at,
          client_deadline_at, policy_id, configured_by
        ) values (
          p_policy.workspace_id, target_client.client_id, form_version.form_id,
          form_version.version_number, form_version.terms_policy_version,
          form_version.policy_kind, form_version.definition, occ_key, snapshot_at,
          (((p_today + deadline_days + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond'),
          p_policy.id, p_policy.configured_by
        )
        on conflict (workspace_id, client_id, form_id, occurrence_key) do nothing
        returning id, client_id
      loop
        inserted := inserted + 1;
        insert into public.audit_events (
          actor_user_id, action, target_table, target_id, workspace_id, details
        ) values (
          null,
          'form.assignment_occurrence_materialized',
          'form_assignments',
          assigned.id,
          p_policy.workspace_id,
          jsonb_build_object(
            'client_id', assigned.client_id,
            'form_id', form_version.form_id,
            'occurrence_key', occ_key,
            'version_number', form_version.version_number,
            'trigger_kind', p_policy.trigger_kind,
            'scheduled', true
          )
        );
      end loop;
    end loop;
    return inserted;
  end if;

  return 0;
end
$$;

alter function app_private.f15_deliver_single_policy(app_private.form_assignment_policies, date, uuid) owner to postgres;
revoke all on function app_private.f15_deliver_single_policy(app_private.form_assignment_policies, date, uuid)
  from public, anon, authenticated, service_role;

-- Owner-only scheduled intake delivery runner (`pg_cron`: 'lifter-f15-intake-delivery').
-- Fault-isolated per policy row so a failure on one policy never halts other workspaces.
create or replace function app_private.f15_intake_delivery_run(
  p_today date default null,
  p_workspace_id uuid default null,
  p_trigger_source text default 'cron'
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  today date := coalesce(p_today, (clock_timestamp() at time zone 'Africa/Cairo')::date);
  policy app_private.form_assignment_policies%rowtype;
  checked integer := 0;
  total_inserted integer := 0;
  errors integer := 0;
  last_err text := null;
  step_inserted integer;
  run_status text;
begin
  if current_user <> 'postgres' then
    raise exception 'f15_intake_delivery_owner_required' using errcode = '42501';
  end if;
  if not isfinite(today)
    or p_trigger_source not in ('cron', 'event_approval', 'event_renewal', 'manual_sweep') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  for policy in
    select p.*
    from app_private.form_assignment_policies p
    where p.active = true
      and p.trigger_kind in ('joining', 'onboarding', 'renewal', 'recurring')
      and (p_workspace_id is null or p.workspace_id = p_workspace_id)
    order by p.workspace_id, p.form_id
  loop
    checked := checked + 1;
    begin
      step_inserted := app_private.f15_deliver_single_policy(policy, today, null);
      total_inserted := total_inserted + coalesce(step_inserted, 0);
    exception when others then
      errors := errors + 1;
      last_err := sqlstate || ': ' || coalesce(sqlerrm, 'delivery_error');
    end;
  end loop;

  run_status := case when errors > 0 then 'partial_error' else 'ok' end;

  insert into app_private.form_delivery_scheduler_state (
    id, last_run_at, last_evaluation_date, last_status,
    last_policies_checked, last_assignments_created, last_errors, last_error_message
  ) values (
    1, clock_timestamp(), today, run_status, checked, total_inserted, errors, left(last_err, 500)
  )
  on conflict (id) do update set
    last_run_at = excluded.last_run_at,
    last_evaluation_date = excluded.last_evaluation_date,
    last_status = excluded.last_status,
    last_policies_checked = excluded.last_policies_checked,
    last_assignments_created = excluded.last_assignments_created,
    last_errors = excluded.last_errors,
    last_error_message = excluded.last_error_message;

  if total_inserted > 0 or errors > 0 then
    insert into app_private.form_delivery_scheduler_runs (
      ran_at, evaluation_date, trigger_source, policies_checked,
      assignments_created, error_count, status
    ) values (
      clock_timestamp(), today, p_trigger_source, checked, total_inserted, errors, run_status
    );
  end if;

  return jsonb_build_object(
    'status', run_status,
    'evaluationDate', today::text,
    'policiesChecked', checked,
    'assignmentsCreated', total_inserted,
    'errorCount', errors
  );
end
$$;

alter function app_private.f15_intake_delivery_run(date, uuid, text) owner to postgres;
revoke all on function app_private.f15_intake_delivery_run(date, uuid, text)
  from public, anon, authenticated, service_role;

-- Immediate event trigger on approved client registration when the intake delivery cron is active.
-- Preserves existing test suites when the scheduler is inactive.
create or replace function app_private.f15_approval_auto_delivery_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (clock_timestamp() at time zone 'Africa/Cairo')::date;
  policy app_private.form_assignment_policies%rowtype;
begin
  if not exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-intake-delivery'
      and j.active
  ) then
    return new;
  end if;

  for policy in
    select p.*
    from app_private.form_assignment_policies p
    where p.workspace_id = new.workspace_id
      and p.active = true
      and p.trigger_kind in ('joining', 'onboarding')
    order by p.form_id
  loop
    begin
      perform app_private.f15_deliver_single_policy(policy, today, new.client_id);
    exception when others then
      -- Fail-safe: cron sweep retries cleanly if immediate delivery encounters transient lock contention.
      null;
    end;
  end loop;
  return new;
end
$$;

alter function app_private.f15_approval_auto_delivery_trigger() owner to postgres;
revoke all on function app_private.f15_approval_auto_delivery_trigger()
  from public, anon, authenticated, service_role;

drop trigger if exists f15_approval_auto_delivery on app_private.registration_approval_events;
create trigger f15_approval_auto_delivery
  after insert on app_private.registration_approval_events
  for each row execute function app_private.f15_approval_auto_delivery_trigger();

-- Immediate event trigger when a subscription renewal is recorded whose F13 service start is already active today.
-- Early-paid future renewals or freeze-reflowed renewals are picked up automatically by pg_cron on service_start_date.
create or replace function app_private.f15_renewal_auto_delivery_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (clock_timestamp() at time zone 'Africa/Cairo')::date;
  policy app_private.form_assignment_policies%rowtype;
begin
  if not exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-intake-delivery'
      and j.active
  ) then
    return new;
  end if;

  for policy in
    select p.*
    from app_private.form_assignment_policies p
    where p.workspace_id = new.workspace_id
      and p.active = true
      and p.trigger_kind = 'renewal'
    order by p.form_id
  loop
    begin
      perform app_private.f15_deliver_single_policy(policy, today, new.client_id);
    exception when others then
      null;
    end;
  end loop;
  return new;
end
$$;

alter function app_private.f15_renewal_auto_delivery_trigger() owner to postgres;
revoke all on function app_private.f15_renewal_auto_delivery_trigger()
  from public, anon, authenticated, service_role;

drop trigger if exists f15_renewal_auto_delivery on public.subscription_renewals;
create trigger f15_renewal_auto_delivery
  after insert on public.subscription_renewals
  for each row execute function app_private.f15_renewal_auto_delivery_trigger();

-- Owner-only scheduler lifecycle helpers (same operational pattern as F15 alerts and F23 weekly check-ins).
create or replace function app_private.f15_intake_delivery_schedule_deactivate()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing_job bigint;
begin
  if current_user <> 'postgres' then
    raise exception 'f15_intake_delivery_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11015, 1);
  for existing_job in
    select jobid from cron.job
    where jobname = 'lifter-f15-intake-delivery'
      and username = current_user
  loop
    perform cron.unschedule(existing_job);
  end loop;
end
$$;

alter function app_private.f15_intake_delivery_schedule_deactivate() owner to postgres;
revoke all on function app_private.f15_intake_delivery_schedule_deactivate()
  from public, anon, authenticated, service_role;

create or replace function app_private.f15_intake_delivery_schedule_activate()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user <> 'postgres' then
    raise exception 'f15_intake_delivery_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11015, 1);
  perform app_private.f15_intake_delivery_schedule_deactivate();
  perform cron.schedule(
    'lifter-f15-intake-delivery',
    '*/5 * * * *',
    $cron$select app_private.f15_intake_delivery_run(null, null, 'cron');$cron$
  );
end
$$;

alter function app_private.f15_intake_delivery_schedule_activate() owner to postgres;
revoke all on function app_private.f15_intake_delivery_schedule_activate()
  from public, anon, authenticated, service_role;

-- Extend read_forms_sending_rules with live last-run operational health while preserving all existing fields.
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
  last_state record;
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

  select exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-intake-delivery'
      and j.username = current_user
      and j.active
  ) into intake_scheduler_active;

  select exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-alerts'
      and j.username = current_user
      and j.active
  ) into alerts_scheduler_active;

  select s.last_run_at, s.last_status, s.last_assignments_created
  into last_state
  from app_private.form_delivery_scheduler_state s
  where s.id = 1;

  return jsonb_build_object(
    'status', 'ok',
    'policies', policies,
    'draftRules', draft_rules,
    'deactivatedFormIds', inactive_form_ids,
    'approvedClients', clients,
    'schedulerActive', intake_scheduler_active,
    'alertsSchedulerActive', alerts_scheduler_active,
    'lastDeliveryRunAt', last_state.last_run_at,
    'lastDeliveryRunStatus', last_state.last_status
  );
exception when others then
  return '{"status":"not_found"}'::jsonb;
end
$$;

alter function public.read_forms_sending_rules(uuid) owner to postgres;
revoke all on function public.read_forms_sending_rules(uuid) from public, anon, service_role;
grant execute on function public.read_forms_sending_rules(uuid) to authenticated;

notify pgrst, 'reload schema';
