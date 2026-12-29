-- Puts the reads back exactly as they were before 20270330008000. No stored data is touched.
begin;
drop function public.read_form_replies(uuid, uuid, uuid, integer);
drop function public.read_forms_studio(uuid, boolean);
drop function public.read_forms_studio_clients(uuid);
drop function public.food_library_desk(uuid);
CREATE OR REPLACE FUNCTION public.read_form_replies(p_workspace_id uuid, p_form_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  picked jsonb;
  versions jsonb;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    return '{"status":"not_found"}'::jsonb;
  end if;
  with sent as (
    select a.id, a.form_id, a.client_id, c.date_of_birth, a.version_number, a.created_at, a.client_deadline_at, s.submitted_at,
      case when s.submitted_at is null then case when a.client_deadline_at <= clock_timestamp() then 'missed' else 'waiting' end
        when r.assignment_id is not null or s.submitted_at < clock_timestamp() - interval '30 days' then 'seen' else 'new' end as state,
      row_number() over (partition by a.form_id, a.client_id order by a.created_at desc, a.id desc) as nth
    from public.form_assignments a
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id and c.approval_state = 'approved'
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.form_reply_reads r on r.workspace_id = a.workspace_id and r.assignment_id = a.id and r.user_id = actor
    where a.workspace_id = p_workspace_id and (p_form_id is null or a.form_id = p_form_id)
      and not exists (select 1 from app_private.superseded_form_assignments u where u.workspace_id = a.workspace_id and u.assignment_id = a.id)
  ), fresh as (
    select * from sent where state = 'new' order by submitted_at desc, id limit 120
  ), chosen as (
    select * from sent where p_form_id is not null and nth <= 12
    union
    select * from fresh where p_form_id is null
    union
    select before.* from fresh n cross join lateral (
      select * from sent b where b.form_id = n.form_id and b.client_id = n.client_id and b.submitted_at is not null and b.created_at < n.created_at
      order by b.created_at desc limit 1) before where p_form_id is null
  ), listed as (
    select * from chosen order by created_at desc, id limit 2500
  ), answered as (
    select l.id, v.revision, v.answer_values from listed l
    join lateral (select x.revision, x.answer_values from public.form_answer_revisions x
      where x.workspace_id = p_workspace_id and x.assignment_id = l.id order by x.revision desc limit 1) v on true
    where l.submitted_at is not null
  ), seen as (
    -- Reading an answer leaves the same trace here as everywhere else.
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    select actor, 'form.answer_viewed', 'form_answer_current', y.id, p_workspace_id,
      pg_catalog.jsonb_build_object('view', 'current', 'revision', y.revision) from answered y
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', l.id, 'formId', l.form_id, 'clientId', l.client_id, 'version', l.version_number, 'state', l.state,
      'sentOn', (l.created_at at time zone 'Africa/Cairo')::date,
      'dueOn', (coalesce(l.client_deadline_at, l.created_at + interval '3 days') at time zone 'Africa/Cairo')::date,
      'answeredOn', (l.submitted_at at time zone 'Africa/Cairo')::date,
      'age', case when l.submitted_at is not null and exists (select 1 from public.form_versions v
        where v.workspace_id = p_workspace_id and v.form_id = l.form_id and v.version_number = l.version_number
          and v.definition @> '{"questions":[{"type":"computedAge","dateOfBirthField":"dateOfBirth"}]}'::jsonb)
        and l.date_of_birth <= (l.submitted_at at time zone 'Africa/Cairo')::date
        then extract(year from pg_catalog.age((l.submitted_at at time zone 'Africa/Cairo')::date::timestamp, l.date_of_birth::timestamp))::integer end)) || pg_catalog.jsonb_build_object('answers', coalesce(y.answer_values, '{}'::jsonb))
    order by l.created_at, l.id), '[]'::jsonb) into picked
  from listed l left join answered y on y.id = l.id;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('formId', v.form_id, 'version', v.version_number,
      'sections', v.definition -> 'sections', 'questions', v.definition -> 'questions')), '[]'::jsonb) into versions
  from (select distinct (x ->> 'formId')::uuid as form_id, (x ->> 'version')::integer as version_number
    from pg_catalog.jsonb_array_elements(picked) x) used
  join public.form_versions v on v.workspace_id = p_workspace_id and v.form_id = used.form_id and v.version_number = used.version_number;

  return pg_catalog.jsonb_build_object('status', 'ok', 'replies', picked, 'versions', versions);
end $function$;

CREATE OR REPLACE FUNCTION public.read_forms_studio(p_workspace_id uuid)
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
    'clients', app_private.form_studio_clients(p_workspace_id, today),
    'checkins', app_private.workspace_feature_enabled(p_workspace_id, 'check_ins'),
    'checkinHeldBy', (select p.form_id from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' and p.active),
    'automaticWeekly', exists (select 1 from cron.job j where j.jobname = 'lifter-f23-weekly-checkins' and j.active),
    'automatic', exists (select 1 from cron.job j where j.jobname = 'lifter-f15-intake-delivery' and j.active));
