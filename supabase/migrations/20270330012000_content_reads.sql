-- W02-G-content. Reads only: no table, no stored row and no rule about who may see what changes.
--
-- 1. Replies. A form used to answer with up to twelve replies of every client, 2,500 at most, and stopped there without
--    a word; "new" was counted from at most 120. Now: exact counts, a page of clients at a time, one client's own story
--    when that client is opened, and the names that belong to what is sent.
-- 2. The studio opens without the list of all clients. It follows by itself.
--    Its cost grew with the square of the gym's size; now it is read in one go, and each
--    subscription is worked out once instead of three times.
-- 3. The food desk names the foods of the gym that is open and those of the person's other gyms, and starts from the few
--    foods people typed instead of asking about each of the catalogue's.

drop function public.read_form_replies(uuid, uuid);
create function public.read_form_replies(p_workspace_id uuid, p_form_id uuid default null, p_client_id uuid default null, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  from_client integer := greatest(coalesce(p_offset, 0), 0);
  picked jsonb;
  versions jsonb;
  people jsonb;
  fresh jsonb;
  tally jsonb;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    return '{"status":"not_found"}'::jsonb;
  end if;
  with sent as materialized (
    select a.id, a.form_id, a.client_id, a.version_number, a.created_at, a.client_deadline_at, s.submitted_at,
      case when s.submitted_at is null then case when a.client_deadline_at <= clock_timestamp() then 'missed' else 'waiting' end
        when r.assignment_id is not null or s.submitted_at < clock_timestamp() - interval '30 days' then 'seen' else 'new' end as state
    from public.form_assignments a
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id and c.approval_state = 'approved'
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.form_reply_reads r on r.workspace_id = a.workspace_id and r.assignment_id = a.id and r.user_id = actor
    where a.workspace_id = p_workspace_id and (p_form_id is null or a.form_id = p_form_id)
      and (p_form_id is null or p_client_id is null or a.client_id = p_client_id)
      and not exists (select 1 from app_private.superseded_form_assignments u where u.workspace_id = a.workspace_id and u.assignment_id = a.id)
  ), newest as (
    select n.*, row_number() over (order by n.submitted_at desc, n.id) as nth,
      row_number() over (partition by n.form_id order by n.submitted_at desc, n.id) as in_form
    from sent n where p_form_id is null and n.state = 'new'
  ), standing as (
    -- One line for each client of this form. A reply nobody read yet comes first, also when the next form is already out.
    select o.client_id, max(o.submitted_at) as answered_at,
      case when bool_or(o.state = 'new') then 'new' else (pg_catalog.array_agg(o.state order by o.created_at desc, o.id desc))[1] end as state
    from sent o where p_form_id is not null group by o.client_id
  ), ranked as (
    select t.*, row_number() over (order by pg_catalog.array_position(array['new', 'missed', 'waiting', 'seen'], t.state),
      t.answered_at desc nulls last, t.client_id) as nth from standing t
  ), told as (
    select o.*, row_number() over (partition by o.client_id order by o.created_at desc, o.id desc) as nth,
      row_number() over (partition by o.client_id, o.submitted_at is not null order by o.created_at desc, o.id desc) as of_kind
    from sent o join ranked k on k.client_id = o.client_id
    where p_client_id is not null or (k.nth > from_client and k.nth <= from_client + 100)
  ), chosen as (
    -- The last one and the last two answered in full. Older unread ones are named without their answers: reading a client
    -- reads them all, and the count goes down by all of them.
    select t.id, t.form_id, t.client_id, t.version_number, t.created_at, t.client_deadline_at, t.submitted_at, t.state,
        not (t.nth <= case when p_client_id is null then 1 else 12 end or t.submitted_at is not null and t.of_kind <= 2) as brief
      from told t where t.nth <= case when p_client_id is null then 1 else 12 end
        or t.submitted_at is not null and t.of_kind <= 2 or t.state = 'new'
    union
    select n.id, n.form_id, n.client_id, n.version_number, n.created_at, n.client_deadline_at, n.submitted_at, n.state, false
      from newest n where n.nth <= 40 or n.in_form <= 4
    union
    select b.id, b.form_id, b.client_id, b.version_number, b.created_at, b.client_deadline_at, b.submitted_at, b.state, false
      from newest n cross join lateral (select x.* from sent x where x.form_id = n.form_id and x.client_id = n.client_id
        and x.submitted_at is not null and x.created_at < n.created_at order by x.created_at desc limit 1) b where n.nth <= 40
  ), answered as (
    select l.id, v.revision, v.answer_values from chosen l
    join lateral (select x.revision, x.answer_values from public.form_answer_revisions x
      where x.workspace_id = p_workspace_id and x.assignment_id = l.id order by x.revision desc limit 1) v on true
    where l.submitted_at is not null and not l.brief
  ), seen as (
    -- Reading an answer leaves the same trace here as everywhere else.
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    select actor, 'form.answer_viewed', 'form_answer_current', y.id, p_workspace_id,
      pg_catalog.jsonb_build_object('view', 'current', 'revision', y.revision) from answered y
  )
  select
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'id', l.id, 'formId', l.form_id, 'clientId', l.client_id, 'version', l.version_number, 'state', l.state, 'brief', case when l.brief then true end,
        'sentOn', (l.created_at at time zone 'Africa/Cairo')::date,
        'dueOn', (coalesce(l.client_deadline_at, l.created_at + interval '3 days') at time zone 'Africa/Cairo')::date,
        'answeredOn', (l.submitted_at at time zone 'Africa/Cairo')::date,
        'age', case when l.submitted_at is not null and exists (select 1 from public.form_versions v
          where v.workspace_id = p_workspace_id and v.form_id = l.form_id and v.version_number = l.version_number
            and v.definition @> '{"questions":[{"type":"computedAge","dateOfBirthField":"dateOfBirth"}]}'::jsonb)
          and w.date_of_birth <= (l.submitted_at at time zone 'Africa/Cairo')::date
          then extract(year from pg_catalog.age((l.submitted_at at time zone 'Africa/Cairo')::date::timestamp, w.date_of_birth::timestamp))::integer end)) || pg_catalog.jsonb_build_object('answers', coalesce(y.answer_values, '{}'::jsonb))
      order by l.created_at, l.id), '[]'::jsonb) from chosen l join public.clients w on w.workspace_id = p_workspace_id and w.id = l.client_id left join answered y on y.id = l.id),
    (select coalesce(pg_catalog.jsonb_object_agg(w.id, coalesce(nullif(pg_catalog.btrim(w.name), ''), w.username_normalized, w.client_code)), '{}'::jsonb)
      from public.clients w where w.workspace_id = p_workspace_id and w.id in (select l.client_id from chosen l)),
    (select coalesce(pg_catalog.jsonb_object_agg(f.form_id, f.n), '{}'::jsonb)
      from (select o.form_id, count(*) as n from sent o where o.state = 'new' and p_client_id is null group by o.form_id) f),
    (select pg_catalog.jsonb_build_object('total', count(*), 'new', count(*) filter (where t.state = 'new'),
      'missed', count(*) filter (where t.state = 'missed'), 'waiting', count(*) filter (where t.state = 'waiting'),
      'seen', count(*) filter (where t.state = 'seen')) from standing t)
    into picked, people, fresh, tally;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('formId', v.form_id, 'version', v.version_number,
      'sections', v.definition -> 'sections', 'questions', v.definition -> 'questions')), '[]'::jsonb) into versions
  from (select distinct (x ->> 'formId')::uuid as form_id, (x ->> 'version')::integer as version_number
    from pg_catalog.jsonb_array_elements(picked) x) used
  join public.form_versions v on v.workspace_id = p_workspace_id and v.form_id = used.form_id and v.version_number = used.version_number;

  return pg_catalog.jsonb_build_object('status', 'ok', 'replies', picked, 'versions', versions, 'people', people, 'fresh', fresh)
    || case when p_form_id is not null and p_client_id is null then pg_catalog.jsonb_build_object('tally', tally, 'next', case
      when (tally ->> 'total')::integer > from_client + 100 then from_client + 100 end) else '{}'::jsonb end;
