-- The salary month follows the calendar, in Cairo (owner's decision, 2026-12-26).
--
--   last day of the month    ready for review
--   first day after it       final: the points that go with it are closed, so nothing changes by itself any more
--   second day after it      in Priorities, as long as somebody in it is not paid
--
-- Final is not paid. The owner sends the money outside LIFTER and marks each salary as paid, before or after that day, exactly as now.
-- A salary that is not paid yet can still get a base, an extra or a deduction from the owner; a paid one never changes.
-- There is no freeze to press. The owner may still close a points month earlier; what is left closes by itself.

-- Where a salary month stands on one Cairo day.
create function app_private.p7_salary_stage(p_month date, p_day date) returns text
language sql immutable set search_path = '' as $$
  select case when p_day >= (p_month + interval '1 month')::date + 1 then 'due'
    when p_day >= (p_month + interval '1 month')::date then 'final'
    when p_day = (p_month + interval '1 month')::date - 1 then 'review'
    else 'running' end
$$;
alter function app_private.p7_salary_stage(date, date) owner to postgres;
revoke all on function app_private.p7_salary_stage(date, date) from public, anon, authenticated, service_role;

/* -------------------------------------------------------- points months close by themselves */

-- Null when the calendar closed the month and not a person.
alter table public.p7_month_snapshots alter column finalized_by drop not null;

-- The body of p7_finalize_month, unchanged. It has a name of its own so that the calendar can use it too.
create function app_private.p7_close_month(p_workspace_id uuid, p_month date, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare snapshot_id uuid; totals jsonb; split jsonb; watermark timestamptz;
  month_end timestamptz; unsettled integer := 0; waiting integer := 0;
begin
  if not exists (select 1 from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month) then
    -- Not beside a scheduled run: either would skip what the other is busy with.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-delay-run', 0));
    month_end := (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo';
    perform app_private.p7_evaluate_checkins(p_workspace_id, month_end, 5000);
    -- Overdue in this month and still without an answer, because it failed or is being answered right now. It is not lost:
    -- it will count in the next month, marked as this one's. Whoever closes the month is told how many there are.
    select count(*) into unsettled
      from app_private.form_submissions s
      join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
      join app_private.form_assignment_policies p
        on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
      where s.workspace_id = p_workspace_id and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and s.submitted_at < month_end - interval '24 hours'
        and s.submitted_at >= (select e.starts_at from app_private.p7_checkin_evaluator e) - interval '24 hours'
        and not exists (select 1 from app_private.p7_checkin_evaluations v
          where v.workspace_id = s.workspace_id and v.assignment_id = s.assignment_id and v.outcome <> 'failed')
        and not app_private.p7_checkin_answered_in_time(s.workspace_id, s.assignment_id, s.submitted_at + interval '24 hours');
    -- Recorded, and the platform owner has not answered. Closing does not wait for it: a rejection later counts in the
    -- month that is open then, marked as this one's.
    select count(*) into waiting
      from app_private.checkin_followups f
      join app_private.form_submissions s on s.workspace_id = f.workspace_id and s.assignment_id = f.assignment_id
      where f.workspace_id = p_workspace_id and f.state = 'reported'
        and f.reported_at <= s.submitted_at + interval '24 hours'
        and s.submitted_at < month_end - interval '24 hours'
        and s.submitted_at >= p_month::timestamp at time zone 'Africa/Cairo' - interval '24 hours';
  end if;

  perform app_private.p7_lock_period(p_workspace_id, p_month);
  if p_actor is not null and (p_actor is distinct from auth.uid() or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null)) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select s.id into snapshot_id from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month for update;
  if snapshot_id is not null then
    return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
      'effective_month', p_month);
  end if;

  watermark := clock_timestamp();
  with parts as (
    select l.staff_user_id, l.original_month, sum(l.points)::numeric(12,2) as points
    from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month = p_month and l.recorded_at <= watermark
    group by l.staff_user_id, l.original_month
  ), people as (
    select staff_user_id, sum(points)::numeric(10,2)::text as points,
      jsonb_object_agg(original_month::text, points::text) as months
    from parts group by staff_user_id
  )
  select coalesce(jsonb_object_agg(staff_user_id::text, points), '{}'::jsonb),
    coalesce(jsonb_object_agg(staff_user_id::text, months), '{}'::jsonb)
    into totals, split from people;

  insert into public.p7_month_snapshots(workspace_id, effective_month, formula_version,
    source_watermark, totals, split, finalized_by)
  values (p_workspace_id, p_month, 'p7-net-points-v1', watermark, totals, split, p_actor)
  returning id into snapshot_id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id,
    workspace_id, details)
  values (p_actor, 'workforce.month_finalized', 'p7_month_snapshots', snapshot_id,
    p_workspace_id, jsonb_build_object('reference', 'p7-month:' || snapshot_id::text));
  return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
    'effective_month', p_month) || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end
    || case when waiting > 0 then jsonb_build_object('waiting', waiting) else '{}'::jsonb end;
