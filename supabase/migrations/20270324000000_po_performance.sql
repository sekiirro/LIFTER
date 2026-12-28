-- Team, Performance: what the platform owner reads about one workspace and one month, in one answer. Reading only.
-- No rule, point, month or salary changes here, and asking writes nothing. Every number can be followed down to the check-in, plan or entry behind it.

-- Every answered weekly check-in whose 24 hours end between two days (Cairo), with who was responsible when they ended.
-- The same three sentences the points engine uses: the clock runs 24 hours from the client's answer; a follow-up recorded
-- inside them stops it; only a rejection takes that back.
create function app_private.po_checkin_marks(p_workspace_id uuid, p_from date, p_until date)
returns table (workspace_id uuid, assignment_id uuid, client_id uuid, planned_on date, sent_at timestamptz, due_at timestamptz,
  trainer_id uuid, done_at timestamptz, done_by uuid, answer text, reason text, mark text, given_back boolean)
language sql stable security definer set search_path = '' as $$
  select s.workspace_id, s.assignment_id, a.client_id, substring(a.occurrence_key from 16)::date, s.submitted_at, d.due_at,
    t.trainer_user_id, f.reported_at, f.reported_by,
    case f.state when 'reported' then 'waiting' else coalesce(f.state, 'none') end, f.reason,
    case when f.reported_at is null then case when statement_timestamp() > d.due_at then 'open' else 'on' end
      when f.reported_at <= d.due_at and f.state <> 'rejected' then 'in' else 'late' end,
    -- The platform owner looked at the deduction and gave it back: it was not the coach's.
    exists (select 1 from app_private.workforce_checkin_disputes x
      join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = x.workspace_id and r.dispute_id = x.id
      where x.workspace_id = s.workspace_id and x.assignment_id = s.assignment_id and r.outcome = 'valid')
  from app_private.form_submissions s
  join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
  join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  cross join lateral (select s.submitted_at + interval '24 hours' as due_at) d
  left join lateral (select h.trainer_user_id from public.client_trainer_assignments h
    where h.workspace_id = a.workspace_id and h.client_id = a.client_id
      and h.assigned_at <= d.due_at and (h.ended_at is null or h.ended_at > d.due_at)
    order by h.assigned_at desc, h.id desc limit 1) t on true
  left join app_private.checkin_followups f on f.workspace_id = s.workspace_id and f.assignment_id = s.assignment_id
  where (p_workspace_id is null or s.workspace_id = p_workspace_id)
    and s.submitted_at >= p_from::timestamp at time zone 'Africa/Cairo' - interval '24 hours'
    and s.submitted_at < p_until::timestamp at time zone 'Africa/Cairo' - interval '24 hours'
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
$$;
alter function app_private.po_checkin_marks(uuid, date, date) owner to postgres;
revoke all on function app_private.po_checkin_marks(uuid, date, date) from public, anon, authenticated, service_role;