end $$;

-- The studio itself, with or without its clients. `clients` is null when they were not asked for.
drop function public.read_forms_studio(uuid);
create function public.read_forms_studio(p_workspace_id uuid, p_clients boolean default true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  today date := (clock_timestamp() at time zone 'Africa/Cairo')::date;
  default_state jsonb;
  first_form uuid;
  forms jsonb;
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form')
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return '{"status":"not_found"}'::jsonb;
  end if;
  -- The same call the studio before this one made: a workspace that never had a first form gets one.
  default_state := app_private.resolve_default_onboarding_configuration(p_workspace_id, auth.uid());
  if default_state ->> 'status' = 'ok' then first_form := (default_state ->> 'formId')::uuid; end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', f.id, 'revision', latest.version_number, 'status', latest.status,
      'editedOn', (coalesce(latest.edited_at, latest.created_at) at time zone 'Africa/Cairo')::date,
      'liveVersion', live.version_number, 'publishedOn', (live.published_at at time zone 'Africa/Cairo')::date,
      'rule', case when p.id is not null and (p.active or p.paused_at is not null) then pg_catalog.jsonb_build_object(
        'version', p.version_number, 'audience', p.audience_kind, 'clientIds', pg_catalog.to_jsonb(p.specific_client_ids),
        'trigger', p.trigger_kind, 'timing', p.timing, 'paused', p.paused_at is not null,
        'since', (p.configured_at at time zone 'Africa/Cairo')::date, 'follows', p.follows_published) end,
      'before', case when p.id is not null and not p.active and p.paused_at is null then p.trigger_kind end,
      'removable', case when app_private.form_draft_removable(f.workspace_id, f.id) then true end,
      'draftRule', case when d.id is not null then pg_catalog.jsonb_build_object(
        'audience', d.audience_kind, 'clientIds', pg_catalog.to_jsonb(d.specific_client_ids), 'trigger', d.trigger_kind, 'timing', d.timing) end
    )) || pg_catalog.jsonb_build_object('draft', latest.definition,
      -- Said once when both are the same, which is most of the time.
      'live', case when live.definition is not distinct from latest.definition then null else live.definition end)
    order by f.created_at desc, f.id), '[]'::jsonb) into forms
  from public.forms f
  join lateral (select v.* from public.form_versions v where v.workspace_id = f.workspace_id and v.form_id = f.id
    order by v.version_number desc limit 1) latest on true
  left join lateral (select v.version_number, v.definition, v.published_at from public.form_versions v
    where v.workspace_id = f.workspace_id and v.form_id = f.id and v.status = 'published'
      and app_private.f15_current_terms_policy(v.terms_policy_version)
    order by v.version_number desc limit 1) live on true
  left join app_private.form_assignment_policies p on p.workspace_id = f.workspace_id and p.form_id = f.id
  left join app_private.form_draft_sending_rules d on d.workspace_id = f.workspace_id and d.form_id = f.id
  where f.workspace_id = p_workspace_id;

  return pg_catalog.jsonb_build_object(
    'status', 'ok', 'today', today, 'firstFormId', first_form, 'forms', forms,
    'clients', case when p_clients then app_private.form_studio_clients(p_workspace_id, today) end,
    'checkins', app_private.workspace_feature_enabled(p_workspace_id, 'check_ins'),
    'checkinHeldBy', (select p.form_id from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' and p.active),
    'automaticWeekly', exists (select 1 from cron.job j where j.jobname = 'lifter-f23-weekly-checkins' and j.active),
    'automatic', exists (select 1 from cron.job j where j.jobname = 'lifter-f15-intake-delivery' and j.active));
end $function$;

-- The same answer as before for every client, in one reading of approvals and renewals.
create or replace function app_private.form_studio_clients(p_workspace_id uuid, p_today date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
  -- Read once for the whole gym. Asked for each client, these two went through a table without an index every time.
  with approved as materialized (
    select a.client_id, min((a.approved_at at time zone 'Africa/Cairo')::date) as day
    from app_private.registration_approval_events a where a.workspace_id = p_workspace_id group by a.client_id
  ), renewing as materialized (
    select r.client_id, min(coalesce(d.service_start_date, r.service_start_date)) as day
    from public.subscription_renewals r
    left join lateral (select x.service_start_date from public.subscription_renewal_date_revisions x
      where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id
      order by x.revision desc limit 1) d on true
    where r.workspace_id = p_workspace_id and coalesce(d.service_start_date, r.service_start_date) > p_today group by r.client_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', c.id,
      'name', coalesce(nullif(pg_catalog.btrim(c.name), ''), c.username_normalized, c.client_code),
      'status', case when c.deactivated_at is not null or c.deletion_state <> 'active' then 'ended'
        when plan.states @> array['active'] then 'active' when plan.states @> array['frozen'] then 'frozen'
        when plan.states && array['future', 'awaiting_activation'] then 'soon' else 'ended' end,
      'approvedOn', approved.day,
      'activeSince', since.day,
      -- The weekly count stops during a freeze, so it is told as the day it would have started without one.
      'countsFrom', case when since.day is not null then since.day + (
        select count(distinct d.day)::integer from public.subscription_freezes f
        join public.subscriptions s on s.workspace_id = f.workspace_id and s.id = f.subscription_id
        cross join lateral pg_catalog.generate_series(greatest(f.applied_on, since.day + 1),
          least(f.applied_on + app_private.f13_freeze_contribution(f.workspace_id, f.subscription_id, f.id) - 1, p_today), interval '1 day') d(day)
        where f.workspace_id = c.workspace_id and s.client_id = c.id) end,
      'endsOn', plan.ends_on,
      'renewsOn', renewing.day
    )) order by c.name, c.id), '[]'::jsonb)
  from public.clients c
  left join approved on approved.client_id = c.id
  left join renewing on renewing.client_id = c.id
  cross join lateral (select app_private.f23_client_checkin_anchor(c.workspace_id, c.id) as day) since
  cross join lateral (
    select coalesce(pg_catalog.array_agg(e.entitlement ->> 'status'), '{}'::text[]) as states,
      max((e.entitlement ->> 'coverage_end_exclusive')::date - 1) filter (where e.entitlement ->> 'status' in ('active', 'frozen')) as ends_on
    from (select app_private.f13_project_entitlement(s.workspace_id, s.id, p_today) as entitlement
      -- `offset 0` keeps the planner from asking for the same subscription once for every word read from the answer.
      from public.subscriptions s where s.workspace_id = c.workspace_id and s.client_id = c.id offset 0) e
  ) plan
  where c.workspace_id = p_workspace_id and c.approval_state = 'approved'
