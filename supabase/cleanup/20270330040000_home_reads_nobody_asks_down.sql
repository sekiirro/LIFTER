-- Undo of 20270330040000: the two reads and the filter as they were on the Lab.
CREATE OR REPLACE FUNCTION public.wo_home_summary(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  month_start date := date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date;
  can_pay boolean;
  can_approve boolean;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() not in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');
  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');

  with stands as materialized (
    select s.client_id, s.subscription_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
  ), approved_clients as materialized (
    select c.id, c.name, c.approval_state, st.subscription_id, st.status as sub_status, st.end_exclusive
    from public.clients c
    left join stands st on st.client_id = c.id
    where c.workspace_id = p_workspace_id and c.approval_state = 'approved'
  ), active_ids as materialized (
    select id from approved_clients where sub_status = 'active'
  ), pending_approvals as (
    select count(*)::integer as cnt
    from public.clients c
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'
  ), pending_followups as (
    select count(*)::integer as cnt
    from app_private.form_assignment_policies pol
    join public.form_assignments a on a.workspace_id = pol.workspace_id and a.policy_id = pol.id
    join app_private.form_submissions fs on fs.workspace_id = a.workspace_id and fs.assignment_id = a.id
    where pol.workspace_id = p_workspace_id and pol.trigger_kind = 'weekly_checkin'
      and (fs.submitted_at at time zone 'Africa/Cairo')::date between (today - 30) and today
      and fs.submitted_at + interval '24 hours' > sampled
      and not exists (select 1 from app_private.workforce_checkin_transitions tr
        where tr.workspace_id = a.workspace_id and tr.assignment_id = a.id and tr.status = 'Followed Up')
      and not exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = a.workspace_id and d.assignment_id = a.id and r.id is null)
  ), client_work as (
    select ac.id as client_id, ac.name,
      coalesce(pw.cnt, 0) as plans_waiting,
      coalesce(rw.cnt, 0) as pending_replacements
    from approved_clients ac
    left join (
      select p.client_id, count(*)::integer as cnt
      from public.plan_roots p
      where p.workspace_id = p_workspace_id and p.discarded_at is null
        and not exists (select 1 from public.plan_revisions r where r.workspace_id = p_workspace_id and r.plan_id = p.id)
      group by p.client_id
    ) pw on pw.client_id = ac.id
    left join (
      select q.client_id, count(*)::integer as cnt
      from public.food_replacement_requests q
      where q.workspace_id = p_workspace_id and q.status = 'open'
      group by q.client_id
    ) rw on rw.client_id = ac.id
    where coalesce(pw.cnt, 0) > 0 or coalesce(rw.cnt, 0) > 0
  ), expiring_rows as (
    select ac.subscription_id, ac.id as client_id, ac.name,
      app_private.f23_cairo_date_start(ac.end_exclusive) as effective_expiry,
      case when ac.sub_status = 'expired' then 'expired' else 'expiring' end as expiry_state
    from approved_clients ac
    where ac.subscription_id is not null and ac.end_exclusive is not null
      and (ac.sub_status = 'expired'
        or (ac.sub_status = 'active'
          and sampled >= app_private.f23_cairo_date_start(ac.end_exclusive - 7)
          and sampled < app_private.f23_cairo_date_start(ac.end_exclusive)))
    order by ac.name, ac.id
    limit 15
  ), raw_events as materialized (
    select e.id, e.kind, e.reverses_event_id, e.amount_minor, e.commission_minor, e.currency::text as currency,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.recorded_at, s.client_id, o.package_id,
      fx.status as fx_status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp,
      case when e.currency = 'EGP' then e.commission_minor::numeric when fx.status = 'ready' then e.commission_minor * fx.rate end as share_egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join public.package_versions v on v.workspace_id = s.workspace_id and v.id = coalesce(e.package_version_id, s.package_version_id)
    left join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id
    left join app_private.income_rates fx on e.currency <> 'EGP' and fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.workspace_id = p_workspace_id
      and e.kind in ('collection', 'correction_reversal')
  ), nothing as materialized (
    select c.id as a, r.id as b from raw_events r
    join raw_events c on c.id = r.reverses_event_id
    where r.reverses_event_id is not null
      and date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.fx_status is not distinct from r.fx_status and c.rate is not distinct from r.rate))
  ), dropped as materialized (
    select a as id from nothing
    union
    select b as id from nothing
  ), net_lines as materialized (
    select e.id, case e.kind when 'collection' then 'in' else 'undo' end as line_kind,
      e.day, e.recorded_at, e.client_id, e.package_id, e.rate, e.egp, e.share_egp
    from raw_events e
    where not exists (select 1 from dropped d where d.id = e.id)
    union all
    select a.id, 'back', a.effective_on, a.recorded_at, s.client_id, null::uuid,
      r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
    from public.refund_allocation_events a
    join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
    left join app_private.income_rates fx
      on a.currency <> 'EGP' and fx.workspace_id = a.workspace_id
      and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
    cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
    where a.workspace_id = p_workspace_id
  ), monthly_rev as (
    select
      coalesce(round(sum(n.egp)), 0)::bigint as amount_minor,
      coalesce(round(sum(n.share_egp)), 0)::bigint as commission_minor,
      count(*) filter (where n.rate is null)::integer as pending_count,
      count(*)::integer as cnt
    from net_lines n
    where n.day >= month_start and n.day <= today
  ), all_time_rev as (
    select
      coalesce(round(sum(n.egp)), 0)::bigint as amount_minor,
      coalesce(round(sum(n.share_egp)), 0)::bigint as commission_minor,
      count(*) filter (where n.rate is null)::integer as pending_count
    from net_lines n
    where n.day <= today
  ), rev_by_month as (
    select to_char(n.day, 'YYYY-MM') as ym,
      coalesce(round(sum(n.egp)), 0)::bigint as amount_minor,
      coalesce(round(sum(n.share_egp)), 0)::bigint as commission_minor,
      count(*) filter (where n.rate is null)::integer as pending_count
    from net_lines n
    where n.day <= today
    group by 1
    order by 1
  ), active_pkg as (
    select latest.package_id, count(*)::integer as cnt
    from (
      select distinct on (e.client_id) e.client_id, e.package_id
      from raw_events e
      join active_ids a on a.id = e.client_id
      where e.kind = 'collection' and e.package_id is not null
      order by e.client_id, e.recorded_at desc, e.id desc
    ) latest
    group by latest.package_id
  ), latest_pay as materialized (
    select distinct on (e.obligation_id) e.obligation_id, e.kind
    from public.payment_events e
    where can_pay and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), unpaid_inst as materialized (
    select i.subscription_id, i.currency, sum(i.amount_minor)::bigint as unpaid_minor
    from public.subscription_installments i
    left join latest_pay lp on lp.obligation_id = i.id
    where can_pay and i.workspace_id = p_workspace_id
      and lp.kind is distinct from 'collection'
      and not exists (select 1 from public.subscription_obligation_cancellations x
        where x.workspace_id = i.workspace_id and x.obligation_id = i.id)
    group by i.subscription_id, i.currency
  ), unpaid_by_sub as materialized (
    select u.subscription_id, sum(u.unpaid_minor)::bigint as total_unpaid,
      jsonb_agg(jsonb_build_object('currency', u.currency, 'unpaid_minor', u.unpaid_minor::text) order by u.currency) as by_currency
    from unpaid_inst u
    group by u.subscription_id
  ), ended_roots as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from app_private.ending_refunds r where can_pay and r.workspace_id = p_workspace_id
  ), bounded_payments as (
    select c.id as client_id, s.id as subscription_id, c.name, c.approval_state,
      pv.name_en as package_name,
      coalesce(s.price_minor, l.price_minor, m.price_minor, 0)::bigint as price_minor,
      coalesce(s.currency, l.currency, m.currency, 'EGP') as currency,
      coalesce(ub.by_currency, '[]'::jsonb) as unpaid_by_currency,
      case
        when c.approval_state is distinct from 'approved' then 'notApproved'
        when coalesce(ub.total_unpaid, 0) > 0 then 'installment'
        when s.id is not null and exists (
          select 1 from ended_roots er
          where er.root_sub_id = app_private.f19_resolve_subscription_id(p_workspace_id, s.id)
        ) and app_private.f22_refund_scope(p_workspace_id, s.id) = 'full' then 'refunded'
        else 'paid'
      end as payment_status,
      case when coalesce(ub.total_unpaid, 0) > 0 then 0
        when c.approval_state is distinct from 'approved' then 1 else 2 end as prio,
      coalesce(s.id, c.id) as sort_id
    from public.clients c
    left join public.subscriptions s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join unpaid_by_sub ub on ub.subscription_id = s.id
    left join public.package_versions pv on pv.workspace_id = c.workspace_id and pv.id = coalesce(s.package_version_id, c.package_version_id)
    where can_pay and c.workspace_id = p_workspace_id
    order by prio asc, sort_id asc
    limit 8
  ), payment_total as (
    select count(*)::integer as cnt from public.clients c where can_pay and c.workspace_id = p_workspace_id
  ), unpaid_totals as (
    select coalesce(jsonb_agg(jsonb_build_object('currency', u.currency, 'unpaid_minor', u.amt::text) order by u.currency), '[]'::jsonb) as val
    from (select currency, sum(unpaid_minor)::bigint as amt from unpaid_inst group by currency) u
  ), pay_counts as (
    select count(distinct subscription_id)::integer as installment_clients
    from unpaid_inst where unpaid_minor > 0
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', today,
    'active_clients_count', (select count(*)::integer from active_ids),
    'pending_approvals_count', case when can_approve then (select cnt from pending_approvals) else null end,
    'pending_followups_count', (select cnt from pending_followups),
    'active_by_package', coalesce((select jsonb_agg(jsonb_build_object('package_id', package_id, 'count', cnt) order by cnt desc, package_id) from active_pkg), '[]'::jsonb),
    'client_work', coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', cw.client_id, 'name', cw.name,
      'plans_waiting_for_delivery', cw.plans_waiting,
      'pending_food_replacements', cw.pending_replacements
    ) order by cw.name, cw.client_id) from client_work cw), '[]'::jsonb),
    'expiring', coalesce((select jsonb_agg(jsonb_build_object(
      'subscription_id', e.subscription_id, 'client_id', e.client_id, 'name', e.name,
      'effective_expiry', e.effective_expiry, 'expiry_state', e.expiry_state
    )) from expiring_rows e), '[]'::jsonb),
    'monthly_revenue', (select jsonb_build_object('amount_minor', amount_minor::text, 'commission_minor', commission_minor::text, 'pending_count', pending_count, 'has_collections', cnt > 0) from monthly_rev),
    'all_time_revenue', (select jsonb_build_object('amount_minor', amount_minor::text, 'commission_minor', commission_minor::text, 'pending_count', pending_count) from all_time_rev),
    'revenue_by_month', coalesce((select jsonb_agg(jsonb_build_object('month', ym, 'amount_minor', amount_minor::text, 'commission_minor', commission_minor::text, 'pending_count', pending_count) order by ym) from rev_by_month), '[]'::jsonb),
    'payment_items', case when can_pay then coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', bp.client_id, 'subscription_id', bp.subscription_id, 'name', bp.name,
      'package_name', bp.package_name, 'approval_state', bp.approval_state,
      'payment_status', bp.payment_status, 'price_minor', bp.price_minor::text,
      'currency', bp.currency, 'unpaid_by_currency', case when bp.subscription_id is null then '[]'::jsonb else bp.unpaid_by_currency end
    ) order by bp.prio, bp.sort_id) from bounded_payments bp), '[]'::jsonb) else null end,
    'payment_summary', case when can_pay then jsonb_build_object(
      'total_count', (select cnt from payment_total),
      'installment_clients', (select installment_clients from pay_counts),
      'unpaid_totals', (select val from unpaid_totals)
    ) else null end
  ) into result;

  return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.wo_home_payments_page(p_workspace_id uuid, p_search text DEFAULT NULL::text, p_sort_key text DEFAULT NULL::text, p_sort_dir text DEFAULT 'asc'::text, p_page integer DEFAULT 1, p_page_size integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  needle text;
  result jsonb;
begin
  if not app_private.f12_u5_authorized(p_workspace_id, 'record_payment') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if (p_sort_key is not null and p_sort_key not in ('client', 'package', 'amount', 'outstanding', 'status'))
    or p_sort_dir not in ('asc', 'desc')
    or p_page is null or p_page < 1 or p_page > 10000
    or p_page_size is null or p_page_size not between 1 and 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with latest_pay as materialized (
    select distinct on (e.obligation_id) e.obligation_id, e.kind
    from public.payment_events e
    where e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled as materialized (
    select x.obligation_id
    from public.subscription_obligation_cancellations x
    where x.workspace_id = p_workspace_id
  ), unpaid_inst as materialized (
    select i.subscription_id, i.currency, sum(i.amount_minor)::bigint as unpaid_minor
    from public.subscription_installments i
    left join latest_pay lp on lp.obligation_id = i.id
    left join cancelled co on co.obligation_id = i.id
    where i.workspace_id = p_workspace_id
      and lp.kind is distinct from 'collection'
      and co.obligation_id is null
    group by i.subscription_id, i.currency
  ), unpaid_by_sub as materialized (
    select u.subscription_id, sum(u.unpaid_minor)::bigint as total_unpaid,
      jsonb_agg(jsonb_build_object('currency', u.currency, 'unpaid_minor', u.unpaid_minor::text) order by u.currency) as by_currency
    from unpaid_inst u
    group by u.subscription_id
  ), ended_roots as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from app_private.ending_refunds r where r.workspace_id = p_workspace_id
  ), base as materialized (
    select c.id as client_id, s.id as subscription_id, c.name, c.approval_state,
      pv.name_en as package_name,
      coalesce(s.price_minor, l.price_minor, m.price_minor, 0)::bigint as price_minor,
      coalesce(s.currency, l.currency, m.currency, 'EGP') as currency,
      coalesce(ub.total_unpaid, 0)::bigint as total_unpaid,
      coalesce(ub.by_currency, '[]'::jsonb) as unpaid_by_currency,
      case
        when c.approval_state is distinct from 'approved' then 'notApproved'
        when coalesce(ub.total_unpaid, 0) > 0 then 'installment'
        when s.id is not null and exists (
          select 1 from ended_roots er
          where er.root_sub_id = app_private.f19_resolve_subscription_id(p_workspace_id, s.id)
        ) and app_private.f22_refund_scope(p_workspace_id, s.id) = 'full' then 'refunded'
        else 'paid'
      end as payment_status,
      case when coalesce(ub.total_unpaid, 0) > 0 then 0
        when c.approval_state is distinct from 'approved' then 1 else 2 end as default_prio,
      coalesce(s.id, c.id) as sort_id
    from public.clients c
    left join public.subscriptions s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join unpaid_by_sub ub on ub.subscription_id = s.id
    left join public.package_versions pv on pv.workspace_id = c.workspace_id and pv.id = coalesce(s.package_version_id, c.package_version_id)
    where c.workspace_id = p_workspace_id
  ), filtered as materialized (
    select b.* from base b
    where needle is null or b.name ilike needle or coalesce(b.package_name, '') ilike needle
  ), page_rows as (
    select f.*, row_number() over (order by
      case when p_sort_key = 'client' and p_sort_dir = 'asc' then lower(f.name) end asc,
      case when p_sort_key = 'client' and p_sort_dir = 'desc' then lower(f.name) end desc,
      case when p_sort_key = 'package' and p_sort_dir = 'asc' then lower(coalesce(f.package_name, '')) end asc,
      case when p_sort_key = 'package' and p_sort_dir = 'desc' then lower(coalesce(f.package_name, '')) end desc,
      case when p_sort_key = 'amount' and p_sort_dir = 'asc' then f.price_minor end asc,
      case when p_sort_key = 'amount' and p_sort_dir = 'desc' then f.price_minor end desc,
      case when p_sort_key = 'outstanding' and p_sort_dir = 'asc' then f.total_unpaid end asc,
      case when p_sort_key = 'outstanding' and p_sort_dir = 'desc' then f.total_unpaid end desc,
      case when p_sort_key = 'status' and p_sort_dir = 'asc' then f.payment_status end asc,
      case when p_sort_key = 'status' and p_sort_dir = 'desc' then f.payment_status end desc,
      case when p_sort_key is null then f.default_prio end asc,
      f.sort_id asc
    ) as rn
    from filtered f
    order by
      case when p_sort_key = 'client' and p_sort_dir = 'asc' then lower(f.name) end asc,
      case when p_sort_key = 'client' and p_sort_dir = 'desc' then lower(f.name) end desc,
      case when p_sort_key = 'package' and p_sort_dir = 'asc' then lower(coalesce(f.package_name, '')) end asc,
      case when p_sort_key = 'package' and p_sort_dir = 'desc' then lower(coalesce(f.package_name, '')) end desc,
      case when p_sort_key = 'amount' and p_sort_dir = 'asc' then f.price_minor end asc,
      case when p_sort_key = 'amount' and p_sort_dir = 'desc' then f.price_minor end desc,
      case when p_sort_key = 'outstanding' and p_sort_dir = 'asc' then f.total_unpaid end asc,
      case when p_sort_key = 'outstanding' and p_sort_dir = 'desc' then f.total_unpaid end desc,
      case when p_sort_key = 'status' and p_sort_dir = 'asc' then f.payment_status end asc,
      case when p_sort_key = 'status' and p_sort_dir = 'desc' then f.payment_status end desc,
      case when p_sort_key is null then f.default_prio end asc,
      f.sort_id asc
    offset (p_page - 1) * p_page_size
    limit p_page_size
  )
  select jsonb_build_object(
    'status', 'ok',
    'page', p_page,
    'page_size', p_page_size,
    'total_count', (select count(*)::integer from base),
    'matched_count', (select count(*)::integer from filtered),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'client_id', p.client_id,
        'subscription_id', p.subscription_id,
        'name', p.name,
        'package_name', p.package_name,
        'approval_state', p.approval_state,
        'payment_status', p.payment_status,
        'price_minor', p.price_minor::text,
        'currency', p.currency,
        'unpaid_by_currency', case when p.subscription_id is null then '[]'::jsonb else p.unpaid_by_currency end
      ) order by p.rn)
      from page_rows p
    ), '[]'::jsonb)
  ) into result;

  return result;
