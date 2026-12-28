-- ============================================================================
-- 20270330000000_wo_home_v4_reads.sql
-- Home v4 bounded reads (NEW FUNCTIONS ONLY — nothing replaced).
-- Contract: wo-redesign/W01/HOME-V4.md + W02-F-home/v5/SHAPES.md (2026-12-28).
--
-- Three independent, bounded RPCs:
--   1. public.wo_home_turns(p_workspace_id uuid)
--   2. public.wo_home_month(p_workspace_id uuid)
--   3. public.wo_home_clients(p_workspace_id uuid)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. public.wo_home_turns(p_workspace_id uuid)
--    Returns: status, as_of, today, you { count, approvals, payments, works,
--    registrations[<=5], installments[<=4], own_work[<=3] },
--    coaches { total_coaches, unassigned_clients, waiting_total,
--    more { coaches, waiting }, items[<=5] }.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_home_turns(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean;
  can_pay boolean;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() not in ('workspace_owner'::public.staff_role, 'platform_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');

  with pending_regs as materialized (
    select
      c.id as client_id,
      c.name,
      c.username_normalized,
      c.created_at,
      (c.created_at at time zone 'Africa/Cairo')::date as signed_up_on,
      coalesce(rli.amount_minor, rl.price_minor, mci.amount_minor, m.price_minor) as amount_minor,
      coalesce(rl.currency::text, m.currency::text) as currency,
      pv.name_en as package_name
    from public.clients c
    left join public.registration_links rl
      on rl.workspace_id = c.workspace_id and rl.id = c.registration_link_id
    left join public.registration_link_installments rli
      on rli.workspace_id = c.workspace_id and rli.link_id = c.registration_link_id and rli.seq = 1
    left join app_private.manual_client_terms m
      on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join app_private.manual_client_installments mci
      on mci.workspace_id = c.workspace_id and mci.client_id = c.id and mci.seq = 1
    left join public.package_versions pv
      on pv.workspace_id = c.workspace_id
      and pv.id = coalesce(rl.package_version_id, m.package_version_id, c.package_version_id)
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id,
      e.id as tail_event_id,
      e.kind,
      e.revision,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where can_pay and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id
    from public.subscription_obligation_cancellations c
    where can_pay and c.workspace_id = p_workspace_id
  ), ending_refund_subs as materialized (
    select distinct r.subscription_id
    from app_private.ending_refunds r
    where can_pay and r.workspace_id = p_workspace_id
  ), non_cancelled_inst as materialized (
    select
      i.id as obligation_id,
      i.subscription_id,
      i.renewal_id,
      s.client_id,
      i.seq,
      i.amount_minor::bigint as amount_minor,
      i.currency::text as currency,
      case when i.source_kind = 'renewal_schedule' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on,
      coalesce(lp.paid_minor, 0) as paid_minor,
      coalesce(lp.kind = 'collection', false) as is_collected,
      coalesce(lp.revision, 0) as revision,
      lp.tail_event_id,
      row_number() over (partition by i.subscription_id, i.renewal_id order by i.seq) as place,
      count(*) over (partition by i.subscription_id, i.renewal_id)::integer as part_of,
      coalesce(bool_and(coalesce(lp.kind = 'collection', false)) over (
        partition by i.subscription_id, i.renewal_id
        order by i.seq
        rows between unbounded preceding and 1 preceding
      ), true) as prev_all_collected,
      coalesce(r.package_version_id, s.package_version_id) as pkg_ver_id
    from public.subscriptions s
    join public.subscription_installments i
      on i.workspace_id = s.workspace_id and i.subscription_id = s.id
    left join public.subscription_activations a
      on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join public.subscription_renewals r
      on r.workspace_id = i.workspace_id and r.id = i.renewal_id
    left join latest_pay lp on lp.obligation_id = i.id
    left join cancelled_obs co on co.obligation_id = i.id
    where can_pay and s.workspace_id = p_workspace_id and co.obligation_id is null
  ), due_inst as materialized (
    -- Exact same definition as Priorities: non-cancelled, due_on <= today, remaining > 0.
    select
      n.*,
      c.name,
      c.username_normalized,
      c.approval_state,
      c.deletion_state,
      pv.name_en as package_name,
      (
        not n.is_collected
        and c.approval_state = 'approved'
        and c.deletion_state = 'active'
        and er.subscription_id is null
        and n.prev_all_collected
      ) as payable_now
    from non_cancelled_inst n
    join public.clients c on c.workspace_id = p_workspace_id and c.id = n.client_id
    left join public.package_versions pv on pv.workspace_id = p_workspace_id and pv.id = n.pkg_ver_id
    left join ending_refund_subs er on er.subscription_id = n.subscription_id
    where n.due_on <= today and greatest(n.amount_minor - n.paid_minor, 0) > 0
  ), active_trainers as materialized (
    select
      m.user_id as trainer_id,
      p.display_name as name,
      p.look
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), client_coach as materialized (
    select distinct on (a.client_id)
      a.client_id,
      a.trainer_user_id as trainer_id
    from public.client_trainer_assignments a
    join active_trainers t on t.trainer_id = a.trainer_user_id
    where a.workspace_id = p_workspace_id and a.ended_at is null
    order by a.client_id, a.assigned_at desc, a.id desc
  ), staff_work as materialized (
    -- Open work waiting for staff (submitted check-ins not followed up, initial forms awaiting
    -- plan delivery, open food swaps). Unsubmitted client check-ins wait for the client rather
    -- than the coach and are intentionally excluded here, so Home's coach waiting count may
    -- differ from Priorities (which includes client-pending check-in deadlines).
    select
      a.client_id,
      'plan'::text as kind,
      min(submission.submitted_at) as since_ts
    from public.form_assignments a
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla
      on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at)
      )
    group by a.client_id

    union all

    select
      a.client_id,
      'checkin'::text as kind,
      min(submission.submitted_at) as since_ts
    from app_private.form_assignment_policies policy
    join public.form_assignments a
      on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
      and not exists (select 1 from app_private.workforce_checkin_transitions tr
        where tr.workspace_id = p_workspace_id and tr.assignment_id = a.id and tr.status = 'Followed Up')
      and not exists (select 1 from app_private.workforce_checkin_disputes disp
        left join app_private.workforce_checkin_dispute_resolutions res
          on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
        where disp.workspace_id = p_workspace_id and disp.assignment_id = a.id and res.id is null)
    group by a.client_id

    union all

    select
      q.client_id,
      'swap'::text as kind,
      min(q.created_at) as since_ts
    from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.status = 'open'
    group by q.client_id
  ), work_enriched as materialized (
    select
      w.client_id,
      c.name,
      c.username_normalized,
      w.kind,
      w.since_ts,
      (w.since_ts at time zone 'Africa/Cairo')::date as since_day,
      greatest(0, today - (w.since_ts at time zone 'Africa/Cairo')::date)::integer as days,
      cc.trainer_id
    from staff_work w
    join public.clients c on c.workspace_id = p_workspace_id and c.id = w.client_id
    left join client_coach cc on cc.client_id = w.client_id
  ), own_work_all as materialized (
    select *
    from work_enriched
    where trainer_id is null or trainer_id = actor
  ), top_regs as materialized (
    select * from pending_regs
    order by created_at asc, client_id asc
    limit 5
  ), top_inst as materialized (
    select * from due_inst
    where payable_now
    order by due_on asc, obligation_id asc
    limit 4
  ), top_own_work as materialized (
    select * from own_work_all
    order by since_ts asc, client_id asc, kind asc
    limit 3
  ), dup_names as materialized (
    -- Duplicate names across all pending registrations and the visible owner lists.
    select lower(btrim(name)) as norm_name
    from (
      select client_id, name from pending_regs
      union
      select client_id, name from top_inst
      union
      select client_id, name from top_own_work
    ) people
    group by lower(btrim(name))
    having count(*) > 1
  ), trainer_client_counts as materialized (
    select cc.trainer_id, count(*)::integer as clients_cnt
    from client_coach cc
    join public.clients c on c.workspace_id = p_workspace_id and c.id = cc.client_id
    where c.approval_state = 'approved' and c.deletion_state = 'active'
    group by cc.trainer_id
  ), trainer_work as materialized (
    select
      w.trainer_id,
      w.client_id,
      w.name,
      w.kind,
      w.days,
      w.since_day,
      w.since_ts,
      row_number() over (partition by w.trainer_id order by w.since_ts asc, w.client_id asc, w.kind asc) as rn
    from work_enriched w
    where w.trainer_id is not null and w.trainer_id <> actor
  ), trainer_stats as materialized (
    select
      t.trainer_id,
      t.name,
      t.look,
      coalesce(tc.clients_cnt, 0)::integer as clients,
      coalesce(ws.waiting_cnt, 0)::integer as waiting_count,
      ws.oldest_days,
      ws.oldest_ts,
      row_number() over (
        order by
          (coalesce(ws.waiting_cnt, 0) > 0) desc,
          ws.oldest_ts asc nulls last,
          coalesce(ws.waiting_cnt, 0) desc,
          coalesce(tc.clients_cnt, 0) desc,
          t.name asc,
          t.trainer_id asc
      ) as rank_pos
    from active_trainers t
    left join trainer_client_counts tc on tc.trainer_id = t.trainer_id
    left join (
      select
        tw.trainer_id,
        count(*)::integer as waiting_cnt,
        max(tw.days)::integer as oldest_days,
        min(tw.since_ts) as oldest_ts
      from trainer_work tw
      group by tw.trainer_id
    ) ws on ws.trainer_id = t.trainer_id
    where t.trainer_id <> actor
  ), unassigned_cnt as (
    select count(*)::integer as cnt
    from public.clients c
    left join client_coach cc on cc.client_id = c.id
    where c.workspace_id = p_workspace_id
      and c.approval_state = 'approved'
      and c.deletion_state = 'active'
      and cc.client_id is null
  ), counts_you as (
    select
      case when can_approve then (select count(*)::integer from pending_regs) else null::integer end as approvals_c,
      case when can_pay then (select count(*)::integer from due_inst) else null::integer end as payments_c,
      (select count(*)::integer from own_work_all) as works_c
  )
  select jsonb_build_object(
    'status', 'ok',
    'as_of', sampled,
    'today', today,
    'you', jsonb_build_object(
      'count', coalesce(cy.approvals_c, 0) + coalesce(cy.payments_c, 0) + cy.works_c,
      'approvals', cy.approvals_c,
      'payments', cy.payments_c,
      'works', cy.works_c,
      'registrations', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.client_id,
          'client_id', r.client_id,
          'name', r.name,
          'username', case when dn.norm_name is not null then r.username_normalized else null end,
          'days', greatest(0, today - r.signed_up_on)::integer,
          'amount_minor', case when r.amount_minor is not null then r.amount_minor::text else null end,
          'currency', r.currency,
          'package_name', r.package_name,
          'signed_up_on', r.signed_up_on
        ) order by r.created_at asc, r.client_id asc)
        from top_regs r
        left join dup_names dn on dn.norm_name = lower(btrim(r.name))
      ), '[]'::jsonb),
      'installments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', i.obligation_id,
          'client_id', i.client_id,
          'name', i.name,
          'username', case when dn.norm_name is not null then i.username_normalized else null end,
          'days', greatest(0, today - i.due_on)::integer,
          'amount_minor', i.amount_minor::text,
          'currency', i.currency,
          'package_name', i.package_name,
          'part', jsonb_build_array(i.place, i.part_of),
          'due_on', i.due_on,
          'subscription_id', i.subscription_id,
          'seq', i.seq,
          'revision', i.revision,
          'tail_event_id', i.tail_event_id
        ) order by i.due_on asc, i.obligation_id asc)
        from top_inst i
        left join dup_names dn on dn.norm_name = lower(btrim(i.name))
      ), '[]'::jsonb),
      'own_work', coalesce((
        select jsonb_agg(jsonb_build_object(
          'client_id', w.client_id,
          'name', w.name,
          'username', case when dn.norm_name is not null then w.username_normalized else null end,
          'kind', w.kind,
          'days', w.days,
          'since', w.since_day
        ) order by w.since_ts asc, w.client_id asc, w.kind asc)
        from top_own_work w
        left join dup_names dn on dn.norm_name = lower(btrim(w.name))
      ), '[]'::jsonb)
    ),
    'coaches', jsonb_build_object(
      'total_coaches', (select count(*)::integer from trainer_stats),
      'unassigned_clients', (select cnt from unassigned_cnt),
      'waiting_total', coalesce((select sum(waiting_count)::integer from trainer_stats), 0),
      'more', jsonb_build_object(
        'coaches', (select count(*)::integer from trainer_stats where rank_pos > 5),
        'waiting', coalesce((select sum(waiting_count)::integer from trainer_stats where rank_pos > 5), 0)
      ),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', ts.trainer_id,
          'name', ts.name,
          'look', ts.look,
          'clients', ts.clients,
          'waiting_count', ts.waiting_count,
          'oldest_days', ts.oldest_days,
          'oldest_items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'client_id', tw.client_id,
              'name', tw.name,
              'kind', tw.kind,
              'days', tw.days,
              'since', tw.since_day
            ) order by tw.rn asc)
            from trainer_work tw
            where tw.trainer_id = ts.trainer_id and tw.rn <= 4
          ), '[]'::jsonb)
        ) order by ts.rank_pos asc)
        from trainer_stats ts
        where ts.rank_pos <= 5
      ), '[]'::jsonb)
    )
  ) into result
  from counts_you cy;

  return result;