$function$;

-- The clients the sending rules are counted on, by themselves.
create function public.read_forms_studio_clients(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'clients',
    app_private.form_studio_clients(p_workspace_id, (clock_timestamp() at time zone 'Africa/Cairo')::date));
end $$;

-- The food desk of one gym. Without a gym: every gym of this person, as before.
drop function public.food_library_desk();
create function public.food_library_desk(p_workspace_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  owner boolean := app_private.is_platform_owner();
  me uuid := (select auth.uid());
  gyms uuid[];
begin
  if not app_private.catalog_can_read_global()
    or (p_workspace_id is not null and not owner and not app_private.has_workspace_access(p_workspace_id, 'coaching_work')) then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  select coalesce(pg_catalog.array_agg(m.workspace_id), '{}') into gyms from public.workspace_memberships m
    where m.user_id = me and m.revoked_at is null and app_private.has_workspace_access(m.workspace_id, 'coaching_work');
  return (
    with typed as materialized (
      -- Foods with no catalogue row: typed in by somebody. The same people see them as before.
      select f.id, f.created_by, f.created_at, f.origin_workspace_id,
        -- Here: from the open gym, or without one from any gym this person still works in.
        owner or f.origin_workspace_id is null or case when p_workspace_id is null
          then f.origin_workspace_id = any(gyms) else f.origin_workspace_id = p_workspace_id end as here
      from public.foods f left join public.food_catalogue_details d on d.food_id = f.id
      where d.food_id is null and f.lifecycle_state = 'active'
        and (owner or f.created_by = me or f.origin_workspace_id = any(gyms))
    )
    select pg_catalog.jsonb_build_object(
      -- The owner also learns who and where from. Without an open gym everybody is told which of their gyms it is from.
      'team', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'food', app_private.food_library_entry(t.id), 'at', t.created_at, 'mine', t.created_by = me,
          'by', case when owner then (select p.display_name from public.staff_profiles p where p.user_id = t.created_by) end,
          'workspace', case when owner or p_workspace_id is null then (select w.name from public.workspaces w where w.id = t.origin_workspace_id) end
        ) order by t.created_at desc) from typed t where t.here), '[]'::jsonb),
      'hidden', case when owner then coalesce((
        select pg_catalog.jsonb_agg(app_private.food_library_entry(d.food_id) order by d.slug)
        from public.food_catalogue_details d join public.foods f on f.id = d.food_id
        where d.trust = 'hidden' and f.lifecycle_state = 'active'), '[]'::jsonb) else '[]'::jsonb end,
      -- A coach's own foods stay editable by them after the owner checked them (FR-009).
      'mine', case when owner then '[]'::jsonb else coalesce((
        select pg_catalog.jsonb_agg(f.id) from public.foods f left join public.food_catalogue_details d on d.food_id = f.id
        where f.created_by = me and f.lifecycle_state = 'active' and d.trust is distinct from 'hidden'
          and (d.food_id is not null or f.origin_workspace_id is null or case when p_workspace_id is null
            then f.origin_workspace_id = any(gyms) else f.origin_workspace_id = p_workspace_id end)), '[]'::jsonb) end,
      -- What this gym put into the library, also after it was checked and everybody got it.
      'ours', case when owner or p_workspace_id is null then '[]'::jsonb else coalesce((
        select pg_catalog.jsonb_agg(f.id) from public.foods f left join public.food_catalogue_details d on d.food_id = f.id
        where f.origin_workspace_id = p_workspace_id and f.lifecycle_state = 'active' and d.trust is distinct from 'hidden'), '[]'::jsonb) end,
      -- Unchecked foods of this person's other gyms. The page of this gym leaves them out.
      'elsewhere', coalesce((select pg_catalog.jsonb_agg(t.id) from typed t where not t.here), '[]'::jsonb)));
end $$;

do $$ declare f text; begin
  foreach f in array array['public.read_form_replies(uuid,uuid,uuid,integer)', 'public.read_forms_studio(uuid,boolean)',
    'public.read_forms_studio_clients(uuid)', 'public.food_library_desk(uuid)'] loop
    execute pg_catalog.format('revoke all on function %s from public, anon, service_role', f);
    execute pg_catalog.format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