end $function$;

CREATE OR REPLACE FUNCTION public.food_library_desk()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare owner boolean := app_private.is_platform_owner();
begin
  if not app_private.catalog_can_read_global() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  return jsonb_build_object(
    -- Foods with no catalogue row: typed in by somebody. The owner also learns who and where from.
    'team', coalesce((
      select pg_catalog.jsonb_agg(jsonb_build_object(
        'food', app_private.food_library_entry(f.id), 'at', f.created_at,
        'mine', f.created_by = (select auth.uid()),
        'by', case when owner then (select p.display_name from public.staff_profiles p where p.user_id = f.created_by) end,
        'workspace', case when owner then (select w.name from public.workspaces w where w.id = f.origin_workspace_id) end
      ) order by f.created_at desc)
      from public.foods f
      where app_private.food_library_may_see(f.id)
        and not exists (select 1 from public.food_catalogue_details d where d.food_id = f.id)), '[]'::jsonb),
    'hidden', case when owner then coalesce((
      select pg_catalog.jsonb_agg(app_private.food_library_entry(d.food_id) order by d.slug)
      from public.food_catalogue_details d join public.foods f on f.id = d.food_id
      where d.trust = 'hidden' and f.lifecycle_state = 'active'), '[]'::jsonb) else '[]'::jsonb end,
    -- A coach's own foods stay editable by them after the owner checked them (FR-009).
    'mine', case when owner then '[]'::jsonb else coalesce((
      select pg_catalog.jsonb_agg(f.id) from public.foods f
      where f.created_by = (select auth.uid()) and app_private.food_library_may_see(f.id)), '[]'::jsonb) end
  );
end;
$function$;
revoke all on function public.read_form_replies(uuid,uuid) from public, anon, service_role;
grant execute on function public.read_form_replies(uuid,uuid) to authenticated;
revoke all on function public.read_forms_studio(uuid) from public, anon, service_role;
grant execute on function public.read_forms_studio(uuid) to authenticated;
revoke all on function public.food_library_desk() from public, anon, service_role;
grant execute on function public.food_library_desk() to authenticated;
CREATE OR REPLACE FUNCTION app_private.form_studio_clients(p_workspace_id uuid, p_today date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', c.id,
      'name', coalesce(nullif(pg_catalog.btrim(c.name), ''), c.username_normalized, c.client_code),
      'status', case when c.deactivated_at is not null or c.deletion_state <> 'active' then 'ended'
        when plan.states @> array['active'] then 'active' when plan.states @> array['frozen'] then 'frozen'
        when plan.states && array['future', 'awaiting_activation'] then 'soon' else 'ended' end,
      'approvedOn', (select min((a.approved_at at time zone 'Africa/Cairo')::date) from app_private.registration_approval_events a
        where a.workspace_id = c.workspace_id and a.client_id = c.id),
      'activeSince', since.day,
      -- The weekly count stops during a freeze, so it is told as the day it would have started without one.
      'countsFrom', case when since.day is not null then since.day + (
        select count(distinct d.day)::integer from public.subscription_freezes f
        join public.subscriptions s on s.workspace_id = f.workspace_id and s.id = f.subscription_id
        cross join lateral pg_catalog.generate_series(greatest(f.applied_on, since.day + 1),
          least(f.applied_on + app_private.f13_freeze_contribution(f.workspace_id, f.subscription_id, f.id) - 1, p_today), interval '1 day') d(day)
        where f.workspace_id = c.workspace_id and s.client_id = c.id) end,
      'endsOn', plan.ends_on,
      'renewsOn', (
        select min(coalesce(d.service_start_date, r.service_start_date)) from public.subscription_renewals r
        left join lateral (select x.service_start_date from public.subscription_renewal_date_revisions x
          where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id
          order by x.revision desc limit 1) d on true
        where r.workspace_id = c.workspace_id and r.client_id = c.id and coalesce(d.service_start_date, r.service_start_date) > p_today)
    )) order by c.name, c.id), '[]'::jsonb)
  from public.clients c
  cross join lateral (select app_private.f23_client_checkin_anchor(c.workspace_id, c.id) as day) since
  cross join lateral (
    select coalesce(pg_catalog.array_agg(e.entitlement ->> 'status'), '{}'::text[]) as states,
      max((e.entitlement ->> 'coverage_end_exclusive')::date - 1) filter (where e.entitlement ->> 'status' in ('active', 'frozen')) as ends_on
    from (select app_private.f13_project_entitlement(s.workspace_id, s.id, p_today) as entitlement
      from public.subscriptions s where s.workspace_id = c.workspace_id and s.client_id = c.id) e
  ) plan
  where c.workspace_id = p_workspace_id and c.approval_state = 'approved'
$function$;
delete from supabase_migrations.schema_migrations where version = '20270330008000';
notify pgrst, 'reload schema';
commit;
