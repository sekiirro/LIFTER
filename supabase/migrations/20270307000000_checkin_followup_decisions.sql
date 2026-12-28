-- The owner's decisions of 2026-12-25 about a follow-up that waits for the platform owner:
--   1. a coach's recorded follow-up stops the 24 hours. While it waits, nothing is charged;
--   2. a month closes and salaries are paid with follow-ups still waiting. Whoever closes it is told how many there are;
--   3. a rejected one costs the usual 0.5 once, in the first month that is still open. A closed month, its totals and a
--      paid salary stay as they are.
-- Builds on 20270305000000 (confirmations) and 20270306000000 (points). What a point is worth does not change.

-- Everything here leans on these. If one of them is not the version this was written against, nothing goes in.
do $$
declare wrong text;
begin
  select pg_catalog.string_agg(f.name, ', ') into wrong
  from (values
    ('public.p7_finalize_month(uuid,date)', 'ff69eb01eb78958eaa02af3f23dead89'),
    ('app_private.p7_record_checkin_delay_penalty(uuid,uuid)', '08e462273eeaec56db8b866fdb5f3c6a'),
    ('app_private.p7_checkin_answered_in_time(uuid,uuid,timestamptz)', 'aa24320697e62a50ff4f06946972c776'),
    ('app_private.p7_route_closed_period()', 'baf3f4414351afd599455dc361da0a5a')
  ) f(name, reviewed)
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(f.name)
  where p.oid is null or pg_catalog.md5(p.prosrc) <> f.reviewed;
  if wrong is not null then raise exception 'not the reviewed version: %', wrong; end if;
end $$;

-- ── Yes or no, once ──────────────────────────────────────────────────────────────────────────────────────────────
-- The table of confirmations holds the platform owner's answer, whichever it is: one row per check-in, for good.
alter table app_private.checkin_followup_confirmations
  add column outcome text not null default 'confirmed' check (outcome in ('confirmed', 'rejected')),
  add column reason text,
  add constraint checkin_followup_confirmations_reason_check check (
    case when outcome = 'rejected' then reason is not null and pg_catalog.length(pg_catalog.btrim(reason)) between 1 and 500
      else reason is null end);
comment on table app_private.checkin_followup_confirmations is
  'The platform owner''s final answer to a recorded follow-up: confirmed, or rejected with a reason. confirmed_by and confirmed_at are who answered and when.';

-- The one place that says how far a follow-up is. No row: nobody recorded one.
create view app_private.checkin_followups as
  select t.workspace_id, t.assignment_id, t.occurred_at as reported_at, t.actor_user_id as reported_by,
    case when c.outcome is not null then c.outcome when t.occurred_at < r.starts_at then 'confirmed' else 'reported' end as state,
    c.confirmed_at as decided_at, c.reason
  from app_private.workforce_checkin_transitions t
  cross join app_private.checkin_confirmation_rule r
  left join app_private.checkin_followup_confirmations c on c.workspace_id = t.workspace_id and c.assignment_id = t.assignment_id
  where t.status = 'Followed Up';
alter view app_private.checkin_followups owner to postgres;
revoke all on app_private.checkin_followups from public, anon, authenticated, service_role;

