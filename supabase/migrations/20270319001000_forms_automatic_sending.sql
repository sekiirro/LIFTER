-- Automatic sending, made safe to leave on.
--   1. a workspace that is suspended gets no weekly check-in, reminder or deadline notice, as was already so for every
--      other form;
--   2. a client whose account was deleted, or is being deleted, gets no form of any kind. The studio already calls them ended;
--   3. the weekly job's three steps no longer share one fate: a reminder that fails does not take back the check-ins;
--      Within a step, one client whose notice fails does not stop the others;
--   4. a form for a chosen day that was paused over that day is not sent late when it is resumed;
--   5. one switch for both jobs, and one place that says how they are. As before, a migration turns nothing on:
--        select app_private.forms_sending_activate();   -- as the database owner, once per database
--        select * from app_private.forms_sending_status();

do $$
declare wrong text;
begin
  select pg_catalog.string_agg(f.name, ', ') into wrong
  from (values
    ('app_private.f23_weekly_checkin_run(date)', '3d49c1d8e23664a2606643582cc38cb4'),
    ('app_private.f23_checkin_reminders_run(timestamptz)', '7992f1f950cba4f95396b656bfb47737'),
    ('app_private.f23_checkin_deadline_notices_run(timestamptz)', '7152856ca225afd19966535a4d5135f5'),
    ('app_private.f15_deliver_single_policy(app_private.form_assignment_policies,date,uuid)', '7bfd3ef6898a1a52ca0046b6540292e5'),
    ('app_private.deliver_form_once(app_private.form_assignment_policies,public.form_versions,date,integer)', 'a72e1cea2d52b4ffb0d18a74cdbe75f9'),
    ('public.send_form_now(uuid,uuid,uuid)', '4342b597ca3aa55340f559ca4179b719'),
    ('app_private.materialize_intake_assignment_occurrence_core(uuid,uuid,text,date)', '7156f575df0caf72286a6487a542b9ea'),
    ('public.select_intake_form(uuid,uuid,uuid,integer)', 'afe724c95fb1d1a41449fe4f8cf89167'),
    ('public.save_form_sending(uuid,uuid,integer,text,uuid[],text,jsonb,boolean)', '40e359a24c3e26d1bfe3ba1227709eb2')
  ) f(name, reviewed)
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(f.name)
  where p.oid is null or pg_catalog.md5(p.prosrc) <> f.reviewed;
  if wrong is not null then raise exception 'not the reviewed version: %', wrong; end if;
end $$;

-- Each change is one phrase in one function, and it has to be there exactly as often as it was when this was written.
do $$
declare
  change record;
  body text;