end $function$;

alter function app_private.p7_close_month(uuid, date, uuid) owner to postgres;
revoke all on function app_private.p7_close_month(uuid, date, uuid) from public, anon, authenticated, service_role;

create or replace function public.p7_finalize_month(p_workspace_id uuid, p_month date)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if auth.uid() is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_month is null or extract(day from p_month) <> 1
    or p_month >= app_private.p7_month_for_trigger(statement_timestamp()) then
    return jsonb_build_object('status', 'invalid_period');
  end if;
  return app_private.p7_close_month(p_workspace_id, p_month, auth.uid());
end $function$;

-- The points of a month are paid with the salary of the next one, so they stay open for that whole month: for monthly results and for
-- answers to follow-ups. They close when that salary becomes final. Example: November's points close on 1 January, with December's salary.
create function app_private.p7_close_due_months(p_day date default (statement_timestamp() at time zone 'Africa/Cairo')::date)
returns integer language plpgsql security definer set search_path = '' as $$
declare one record; closed integer := 0; newest date := (date_trunc('month', p_day::timestamp) - interval '2 months')::date;
begin
  for one in
    select w.id, m::date as month from public.workspaces w
    cross join lateral generate_series(date_trunc('month', w.created_at at time zone 'Africa/Cairo'), newest::timestamp, interval '1 month') m
    where not exists (select 1 from public.p7_month_snapshots s where s.workspace_id = w.id and s.effective_month = m::date)
    order by 2, 1
  loop
    -- One workspace that fails does not hold the others back. The next hour tries again.
    begin
      if app_private.p7_close_month(one.id, one.month, null) ->> 'status' = 'finalized' then closed := closed + 1; end if;
    exception when others then
      raise warning 'p7_close_due_months % %: %', one.id, one.month, sqlerrm;
    end;
  end loop;
  return closed;
end $$;
alter function app_private.p7_close_due_months(date) owner to postgres;
revoke all on function app_private.p7_close_due_months(date) from public, anon, authenticated, service_role;
select cron.schedule('lifter-p7-salary-month', '1 * * * *', 'select app_private.p7_close_due_months();');

/* ------------------------------------------------------------------------ in Priorities */

-- Everybody whose salary month is over and not finished: set and not paid, or paid by salary the month before and not set for this one.
-- Whoever has left is only here for a salary that was set.
create function app_private.p7_salaries_due()
returns table (month date, employee_id uuid, since timestamptz)
language sql stable security definer set search_path = '' as $$
  with today as (select (statement_timestamp() at time zone 'Africa/Cairo')::date as day), had as (
    select distinct s.employee_id, s.effective_month from public.p7_salary_revisions s
  ), open as (
    select h.effective_month as month, h.employee_id from had h
    union
    select (h.effective_month + interval '1 month')::date, h.employee_id from had h
    where not app_private.staff_is_leaving(h.employee_id)
      and exists (select 1 from public.workspace_memberships m where m.user_id = h.employee_id and m.revoked_at is null)
  )
  select o.month, o.employee_id, ((o.month + interval '1 month')::date + 1)::timestamp at time zone 'Africa/Cairo'
  from open o cross join today t
  where app_private.p7_salary_stage(o.month, t.day) = 'due'
    and not exists (select 1 from public.p7_payroll_approvals a where a.employee_id = o.employee_id and a.effective_month = o.month)