create or replace function app_private.checkin_followup_state(p_workspace_id uuid, p_assignment_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('state', coalesce(f.state, 'none'), 'reportedAt', f.reported_at,
    'confirmedAt', case when f.state = 'confirmed' then f.decided_at end,
    'rejectedAt', case when f.state = 'rejected' then f.decided_at end, 'reason', f.reason)
  from (select 1) one
  left join app_private.checkin_followups f on f.workspace_id = p_workspace_id and f.assignment_id = p_assignment_id
$$;

-- ── The 24 hours ─────────────────────────────────────────────────────────────────────────────────────────────────
-- Recorded in time stops the clock, whether or not the platform owner has answered. Only a rejection takes that back.
create or replace function app_private.p7_checkin_answered_in_time(p_workspace_id uuid, p_assignment_id uuid, p_due_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from app_private.checkin_followups f
    where f.workspace_id = p_workspace_id and f.assignment_id = p_assignment_id
      and f.reported_at <= p_due_at and f.state <> 'rejected')
$$;

-- ── Rejecting ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Possible once the 24 hours are over: until then the coach still has time to really do it, and a follow-up can be
-- recorded only once. The answer and the deduction go in together or not at all. The deduction is the usual one: for the
-- coach responsible when the 24 hours ended, once per check-in, and moved to the first open month when its own is closed.
create function public.reject_checkin_followup(p_workspace_id uuid, p_assignment_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  written text := pg_catalog.btrim(coalesce(p_reason, ''), E' \t\n\r');
  followup app_private.checkin_followups%rowtype;
  due_at timestamptz;
  charged_before boolean;
  entry public.p7_adjustment_entries%rowtype;
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_id is null or pg_catalog.length(written) not between 1 and 500 then return '{"status":"invalid_input"}'::jsonb; end if;
  -- The lock everybody takes who records, confirms or charges this check-in. Access may have changed while waiting for it.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-checkin-followup:' || p_workspace_id::text || ':' || p_assignment_id::text, 0));
  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select f.* into followup from app_private.checkin_followups f
    where f.workspace_id = p_workspace_id and f.assignment_id = p_assignment_id;
  if not found then return '{"status":"not_recorded"}'::jsonb; end if;
  if followup.state <> 'reported' then return pg_catalog.jsonb_build_object('status', 'already_' || followup.state); end if;
  select s.submitted_at + interval '24 hours' into due_at from app_private.form_submissions s
    where s.workspace_id = p_workspace_id and s.assignment_id = p_assignment_id for update;
  if due_at > pg_catalog.clock_timestamp() then
    return pg_catalog.jsonb_build_object('status', 'too_early', 'from', due_at);
  end if;

  charged_before := exists (select 1 from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.source_key = p_assignment_id);
  insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by, outcome, reason)
    values (p_workspace_id, p_assignment_id, actor, 'rejected', written);
  -- Late in the history as well. A new line charges by itself; asking again covers a check-in that already had one.
  insert into app_private.workforce_checkin_transitions (workspace_id, assignment_id, status, occurred_at)
    values (p_workspace_id, p_assignment_id, 'Late', due_at) on conflict (workspace_id, assignment_id, status) do nothing;
  if not charged_before then perform app_private.p7_record_checkin_delay_penalty(p_workspace_id, p_assignment_id); end if;
  select e.* into entry from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.source_key = p_assignment_id;
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'workforce.checkin_followup_rejected', 'opaque_reference', p_assignment_id, p_workspace_id,
    pg_catalog.jsonb_build_object('reference', p_assignment_id::text));
  return pg_catalog.jsonb_build_object('status', 'ok',
    'deduction', case when entry.id is null then 'no_trainer' when charged_before then 'already_deducted' else 'deducted' end,
    'counts_in', entry.effective_month, 'belongs_to', entry.original_month);
end $$;
revoke all on function public.reject_checkin_followup(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.reject_checkin_followup(uuid, uuid, text) to authenticated;

-- A rejected one stays rejected. The rest of the same press is confirmed, and the answer says how many were not.
create or replace function public.confirm_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); one uuid; confirmed integer := 0; rejected integer := 0;
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_ids is null or cardinality(p_assignment_ids) not between 1 and 200 then return '{"status":"invalid_input"}'::jsonb; end if;
  for one in select distinct x from pg_catalog.unnest(p_assignment_ids) x where x is not null order by x loop
    -- Records the follow-up when nobody did, and refuses anything that is not an answered weekly check-in of this workspace.
    -- It also takes the lock a rejection takes, so the two answers cannot cross.
    perform public.confirm_trainer_checkin_followup(p_workspace_id, one);
    insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by)
      values (p_workspace_id, one, actor) on conflict do nothing;
    if found then
      confirmed := confirmed + 1;
      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'audit.opaque_reference', 'opaque_reference', one, p_workspace_id, pg_catalog.jsonb_build_object('reference_id', one));
    elsif exists (select 1 from app_private.checkin_followup_confirmations c
      where c.workspace_id = p_workspace_id and c.assignment_id = one and c.outcome = 'rejected') then
      rejected := rejected + 1;
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('status', 'ok', 'confirmed', confirmed, 'rejected', rejected);
end $$;