end $function$;

-- ----------------------------------------------------------------------------
-- 2. public.wo_home_month(p_workspace_id uuid)
--    Returns: status, as_of, today, month { month, paid_minor, share_minor,
--    stays_minor, back_minor, previous_minor, unrated[], days[], before[] }.
--    Scoped to [prev_month_start, next_month_start) for <= 300ms at 10k clients.
--    Daily arrays computed as differences of rounded running totals so
--    sum(days) === paid_minor and sum(before) === previous_minor ALWAYS.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_home_month(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  month_start date := date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date;
  prev_month_start date := (date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date) - interval '1 month')::date;
  next_month_start date := (date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date) + interval '1 month')::date;
  can_pay boolean;
  has_earlier_month boolean;
  paid_val bigint;
  share_val bigint;
  back_val bigint;
  prev_val bigint;
  unrated_arr jsonb;
  days_arr jsonb;
  before_arr jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() not in ('workspace_owner'::public.staff_role, 'platform_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');
  if not can_pay then
    return jsonb_build_object(
      'status', 'ok',
      'as_of', sampled,
      'today', today,
      'month', null
    );
  end if;

  -- Check if any financial activity existed before this month (null = first month, '0' = quiet previous month).
  has_earlier_month := exists (
    select 1 from app_private.income_events e
    where e.workspace_id = p_workspace_id
      and e.kind in ('collection', 'correction_reversal')
      and e.recorded_at < (month_start::timestamp at time zone 'Africa/Cairo')
  ) or exists (
    select 1 from public.refund_allocation_events a
    where a.workspace_id = p_workspace_id
      and a.effective_on < month_start
  );

  with events as materialized (
    select
      e.id,
      e.kind,
      e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day,
      e.amount_minor,
      e.commission_minor,
      e.currency::text as currency,
      fx.status as fx_status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp,
      case when e.currency = 'EGP' then e.commission_minor::numeric when fx.status = 'ready' then e.commission_minor * fx.rate end as share_egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.income_rates fx
      on e.currency <> 'EGP' and fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.workspace_id = p_workspace_id
      and e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= (prev_month_start::timestamp at time zone 'Africa/Cairo')
      and e.recorded_at < (next_month_start::timestamp at time zone 'Africa/Cairo')
  ), nothing as materialized (
    select c.id as a, r.id as b
    from events r
    join events c on c.id = r.reverses_event_id
    where r.reverses_event_id is not null
      and date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.fx_status is not distinct from r.fx_status and c.rate is not distinct from r.rate))
  ), dropped as materialized (
    select a as id from nothing
    union
    select b as id from nothing
  ), lines as materialized (
    select
      e.id,
      case e.kind when 'collection' then 'in' else 'undo' end as line_kind,
      e.day,
      e.amount_minor,
      e.currency,
      e.rate,
      e.egp,
      e.share_egp
    from events e
    where not exists (select 1 from dropped d where d.id = e.id)
    union all
    select
      a.id,
      'back' as line_kind,
      a.effective_on as day,
      a.amount_minor,
      a.currency::text as currency,
      r.rate,
      a.amount_minor * r.rate as egp,
      a.commission_minor * r.rate as share_egp
    from public.refund_allocation_events a
    join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
    left join app_private.income_rates fx
      on a.currency <> 'EGP' and fx.workspace_id = a.workspace_id
      and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
    cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
    where a.workspace_id = p_workspace_id
      and a.effective_on >= prev_month_start
      and a.effective_on < next_month_start
  ), cur_totals as (
    select
      coalesce(round(sum(l.egp)), 0)::bigint as paid_minor,
      coalesce(round(sum(l.share_egp)), 0)::bigint as share_minor,
      coalesce(round(sum(-l.egp) filter (where l.line_kind = 'back')), 0)::bigint as back_minor
    from lines l
    where l.day >= month_start and l.day <= today
  ), prev_totals as (
    select coalesce(round(sum(l.egp)), 0)::bigint as prev_minor
    from lines l
    where l.day >= prev_month_start and l.day < month_start
  ), cur_unrated as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'currency', u.currency,
      'amount_minor', u.amt::text,
      'count', u.cnt
    ) order by u.currency), '[]'::jsonb) as val
    from (
      select l.currency, sum(l.amount_minor)::bigint as amt, count(*)::integer as cnt
      from lines l
      where l.day >= month_start and l.day <= today and l.rate is null
      group by l.currency
    ) u
  ), cur_days_raw as (
    select
      gs.d::date as day,
      coalesce(sum(l.egp), 0)::numeric as day_egp
    from generate_series(month_start, today, interval '1 day') gs(d)
    left join lines l on l.day = gs.d::date
    group by gs.d::date
  ), cur_days_cum as (
    select
      day,
      round(sum(day_egp) over (order by day asc))::bigint as cum_rounded
    from cur_days_raw
  ), cur_days_diff as (
    select
      day,
      (cum_rounded - coalesce(lag(cum_rounded) over (order by day asc), 0))::text as delta_minor
    from cur_days_cum
  ), prev_days_raw as (
    select
      gs.d::date as day,
      coalesce(sum(l.egp), 0)::numeric as day_egp
    from generate_series(prev_month_start, (month_start - interval '1 day')::date, interval '1 day') gs(d)
    left join lines l on l.day = gs.d::date
    where has_earlier_month
    group by gs.d::date
  ), prev_days_cum as (
    select
      day,
      round(sum(day_egp) over (order by day asc))::bigint as cum_rounded
    from prev_days_raw
  ), prev_days_diff as (
    select
      day,
      (cum_rounded - coalesce(lag(cum_rounded) over (order by day asc), 0))::text as delta_minor
    from prev_days_cum
  )
  select
    ct.paid_minor,
    ct.share_minor,
    ct.back_minor,
    case when has_earlier_month then pt.prev_minor else null::bigint end,
    cu.val,
    coalesce((select jsonb_agg(d.delta_minor order by d.day asc) from cur_days_diff d), '[]'::jsonb),
    case when has_earlier_month
      then coalesce((select jsonb_agg(d.delta_minor order by d.day asc) from prev_days_diff d), '[]'::jsonb)
      else '[]'::jsonb end
  into paid_val, share_val, back_val, prev_val, unrated_arr, days_arr, before_arr
  from cur_totals ct, prev_totals pt, cur_unrated cu;

  return jsonb_build_object(
    'status', 'ok',
    'as_of', sampled,
    'today', today,
    'month', jsonb_build_object(
      'month', to_char(month_start, 'YYYY-MM'),
      'paid_minor', paid_val::text,
      'share_minor', share_val::text,
      'stays_minor', (paid_val - share_val)::text,
      'back_minor', back_val::text,
      'previous_minor', case when prev_val is not null then prev_val::text else null end,
      'unrated', unrated_arr,
      'days', days_arr,
      'before', before_arr
    )
  );