begin
  -- Some changes come in two parts, and a function is only whole again after the second. All are checked at the end.
  perform pg_catalog.set_config('check_function_bodies', 'off', true);
  for change in
    select * from (values
      (1, 'app_private.f23_weekly_checkin_run(date)', 1,
        $a$c.approval_state = 'approved' and c.deactivated_at is null$a$,
        $b$c.approval_state = 'approved' and c.deactivated_at is null and c.deletion_state = 'active'$b$),
      -- Left before the day is written down, so a workspace that opens again today still gets today's.
      (2, 'app_private.f23_weekly_checkin_run(date)', 1,
        $a$continue when not exists (select 1 from app_private.form_assignment_policies p where p.id = policy.id and p.active);$a$,
        $b$-- Read again: a new version may have gone live while this waited for the form.
      select p.* into policy from app_private.form_assignment_policies p where p.id = policy.id and p.active;
      continue when not found;
      continue when not exists (select 1 from public.workspaces w where w.id = policy.workspace_id and w.suspended_at is null);$b$),
      (3, 'app_private.f23_checkin_reminders_run(timestamptz)', 1,
        $a$    order by a.workspace_id, a.id$a$,
        $b$      and exists (select 1 from public.clients c join public.workspaces w on w.id = c.workspace_id
        where c.workspace_id = a.workspace_id and c.id = a.client_id and c.deletion_state = 'active' and w.suspended_at is null)
    order by a.workspace_id, a.id$b$),
      (4, 'app_private.f23_checkin_deadline_notices_run(timestamptz)', 1,
        $a$    order by a.client_deadline_at, a.workspace_id, a.id$a$,
        $b$      and exists (select 1 from public.clients c join public.workspaces w on w.id = c.workspace_id
        where c.workspace_id = a.workspace_id and c.id = a.client_id and c.deletion_state = 'active' and w.suspended_at is null)
    order by a.client_deadline_at, a.workspace_id, a.id$b$),
      -- Repeating, after a renewal, and when somebody joins.
      (5, 'app_private.f15_deliver_single_policy(app_private.form_assignment_policies,date,uuid)', 3,
        $a$and c.deactivated_at is null$a$, $b$and c.deactivated_at is null and c.deletion_state = 'active'$b$),
      (6, 'app_private.deliver_form_once(app_private.form_assignment_policies,public.form_versions,date,integer)', 1,
        $a$and c.deactivated_at is null$a$, $b$and c.deactivated_at is null and c.deletion_state = 'active'$b$),
      (7, 'public.send_form_now(uuid,uuid,uuid)', 1,
        $a$and c.deactivated_at is null$a$, $b$and c.deactivated_at is null and c.deletion_state = 'active'$b$),
      (8, 'app_private.materialize_intake_assignment_occurrence_core(uuid,uuid,text,date)', 1,
        $a$and c.deactivated_at is null$a$, $b$and c.deactivated_at is null and c.deletion_state = 'active'$b$),
      (9, 'public.select_intake_form(uuid,uuid,uuid,integer)', 1,
        $a$where c.workspace_id=p_workspace_id and c.id=p_client_id$a$,
        $b$where c.workspace_id=p_workspace_id and c.id=p_client_id and c.deletion_state='active'$b$),
      -- One client's notice, on its own.
      (10, 'app_private.f23_checkin_reminders_run(timestamptz)', 1,
        $a$  loop
    if app_private.f23_client_frozen_on$a$, $b$  loop
    begin
    if app_private.f23_client_frozen_on$b$),
      (11, 'app_private.f23_checkin_reminders_run(timestamptz)', 1,
        $a$    end loop;
  end loop;$a$, $b$    end loop;
    exception when others then
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (null, 'form.checkin_notice_skipped', 'form_assignments', due.assignment_id, due.workspace_id, jsonb_build_object('sqlstate', sqlstate));
    end;
  end loop;$b$),
      (12, 'app_private.f23_checkin_deadline_notices_run(timestamptz)', 1,
        $a$  loop
    if app_private.f23_client_frozen_on$a$, $b$  loop
    begin
    if app_private.f23_client_frozen_on$b$),
      (13, 'app_private.f23_checkin_deadline_notices_run(timestamptz)', 1,
        $a$    if notice_id is not null then total := total + 1; end if;
  end loop;$a$, $b$    if notice_id is not null then total := total + 1; end if;
    exception when others then
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (null, 'form.checkin_notice_skipped', 'form_assignments', due.assignment_id, due.workspace_id, jsonb_build_object('sqlstate', sqlstate));
    end;
  end loop;$b$),
      -- The day that passed is written down as sent to nobody. Another day is another day.
      (14, 'public.save_form_sending(uuid,uuid,integer,text,uuid[],text,jsonb,boolean)', 1,
        $a$    update app_private.form_assignment_policies set configured_at = clock_timestamp()
      where workspace_id = p_workspace_id and form_id = p_form_id;$a$,
        $b$    update app_private.form_assignment_policies set configured_at = clock_timestamp()
      where workspace_id = p_workspace_id and form_id = p_form_id;
    insert into app_private.form_assignment_occurrences (
      workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids, version_number, trigger_kind, created_by)
    select p.workspace_id, p.id, 'once:' || app_private.form_send_on(p.timing)::text, transaction_timestamp(), '{}'::uuid[],
      p.version_number, 'once', auth.uid()
    from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id and p.form_id = p_form_id and p.trigger_kind = 'once'
      and app_private.form_send_on(p.timing) < (clock_timestamp() at time zone 'Africa/Cairo')::date
    on conflict (workspace_id, policy_id, occurrence_key) do nothing;$b$)
    ) x(step, name, times, was, becomes) order by step
  loop
    body := pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(change.name));
    if (pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, change.was, '')))
      <> change.times * pg_catalog.length(change.was) then
      raise exception 'step %: % does not have the expected words', change.step, change.name;
    end if;
    execute pg_catalog.replace(body, change.was, change.becomes);
  end loop;
  perform pg_catalog.set_config('check_function_bodies', 'on', true);
  execute pg_catalog.pg_get_functiondef('app_private.f23_checkin_reminders_run(timestamptz)'::pg_catalog.regprocedure);
  execute pg_catalog.pg_get_functiondef('app_private.f23_checkin_deadline_notices_run(timestamptz)'::pg_catalog.regprocedure);
end $$;

-- ── The weekly job: three steps, each on its own ─────────────────────────────────────────────────────────────────
-- The same one-row record the other job keeps of its last run. Row 1: forms. Row 2: weekly check-ins.
alter table app_private.form_delivery_scheduler_state drop constraint form_delivery_scheduler_state_id_check;
alter table app_private.form_delivery_scheduler_state add constraint form_delivery_scheduler_state_id_check check (id in (1, 2));

create function app_private.f23_weekly_checkin_tick()
returns jsonb language plpgsql set search_path = '' as $$
declare
  started timestamptz := clock_timestamp();
  sent integer := 0;
  reminded integer := 0;
  late integer := 0;
  asked integer;
  skipped integer;
  problems text[] := '{}';
