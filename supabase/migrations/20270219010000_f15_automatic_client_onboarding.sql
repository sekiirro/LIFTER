-- F15 Automatic Client Onboarding (Phase 6)
-- Ensures every newly approved client automatically receives exactly ONE authoritative
-- initial onboarding intake assignment from the workspace's published default onboarding
-- form (when terms policy is current), without requiring manual select_intake_form().
-- Prevents:
--   1. Duplicate manual + automatic assignments (enforced per subscription & per initial key).
--   2. Scheduler joining/onboarding policies duplicating an authoritative initial intake.
--   3. Weekly check-ins interfering with onboarding selection, redirect, or plan SLA clock.
--   4. Multiple unrelated custom forms trapping a client in the onboarding redirect gate.
-- Preserves:
--   - Immutable snapshots & published versions.
--   - Strict current terms-policy enforcement (never bypasses terms checks or assigns drafts).
--   - Legitimate additional forms & recurring weekly check-ins.

create or replace function app_private.reconcile_f15_form_assignment(
  p_workspace_id uuid,
  p_client_id uuid
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  selection app_private.form_assignment_selections%rowtype;
  default_row public.workspace_default_onboarding_forms%rowtype;
  default_actor uuid;
  is_auto boolean := false;
  approved_subscription uuid;
  assignment uuid;
  assignment_policy_id uuid;
  current_version integer;
  current_terms text;
  latest_form_status text;
  snapshot_at timestamptz := transaction_timestamp();
begin
  if p_workspace_id is null or p_client_id is null then
    return 'invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_workspace_id::text || ':' || p_client_id::text, 0)
  );

  select a.subscription_id into approved_subscription
  from app_private.registration_approval_events a
  where a.workspace_id = p_workspace_id and a.client_id = p_client_id
  order by a.approved_at, a.id
  limit 1;

  select s.* into selection
  from app_private.form_assignment_selections s
  where s.workspace_id = p_workspace_id and s.client_id = p_client_id;

  -- If no manual selection exists yet and the client is approved, automatically select
  -- the workspace's authoritative published default onboarding form (never a weekly check-in,
  -- never a draft, never bypassing current terms policy).
  if not found then
    if approved_subscription is null then
      return 'waiting_for_selection';
    end if;

    -- Already consumed an initial onboarding form for this subscription? Idempotent no-op.
    if exists (
      select 1 from app_private.form_assignment_consumptions c
      where c.workspace_id = p_workspace_id
        and c.subscription_id = approved_subscription
    ) then
      return 'already_assigned';
    end if;

    select d.* into default_row
    from public.workspace_default_onboarding_forms d
    where d.workspace_id = p_workspace_id;
    if not found then
      return 'waiting_for_selection';
    end if;

    if exists (
      select 1 from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id
        and p.form_id = default_row.form_id
        and p.trigger_kind = 'weekly_checkin'
    ) then
      return 'configuration_error';
    end if;

    select v.status into latest_form_status
    from public.form_versions v
    where v.workspace_id = p_workspace_id
      and v.form_id = default_row.form_id
    order by v.version_number desc
    limit 1;
    if latest_form_status is null or latest_form_status = 'retired' then
      return 'stale_selection';
    end if;

    select v.version_number, v.terms_policy_version into current_version, current_terms
    from public.form_versions v
    join app_private.terms_policy_versions tp
      on tp.version = v.terms_policy_version and tp.policy_kind = 'terms'
    where v.workspace_id = p_workspace_id
      and v.form_id = default_row.form_id
      and v.status = 'published'
      and app_private.f15_current_terms_policy(v.terms_policy_version)
    order by tp.created_at desc, tp.version desc, v.version_number desc
    limit 1;
    if not found then
      return 'stale_selection';
    end if;

    select coalesce(default_row.selected_by, w.created_by) into default_actor
    from public.workspaces w
    where w.id = p_workspace_id;
    if default_actor is null then
      return 'unavailable';
    end if;

    insert into app_private.form_assignment_selections (
      workspace_id, client_id, form_id, version_number, terms_policy_version, selected_by
    ) values (
      p_workspace_id, p_client_id, default_row.form_id, current_version, current_terms, default_actor
    )
    on conflict (workspace_id, client_id) do nothing;
    is_auto := true;

    select s.* into selection
    from app_private.form_assignment_selections s
    where s.workspace_id = p_workspace_id and s.client_id = p_client_id;
    if not found then
      return 'unavailable';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f15-form:' || p_workspace_id::text || ':' || selection.form_id::text, 0)
  );

  if exists (
    select 1 from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id
      and p.form_id = selection.form_id
      and p.trigger_kind = 'weekly_checkin'
  ) then
    return 'configuration_error';
  end if;

  select v.status into latest_form_status
  from public.form_versions v
  where v.workspace_id = p_workspace_id and v.form_id = selection.form_id
  order by v.version_number desc
  limit 1;
  if latest_form_status='retired' then
    return 'stale_selection';
  end if;

  if approved_subscription is null then
    return 'waiting_for_approval';
  end if;

  -- Enforce one authoritative initial onboarding intake per client/form AND per subscription.
  if exists (
    select 1 from app_private.form_assignment_consumptions c
    where c.workspace_id = p_workspace_id
      and (
        (c.client_id = p_client_id and c.form_id = selection.form_id)
        or c.subscription_id = approved_subscription
      )
  ) then
    return 'already_assigned';
  end if;

  if not app_private.f15_current_terms_policy(selection.terms_policy_version)
    or not exists (
      select 1 from public.form_versions v
      where v.workspace_id = p_workspace_id
        and v.form_id = selection.form_id
        and v.version_number = selection.version_number
        and v.status = 'published'
        and v.terms_policy_version = selection.terms_policy_version
    ) then
    select v.version_number, v.terms_policy_version into current_version, current_terms
    from public.form_versions v
    join app_private.terms_policy_versions tp
      on tp.version = v.terms_policy_version and tp.policy_kind = 'terms'
    where v.workspace_id = p_workspace_id
      and v.form_id = selection.form_id
      and v.status = 'published'
      and app_private.f15_current_terms_policy(v.terms_policy_version)
    order by tp.created_at desc, tp.version desc, v.version_number desc
    limit 1;
    if not found then
      return 'stale_selection';
    end if;

    update app_private.form_assignment_selections
    set version_number = current_version,
        terms_policy_version = current_terms,
        selected_at = clock_timestamp()
    where workspace_id = p_workspace_id and client_id = p_client_id;

    select s.* into selection
    from app_private.form_assignment_selections s
    where s.workspace_id = p_workspace_id and s.client_id = p_client_id;
  end if;

  insert into app_private.form_assignment_policies (
    workspace_id, form_id, version_number, audience_kind, specific_client_ids,
    trigger_kind, timing, stop_conditions, configured_by
  ) values (
    p_workspace_id, selection.form_id, selection.version_number, 'specific_clients',
    array[p_client_id], 'onboarding', '{"client_deadline_days":3}'::jsonb,
    '{"frozen":true,"inactive":true}'::jsonb, selection.selected_by
  )
  on conflict (workspace_id, form_id) do nothing;

  select p.id into assignment_policy_id
  from app_private.form_assignment_policies p
  where p.workspace_id = p_workspace_id and p.form_id = selection.form_id;
  if assignment_policy_id is null then
    return 'unavailable';
  end if;

  insert into app_private.form_assignment_occurrences (
    workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids,
    version_number, trigger_kind, created_by
  ) values (
    p_workspace_id, assignment_policy_id, 'initial:' || p_client_id::text, snapshot_at,
    array[p_client_id], selection.version_number, 'onboarding', selection.selected_by
  )
  on conflict (workspace_id, policy_id, occurrence_key) do nothing;

  insert into public.form_assignments (
    workspace_id, client_id, form_id, version_number, terms_policy_version,
    policy_kind, version_snapshot, occurrence_key, audience_snapshot_at,
    client_deadline_at, policy_id, configured_by
  )
  select
    p_workspace_id, p_client_id, v.form_id, v.version_number, v.terms_policy_version,
    v.policy_kind, v.definition, 'initial:' || p_client_id::text, snapshot_at,
    (((snapshot_at at time zone 'Africa/Cairo')::date+4)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond',
    assignment_policy_id, selection.selected_by
  from public.form_versions v
  where v.workspace_id = p_workspace_id
    and v.form_id = selection.form_id
    and v.version_number = selection.version_number
    and v.status = 'published'
  on conflict (workspace_id, client_id, form_id, occurrence_key) do nothing
  returning id into assignment;

  if assignment is null then
    select a.id into assignment
    from public.form_assignments a
    where a.workspace_id = p_workspace_id
      and a.client_id = p_client_id
      and a.form_id = selection.form_id
      and a.occurrence_key = 'initial:' || p_client_id::text;
  end if;
  if assignment is null then
    return 'unavailable';
  end if;

  insert into app_private.form_assignment_consumptions (
    workspace_id, client_id, form_id, subscription_id, assignment_id
  ) values (
    p_workspace_id, p_client_id, selection.form_id, approved_subscription, assignment
  )
  on conflict do nothing;

  if found then
    insert into public.audit_events (
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      selection.selected_by,
      'form.assignment_created',
      'form_assignments',
      assignment,
      p_workspace_id,
      jsonb_build_object(
        'client_id', p_client_id,
        'form_id', selection.form_id,
        'version_number', selection.version_number,
        'subscription_id', approved_subscription,
        'automatic', is_auto
      )
    );
    return 'assigned';
  end if;

  return 'already_assigned';
end;
$$;

alter function app_private.reconcile_f15_form_assignment(uuid, uuid) owner to postgres;
revoke all on function app_private.reconcile_f15_form_assignment(uuid, uuid) from public, anon, authenticated, service_role;

-- Update scheduler single-policy delivery so joining/onboarding policies never create a second
-- onboarding intake when an authoritative initial onboarding assignment already exists for that client
-- (regardless of form_id).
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
        -- Prevent duplicate onboarding assignments for the same client across forms
        -- when an authoritative initial onboarding assignment already exists.
        and not exists (
          select 1 from app_private.form_assignment_consumptions fc
          where fc.workspace_id = p_policy.workspace_id
            and fc.client_id = c.id
        )
        and not exists (
          select 1 from public.form_assignments existing_fa
          where existing_fa.workspace_id = p_policy.workspace_id
            and existing_fa.client_id = c.id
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

-- Update client intake redirect destination so:
--   1. Weekly check-ins never act as an onboarding gate.
--   2. An unsubmitted authoritative initial intake (form_assignment_consumptions) ALWAYS wins
--      even if additional non-checkin custom forms are pending.
--   3. Otherwise, a single unsubmitted initial:<client_id> or single non-checkin assignment wins.
create or replace function public.read_client_intake_destination() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target_workspace_id uuid;
  target_client_id uuid;
  assignment_id uuid;
  assignment_count integer;
begin
  if auth.uid() is null then return null; end if;

  select c.workspace_id, c.id into target_workspace_id, target_client_id
  from public.clients c
  where c.auth_user_id = auth.uid() and c.approval_state = 'approved'
    and c.deletion_state = 'active';
  if not found then return null; end if;

  -- Priority 1: authoritative initial onboarding intake from form_assignment_consumptions.
  select a.id into assignment_id
  from app_private.form_assignment_consumptions fc
  join public.form_assignments a
    on a.workspace_id = fc.workspace_id and a.id = fc.assignment_id
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where fc.workspace_id = target_workspace_id
    and fc.client_id = target_client_id
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    )
  order by a.created_at asc, a.id asc
  limit 1;

  if assignment_id is not null then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;

  -- Priority 2: single unsubmitted initial:<client_id> non-weekly assignment.
  select count(*)::integer, (array_agg(a.id order by a.id))[1]
    into assignment_count, assignment_id
  from public.form_assignments a
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where a.workspace_id = target_workspace_id
    and a.client_id = target_client_id
    and a.occurrence_key = 'initial:' || target_client_id::text
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    );
  if assignment_count = 1 then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;

  -- Priority 3: single unsubmitted non-weekly assignment (legacy compatibility).
  select count(*)::integer, (array_agg(a.id order by a.id))[1]
    into assignment_count, assignment_id
  from public.form_assignments a
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where a.workspace_id = target_workspace_id and a.client_id = target_client_id
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    );

  if assignment_count = 1 then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;
  return jsonb_build_object('status', 'ok', 'assignment_id', null);