end $function$
;
alter function public.wo_home_summary(uuid) owner to postgres;
revoke all on function public.wo_home_summary(uuid) from public, anon, service_role;
grant execute on function public.wo_home_summary(uuid) to authenticated;
alter function public.wo_home_payments_page(uuid, text, text, text, integer, integer) owner to postgres;
revoke all on function public.wo_home_payments_page(uuid, text, text, text, integer, integer) from public, anon, service_role;
grant execute on function public.wo_home_payments_page(uuid, text, text, text, integer, integer) to authenticated;
CREATE OR REPLACE FUNCTION public.staff_client_directory(p_workspace_id uuid, p_search text DEFAULT NULL::text, p_approval_state text DEFAULT NULL::text, p_subscription_status text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_assignment text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  needle text;
  rows jsonb;
  more boolean;
  actor uuid := auth.uid();
  can_assign boolean;
  code_needle text;
  username_needle text;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  can_assign := actor is not null and (
    app_private.is_platform_owner()
    or exists (
      select 1 from public.workspace_memberships m
      join public.staff_profiles p on p.user_id = m.user_id
      where m.workspace_id = p_workspace_id and m.user_id = actor
        and m.revoked_at is null and p.role = 'workspace_owner'
    )
  );
  if p_subscription_status = 'home_expiry' and not can_assign then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  code_needle := case when can_assign then app_private.normalize_client_code(p_search) end;
  if can_assign and p_assignment is not null
    and p_assignment not in ('assigned', 'unassigned') then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000
    or (p_search is not null and char_length(p_search) > 100)
    or (p_approval_state is not null
      and p_approval_state not in ('pending-approval', 'approved', 'rejected'))
    or (p_subscription_status is not null and p_subscription_status not in
      ('awaiting_activation', 'future', 'active', 'frozen', 'expired', 'refunded', 'expiring', 'home_expiry')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  username_needle := case when nullif(btrim(p_search), '') is not null then
    '%' || replace(replace(replace(lower(normalize(btrim(p_search), NFKC)), chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
  end;

  with stands as materialized (
    select s.client_id, s.subscription_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
  ), coached as materialized (
    select distinct a.client_id
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where can_assign and a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
  ), ended_subs as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from app_private.ending_refunds r where r.workspace_id = p_workspace_id
  ), any_refund_subs as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from public.refund_operations r where r.workspace_id = p_workspace_id
  ), matched as (
    select c.id, c.name, c.approval_state,
      st.subscription_id, st.status as sub_status, st.end_exclusive,
      case when st.subscription_id is null then null
        when es.root_sub_id is not null then app_private.f22_refund_scope(p_workspace_id, st.subscription_id)
        when ar.root_sub_id is not null then 'partial'
        else null end as refund_scope,
      case when can_assign then app_private.format_client_code(c.client_code) end as client_code,
      case when can_assign and c.approval_state = 'approved' then
        case when ch.client_id is null then 'unassigned' else 'assigned' end
      end as assignment
    from public.clients c
    left join stands st on st.client_id = c.id
    left join coached ch on ch.client_id = c.id
    left join ended_subs es on es.root_sub_id = st.subscription_id
    left join any_refund_subs ar on ar.root_sub_id = st.subscription_id
    where c.workspace_id = p_workspace_id
      and (needle is null or c.name ilike needle or c.email_normalized ilike needle
        or c.phone_e164 like needle or c.username_normalized ilike username_needle
        or (code_needle is not null and c.client_code = code_needle))
      and (p_approval_state is null or c.approval_state = p_approval_state)
  ), bucketed as (
    select m.*,
      case
        when m.sub_status = 'expired' then 'expired'
        when m.sub_status in ('future', 'active', 'frozen')
          and m.end_exclusive is not null
          and app_private.f23_cairo_date_start(m.end_exclusive) >= sampled
          and app_private.f23_cairo_date_start(m.end_exclusive) < sampled + interval '72 hours'
          then 'expiring'
        else null
      end as expiry_bucket
    from matched m
  ), filtered as (
    select m.* from bucketed m
    where (not can_assign or p_assignment is null or m.assignment = p_assignment)
      and (p_subscription_status is null
        or (p_subscription_status = 'expiring' and m.expiry_bucket = 'expiring')
        or (p_subscription_status = 'home_expiry' and
          (m.sub_status = 'expired' or (m.sub_status = 'active' and m.expiry_bucket = 'expiring')))
        or (p_subscription_status not in ('expiring', 'home_expiry')
          and m.sub_status = p_subscription_status
          and (p_subscription_status <> 'refunded' or m.refund_scope = 'full')))
    order by m.name, m.id offset p_offset limit p_limit + 1
  ), numbered as (
    select row_number() over (order by f.name, f.id) as rn, f.* from filtered f
  ), page_ids as materialized (
    select id from numbered where rn <= p_limit
  ), plans_w as materialized (
    select p.client_id, count(*)::integer as cnt
    from public.plan_roots p
    where p.workspace_id = p_workspace_id and p.client_id in (select id from page_ids)
      and p.discarded_at is null
      and not exists (select 1 from public.plan_revisions r where r.workspace_id = p.workspace_id and r.plan_id = p.id)
    group by p.client_id
  ), repl_w as materialized (
    select q.client_id, count(*)::integer as cnt
    from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.client_id in (select id from page_ids) and q.status = 'open'
    group by q.client_id
  ), ci_w as materialized (
    select a.client_id, count(*)::integer as cnt
    from app_private.form_submissions s
    join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where s.workspace_id = p_workspace_id and a.client_id in (select id from page_ids)
      and s.submitted_at >= sampled - interval '7 days'
    group by a.client_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'client_id', n.id, 'name', n.name, 'approval_state', n.approval_state,
      'subscription_status', n.sub_status, 'refund_scope', case when n.sub_status = 'refunded' then n.refund_scope end,
      'expiry_bucket', n.expiry_bucket,
      'plans_waiting_for_delivery', coalesce(pw.cnt, 0),
      'pending_food_replacements', coalesce(rw.cnt, 0),
      'new_check_ins', coalesce(cw.cnt, 0))
      || case when p_subscription_status = 'home_expiry' then jsonb_build_object(
        'subscription_id', n.subscription_id,
        'effective_expiry', case when n.end_exclusive is not null then app_private.f23_cairo_date_start(n.end_exclusive) end,
        'expiry_state', case when n.sub_status = 'expired' then 'expired' else 'expiring' end)
        else '{}'::jsonb end
      || case when can_assign then jsonb_build_object('assignment', n.assignment,
        'client_code', n.client_code) else '{}'::jsonb end order by n.rn)
      filter (where n.rn <= p_limit), '[]'::jsonb), count(*) > p_limit
    into rows, more
  from numbered n
  left join plans_w pw on pw.client_id = n.id
  left join repl_w rw on rw.client_id = n.id
  left join ci_w cw on cw.client_id = n.id;

  return jsonb_build_object('status', 'ok', 'clients', rows, 'has_more', more);
end $function$;
notify pgrst, 'reload schema';
delete from supabase_migrations.schema_migrations where version = '20270330040000';