end $function$;

-- ----------------------------------------------------------------------------
-- 3. public.wo_home_clients(p_workspace_id uuid)
--    Returns: status, as_of, today,
--    ends { window_days: 7, urgent_hours: 72, count, urgent_count, by_day[7] },
--    packs { total_active, items[<=6], other_count, other_packages }.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_home_clients(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() not in ('workspace_owner'::public.staff_role, 'platform_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  with stands as materialized (
    select s.client_id, s.subscription_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
  ), written as materialized (
    -- Latest effective package version per canonical subscription (matches staff_client_directory_v2).
    select distinct on (x.sid) x.sid, x.package_version_id
    from (
      select
        case when joined.one is null then r.subscription_id
          else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid,
        r.package_version_id, r.recorded_at, r.id,
        coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d
          where d.workspace_id = r.workspace_id and d.subscription_id = r.subscription_id and d.renewal_id = r.id
          order by d.revision desc limit 1), r.service_start_date) as start_on
      from public.subscription_renewals r
      left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
      where r.workspace_id = p_workspace_id
      union all
      select app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id),
        u.package_version_id, u.recorded_at, u.id, u.service_start_date
      from public.subscription_upgrades u where u.workspace_id = p_workspace_id
      union all
      select app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id),
        g.package_version_id, g.recorded_at, g.id, g.effective_on
      from public.subscription_package_changes g where g.workspace_id = p_workspace_id
    ) x
    where x.start_on is null or x.start_on <= today
    order by x.sid, x.recorded_at desc, x.id desc
  ), active_people as materialized (
    select
      c.id as client_id,
      c.name,
      c.username_normalized,
      st.subscription_id,
      st.status as sub_status,
      st.end_exclusive,
      coalesce(w.package_version_id, s.package_version_id, c.package_version_id) as pkg_ver_id
    from public.clients c
    join stands st on st.client_id = c.id
    left join public.subscriptions s on s.workspace_id = p_workspace_id and s.id = st.subscription_id
    left join written w on w.sid = st.subscription_id
    where c.workspace_id = p_workspace_id
      and c.approval_state = 'approved'
      and c.deletion_state = 'active'
      and st.status in ('active', 'frozen')
  ), ending_people as materialized (
    -- 7-day Cairo window: start(end_exclusive - 7) <= now < start(end_exclusive)
    -- Last day the client still has = end_exclusive - 1 (today .. today + 6).
    -- Urgent = final 72 hours (now >= start(end_exclusive) - 72 hours).
    select
      ap.subscription_id,
      ap.client_id,
      ap.name,
      ap.username_normalized,
      (ap.end_exclusive - 1) as last_day,
      (sampled >= app_private.f23_cairo_date_start(ap.end_exclusive) - interval '72 hours') as is_urgent,
      pv.name_en as package_name,
      row_number() over (partition by (ap.end_exclusive - 1) order by ap.name asc, ap.client_id asc) as day_rn
    from active_people ap
    left join public.package_versions pv on pv.workspace_id = p_workspace_id and pv.id = ap.pkg_ver_id
    where ap.sub_status = 'active'
      and ap.end_exclusive is not null
      and ap.subscription_id is not null
      and sampled >= app_private.f23_cairo_date_start(ap.end_exclusive - 7)
      and sampled < app_private.f23_cairo_date_start(ap.end_exclusive)
  ), ending_dup_names as materialized (
    select lower(btrim(name)) as norm_name
    from ending_people
    group by lower(btrim(name))
    having count(*) > 1
  ), seven_days as (
    select
      (today + offs)::date as day,
      offs as days_left,
      (sampled >= app_private.f23_cairo_date_start((today + offs + 1)::date) - interval '72 hours') as urgent
    from generate_series(0, 6) as offs
  ), ends_by_day as (
    select
      sd.day,
      sd.days_left,
      sd.urgent,
      count(ep.client_id)::integer as cnt,
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'subscription_id', p.subscription_id,
          'client_id', p.client_id,
          'name', p.name,
          'username', case when dn.norm_name is not null then p.username_normalized else null end,
          'package_name', p.package_name
        ) order by p.day_rn asc)
        from ending_people p
        left join ending_dup_names dn on dn.norm_name = lower(btrim(p.name))
        where p.last_day = sd.day and p.day_rn <= 3
      ), '[]'::jsonb) as people
    from seven_days sd
    left join ending_people ep on ep.last_day = sd.day
    group by sd.day, sd.days_left, sd.urgent
  ), pack_counts as materialized (
    select
      o.package_id,
      pv.name_en,
      nullif(btrim(pv.name_ar), '') as name_ar,
      count(*)::integer as cnt,
      row_number() over (order by count(*) desc, pv.name_en asc, o.package_id asc) as rn
    from active_people ap
    join public.package_versions pv on pv.workspace_id = p_workspace_id and pv.id = ap.pkg_ver_id
    join public.package_offers o on o.workspace_id = pv.workspace_id and o.id = pv.offer_id
    where ap.sub_status = 'active'
    group by o.package_id, pv.name_en, nullif(btrim(pv.name_ar), '')
  )
  select jsonb_build_object(
    'status', 'ok',
    'as_of', sampled,
    'today', today,
    'ends', jsonb_build_object(
      'window_days', 7,
      'urgent_hours', 72,
      'count', (select count(*)::integer from ending_people),
      'urgent_count', (select count(*) filter (where is_urgent)::integer from ending_people),
      'by_day', coalesce((
        select jsonb_agg(jsonb_build_object(
          'day', d.day,
          'days_left', d.days_left,
          'urgent', d.urgent,
          'count', d.cnt,
          'people', d.people
        ) order by d.day asc)
        from ends_by_day d
      ), '[]'::jsonb)
    ),
    'packs', jsonb_build_object(
      'total_active', (select count(*)::integer from active_people where sub_status = 'active'),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'package_id', p.package_id,
          'name_en', p.name_en,
          'name_ar', p.name_ar,
          'count', p.cnt
        ) order by p.rn asc)
        from pack_counts p
        where p.rn <= 6
      ), '[]'::jsonb),
      'other_count', coalesce((select sum(p.cnt)::integer from pack_counts p where p.rn > 6), 0),
      'other_packages', (select count(*)::integer from pack_counts p where p.rn > 6)
    )
  ) into result;

  return result;
end $function$;

REVOKE ALL ON FUNCTION public.wo_home_turns(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wo_home_turns(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.wo_home_month(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wo_home_month(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.wo_home_clients(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wo_home_clients(uuid) TO authenticated;