end $$;

alter function public.read_client_intake_destination() owner to postgres;
revoke all on function public.read_client_intake_destination() from public, anon, service_role;
grant execute on function public.read_client_intake_destination() to authenticated;

-- Update client plan preparation SLA clock so it starts at the authoritative initial intake
-- submission (never a weekly check-in submitted before onboarding).
create or replace function public.client_plan_preparation_status()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  client_row public.clients%rowtype;
  submitted timestamptz;
  due_at timestamptz;
  delivered text[];
  start_day date;
  day_five date;
  today_cairo date;
  idx integer;
  d date;
  days jsonb := '[]'::jsonb;
  result_status text;
begin
  if auth.uid() is null then raise exception 'not_permitted' using errcode='42501'; end if;
  select c.* into client_row from public.clients c
    join app_private.f22_portal_client() portal
      on portal.client_id=c.id and portal.workspace_id=c.workspace_id
   where c.auth_user_id=auth.uid() and c.approval_state='approved' and c.deactivated_at is null;
  if not found then raise exception 'not_permitted' using errcode='42501'; end if;

  -- Priority 1: authoritative initial intake submission linked via form_assignment_consumptions.
  select s.submitted_at, sla.deadline_at into submitted, due_at
    from app_private.form_assignment_consumptions fc
    join public.form_assignments a on a.workspace_id=fc.workspace_id and a.id=fc.assignment_id
    left join app_private.form_assignment_policies p on p.workspace_id=a.workspace_id and p.id=a.policy_id
    join app_private.form_submissions s on s.workspace_id=a.workspace_id and s.assignment_id=a.id
    join app_private.form_submission_slas sla on sla.workspace_id=s.workspace_id and sla.assignment_id=s.assignment_id
   where fc.workspace_id=client_row.workspace_id and fc.client_id=client_row.id
     and p.trigger_kind is distinct from 'weekly_checkin'
   order by s.submitted_at asc limit 1;

  -- Fallback: earliest non-weekly_checkin submitted terms assignment.
  if submitted is null then
    select s.submitted_at, sla.deadline_at into submitted, due_at
      from public.form_assignments a
      left join app_private.form_assignment_policies p on p.workspace_id=a.workspace_id and p.id=a.policy_id
      join app_private.form_submissions s on s.workspace_id=a.workspace_id and s.assignment_id=a.id
      join app_private.form_submission_slas sla on sla.workspace_id=s.workspace_id and sla.assignment_id=s.assignment_id
     where a.workspace_id=client_row.workspace_id and a.client_id=client_row.id
       and a.policy_kind='terms'
       and p.trigger_kind is distinct from 'weekly_checkin'
     order by s.submitted_at asc limit 1;
  end if;

  select coalesce(array_agg(distinct x.plan_kind order by x.plan_kind), array[]::text[]) into delivered
    from public.plan_deliveries x where x.workspace_id=client_row.workspace_id and x.client_id=client_row.id;
  if submitted is null then
    return jsonb_build_object('status',case when cardinality(delivered)=2 then 'ready' else 'preparing' end,'firstSubmittedAt',null,'deadlineAt',null,
      'workingDayIndex',null,'workingDays','[]'::jsonb,'deliveredKinds',to_jsonb(delivered));
  end if;
  today_cairo := (clock_timestamp() at time zone 'Africa/Cairo')::date;
  start_day := (submitted at time zone 'Africa/Cairo')::date;
  if extract(isodow from start_day)=5 or (submitted at time zone 'Africa/Cairo')::time >= time '18:00' then
    start_day := start_day + 1;
    if extract(isodow from start_day)=5 then start_day:=start_day+1; end if;
  end if;
  d:=start_day; idx:=0;
  while idx<5 loop
    if extract(isodow from d)<>5 then idx:=idx+1; end if;
    if idx<5 then d:=d+1; end if;
  end loop;
  day_five:=d;
  select coalesce(jsonb_agg(jsonb_build_object('date',g::date,'isFriday',extract(isodow from g)=5)
      order by g), '[]'::jsonb) into days
    from generate_series(start_day,day_five,interval '1 day') g;
  if cardinality(delivered)=2 then result_status:='ready';
  elsif clock_timestamp()>due_at then result_status:='overdue';
  elsif cardinality(delivered)=1 then result_status:='partially_ready';
  else result_status:='preparing'; end if;
  idx:=null;
  if today_cairo>=start_day and today_cairo<=day_five and extract(isodow from today_cairo)<>5 then
    select count(*)::integer into idx from generate_series(start_day,today_cairo,interval '1 day') g
      where extract(isodow from g)<>5;
  end if;
  return jsonb_build_object('status',result_status,'firstSubmittedAt',submitted,'deadlineAt',due_at,
    'workingDayIndex',idx,'workingDays',days,'deliveredKinds',to_jsonb(delivered));
end $$;

alter function public.client_plan_preparation_status() owner to postgres;
revoke all on function public.client_plan_preparation_status() from public, anon, service_role;
grant execute on function public.client_plan_preparation_status() to authenticated;
