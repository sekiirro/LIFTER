-- Forms Studio, 2 of 3: the ways of sending the studio offers that the server could not do yet: once on a chosen day,
-- right now, paused, and a form brought back from the archive. Every existing way of sending keeps its rules.

-- Once, on a day the coach picks. The daily job sends it, like every other automatic form.
alter table app_private.form_assignment_policies
  add column paused_at timestamptz,
  add constraint form_assignment_policies_paused_is_off check (paused_at is null or not active),
  drop constraint form_assignment_policies_trigger_kind_check,
  add constraint form_assignment_policies_trigger_kind_check
    check (trigger_kind in ('manual','joining','onboarding','renewal','recurring','weekly_checkin','once'));
alter table app_private.form_draft_sending_rules
  drop constraint form_draft_sending_rules_trigger_kind_check,
  add constraint form_draft_sending_rules_trigger_kind_check
    check (trigger_kind in ('manual','joining','onboarding','renewal','recurring','once'));
drop index app_private.f15_active_auto_delivery_policies_idx;
create index f15_active_auto_delivery_policies_idx on app_private.form_assignment_policies (workspace_id, trigger_kind, form_id)
  where active = true and trigger_kind in ('joining','onboarding','renewal','recurring','once');
comment on column app_private.form_assignment_policies.paused_at is
  'Set while a coach holds a sending rule. A paused rule is not active, and keeps its settings.';

-- Whatever turns a rule on again ends its pause.
create function app_private.form_policy_on_ends_pause() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.active and not old.active then new.paused_at := null; end if;
  return new;
end $$;
revoke all on function app_private.form_policy_on_ends_pause() from public, anon, authenticated, service_role;
create trigger form_policy_on_ends_pause before update on app_private.form_assignment_policies
  for each row execute function app_private.form_policy_on_ends_pause();

-- The day of a one-time send, or null when the timing holds none.
create function app_private.form_send_on(p_timing jsonb) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(p_timing ->> 'send_on', '') !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return (p_timing ->> 'send_on')::date;
exception when others then return null;
end $$;
revoke all on function app_private.form_send_on(jsonb) from public, anon, authenticated, service_role;

create function app_private.deliver_form_once(
  p_policy app_private.form_assignment_policies, p_version public.form_versions, p_today date, p_deadline_days integer
) returns integer
language plpgsql set search_path = '' as $$
declare
  send_on date := app_private.form_send_on(p_policy.timing);
  occ_key text := 'once:' || app_private.form_send_on(p_policy.timing)::text;
  client_ids uuid[];
  assigned record;
  inserted integer := 0;