create function public.po_performance_read(p_workspace_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  this_month constant date := app_private.p7_month_for_trigger(statement_timestamp());
  first_month date;
  trend_from date;
  trend_until date;
  marks jsonb; trend jsonb; elsewhere jsonb; strikes jsonb; results jsonb; weights jsonb; nets jsonb; parts jsonb; funnel jsonb;
  closed jsonb; refunds jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false)
    or not coalesce(app_private.has_workspace_access(p_workspace_id, null), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select app_private.p7_month_for_trigger(w.created_at) into first_month from public.workspaces w where w.id = p_workspace_id;
  if first_month is null then return '{"status":"not_found"}'::jsonb; end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 or p_month > this_month or p_month < date '2020-01-01' then
    return '{"status":"invalid_period"}'::jsonb;
  end if;
  -- Six months, up to now, or up to the month that was asked for when it lies further back.
  trend_until := case when p_month > this_month - interval '6 months' then this_month else p_month end;
  trend_from := greatest(first_month, (trend_until - interval '5 months')::date);

  with rows as (
    select m.* from app_private.po_checkin_marks(p_workspace_id, p_month, (p_month + interval '1 month')::date) m
    union
    -- Whatever still waits for an answer, however old.
    select m.* from (
      select f.assignment_id from app_private.checkin_followups f where f.workspace_id = p_workspace_id and f.state = 'reported'
      union
      select x.assignment_id from app_private.workforce_checkin_disputes x
        where x.workspace_id = p_workspace_id and not exists (select 1 from app_private.workforce_checkin_dispute_resolutions r
          where r.workspace_id = x.workspace_id and r.dispute_id = x.id)
    ) w join app_private.po_checkin_marks(p_workspace_id, first_month, (this_month + interval '2 months')::date) m using (assignment_id)
  ), unsent as (
    -- Planned in this month, the client's time is over, and nothing came.
    select a.id as assignment_id, a.client_id, substring(a.occurrence_key from 16)::date as planned_on,
      app_private.current_assigned_trainer(a.workspace_id, a.client_id) as trainer_id
    from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where a.workspace_id = p_workspace_id and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date >= p_month and substring(a.occurrence_key from 16)::date < (p_month + interval '1 month')::date
      and a.client_deadline_at <= statement_timestamp()
      and not exists (select 1 from app_private.form_submissions s where s.workspace_id = a.workspace_id and s.assignment_id = a.id)
  )
  select coalesce(jsonb_agg(x.row order by x.at, x.id), '[]'::jsonb) into marks from (
    select r.due_at as at, r.assignment_id as id, jsonb_strip_nulls(jsonb_build_object(
      'id', r.assignment_id, 'client_id', r.client_id, 'client', c.name, 'coach', r.trainer_id, 'planned', r.planned_on,
      'sent', r.sent_at, 'done', r.done_at, 'by', r.done_by, 'answer', r.answer, 'reason', r.reason,
      -- The half point that was taken for it, and the month it counts in. Older check-ins were never charged.
      'cost', (select to_char(e.effective_month, 'YYYY-MM') from public.p7_adjustment_entries e
        where e.workspace_id = r.workspace_id and e.source_key = r.assignment_id and e.reason_code = 'checkin_delay' limit 1),
      'dispute', (select jsonb_strip_nulls(jsonb_build_object('id', x.id, 'why', x.reason_code, 'at', x.opened_at,
          'state', coalesce(z.outcome, 'open'), 'more', case when z.outcome = 'additionalPenalty' then abs(e.points)::text end))
        from app_private.workforce_checkin_disputes x
        left join app_private.workforce_checkin_dispute_resolutions z on z.workspace_id = x.workspace_id and z.dispute_id = x.id
        left join public.p7_adjustment_entries e on e.workspace_id = z.workspace_id and e.id = z.ledger_entry_id
        where x.workspace_id = r.workspace_id and x.assignment_id = r.assignment_id order by x.opened_at desc, x.id desc limit 1)
    )) as row
    from rows r join public.clients c on c.workspace_id = r.workspace_id and c.id = r.client_id
    union all
    select u.planned_on::timestamp at time zone 'Africa/Cairo', u.assignment_id, jsonb_strip_nulls(jsonb_build_object(
      'id', u.assignment_id, 'client_id', u.client_id, 'client', c.name, 'coach', u.trainer_id, 'planned', u.planned_on, 'answer', 'none'))
    from unsent u join public.clients c on c.workspace_id = p_workspace_id and c.id = u.client_id
  ) x;

  -- Six months of the same marks, one line per coach and month. Reply time counts only follow-ups that stand.
  select coalesce(jsonb_agg(jsonb_build_object('coach', g.trainer_id, 'month', to_char(g.month, 'YYYY-MM'),
      'in', g.n_in, 'late', g.n_late, 'open', g.n_open, 'back', g.n_back, 'replies', g.replies, 'middle', g.middle, 'average', g.average)
      order by g.month, g.trainer_id), '[]'::jsonb) into trend
  from (
    select m.trainer_id, app_private.p7_month_for_trigger(m.due_at) as month,
      count(*) filter (where m.mark = 'in') as n_in, count(*) filter (where m.mark = 'late') as n_late,
      count(*) filter (where m.mark = 'open') as n_open, count(*) filter (where m.given_back and m.mark in ('late', 'open')) as n_back,
      count(*) filter (where k.minutes is not null) as replies,
      round((percentile_cont(0.5) within group (order by k.minutes))::numeric) as middle, round(avg(k.minutes)) as average
    from app_private.po_checkin_marks(p_workspace_id, trend_from, (trend_until + interval '1 month')::date) m
    cross join lateral (select case when m.done_at is not null and m.answer <> 'rejected'
      then greatest(0, extract(epoch from m.done_at - m.sent_at) / 60)::numeric end as minutes) k
    group by 1, 2
  ) g;

  -- The same month in every other workspace: only how many still have no follow-up.
  select coalesce(jsonb_object_agg(w.id, jsonb_build_object('first', to_char(app_private.p7_month_for_trigger(w.created_at), 'YYYY-MM'),
      'open', coalesce(o.n, 0))), '{}'::jsonb) into elsewhere
  from public.workspaces w
  left join (select m.workspace_id, count(*) as n from app_private.po_checkin_marks(null, p_month, (p_month + interval '1 month')::date) m
    where m.mark = 'open' group by 1) o on o.workspace_id = w.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'at', e.breach_at,
      'coach', coalesce((select c.target_trainer_user_id from public.workforce_strike_corrections c
        where c.workspace_id = e.workspace_id and c.strike_id = e.id and c.correction_kind = 'reattribute'
        order by c.correction_no desc limit 1), e.trainer_user_id),
      'void', coalesce((select c.correction_kind = 'void' from public.workforce_strike_corrections c
        where c.workspace_id = e.workspace_id and c.strike_id = e.id and c.correction_kind in ('void', 'reinstate')
        order by c.correction_no desc limit 1), false),
      'log', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('did', c.correction_kind, 'why', c.reason_code,
          'at', c.recorded_at, 'to', c.target_trainer_user_id)) order by c.correction_no)
        from public.workforce_strike_corrections c where c.workspace_id = e.workspace_id and c.strike_id = e.id), '[]'::jsonb))
      order by e.breach_at desc, e.id), '[]'::jsonb) into strikes
  from public.workforce_strike_events e
  where e.workspace_id = p_workspace_id and e.breach_at > now() - interval '90 days' and e.breach_at <= now();

  select coalesce(jsonb_agg(jsonb_build_object('coach', q.trainer_id, 'of', q.category, 'n', q.revision, 'good', q.positive_count,
      'bad', q.negative_count, 'plus', (q.positive_weight * 100)::bigint, 'minus', (q.negative_weight * 100)::bigint, 'at', q.created_at)
      order by q.trainer_id, q.category, q.revision), '[]'::jsonb) into results
  from public.p7_monthly_quality_revisions q where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM');

  -- What one result is usually worth for this coach, where it is not the usual one point.
  select coalesce(jsonb_agg(jsonb_build_object('coach', s.trainer_id, 'of', s.category, 'plus', (s.positive_weight * 100)::bigint,
      'minus', (s.negative_weight * 100)::bigint)), '[]'::jsonb) into weights
  from (select distinct on (x.trainer_id, x.category) x.* from public.p7_trainer_quality_settings x
    where x.workspace_id = p_workspace_id order by x.trainer_id, x.category, x.revision desc) s;

  -- Points as they count: the month they count in, whoever wrote them. A closed month cannot change, so its lines are its totals.
  select coalesce(jsonb_agg(jsonb_build_object('person', n.staff_user_id, 'month', to_char(n.effective_month, 'YYYY-MM'),
      'c', (n.points * 100)::bigint)), '[]'::jsonb) into nets
  from (select l.staff_user_id, l.effective_month, sum(l.points) as points from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month between least(trend_from, p_month) and trend_until group by 1, 2) n;
  select coalesce(jsonb_agg(jsonb_build_object('person', n.staff_user_id, 'kind', n.kind, 'n', n.n, 'c', (n.points * 100)::bigint)
      order by n.staff_user_id, n.kind), '[]'::jsonb) into parts
  from (select l.staff_user_id, l.kind, count(*) as n, sum(l.points) as points from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month = p_month group by 1, 2) n;

  select coalesce(jsonb_agg(to_jsonb(f) - 'month'), '[]'::jsonb) into funnel from public.get_sales_funnel(p_workspace_id, p_month) f;
  select coalesce(jsonb_object_agg(to_char(s.effective_month, 'YYYY-MM'), jsonb_build_object('at', s.finalized_at, 'by', s.finalized_by)), '{}'::jsonb)
    into closed from public.p7_month_snapshots s where s.workspace_id = p_workspace_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'purchase', r.purchase_id, 'at', r.opened_at,
      'client_id', r.client_id, 'client', (select c.name from public.clients c where c.workspace_id = r.workspace_id and c.id = r.client_id)) order by r.opened_at, r.id), '[]'::jsonb) into refunds
  from public.p7_refund_fault_reviews r where r.workspace_id = p_workspace_id and r.state = 'open';

  -- Access may have ended while this was being gathered.
  if not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'now', statement_timestamp(),
    'ws', p_workspace_id, 'month', to_char(p_month, 'YYYY-MM'), 'this_month', to_char(this_month, 'YYYY-MM'),
    'trend_from', to_char(trend_from, 'YYYY-MM'), 'trend_until', to_char(trend_until, 'YYYY-MM'),
    'workspaces', elsewhere, 'checkins', marks, 'trend', trend, 'strikes', strikes, 'results', results, 'weights', weights,
    'points', nets, 'parts', parts, 'funnel', funnel, 'closed', closed, 'refunds', refunds);
end $$;
alter function public.po_performance_read(uuid, date) owner to postgres;
revoke all on function public.po_performance_read(uuid, date) from public, anon, service_role;
grant execute on function public.po_performance_read(uuid, date) to authenticated;
notify pgrst, 'reload schema';