$$;
alter function app_private.p7_salaries_due() owner to postgres;
revoke all on function app_private.p7_salaries_due() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.po_priority_source()
 RETURNS TABLE(event_key text, kind text, workspace_id uuid, workspace_name text, created_at timestamp with time zone, quantity integer, href text, waiting_since timestamp with time zone, latest_at timestamp with time zone, seats jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.event_key, s.kind, s.workspace_id, s.workspace_name, s.created_at, s.quantity, s.href, s.created_at, s.latest_at, null::jsonb from (
  -- Payments, not financial transactions: a refund of a waiting payment needs no second decision.
  select 'fx:'||l.workspace_id::text||':'||l.currency||':EGP' as event_key,
    'fx_pending'::text as kind,l.workspace_id,w.name as workspace_name,min(l.waiting_since) as created_at,
    count(*)::integer as quantity,'/reports?workspace='||l.workspace_id::text as href,
    max(l.waiting_since) as latest_at
  from app_private.po_fx_waiting_lines(null,null) l join public.workspaces w on w.id=l.workspace_id
  where l.kind='collection' group by l.workspace_id,l.currency,w.name
  union all
  select 'registration:'||c.workspace_id::text,'registration',c.workspace_id,w.name,min(c.created_at),count(*)::integer,
    '/registration-approvals?workspace='||c.workspace_id::text,max(c.created_at)
  from public.clients c join public.workspaces w on w.id=c.workspace_id
  where c.approval_state='pending-approval' and c.deactivated_at is null group by c.workspace_id,w.name
  union all
  -- A salary month nobody has finished, from the second day after it. The link opens that month, not the running one.
  select 'payroll:'||d.month::text,'payroll',null::uuid,'Platform',min(d.since),count(*)::integer,'/payroll?month='||to_char(d.month,'YYYY-MM'),min(d.since)
  from app_private.p7_salaries_due() d group by d.month
  union all
  select 'overdue:'||o.workspace_id::text,'overdue',o.workspace_id,w.name,
    min(o.due_on::timestamptz),count(*)::integer,
    '/payments?workspace='||o.workspace_id::text,
    -- An installment joins the list the day after it was due, at midnight in Cairo.
    max((o.due_on+1)::timestamp at time zone 'Africa/Cairo')
  from app_private.po_open_installments(null) o join public.workspaces w on w.id=o.workspace_id
  where o.due_on<(statement_timestamp() at time zone 'Africa/Cairo')::date
  group by o.workspace_id,w.name
  union all
  select 'release:'||r.id::text,'release',null::uuid,'Platform',r.publish_at,1,'/studio/releases',r.created_at
  from public.po_releases r where r.status='scheduled' and r.publish_at>now()
  ) s
  union all
  -- Full now, by the live count. The key belongs to the episode, so the next time it fills up is unread again.
  select 'capacity:'||w.id::text||coalesce(':'||(array_agg(e.id::text order by e.recorded_at,e.id) filter(where e.id is not null))[1],''),
    'capacity',w.id,w.name,coalesce(min(e.recorded_at),w.created_at),cardinality(f.kinds),
    '/workspaces?workspace='||w.id::text,
    -- Unknown for one kind of seat is unknown for the workspace: that one may be the oldest.
    case when count(e.started_at)=cardinality(f.kinds) then min(e.started_at) end,
    -- One key is one episode, so nothing newer can arrive under it.
    coalesce(min(e.recorded_at),w.created_at),f.seats
  from public.workspaces w
  join public.workspace_limits lim on lim.workspace_id=w.id
    and num_nonnulls(lim.max_clients,lim.max_trainers,lim.max_sales)>0
  cross join lateral (
    -- `offset 0` keeps each step to one count, however often its result is used.
    select q.seats,array(select x->>'kind' from jsonb_array_elements(q.seats) x) as kinds
    from (select app_private.workspace_full_seats(w.id) as seats offset 0) q offset 0
  ) f
  left join app_private.workspace_full_episodes e
    on e.workspace_id=w.id and e.ended_at is null and e.seat_kind=any(f.kinds)
  where cardinality(f.kinds)>0
  group by w.id,w.name,w.created_at,f.kinds,f.seats
$function$;

CREATE OR REPLACE FUNCTION public.po_priority_details()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  most constant integer := 200;
  today constant date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  answer jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with feed as materialized (
    select s.* from app_private.po_priority_source() s
  ), registration as (
    select f.event_key, row_number() over(partition by f.event_key order by c.created_at,c.id) as rn,
      jsonb_build_object('client_id',c.id,'name',c.name,'package',v.name_en,'since',c.created_at,
        'amount_minor',coalesce(li.amount_minor,mi.amount_minor,l.price_minor,m.price_minor)::text,
        'currency',coalesce(l.currency,m.currency)) as line
    from feed f
    join public.clients c on c.workspace_id=f.workspace_id
      and c.approval_state='pending-approval' and c.deactivated_at is null
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join public.registration_link_installments li
      on li.workspace_id=l.workspace_id and li.link_id=l.id and li.seq=1
    left join app_private.manual_client_terms m
      on c.registration_link_id is null and m.workspace_id=c.workspace_id and m.client_id=c.id
    left join app_private.manual_client_installments mi
      on mi.workspace_id=m.workspace_id and mi.client_id=m.client_id and mi.seq=1
    where f.kind='registration'
  ), overdue as (
    select f.event_key, row_number() over(partition by f.event_key order by o.due_on,i.seq,o.obligation_id) as rn,
      jsonb_build_object('obligation_id',o.obligation_id,'client_id',o.client_id,'subscription_id',i.subscription_id,
        'name',c.name,'package',v.name_en,'seq',i.seq,'amount_minor',o.amount_minor::text,'currency',o.currency,
        'due_on',o.due_on,'days',today-o.due_on,'revision',coalesce(t.revision,0),'previous_event_id',t.id,
        -- A payment can only be recorded after the ones before it in the same plan.
        'after',(select e.id from public.subscription_installments e
          left join lateral (select p.kind from public.payment_events p
            where p.workspace_id=e.workspace_id and p.obligation_id=e.id order by p.revision desc limit 1) et on true
          where e.workspace_id=i.workspace_id and e.subscription_id=i.subscription_id and e.seq<i.seq
            and e.renewal_id is not distinct from i.renewal_id and et.kind is distinct from 'collection'
          order by e.seq desc limit 1)) as line
    from app_private.po_open_installments(null) o
    join feed f on f.kind='overdue' and f.workspace_id=o.workspace_id
    join public.subscription_installments i on i.workspace_id=o.workspace_id and i.id=o.obligation_id
    join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    join public.clients c on c.workspace_id=o.workspace_id and c.id=o.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    left join lateral (select e.id,e.revision from public.payment_events e
      where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
    where o.due_on<today
  ), owed as materialized (
    select d.month, d.employee_id from app_private.p7_salaries_due() d
  ), payroll as (
    -- The same rows as the salary page. `blocked` says why one cannot be paid yet: no salary set, or points in another currency.
    select f.event_key, row_number() over(partition by f.event_key order by r.state->>'blocked' is not null,p.display_name,r.employee_id) as rn,
      jsonb_build_object('employee_id',r.employee_id,'name',coalesce(p.display_name,u.email),'role',p.role,
        'amount_minor',r.state->>'total_minor','currency',r.state#>>'{salary,currency}',
        'base_minor',r.state#>>'{salary,amount_minor}','blocked',r.state->>'blocked') as line
    from feed f
    cross join lateral (select substr(f.event_key,9)::date as month) m
    cross join lateral app_private.p7_payroll_rows((select array_agg(o.employee_id) from owed o where o.month=m.month),m.month) r
    left join public.staff_profiles p on p.user_id=r.employee_id
    left join auth.users u on u.id=r.employee_id
    where f.kind='payroll'
  ), listed as (
    select x.event_key, jsonb_agg(x.line order by x.rn) as lines from (
      select * from registration union all select * from overdue union all select * from payroll
    ) x where x.rn<=most group by x.event_key
  ), waiting as materialized (
    select l.* from app_private.po_fx_waiting_lines(null,null) l where exists(select 1 from feed where kind='fx_pending')
  ), fx as (
    -- Reports open on the month of the longest wait and count every transaction in it, not only payments.
    select f.event_key, jsonb_build_object('currency',split_part(f.event_key,':',3),
        'lines',count(*),'refunds',count(*) filter(where w.kind='refund'),
        'rates',count(distinct w.rate_day),'rate_day',min(w.rate_day),
        'in_reports',(select count(*) from app_private.po_fx_waiting_lines(f.workspace_id,
            date_trunc('month',f.created_at at time zone 'Africa/Cairo')::date) r
          where r.currency=split_part(f.event_key,':',3))) as facts
    from feed f join waiting w on w.workspace_id=f.workspace_id and w.currency=split_part(f.event_key,':',3)
    where f.kind='fx_pending' group by f.event_key,f.workspace_id,f.created_at
  ), capacity as (
    select f.event_key, jsonb_build_object('seats',f.seats) as facts from feed f where f.kind='capacity'
  ), release as (
    select f.event_key, jsonb_build_object('title',r.content->'title','publish_at',r.publish_at) as facts
    from feed f join public.po_releases r on 'release:'||r.id::text=f.event_key where f.kind='release'
  )
  select coalesce(jsonb_agg(jsonb_build_object('event_key',f.event_key,'kind',f.kind,'quantity',f.quantity)
      ||coalesce(fx.facts,capacity.facts,release.facts,jsonb_build_object('rows',coalesce(listed.lines,'[]'::jsonb)))
    order by f.event_key),'[]'::jsonb) into answer
  from feed f left join listed using(event_key) left join fx using(event_key)
    left join capacity using(event_key) left join release using(event_key);
  return jsonb_build_object('status','ok','as_of',statement_timestamp(),'items',answer);
end $function$;

/* ------------------------------------------------------------ what a person sees of their own */

-- What was added to or taken off somebody's own salary by hand, with the reason that was written. Only their own, whoever they ask for:
-- there is nothing to ask for but a month. Points and their reasons are not here.
create function public.my_salary_adjustments(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); paid jsonb; is_paid boolean := false; list jsonb;
begin
  if me is null or coalesce(app_private.current_staff_role()::text, '') not in ('trainer', 'sales') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;
  select true, s.lineage -> 'inputs' into is_paid, paid from public.p7_payroll_approvals a join public.p7_payroll_snapshots s on s.id = a.snapshot_id
    where a.employee_id = me and a.effective_month = p_month;
  select coalesce(jsonb_agg(jsonb_build_object(
      'amount_minor', (case i.category when 'deduction' then -i.amount_minor else i.amount_minor end)::text,
      'currency', i.currency, 'reason', i.reason, 'on', (i.created_at at time zone 'Africa/Cairo')::date) order by i.created_at, i.id), '[]'::jsonb) into list
    from public.p7_monetary_payroll_inputs i
    where i.employee_id = me and i.effective_month = p_month
      and (not coalesce(is_paid, false) or paid @> jsonb_build_array(jsonb_build_object('id', i.id)));
  return jsonb_build_object('status', 'ok', 'month', p_month, 'adjustments', list);
end $$;
alter function public.my_salary_adjustments(date) owner to postgres;
revoke all on function public.my_salary_adjustments(date) from public, anon, service_role;
grant execute on function public.my_salary_adjustments(date) to authenticated;
notify pgrst, 'reload schema';