begin
  -- A job that was down on the day itself still sends on one of the next three days. Later than that nobody expects it.
  if send_on is null or p_today < send_on or p_today > send_on + 3 then return 0; end if;
  select coalesce(pg_catalog.array_agg(c.id order by c.id), '{}'::uuid[]) into client_ids
  from public.clients c
  where c.workspace_id = p_policy.workspace_id and c.approval_state = 'approved' and c.deactivated_at is null
    and (p_policy.audience_kind = 'all_active_clients'
      or p_policy.audience_kind = 'specific_clients' and c.id = any(p_policy.specific_client_ids)
      or p_policy.audience_kind = 'new_clients' and exists (
        select 1 from app_private.registration_approval_events a
        where a.workspace_id = c.workspace_id and a.client_id = c.id and a.approved_at >= p_policy.configured_at))
    and exists (
      select 1 from public.subscriptions s
      where s.workspace_id = c.workspace_id and s.client_id = c.id
        and app_private.f13_project_entitlement(s.workspace_id, s.id, p_today) ->> 'status' = 'active');
  insert into app_private.form_assignment_occurrences (
    workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids, version_number, trigger_kind, created_by
  ) values (
    p_policy.workspace_id, p_policy.id, occ_key, transaction_timestamp(), client_ids, p_version.version_number, 'once', p_policy.configured_by
  ) on conflict (workspace_id, policy_id, occurrence_key) do nothing;
  if not found then return 0; end if;
  for assigned in
    insert into public.form_assignments (
      workspace_id, client_id, form_id, version_number, terms_policy_version, policy_kind, version_snapshot,
      occurrence_key, audience_snapshot_at, client_deadline_at, policy_id, configured_by)
    select p_policy.workspace_id, x.id, p_version.form_id, p_version.version_number, p_version.terms_policy_version,
      p_version.policy_kind, p_version.definition, occ_key, transaction_timestamp(),
      (((p_today + p_deadline_days + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond'),
      p_policy.id, p_policy.configured_by
    from pg_catalog.unnest(client_ids) x(id)
    on conflict (workspace_id, client_id, form_id, occurrence_key) do nothing
    returning id, client_id
  loop
    inserted := inserted + 1;
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    values (null, 'form.assignment_occurrence_materialized', 'form_assignments', assigned.id, p_policy.workspace_id,
      pg_catalog.jsonb_build_object('client_id', assigned.client_id, 'form_id', p_version.form_id, 'occurrence_key', occ_key,
        'version_number', p_version.version_number, 'trigger_kind', 'once', 'scheduled', true));
  end loop;
  return inserted;
end $$;
revoke all on function app_private.deliver_form_once(app_private.form_assignment_policies, public.form_versions, date, integer)
  from public, anon, authenticated, service_role;

-- The new way of sending joins the functions that list the known ones. They are changed by text, so nothing else in
-- them can drift, and the migration stops when a function is not the one that was reviewed.
do $$
declare part text[]; body text;
begin
  foreach part slice 1 in array array[
    ['app_private.f15_intake_delivery_run(date,uuid,text)',
     'and p.trigger_kind in (''joining'', ''onboarding'', ''renewal'', ''recurring'')',
     'and p.trigger_kind in (''joining'', ''onboarding'', ''renewal'', ''recurring'', ''once'')'],
    ['app_private.f15_deliver_single_policy(app_private.form_assignment_policies,date,uuid)',
     'or p_policy.trigger_kind not in (''joining'', ''onboarding'', ''renewal'', ''recurring'')',
     'or p_policy.trigger_kind not in (''joining'', ''onboarding'', ''renewal'', ''recurring'', ''once'')'],
    ['app_private.f15_deliver_single_policy(app_private.form_assignment_policies,date,uuid)',
     '  if p_policy.trigger_kind = ''recurring'' then',
     '  if p_policy.trigger_kind = ''once'' then
    return app_private.deliver_form_once(p_policy, form_version, p_today, deadline_days);
  end if;

  if p_policy.trigger_kind = ''recurring'' then'],
    ['public.configure_form_draft_sending_rule(uuid,uuid,integer,text,uuid[],text,jsonb,jsonb)',
     'or p_trigger_kind not in (''manual'', ''joining'', ''onboarding'', ''renewal'', ''recurring'')',
     'or p_trigger_kind not in (''manual'', ''joining'', ''onboarding'', ''renewal'', ''recurring'', ''once'')'],
    ['public.configure_form_draft_sending_rule(uuid,uuid,integer,text,uuid[],text,jsonb,jsonb)',
     '    or (p_trigger_kind <> ''recurring'' and p_timing ? ''recurrence_interval_days'')',
     '    or (p_trigger_kind <> ''recurring'' and p_timing ? ''recurrence_interval_days'')
    or (p_trigger_kind = ''once'' and app_private.form_send_on(p_timing) is null)
    or (p_trigger_kind <> ''once'' and p_timing ? ''send_on'')']
  ] loop
    body := pg_catalog.pg_get_functiondef(part[1]::regprocedure);
    if pg_catalog.array_length(pg_catalog.string_to_array(body, part[2]), 1) <> 2 then
      raise exception '% is not the reviewed version', part[1];
    end if;
    execute replace(body, part[2], part[3]);
  end loop;
end $$;

-- The same change in the function that saves a rule. It is written out in full: the test suite restores it from here.
create or replace function public.configure_intake_assignment_policy(p_workspace_id uuid, p_form_id uuid, p_version_number integer, p_audience_kind text, p_specific_client_ids uuid[], p_trigger_kind text, p_timing jsonb, p_stop_conditions jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); role public.staff_role; result uuid; ids uuid[]:=coalesce(p_specific_client_ids,'{}');
begin
  if actor is null or p_workspace_id is null or p_form_id is null or p_version_number is null then return '{"status":"not_found"}'::jsonb; end if;
  role:=app_private.current_staff_role();
  if role is null or not app_private.role_has_capability(role,'assign_intake_form') or not app_private.has_workspace_access(p_workspace_id,'assign_intake_form') then return '{"status":"not_found"}'::jsonb; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text||':'||p_form_id::text,0));
  role:=app_private.current_staff_role();
  if role is null or not app_private.role_has_capability(role,'assign_intake_form') or not app_private.has_workspace_access(p_workspace_id,'assign_intake_form') then raise exception 'assignment policy authorization changed while waiting'; end if;
  if p_audience_kind not in ('all_active_clients','new_clients','specific_clients') or p_trigger_kind not in ('manual','joining','onboarding','renewal','recurring','once')
    or p_timing is null or jsonb_typeof(p_timing)<>'object' or coalesce(p_stop_conditions,'{}'::jsonb)<>'{"frozen":true,"inactive":true}'::jsonb
    or ((p_audience_kind='specific_clients')<>(cardinality(ids)>0))
    or (p_timing ? 'client_deadline_days' and (p_timing->>'client_deadline_days') !~ '^[0-9]+$')
    or coalesce((p_timing->>'client_deadline_days')::integer,3) not between 1 and 14
    or (p_trigger_kind='recurring' and (coalesce(p_timing->>'recurrence_interval_days','') !~ '^[0-9]+$'
       or coalesce((p_timing->>'recurrence_interval_days')::integer,0) not between 1 and 365 or (p_timing->>'recurrence_starts_on') is null
       or (p_timing->>'recurrence_starts_on')::date is null))
    or (p_trigger_kind<>'recurring' and p_timing ? 'recurrence_interval_days')
    or (p_trigger_kind='once' and app_private.form_send_on(p_timing) is null)
    or (p_trigger_kind<>'once' and p_timing ? 'send_on')
    or exists(select 1 from unnest(ids) x where not exists(select 1 from public.clients c where c.workspace_id=p_workspace_id and c.id=x and c.approval_state='approved'))
    or not exists(select 1 from public.form_versions v where v.workspace_id=p_workspace_id and v.form_id=p_form_id and v.version_number=p_version_number and v.status='published' and app_private.f15_current_terms_policy(v.terms_policy_version)) then
    return '{"status":"not_found"}'::jsonb;
  end if;
  insert into app_private.form_assignment_policies(workspace_id,form_id,version_number,audience_kind,specific_client_ids,trigger_kind,timing,stop_conditions,configured_by)
  values(p_workspace_id,p_form_id,p_version_number,p_audience_kind,ids,p_trigger_kind,p_timing,'{"frozen":true,"inactive":true}'::jsonb,actor)
  on conflict(workspace_id,form_id) do update set version_number=excluded.version_number,audience_kind=excluded.audience_kind,specific_client_ids=excluded.specific_client_ids,
    trigger_kind=excluded.trigger_kind,timing=excluded.timing,stop_conditions=excluded.stop_conditions,configured_by=excluded.configured_by,
    configured_at=case when app_private.form_assignment_policies.audience_kind is distinct from excluded.audience_kind
      then transaction_timestamp() else app_private.form_assignment_policies.configured_at end,
    updated_at=transaction_timestamp()
  returning id into result;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details) values(actor,'form.assignment_policy_configured','form_assignment_policies',result,p_workspace_id,
    jsonb_build_object('form_id',p_form_id,'version_number',p_version_number,'audience_kind',p_audience_kind,'trigger_kind',p_trigger_kind));
  return jsonb_build_object('status','configured');
exception when others then return '{"status":"not_found"}'::jsonb;
end $function$;

-- One press in the studio, one transaction: the rule, that it is on, and whether it is held.
create function public.save_form_sending(
  p_workspace_id uuid, p_form_id uuid, p_version_number integer, p_audience_kind text, p_specific_client_ids uuid[],
  p_trigger_kind text, p_timing jsonb, p_paused boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb; was_paused boolean;
begin
  if auth.uid() is null or p_workspace_id is null or p_form_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;
  -- Two forms have a fixed way of going out: the weekly check-in, and the one new clients start with.
  if exists (select 1 from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.form_id = p_form_id and p.trigger_kind = 'weekly_checkin')
    or p_trigger_kind is distinct from 'onboarding' and exists (select 1 from public.workspace_default_onboarding_forms d
      where d.workspace_id = p_workspace_id and d.form_id = p_form_id) then
    return '{"status":"invalid"}'::jsonb;
  end if;
  select p.paused_at is not null into was_paused from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id and p.form_id = p_form_id;
  result := public.configure_intake_assignment_policy(p_workspace_id, p_form_id, p_version_number, p_audience_kind,
    p_specific_client_ids, p_trigger_kind, p_timing, '{"frozen":true,"inactive":true}'::jsonb);
  if result ->> 'status' <> 'configured' then return result; end if;
  perform public.activate_configured_form_sending_rule(p_workspace_id, p_form_id);
  if coalesce(p_paused, false) then
    update app_private.form_assignment_policies set active = false, paused_at = clock_timestamp(), updated_at = clock_timestamp()
      where workspace_id = p_workspace_id and form_id = p_form_id;
  elsif coalesce(was_paused, false) then
    -- What passed while it was held is not made up for. The same holds for clients back from a freeze.
    update app_private.form_assignment_policies set configured_at = clock_timestamp()
      where workspace_id = p_workspace_id and form_id = p_form_id;
  end if;
  if coalesce(p_paused, false) is distinct from coalesce(was_paused, false) then
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), case when p_paused then 'form.sending_paused' else 'form.sending_resumed' end, 'forms', p_form_id,
      p_workspace_id, pg_catalog.jsonb_build_object('form_id', p_form_id));
  end if;
  return result;
end $$;

-- "When they join": this form becomes the one new clients start with, and the one before it steps back. Still one such
-- form per workspace, still for owners only.
create function public.use_form_for_new_clients(p_workspace_id uuid, p_form_id uuid, p_version_number integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare before uuid; chosen jsonb; rule jsonb;
begin
  if auth.uid() is null or p_workspace_id is null or p_form_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;
  if app_private.current_staff_role() not in ('platform_owner', 'workspace_owner') then return '{"status":"forbidden"}'::jsonb; end if;
  if exists (select 1 from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.form_id = p_form_id and p.trigger_kind = 'weekly_checkin') then
    return '{"status":"invalid"}'::jsonb;
  end if;
  select d.form_id into before from public.workspace_default_onboarding_forms d where d.workspace_id = p_workspace_id;
  rule := public.save_form_sending(p_workspace_id, p_form_id, p_version_number, 'new_clients', '{}', 'onboarding', '{"client_deadline_days":3}'::jsonb);
  if rule ->> 'status' <> 'configured' then return rule; end if;
  chosen := public.select_default_onboarding_form(p_workspace_id, p_form_id);
  if chosen ->> 'status' is distinct from 'ok' then raise exception 'first form refused'; end if;
  update app_private.form_assignment_policies set active = false, updated_at = clock_timestamp()
    where workspace_id = p_workspace_id and form_id = before and form_id <> p_form_id and active and trigger_kind in ('joining', 'onboarding');
  return pg_catalog.jsonb_build_object('status', 'configured', 'before', before);
exception when others then return '{"status":"unavailable"}'::jsonb;
end $$;

-- "Send it now", for a form its coach sends by hand. Someone who still has the same form open does not get a second one.
create function public.send_form_now(p_workspace_id uuid, p_form_id uuid, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  policy app_private.form_assignment_policies%rowtype;
  version public.form_versions%rowtype;
  latest_status text;
  today date := (transaction_timestamp() at time zone 'Africa/Cairo')::date;
  deadline_days integer;
  occ_key text := 'manual:' || p_request_id::text;
  due uuid[];
  client_ids uuid[];
  prior jsonb;
  assigned record;
  inserted integer := 0;
begin
  if actor is null or p_workspace_id is null or p_form_id is null or p_request_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form')
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id and w.suspended_at is null) then
    return '{"status":"not_found"}'::jsonb;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:' || p_workspace_id::text || ':' || p_form_id::text, 0));
  if not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then return '{"status":"not_found"}'::jsonb; end if;
  prior := app_private.f15_builder_cached_result(p_workspace_id, actor, p_request_id, 'send', p_form_id::text);
  if prior is not null then return prior; end if;
  select v.status into latest_status from public.form_versions v
    where v.workspace_id = p_workspace_id and v.form_id = p_form_id order by v.version_number desc limit 1;
  select * into policy from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id and p.form_id = p_form_id and p.active and p.trigger_kind = 'manual' for update;
  if not found or latest_status is null or latest_status = 'retired' then return '{"status":"not_found"}'::jsonb; end if;
  select * into version from public.form_versions v
    where v.workspace_id = p_workspace_id and v.form_id = p_form_id and v.version_number = policy.version_number
      and v.status = 'published' and app_private.f15_current_terms_policy(v.terms_policy_version);
  deadline_days := coalesce((policy.timing ->> 'client_deadline_days')::integer, 3);
  if version.form_id is null or deadline_days not between 1 and 14 then return '{"status":"not_found"}'::jsonb; end if;
  select coalesce(pg_catalog.array_agg(c.id order by c.id), '{}'::uuid[]) into due
  from public.clients c
  where c.workspace_id = p_workspace_id and c.approval_state = 'approved' and c.deactivated_at is null
    and (policy.audience_kind = 'all_active_clients'
      or policy.audience_kind = 'specific_clients' and c.id = any(policy.specific_client_ids)
      or policy.audience_kind = 'new_clients' and exists (
        select 1 from app_private.registration_approval_events a
        where a.workspace_id = c.workspace_id and a.client_id = c.id and a.approved_at >= policy.configured_at))
    and exists (
      select 1 from public.subscriptions s
      where s.workspace_id = c.workspace_id and s.client_id = c.id
        and app_private.f13_project_entitlement(s.workspace_id, s.id, today) ->> 'status' = 'active');
  select coalesce(pg_catalog.array_agg(x.id order by x.id), '{}'::uuid[]) into client_ids
  from pg_catalog.unnest(due) x(id)
  where not exists (
    select 1 from public.form_assignments a
    where a.workspace_id = p_workspace_id and a.client_id = x.id and a.form_id = p_form_id
      and a.client_deadline_at > clock_timestamp()
      and not exists (select 1 from app_private.form_submissions s where s.workspace_id = a.workspace_id and s.assignment_id = a.id)
      and not exists (select 1 from app_private.superseded_form_assignments u where u.workspace_id = a.workspace_id and u.assignment_id = a.id));
  if pg_catalog.cardinality(client_ids) > 0 then
    insert into app_private.form_assignment_occurrences (
      workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids, version_number, trigger_kind, created_by
    ) values (p_workspace_id, policy.id, occ_key, transaction_timestamp(), client_ids, version.version_number, 'manual', actor);
    for assigned in
      insert into public.form_assignments (
        workspace_id, client_id, form_id, version_number, terms_policy_version, policy_kind, version_snapshot,
        occurrence_key, audience_snapshot_at, client_deadline_at, policy_id, configured_by)
      select p_workspace_id, x.id, p_form_id, version.version_number, version.terms_policy_version, version.policy_kind,
        version.definition, occ_key, transaction_timestamp(),
        (((today + deadline_days + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond'), policy.id, actor
      from pg_catalog.unnest(client_ids) x(id)
      returning id, client_id
    loop
      inserted := inserted + 1;
      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'form.assignment_occurrence_materialized', 'form_assignments', assigned.id, p_workspace_id,
        pg_catalog.jsonb_build_object('client_id', assigned.client_id, 'form_id', p_form_id, 'occurrence_key', occ_key,
          'version_number', version.version_number, 'trigger_kind', 'manual'));
    end loop;
  end if;
  prior := pg_catalog.jsonb_build_object('status', 'sent', 'count', inserted, 'open', pg_catalog.cardinality(due) - inserted);
  perform app_private.f15_builder_store_result(p_workspace_id, actor, p_request_id, 'send', p_form_id::text, prior);
  return prior;
end $$;

-- Archiving keeps meaning "nothing more is sent". Bringing a form back gives a draft beside its last published version,
-- with no sending rule, so nothing goes out until its coach says so again.
create function public.restore_workspace_form(p_workspace_id uuid, p_form_id uuid, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); latest public.form_versions%rowtype; result jsonb;
begin
  if actor is null or p_workspace_id is null or p_form_id is null or p_request_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms') then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:' || p_workspace_id::text || ':' || p_form_id::text, 0));
  if not app_private.has_workspace_access(p_workspace_id, 'author_forms') then return null; end if;
  result := app_private.f15_builder_cached_result(p_workspace_id, actor, p_request_id, 'restore', p_form_id::text);
  if result is not null then return result; end if;
  select * into latest from public.form_versions v
    where v.workspace_id = p_workspace_id and v.form_id = p_form_id order by v.version_number desc limit 1 for update;
  if not found then return '{"status":"missing"}'::jsonb; end if;
  if latest.status = 'retired' then
    insert into public.form_versions (workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values (p_workspace_id, p_form_id, latest.version_number + 1, latest.terms_policy_version, latest.definition, 'draft')
    returning * into latest;
    -- An archived form can still hold the rule it had. It must not start sending again by itself.
    update app_private.form_assignment_policies set active = false, paused_at = null, updated_at = clock_timestamp()
      where workspace_id = p_workspace_id and form_id = p_form_id and (active or paused_at is not null);
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'form.restored', 'forms', p_form_id, p_workspace_id,
      pg_catalog.jsonb_build_object('form_id', p_form_id, 'version_number', latest.version_number));
  end if;
  result := pg_catalog.jsonb_build_object('status', 'ok', 'formId', p_form_id, 'revision', latest.version_number, 'formStatus', latest.status);
  perform app_private.f15_builder_store_result(p_workspace_id, actor, p_request_id, 'restore', p_form_id::text, result);
  return result;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.save_form_sending(uuid,uuid,integer,text,uuid[],text,jsonb,boolean)',
    'public.use_form_for_new_clients(uuid,uuid,integer)', 'public.send_form_now(uuid,uuid,uuid)', 'public.restore_workspace_form(uuid,uuid,uuid)'] loop
    execute pg_catalog.format('revoke all on function %s from public, anon, service_role', f);
    execute pg_catalog.format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