-- Which of these were rejected, and why. Asking changes nothing. A coach is told about the ones they recorded and about
-- the clients who are theirs now; the platform owner and the workspace owner about all of them.
create function public.rejected_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); role public.staff_role := app_private.current_staff_role();
begin
  if actor is null or p_workspace_id is null or role is null
    or role not in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role, 'trainer'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'assignment_id', f.assignment_id, 'reason', f.reason, 'rejected_at', f.decided_at) order by f.assignment_id)
    from app_private.checkin_followups f
    join public.form_assignments a on a.workspace_id = f.workspace_id and a.id = f.assignment_id
    where f.workspace_id = p_workspace_id and f.assignment_id = any (p_assignment_ids[1:1000]) and f.state = 'rejected'
      and (role <> 'trainer'::public.staff_role or f.reported_by = actor
        or app_private.current_assigned_trainer(a.workspace_id, a.client_id) = actor)), '[]'::jsonb);
end $$;
revoke all on function public.rejected_checkin_followups(uuid, uuid[]) from public, anon, service_role;
grant execute on function public.rejected_checkin_followups(uuid, uuid[]) to authenticated;

-- ── Closing a month ──────────────────────────────────────────────────────────────────────────────────────────────
-- Closing does not wait. It only says how many of the month's follow-ups have no answer yet and would still cost something
-- if rejected; one recorded late has already been charged. Not the same as `unsettled`: those will be charged, these only
-- if the platform owner rejects them. Changed by text, so the rest cannot drift.
do $$
declare part text[]; body text := pg_catalog.pg_get_functiondef('public.p7_finalize_month(uuid,date)'::regprocedure);
begin
  foreach part slice 1 in array array[
    ['  month_end timestamptz; unsettled integer := 0;
',
     '  month_end timestamptz; unsettled integer := 0; waiting integer := 0;
'],
    ['        and not app_private.p7_checkin_answered_in_time(s.workspace_id, s.assignment_id, s.submitted_at + interval ''24 hours'');
  end if;',
     '        and not app_private.p7_checkin_answered_in_time(s.workspace_id, s.assignment_id, s.submitted_at + interval ''24 hours'');
    -- Recorded, and the platform owner has not answered. Closing does not wait for it: a rejection later counts in the
    -- month that is open then, marked as this one''s.
    select count(*) into waiting
      from app_private.checkin_followups f
      join app_private.form_submissions s on s.workspace_id = f.workspace_id and s.assignment_id = f.assignment_id
      where f.workspace_id = p_workspace_id and f.state = ''reported''
        and f.reported_at <= s.submitted_at + interval ''24 hours''
        and s.submitted_at < month_end - interval ''24 hours''
        and s.submitted_at >= p_month::timestamp at time zone ''Africa/Cairo'' - interval ''24 hours'';
  end if;'],
    ['case when unsettled > 0 then jsonb_build_object(''unsettled'', unsettled) else ''{}''::jsonb end;',
     'case when unsettled > 0 then jsonb_build_object(''unsettled'', unsettled) else ''{}''::jsonb end
    || case when waiting > 0 then jsonb_build_object(''waiting'', waiting) else ''{}''::jsonb end;']
  ] loop
    if pg_catalog.array_length(pg_catalog.string_to_array(body, part[1]), 1) is distinct from 2 then
      raise exception 'public.p7_finalize_month is not the reviewed version';
    end if;
    body := replace(body, part[1], part[2]);
  end loop;
  execute body;
end $$;

notify pgrst, 'reload schema';