begin
  if current_user <> 'postgres' then
    raise exception 'f23_checkin_owner_required' using errcode = '42501';
  end if;
  begin
    sent := app_private.f23_weekly_checkin_run();
  exception when others then problems := problems || ('check-ins ' || sqlstate || ': ' || sqlerrm);
  end;
  begin
    reminded := app_private.f23_checkin_reminders_run();
  exception when others then problems := problems || ('reminders ' || sqlstate || ': ' || sqlerrm);
  end;
  begin
    late := app_private.f23_checkin_deadline_notices_run();
  exception when others then problems := problems || ('deadline notices ' || sqlstate || ': ' || sqlerrm);
  end;
  select count(*)::integer into asked from app_private.form_assignment_policies p where p.trigger_kind = 'weekly_checkin' and p.active;
  -- A workspace whose check-in failed was skipped and written down by the run itself. It is tried again next hour.
  select count(*)::integer into skipped from app_private.form_assignment_policies p
    join public.audit_events e on e.target_id = p.id and e.action = 'form.weekly_checkin_policy_skipped'
    where p.trigger_kind = 'weekly_checkin' and p.active and e.occurred_at >= transaction_timestamp();
  if skipped > 0 then problems := problems || ('check-ins skipped for ' || skipped || ' workspace(s), see audit_events'); end if;
  select count(*)::integer into skipped from public.workspaces w
    join public.audit_events e on e.workspace_id = w.id and e.occurred_at >= transaction_timestamp() and e.action = 'form.checkin_notice_skipped';
  if skipped > 0 then problems := problems || (skipped || ' notice(s) skipped, see audit_events'); end if;
  insert into app_private.form_delivery_scheduler_state as s (
    id, last_run_at, last_evaluation_date, last_status, last_policies_checked, last_assignments_created, last_errors, last_error_message
  ) values (
    2, clock_timestamp(), (started at time zone 'Africa/Cairo')::date,
    case when pg_catalog.cardinality(problems) > 0 then 'partial_error' else 'ok' end,
    asked, coalesce(sent, 0), pg_catalog.cardinality(problems), pg_catalog.left(nullif(pg_catalog.array_to_string(problems, '; '), ''), 500)
  )
  on conflict (id) do update set
    last_run_at = excluded.last_run_at, last_evaluation_date = excluded.last_evaluation_date, last_status = excluded.last_status,
    last_policies_checked = excluded.last_policies_checked, last_assignments_created = excluded.last_assignments_created,
    last_errors = excluded.last_errors, last_error_message = excluded.last_error_message;
  return pg_catalog.jsonb_build_object('checkins', sent, 'reminders', reminded, 'deadlineNotices', late, 'problems', pg_catalog.to_jsonb(problems));
end $$;

create or replace function app_private.f23_weekly_checkin_schedule_activate()
returns void language plpgsql set search_path = '' as $$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_checkin_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11023, 1);
  perform app_private.f23_weekly_checkin_schedule_deactivate();
  perform cron.schedule('lifter-f23-weekly-checkins', '5 * * * *', 'select app_private.f23_weekly_checkin_tick();');
end $$;

-- ── One switch ───────────────────────────────────────────────────────────────────────────────────────────────────
create function app_private.forms_sending_activate()
returns void language plpgsql set search_path = '' as $$
begin
  if current_user <> 'postgres' then raise exception 'forms_sending_owner_required' using errcode = '42501'; end if;
  perform app_private.f15_intake_delivery_schedule_activate();
  perform app_private.f23_weekly_checkin_schedule_activate();
end $$;

create function app_private.forms_sending_deactivate()
returns void language plpgsql set search_path = '' as $$
begin
  if current_user <> 'postgres' then raise exception 'forms_sending_owner_required' using errcode = '42501'; end if;
  perform app_private.f15_intake_delivery_schedule_deactivate();
  perform app_private.f23_weekly_checkin_schedule_deactivate();
end $$;

create function app_private.forms_sending_status()
returns table (job text, is_on boolean, schedule text, last_run_at timestamptz, last_status text, last_sent integer, last_error text)
language plpgsql stable set search_path = '' as $$
begin
  if current_user <> 'postgres' then raise exception 'forms_sending_owner_required' using errcode = '42501'; end if;
  return query
    select x.name, coalesce(j.active, false), j.schedule, s.last_run_at, s.last_status, s.last_assignments_created, s.last_error_message
    from (values ('lifter-f15-intake-delivery', 1), ('lifter-f23-weekly-checkins', 2)) x(name, row_id)
    left join cron.job j on j.jobname = x.name
    left join app_private.form_delivery_scheduler_state s on s.id = x.row_id
    order by x.row_id;
end $$;

alter function app_private.f23_weekly_checkin_tick() owner to postgres;
alter function app_private.f23_weekly_checkin_schedule_activate() owner to postgres;
alter function app_private.forms_sending_activate() owner to postgres;
alter function app_private.forms_sending_deactivate() owner to postgres;
alter function app_private.forms_sending_status() owner to postgres;
revoke all on function app_private.f23_weekly_checkin_tick(), app_private.f23_weekly_checkin_schedule_activate(),
  app_private.forms_sending_activate(), app_private.forms_sending_deactivate(), app_private.forms_sending_status()
  from public, anon, authenticated, service_role;

-- A database where the weekly job is already on goes on with the new step. One where it is off stays off.
do $$
begin
  if exists (select 1 from cron.job j where j.jobname = 'lifter-f23-weekly-checkins' and j.active) then
    perform app_private.f23_weekly_checkin_schedule_activate();
  end if;
end $$;
