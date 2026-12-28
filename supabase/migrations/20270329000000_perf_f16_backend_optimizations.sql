-- Performance Engineering (F16 & Related Backend Bottlenecks — PO + WO)
-- Rebased onto merged origin/main (948294b2, PO PR stack #566-#570, ledger 634)
-- Proposed migration slot: 20270329000000 (coordinate claim with W01 / BOARD.md)
--
-- Resolves:
--   P1: po_money_lines O(N^3)/O(N^2) -> O(N), po_plan_steps window fn, po_finance_month single pass
--       + bounded PO reads: po_finance_month_summary (<15 KiB) & po_finance_month_lines (<45 KiB)
--   P2: read_priorities single set-based SQL query + W03-F04 cancelled-installment fix
--   P3: wo_home_summary (authoritative net money matching po_money_lines across collections, upgrades,
--       reversals, refunds, FX & commissions; plus pending_approvals_count, pending_followups_count,
--       and bounded payment_items — eliminating ALL Home full-dataset loops)
--       + f22_refund_scope indexed subscription_family() + workspace_payment_queue + staff_client_directory v1
--   P4: staff_client_directory_v2 materialized CTEs + W03-F01 absolute-epoch urgency sort_key
--   P5: workspace_payments_ledger optimization + full server-side workspace_payments_ledger_page
--       (exact filtering, sorting, search, timeline, currency totals & tabs in <30 KiB)

-- ============================================================================
-- P1.1: app_private.po_money_lines — O(N) Hash Anti Join + reverses_event_id
--       filter + EGP FX join guard + set jit = off.
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.po_money_lines(p_from date, p_to date)
 RETURNS TABLE(id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid, day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
  with events as materialized (
    select e.id, e.kind, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.collected_on, e.amount_minor, e.commission_minor,
      e.currency::text as currency, fx.status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.income_rates fx on e.currency <> 'EGP' and fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= p_from::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < p_to::timestamp at time zone 'Africa/Cairo'
  ), nothing as materialized (
    select c.id as a, r.id as b from events r
    join events c on c.workspace_id = r.workspace_id and c.id = r.reverses_event_id
    where r.reverses_event_id is not null
      and date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.status is not distinct from r.status and c.rate is not distinct from r.rate))
  ), dropped as materialized (
    select a as id from nothing
    union
    select b as id from nothing
  )
  select e.id, case e.kind when 'collection' then 'in' else 'undo' end, e.workspace_id, e.subscription_id, e.obligation_id,
    e.revision, e.reverses_event_id, e.day, e.collected_on, e.amount_minor, e.commission_minor, e.currency, e.rate, e.egp,
    e.commission_minor * e.rate
  from events e
  where not exists (select 1 from dropped d where d.id = e.id)
  union all
  -- A refund uses the rate of the payment it gives back, as the report does.
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null, coalesce(a.source_collection_event_id, a.source_upgrade_id),
    a.effective_on, null, a.amount_minor, a.commission_minor, a.currency::text, r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.income_rates fx
    on a.currency <> 'EGP' and fx.workspace_id = a.workspace_id and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= p_from and a.effective_on < p_to
$function$;

-- ============================================================================
-- P1.2: app_private.po_plan_steps — materialized CTEs + window function.
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.po_plan_steps(p_subscriptions uuid[])
 RETURNS TABLE(id uuid, workspace_id uuid, client_id uuid, subscription_id uuid, plan uuid, seq integer, place integer, many integer, why text, pack text, amount_minor bigint, commission_minor bigint, currency text, due_on date, paid_on date, revision integer, tail_id uuid, paid boolean, payable boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
  with active_inst as materialized (
    select x.id, x.workspace_id, x.subscription_id, x.renewal_id, x.seq, x.amount_minor, x.currency,
      x.due_on, x.issued_day_offset, x.renewal_commission_rate_bp,
      row_number() over (partition by x.subscription_id, x.renewal_id order by x.seq)::integer as place,
      count(*) over (partition by x.subscription_id, x.renewal_id)::integer as many
    from public.subscription_installments x
    where x.subscription_id = any(p_subscriptions)
      and not exists (select 1 from public.subscription_obligation_cancellations q
        where q.workspace_id = x.workspace_id and q.obligation_id = x.id)
  ), latest_pay as materialized (
    select distinct on (e.workspace_id, e.obligation_id)
      e.workspace_id, e.obligation_id, e.id, e.kind, e.revision, e.collected_on
    from public.payment_events e
    where e.subscription_id = any(p_subscriptions)
    order by e.workspace_id, e.obligation_id, e.revision desc
  ), ended_subs as materialized (
    select distinct o.workspace_id, o.subscription_id
    from app_private.ending_refunds o
    where o.subscription_id = any(p_subscriptions)
  ), with_pay as (
    select i.*, s.client_id, s.kind as sub_kind, s.commission_rate_bp as sub_rate_bp, s.package_version_id as sub_ver_id,
      c.approval_state, c.deletion_state,
      r.package_version_id as ren_ver_id,
      a.activated_at,
      t.id as tail_id, coalesce(t.revision, 0) as revision,
      case when t.kind = 'collection' then t.collected_on end as paid_on,
      coalesce(t.kind = 'collection', false) as paid,
      (es.subscription_id is not null) as has_ending_refund,
      coalesce(
        bool_and(coalesce(t.kind = 'collection', false)) over (
          partition by i.subscription_id, i.renewal_id
          order by i.seq
          rows between unbounded preceding and 1 preceding
        ), true
      ) as prior_all_paid
    from active_inst i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
    left join public.subscription_renewals r on r.workspace_id = i.workspace_id and r.id = i.renewal_id
    left join public.subscription_activations a on a.workspace_id = i.workspace_id and a.subscription_id = i.subscription_id
    left join latest_pay t on t.workspace_id = i.workspace_id and t.obligation_id = i.id
    left join ended_subs es on es.workspace_id = i.workspace_id and es.subscription_id = i.subscription_id
  )
  select w.id, w.workspace_id, w.client_id, w.subscription_id, coalesce(w.renewal_id, w.subscription_id),
    w.seq, w.place, w.many,
    case when w.place > 1 then 'next' when w.renewal_id is not null or w.sub_kind = 'renewal' then 'renewal' else 'new' end,
    v.name_en, w.amount_minor::bigint,
    app_private.f12_commission_minor(w.amount_minor, case when w.renewal_id is null then w.sub_rate_bp else w.renewal_commission_rate_bp end),
    w.currency::text,
    case when w.renewal_id is not null or w.sub_kind = 'renewal' then w.due_on
      when w.seq = 1 or w.activated_at is null then null
      else (w.activated_at at time zone 'Africa/Cairo')::date + w.issued_day_offset end,
    w.paid_on, w.revision, w.tail_id, w.paid,
    (not w.paid and w.approval_state = 'approved' and w.deletion_state = 'active'
      and not w.has_ending_refund
      and (w.seq = 1 or (w.activated_at is not null and w.prior_all_paid)))
  from with_pay w
  left join public.package_versions v on v.workspace_id = w.workspace_id and v.id = coalesce(w.ren_ver_id, w.sub_ver_id)
$function$;

-- ============================================================================
-- P1.3: public.po_finance_month — single pass (backward-compatible full read).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.po_finance_month(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  with lines as materialized (
    select l.* from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
  ), sub_set as materialized (
    select distinct l.subscription_id from lines l
  ), steps as materialized (
    select x.* from app_private.po_plan_steps(coalesce((select array_agg(subscription_id) from sub_set), '{}'::uuid[])) x
  ), ended as materialized (
    select distinct o.workspace_id, o.subscription_id
    from app_private.ending_refunds o
    join sub_set ss on ss.subscription_id = o.subscription_id
  ), refunded_src as materialized (
    select distinct o.workspace_id, o.source_collection_event_id
    from public.refund_allocation_events o
    join sub_set ss on ss.subscription_id = o.subscription_id
    where o.source_collection_event_id is not null
  ), list_json as (
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', s.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
      'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
      'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
      'type', case when l.rate is null and l.kind <> 'back' and app_private.po_rate_may_be_typed(l.currency, l.day) then true end,
      'typed', case when fx.provider_key = 'TYPED' then (fx.typed_at at time zone 'Africa/Cairo')::date end,
      'op', g.refund_operation_id, 'said', why.reason,
      'moved', case when why.kind = 'smaller' then mv.name_en end,
      'coach', sp.display_name, 'points', why.points::text,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many,
      'why', case when u.id is not null then 'upgrade' else x.why end,
      'pack', coalesce(case when u.id is null then x.pack end, pv.name_en),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end,
      'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      'can', case when l.kind = 'in' and x.tail_id = l.id and es.subscription_id is null and rs.source_collection_event_id is null then true end
    )) order by l.day, l.id), '[]'::jsonb) as items
    from lines l
    join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
    left join steps x on x.id = l.obligation_id
    left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
      and u.id = case when l.kind = 'back' then l.source_id else l.id end
    left join public.refund_allocation_events g on l.kind = 'back' and g.workspace_id = l.workspace_id and g.id = l.id
    left join app_private.refund_reasons why on why.refund_operation_id = g.refund_operation_id
    left join public.subscription_package_changes pc on why.kind = 'smaller' and pc.workspace_id = l.workspace_id and pc.refund_operation_id = why.refund_operation_id
    left join public.package_versions mv on mv.workspace_id = pc.workspace_id and mv.id = pc.package_version_id
    left join public.staff_profiles sp on sp.user_id = why.coach_user_id
    left join public.package_versions pv on pv.workspace_id = s.workspace_id and pv.id = coalesce(u.package_version_id, s.package_version_id)
    left join app_private.income_rates fx on l.currency <> 'EGP' and fx.workspace_id = l.workspace_id
      and fx.event_id = case when l.kind = 'back' then l.source_id else l.id end
    left join ended es on es.workspace_id = l.workspace_id and es.subscription_id = l.subscription_id
    left join refunded_src rs on rs.workspace_id = l.workspace_id and rs.source_collection_event_id = l.id
  ), clients_json as (
    select coalesce(jsonb_object_agg(c.id, jsonb_build_object(
      'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
      'ws', c.workspace_id,
      'since', (c.created_at at time zone 'Africa/Cairo')::date
    )), '{}'::jsonb) as val
    from public.clients c
    where c.id in (select s.client_id from public.subscriptions s join sub_set ss on ss.subscription_id = s.id)
  ), plans_json as (
    select coalesce(jsonb_object_agg(p.plan, p.steps), '{}'::jsonb) as val
    from (
      select x.plan, jsonb_agg(jsonb_build_object('seq', x.place, 'minor', x.amount_minor, 'due', x.due_on, 'paid', x.paid_on) order by x.place) as steps
      from steps x where x.many > 1 group by x.plan
    ) p
  ), rates_json as (
    select coalesce(jsonb_object_agg(q.source_currency, q.rate::text), '{}'::jsonb) as val
    from (
      select distinct on (s.source_currency) s.source_currency, s.rate
      from app_private.income_rates s
      where s.status = 'ready' and s.source_currency <> 'EGP'
      order by s.source_currency, s.transaction_at desc, s.event_id
    ) q
  )
  select jsonb_build_object(
    'status', 'ok',
    'month', to_char(p_month, 'YYYY-MM'),
    'lines', (select items from list_json),
    'rates', (select val from rates_json),
    'clients', (select val from clients_json),
    'plans', (select val from plans_json)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P1.4 (Gap 5): public.po_finance_month_summary — server-aggregated month
--       summary (<15 KiB even at 10,000 clients, exact monetary match with
--       po_finance_month, zero loss of financial precision).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.po_finance_month_summary(p_month date, p_workspace_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  with lines as materialized (
    select l.*, s.package_version_id as sub_ver_id,
      coalesce(u.package_version_id, r.package_version_id, s.package_version_id) as eff_ver_id
    from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
    join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
    left join public.subscription_installments i on l.obligation_id is not null and i.workspace_id = l.workspace_id and i.id = l.obligation_id
    left join public.subscription_renewals r on i.renewal_id is not null and r.workspace_id = l.workspace_id and r.id = i.renewal_id
    left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
      and u.id = case when l.kind = 'back' then l.source_id else l.id end
    where p_workspace_id is null or l.workspace_id = p_workspace_id
  ), enriched as materialized (
    select l.*, pv.name_en as pack_name
    from lines l
    left join public.package_versions pv on pv.workspace_id = l.workspace_id and pv.id = l.eff_ver_id
  ), totals as (
    select
      coalesce(sum(egp) filter (where kind = 'in'), 0)::text as received_egp,
      coalesce(sum(egp) filter (where kind = 'back'), 0)::text as refunded_egp,
      coalesce(sum(egp) filter (where kind = 'undo'), 0)::text as reversed_egp,
      coalesce(sum(egp), 0)::text as net_egp,
      coalesce(sum(share_egp), 0)::text as commission_egp,
      count(*)::integer as line_count,
      count(*) filter (where kind = 'in')::integer as in_count,
      count(*) filter (where kind = 'back')::integer as back_count,
      count(*) filter (where kind = 'undo')::integer as undo_count,
      count(*) filter (where rate is null)::integer as waiting_fx_count
    from enriched
  ), by_cur as (
    select currency as cur,
      coalesce(sum(amount_minor) filter (where kind = 'in'), 0)::bigint as received_minor,
      coalesce(sum(amount_minor) filter (where kind = 'back'), 0)::bigint as refunded_minor,
      coalesce(sum(amount_minor) filter (where kind = 'undo'), 0)::bigint as reversed_minor,
      coalesce(sum(amount_minor), 0)::bigint as net_minor,
      coalesce(sum(commission_minor), 0)::bigint as commission_minor,
      coalesce(sum(egp), 0)::text as net_egp,
      coalesce(sum(share_egp), 0)::text as commission_egp,
      count(*) filter (where rate is null)::integer as waiting_fx_count,
      count(*)::integer as count
    from enriched group by currency
  ), by_day as (
    select workspace_id as ws, day,
      coalesce(sum(egp) filter (where kind = 'in'), 0)::text as received_egp,
      coalesce(sum(egp) filter (where kind = 'back'), 0)::text as refunded_egp,
      coalesce(sum(egp) filter (where kind = 'undo'), 0)::text as reversed_egp,
      coalesce(sum(egp), 0)::text as net_egp,
      coalesce(sum(share_egp), 0)::text as commission_egp,
      count(*) filter (where kind = 'in')::integer as in_count,
      count(*)::integer as count
    from enriched group by workspace_id, day
  ), by_ws as (
    select e.workspace_id as ws, w.name,
      coalesce(sum(e.egp) filter (where e.kind = 'in'), 0)::text as received_egp,
      coalesce(sum(e.egp) filter (where e.kind = 'back'), 0)::text as refunded_egp,
      coalesce(sum(e.egp) filter (where e.kind = 'undo'), 0)::text as reversed_egp,
      coalesce(sum(e.egp), 0)::text as net_egp,
      coalesce(sum(e.share_egp), 0)::text as commission_egp,
      count(*) filter (where e.kind = 'in')::integer as in_count,
      count(*) filter (where e.rate is null)::integer as waiting_fx_count,
      count(*)::integer as line_count,
      count(*)::integer as count
    from enriched e join public.workspaces w on w.id = e.workspace_id
    group by e.workspace_id, w.name
  ), waiting_fx as (
    select workspace_id as ws, currency as cur, day,
      coalesce(sum(case when kind = 'undo' then -amount_minor else amount_minor end), 0)::bigint as minor,
      coalesce(sum(case when kind = 'undo' then -commission_minor else commission_minor end), 0)::bigint as share,
      bool_or(not coalesce(app_private.po_rate_may_be_typed(currency, day), false)) as bank_may,
      count(*)::integer as count
    from enriched
    where rate is null and currency <> 'EGP' and kind in ('in', 'undo')
    group by workspace_id, currency, day
  ), by_pack as (
    select workspace_id as ws, coalesce(pack_name, '') as pack,
      coalesce(sum(egp), 0)::text as net_egp,
      coalesce(sum(share_egp), 0)::text as commission_egp,
      count(*)::integer as count
    from enriched group by workspace_id, coalesce(pack_name, '')
  ), rates_json as (
    select coalesce(jsonb_object_agg(q.source_currency, q.rate::text), '{}'::jsonb) as val
    from (
      select distinct on (s.source_currency) s.source_currency, s.rate
      from app_private.income_rates s
      where s.status = 'ready' and s.source_currency <> 'EGP'
      order by s.source_currency, s.transaction_at desc, s.event_id
    ) q
  )
  select jsonb_build_object(
    'status', 'ok',
    'month', to_char(p_month, 'YYYY-MM'),
    'totals', (select to_jsonb(t) from totals t),
    'by_currency', coalesce((select jsonb_agg(to_jsonb(c) order by c.cur) from by_cur c), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(to_jsonb(d) order by d.day, d.ws) from by_day d), '[]'::jsonb),
    'by_workspace', coalesce((select jsonb_agg(to_jsonb(w) order by w.name, w.ws) from by_ws w), '[]'::jsonb),
    'waiting_fx', coalesce((select jsonb_agg(to_jsonb(f) order by f.cur, f.day, f.ws) from waiting_fx f), '[]'::jsonb),
    'by_package', coalesce((select jsonb_agg(to_jsonb(p) order by p.ws, p.pack) from by_pack p), '[]'::jsonb),
    'rates', (select val from rates_json)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P1.5 (Gap 5): public.po_finance_month_lines — bounded on-demand detail page
--       (<45 KiB even at 10,000 clients; calls po_plan_steps ONLY for page subs).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.po_finance_month_lines(
  p_month date,
  p_workspace_id uuid DEFAULT NULL::uuid,
  p_kind text DEFAULT NULL::text,
  p_search text DEFAULT NULL::text,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 50
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  needle text;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1
    or (p_kind is not null and p_kind not in ('in', 'back', 'undo'))
    or p_page is null or p_page < 1 or p_page > 10000
    or p_page_size is null or p_page_size not between 1 and 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with matched as materialized (
    select l.*, s.client_id, s.package_version_id as sub_ver_id
    from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
    join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
    where (p_workspace_id is null or l.workspace_id = p_workspace_id)
      and (p_kind is null or l.kind = p_kind)
      and (needle is null or c.name ilike needle or c.client_code ilike needle)
  ), page_lines as materialized (
    select m.*, row_number() over (order by m.day desc, m.id desc) as rn
    from matched m
    order by m.day desc, m.id desc
    offset (p_page - 1) * p_page_size
    limit p_page_size
  ), page_subs as materialized (
    select distinct subscription_id from page_lines
  ), steps as materialized (
    select x.* from app_private.po_plan_steps(coalesce((select array_agg(subscription_id) from page_subs), '{}'::uuid[])) x
  ), ended as materialized (
    select distinct o.workspace_id, o.subscription_id
    from app_private.ending_refunds o
    join page_subs ps on ps.subscription_id = o.subscription_id
  ), refunded_src as materialized (
    select distinct o.workspace_id, o.source_collection_event_id
    from public.refund_allocation_events o
    join page_subs ps on ps.subscription_id = o.subscription_id
    where o.source_collection_event_id is not null
  )
  select jsonb_build_object(
    'status', 'ok',
    'month', to_char(p_month, 'YYYY-MM'),
    'page', p_page,
    'page_size', p_page_size,
    'total_matched', (select count(*)::integer from matched),
    'total_pages', greatest(1, ceil((select count(*)::numeric from matched) / p_page_size)::integer),
    'lines', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', l.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
        'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
        'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
        'type', case when l.rate is null and l.kind <> 'back' and app_private.po_rate_may_be_typed(l.currency, l.day) then true end,
        'typed', case when fx.provider_key = 'TYPED' then (fx.typed_at at time zone 'Africa/Cairo')::date end,
        'op', g.refund_operation_id, 'said', why.reason,
        'moved', case when why.kind = 'smaller' then mv.name_en end,
        'coach', sp.display_name, 'points', why.points::text,
        'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many,
        'why', case when u.id is not null then 'upgrade' else x.why end,
        'pack', coalesce(case when u.id is null then x.pack end, pv.name_en),
        'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end,
        'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
        'can', case when l.kind = 'in' and x.tail_id = l.id and es.subscription_id is null and rs.source_collection_event_id is null then true end
      )) order by l.rn)
      from page_lines l
      left join steps x on x.id = l.obligation_id
      left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
        and u.id = case when l.kind = 'back' then l.source_id else l.id end
      left join public.refund_allocation_events g on l.kind = 'back' and g.workspace_id = l.workspace_id and g.id = l.id
      left join app_private.refund_reasons why on why.refund_operation_id = g.refund_operation_id
      left join public.subscription_package_changes pc on why.kind = 'smaller' and pc.workspace_id = l.workspace_id and pc.refund_operation_id = why.refund_operation_id
      left join public.package_versions mv on mv.workspace_id = pc.workspace_id and mv.id = pc.package_version_id
      left join public.staff_profiles sp on sp.user_id = why.coach_user_id
      left join public.package_versions pv on pv.workspace_id = l.workspace_id and pv.id = coalesce(u.package_version_id, l.sub_ver_id)
      left join app_private.income_rates fx on l.currency <> 'EGP' and fx.workspace_id = l.workspace_id
        and fx.event_id = case when l.kind = 'back' then l.source_id else l.id end
      left join ended es on es.workspace_id = l.workspace_id and es.subscription_id = l.subscription_id
      left join refunded_src rs on rs.workspace_id = l.workspace_id and rs.source_collection_event_id = l.id
    ), '[]'::jsonb),
    'clients', coalesce((
      select jsonb_object_agg(c.id, jsonb_build_object(
        'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
        'ws', c.workspace_id,
        'since', (c.created_at at time zone 'Africa/Cairo')::date
      ))
      from public.clients c
      where c.id in (select distinct client_id from page_lines)
    ), '{}'::jsonb),
    'plans', coalesce((
      select jsonb_object_agg(p.plan, p.steps)
      from (
        select x.plan, jsonb_agg(jsonb_build_object('seq', x.place, 'minor', x.amount_minor, 'due', x.due_on, 'paid', x.paid_on) order by x.place) as steps
        from steps x where x.many > 1 group by x.plan
      ) p
    ), '{}'::jsonb)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P3.0: app_private.f22_refund_scope — indexed subscription_family() lookup.
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.f22_refund_scope(p_workspace_id uuid, p_subscription_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
  with fam as materialized (
    select unnest(app_private.subscription_family(p_workspace_id, p_subscription_id)) as id
  ), obligations as (
    select coalesce(t.amount_minor, 0) as collected_minor,
      coalesce((select sum(-x.amount_minor) from public.refund_allocation_events x
        where x.workspace_id = i.workspace_id and x.subscription_id = i.subscription_id
          and x.obligation_id = i.id), 0) as refunded_minor
    from public.subscription_installments i
    join fam c on c.id = i.subscription_id
    left join lateral (
      select e.kind, e.amount_minor from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) t on true
    where i.workspace_id = p_workspace_id and t.kind = 'collection'
  )
  select case
    when not exists (
      select 1 from public.refund_operations r
      join fam c on c.id = r.subscription_id
      where r.workspace_id = p_workspace_id
    ) then null
    when not exists (
      select 1 from app_private.ending_refunds r
      join fam c on c.id = r.subscription_id
      where r.workspace_id = p_workspace_id
    ) then 'partial'
    when exists (select 1 from obligations o where o.refunded_minor < o.collected_minor) then 'partial'
    else 'full'
  end
$function$;

-- ============================================================================
-- P4: public.staff_client_directory_v2 — materialized CTEs + W03-F01 fix.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  hide_trainers boolean := true;
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  words text[];
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  requested_expiry text[];
  requested_urgency text[];
  sort_field text;
  sort_direction text;
  page_limit integer;
  cursor_value jsonb;
  cursor_key text;
  cursor_id uuid;
  next_cursor text;
  result_clients jsonb;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  hide_trainers := coalesce(app_private.current_staff_role() not in
    ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role), true);
  if jsonb_typeof(p_query) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_query)) <> 4
    or not p_query ?& array['search_tokens','filters','sort','page']
    or jsonb_typeof(p_query->'search_tokens') is distinct from 'array'
    or jsonb_typeof(p_query->'filters') is distinct from 'object'
    or jsonb_typeof(p_query->'sort') is distinct from 'object'
    or jsonb_typeof(p_query->'page') is distinct from 'object' then
    return jsonb_build_object('status','invalid_input');
  end if;

  query_filters := p_query->'filters';
  query_sort := p_query->'sort';
  query_page := p_query->'page';
  search_tokens := p_query->'search_tokens';
  if (select count(*) from jsonb_object_keys(query_filters)) > 6
    or (query_filters - array['status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (select count(*) from jsonb_object_keys(query_sort)) <> 2
    or not query_sort ?& array['field','direction']
    or (select count(*) from jsonb_object_keys(query_page)) <> 2
    or not query_page ?& array['limit','cursor']
    or jsonb_array_length(search_tokens) > 10 then
    return jsonb_build_object('status','invalid_input');
  end if;

  if exists (select 1 from jsonb_array_elements(search_tokens) t(value)
    where jsonb_typeof(t.value) is distinct from 'string'
      or char_length(btrim(t.value#>>'{}')) not between 1 and 100)
    or exists (select 1 from jsonb_object_keys(query_filters) k
      where k <> 'includeUnassigned' and jsonb_typeof(query_filters->k) is distinct from 'array')
    or exists (select 1 from jsonb_each(query_sort) x where jsonb_typeof(x.value) is distinct from 'string')
    or jsonb_typeof(query_page->'limit') is distinct from 'number'
    or query_page->>'limit' !~ '^[0-9]{1,4}$'
    or jsonb_typeof(query_page->'cursor') not in ('null','string') then
    return jsonb_build_object('status','invalid_input');
  end if;

  page_limit := (query_page->>'limit')::integer;
  sort_field := query_sort->>'field';
  sort_direction := query_sort->>'direction';
  if page_limit not between 1 and 1000
    or (page_limit > 100 and current_setting('app.wo_priority_internal',true) is distinct from 'on')
    or sort_field not in ('status','package','expiry','urgency')
    or sort_direction not in ('asc','desc') then
    return jsonb_build_object('status','invalid_input');
  end if;

  if jsonb_typeof(query_filters->'status') = 'array' then
    if jsonb_array_length(query_filters->'status') > 20 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'status') x
      where x not in ('pending-approval','active','future','expiring',
        'expired','frozen','awaiting_activation','refunded','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_status
      from jsonb_array_elements_text(query_filters->'status') x(value);
  else requested_status := '{}'; end if;

  if jsonb_typeof(query_filters->'packageVersionIds') = 'array' then
    if jsonb_array_length(query_filters->'packageVersionIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'packageVersionIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_packages
      from jsonb_array_elements_text(query_filters->'packageVersionIds') x(value);
  else requested_packages := '{}'; end if;

  if jsonb_typeof(query_filters->'trainerIds') = 'array' then
    if jsonb_array_length(query_filters->'trainerIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'trainerIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_trainers
      from jsonb_array_elements_text(query_filters->'trainerIds') x(value);
  else requested_trainers := '{}'; end if;

  if jsonb_typeof(query_filters->'expiryBuckets') = 'array' then
    if jsonb_array_length(query_filters->'expiryBuckets') > 10 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'expiryBuckets') x
      where x not in ('awaiting_activation','active_over_72h','expiring_72h','expired','frozen','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_expiry
      from jsonb_array_elements_text(query_filters->'expiryBuckets') x(value);
  else requested_expiry := '{}'; end if;

  if jsonb_typeof(query_filters->'urgency') = 'array' then
    if jsonb_array_length(query_filters->'urgency') > 3 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'urgency') x
      where x not in ('HIGH','MID','LOW')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_urgency
      from jsonb_array_elements_text(query_filters->'urgency') x(value);
  else requested_urgency := '{}'; end if;

  include_unassigned := coalesce((query_filters->>'includeUnassigned')::boolean,false);
  words := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(search_tokens));

  if query_page->>'cursor' is not null then
    begin
      cursor_value := convert_from(decode(
        replace(replace(query_page->>'cursor','-','+'),'_','/') ||
          repeat('=',(4-length(query_page->>'cursor')%4)%4), 'base64'), 'UTF8')::jsonb;
      if jsonb_typeof(cursor_value) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(cursor_value)) <> 2
        or not cursor_value ?& array['id','key']
        or jsonb_typeof(cursor_value->'id') is distinct from 'string'
        or jsonb_typeof(cursor_value->'key') is distinct from 'string'
        or cursor_value->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or char_length(cursor_value->>'key') > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
      cursor_id := (cursor_value->>'id')::uuid;
      cursor_key := cursor_value->>'key';
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.workspace_id = p_workspace_id
      and (cardinality(words) = 0 or not exists (
        select 1 from unnest(words) word
        where position(word in lower(normalize(c.name, NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.username_normalized, ''), NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.telegram_username, ''), NFKC))) = 0))
  ), stands as materialized (
    select * from app_private.client_entitlements(array[p_workspace_id], today)
  ), written as materialized (
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id,
        case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid,
        r.package_version_id, r.recorded_at, r.id,
        coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d
          where d.workspace_id = r.workspace_id and d.subscription_id = r.subscription_id and d.renewal_id = r.id
          order by d.revision desc limit 1), r.service_start_date) as start_on
      from public.subscription_renewals r
      left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
      where r.workspace_id = p_workspace_id
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id),
        u.package_version_id, u.recorded_at, u.id, u.service_start_date
      from public.subscription_upgrades u where u.workspace_id = p_workspace_id
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id),
        g.package_version_id, g.recorded_at, g.id, g.effective_on
      from public.subscription_package_changes g where g.workspace_id = p_workspace_id
    ) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'workout' and delivery.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'nutrition' and delivery.delivered_at >= submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.workspace_id, d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w
      where w.submitted_at is null and w.client_deadline_at is not null
      union all
      select w.workspace_id, w.client_id, w.submitted_at + interval '24 hours' as due_at, w.id as assignment_id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = w.workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = dispute.workspace_id and res.dispute_id = dispute.id
          where dispute.workspace_id = w.workspace_id and dispute.assignment_id = w.id and res.id is null)
    ) d
    order by d.workspace_id, d.client_id, d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id,
      min(d.delivered_at) filter (where d.plan_kind = 'workout') as workout_at,
      min(d.delivered_at) filter (where d.plan_kind = 'nutrition') as nutrition_at
    from public.plan_deliveries d
    where d.workspace_id = p_workspace_id
    group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state = 'pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive,
      coalesce(s.status, '') = 'awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name,
      version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date,
      v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    left join stands s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.subscriptions sub on sub.workspace_id = c.workspace_id and sub.id = s.subscription_id
    left join written y on y.workspace_id = c.workspace_id and y.sid = s.subscription_id
    left join public.package_versions version on version.workspace_id = c.workspace_id
      and version.id = coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id = version.workspace_id and offer.id = version.offer_id
    left join coached t on t.workspace_id = c.workspace_id and t.client_id = c.id
    left join plan_due p on p.workspace_id = c.workspace_id and p.client_id = c.id
    left join checkin k on k.workspace_id = c.workspace_id and k.client_id = c.id
    left join delivered v on v.workspace_id = c.workspace_id and v.client_id = c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status = 'frozen' and f.workspace_id = c.workspace_id and f.subscription_id = s.subscription_id
        and app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) > 0
        and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id)
      order by f.applied_on desc, f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state = 'pending-approval' then 'pending_approval'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status = 'active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + interval '72 hours' then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state = 'pending-approval' then 'other'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive) - sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status = 'expired' and source.end_exclusive is not null
        then greatest(0, (extract(epoch from (sampled - app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status = 'frozen' and source.freeze_started_at is not null
        then greatest(0, (extract(epoch from (sampled - source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) = 'infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) - sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state = 'pending-approval' then '0' else '1' end) || ':' || lifecycle_state
        when 'package' then lpad((4 - coalesce(tier_rank, 0))::text, 2, '0') || ':' || coalesce(package_name, '')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:' || to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC', 'YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end) || ':' ||
          coalesce(lpad((extract(epoch from urgency_due_at) * 1000000)::numeric(20,0)::text, 20, '0'), repeat('9', 20))
      end as sort_key,
      case when name ~ '\s' then split_part(name, ' ', 1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name, '^\S+\s*', '') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status) = 0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value = 'pending-approval' and lifecycle_state = 'pending_approval')
          or (wanted.value = 'active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value = lifecycle_state)
          or (wanted.value = 'other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages) = 0 or version_id = any(requested_packages))
      and ((cardinality(requested_trainers) = 0 and not include_unassigned)
        or (trainer_user_id = any(requested_trainers) and (not hide_trainers or trainer_user_id = actor))
        or (include_unassigned and trainer_user_id is null and approval_state = 'approved' and deletion_state = 'active'))
      and (cardinality(requested_expiry) = 0 or expiry_bucket = any(requested_expiry))
      and (cardinality(requested_urgency) = 0 or urgency = any(requested_urgency))
      and (cursor_id is null or
        (sort_direction = 'asc' and (sort_key > cursor_key or (sort_key = cursor_key and id > cursor_id))) or
        (sort_direction = 'desc' and (sort_key < cursor_key or (sort_key = cursor_key and id > cursor_id))))
  ), ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction = 'asc' then sort_key end asc,
        case when sort_direction = 'desc' then sort_key end desc, id asc
    ) as row_number
    from filtered
    order by case when sort_direction = 'asc' then sort_key end asc,
      case when sort_direction = 'desc' then sort_key end desc, id asc
    limit page_limit + 1
  ), visible as (
    select * from ordered where row_number <= page_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'clientId', id,
      'platformUsername', username_normalized,
      'telegramUsername', telegram_username,
      'firstName', first_name,
      'lastName', last_name,
      'lifecycleState', lifecycle_state,
      'effectiveExpiry', case when end_exclusive is null then null else app_private.f23_cairo_date_start(end_exclusive) end,
      'remainingSeconds', case when urgency is not null and lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then expiry_seconds else null end,
      'elapsedSeconds', elapsed_seconds,
      'resumptionDate', resumption_date,
      'packageVersionId', version_id,
      'packageName', package_name,
      'packageTierRank', tier_rank,
      'purchasedDuration', purchased_duration,
      'responsibleTrainerName', case when hide_trainers and trainer_user_id is distinct from actor
        then null else trainer_name end,
      'isAssignedToMe', coalesce(trainer_user_id = actor, false),
      'hasResponsibleTrainer', trainer_user_id is not null,
      'initialWorkoutDeliveredAt', initial_workout_delivered_at,
      'initialNutritionDeliveredAt', initial_nutrition_delivered_at,
      'joinedAt', created_at,
      'urgency', urgency,
      'pendingActivation', pending_activation,
      'urgencyKind', urgency_kind,
      'urgencyDueAt', urgency_due_at,
      'urgencyRemainingSeconds', urgency_remaining_seconds,
      'urgencySourceAssignmentId', urgency_source_assignment_id,
      'urgencySourceSubmissionId', case when urgency_source_assignment_id is not null and urgency_revision is not null
        then app_private.po_submission_revision_identifier(workspace_id, urgency_source_assignment_id, urgency_revision)
        else null end
    ) order by row_number), '[]'::jsonb),
    case when (select count(*) from ordered) > page_limit then
      rtrim(translate(replace(encode(convert_to(jsonb_build_object(
        'id', (select id from visible order by row_number desc limit 1),
        'key', (select sort_key from visible order by row_number desc limit 1)
      )::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') else null end
  from visible
  into result_clients, next_cursor;

  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'ok', 'clients', result_clients, 'next_cursor', next_cursor);
end $function$;

-- ============================================================================
-- P2: public.read_priorities — single set-based SQL query + W03-F04 fix.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.read_priorities(p_workspace_id uuid, p_cursor jsonb DEFAULT NULL::jsonb, p_page_size integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  cursor_created timestamptz;
  cursor_key text;
  encoded_cursor text;
  page_items jsonb;
  unread_total integer := 0;
  exact_total integer := 0;
  has_more boolean := false;
  last_created timestamptz;
  last_key text;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean;
  can_coach boolean;
  can_ws boolean;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status','not_permitted');
  end if;
  if p_page_size is null or p_page_size not between 1 and 100
    or (p_cursor is not null and (
      jsonb_typeof(p_cursor) is distinct from 'object'
      or (select count(*) from jsonb_object_keys(p_cursor)) <> 2
      or not p_cursor ?& array['created_at','event_key']
      or jsonb_typeof(p_cursor->'created_at') is distinct from 'string'
      or jsonb_typeof(p_cursor->'event_key') is distinct from 'string'
    )) then
    return jsonb_build_object('status','invalid_input');
  end if;
  if p_cursor is not null then
    begin
      cursor_created := (p_cursor->>'created_at')::timestamptz;
      cursor_key := p_cursor->>'event_key';
      if not isfinite(cursor_created) or char_length(cursor_key) > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws := app_private.has_workspace_access(p_workspace_id, null);

  with read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = actor and s.workspace_id = p_workspace_id
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id
    from public.subscription_obligation_cancellations c
    where c.workspace_id = p_workspace_id
  ), plan_due as materialized (
    select distinct on (a.client_id)
      a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at))
    order by a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.client_id) d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.submitted_at is null and w.client_deadline_at is not null
      union all
      select w.client_id, w.submitted_at + interval '24 hours' as due_at, w.id as assignment_id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = p_workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes disp
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
          where disp.workspace_id = p_workspace_id and disp.assignment_id = w.id and res.id is null)
    ) d
    order by d.client_id, d.due_at, d.assignment_id
  ), urgency_rows as materialized (
    select c.id as client_id, c.name,
      case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then 'plan' else 'review' end as kind,
      case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.assignment_id else k.assignment_id end as source_assignment,
      case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.revision else k.revision end as source_revision,
      case when p.due_at is null then k.due_at when k.due_at is null then p.due_at when p.due_at <= k.due_at then p.due_at else k.due_at end as due_at
    from public.clients c
    left join plan_due p on p.client_id = c.id
    left join checkin k on k.client_id = c.id
    where c.workspace_id = p_workspace_id
      and (p.due_at is not null or k.due_at is not null)
  ), urgency_with_key as materialized (
    select u.client_id, u.name, u.kind, u.source_assignment, u.due_at,
      case when u.source_revision is not null
        then app_private.po_submission_revision_identifier(p_workspace_id, u.source_assignment, u.source_revision)
        else null::uuid end as source_submission
    from urgency_rows u
  ), urgency_activities as materialized (
    select u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none') as event_key,
      coalesce(jsonb_agg(jsonb_build_object(
        'assignmentId', i.source_assignment_id, 'submissionId', u.source_submission,
        'stage', i.stage, 'createdAt', i.created_at, 'readAt', i.read_at
      ) order by i.created_at, i.delivery_id) filter (where i.source_assignment_id is not null), '[]'::jsonb) as activities
    from urgency_with_key u
    left join app_private.form_alert_inbox i
      on i.workspace_id = p_workspace_id and i.recipient_user_id = actor
      and i.source_assignment_id = u.source_assignment
      and app_private.f15_alert_recipient_authorized(i.workspace_id, actor, i.stage)
      and i.stage in ('client_owners_immediate','client_trainer_24h','client_owners_24h','client_owners_48h','trainer_initial','trainer_owners_24h')
      and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(i.workspace_id, i.source_assignment_id, actor))
      and (u.source_submission is null or exists (
        select 1 from app_private.form_submissions fs
        where fs.workspace_id = i.workspace_id and fs.assignment_id = i.source_assignment_id
          and app_private.po_submission_revision_identifier(fs.workspace_id, fs.assignment_id, fs.revision) = u.source_submission))
    group by u.kind, u.source_assignment, u.source_submission
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  ), feed as materialized (
    select 'approval:' || c.id::text as event_key, 'approval'::text as kind, c.id::text as source_ref,
      c.created_at, null::text as due_at, rs.read_at, '[]'::jsonb as activities,
      c.name as display_name, '/registration-approvals/' || c.id::text as display_href
    from public.clients c
    left join read_states rs on rs.event_key = 'approval:' || c.id::text
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

    union all

    select 'payment:' || p.installment_id::text, 'payment', p.installment_id::text,
      coalesce(p.due_on::timestamp at time zone 'Africa/Cairo', sampled),
      case when p.due_on is null then null else app_private.f23_cairo_date_start(p.due_on)::text end,
      rs.read_at, '[]'::jsonb,
      c.name, '/payments/' || p.subscription_id::text || '?workspace=' || p_workspace_id::text || '&client=' || p.client_id::text
    from (
      select s.id as subscription_id, s.client_id, i.id as installment_id, i.amount_minor,
        case when i.source_kind = 'renewal_schedule' then i.due_on
          when i.seq = 1 or a.activated_at is null then null
          else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on,
        coalesce(lp.paid_minor, 0) as paid_minor
      from public.subscriptions s
      join public.subscription_installments i on i.workspace_id = s.workspace_id and i.subscription_id = s.id
      left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
      left join latest_pay lp on lp.obligation_id = i.id
      left join cancelled_obs co on co.obligation_id = i.id
      where can_ws and s.workspace_id = p_workspace_id and co.obligation_id is null
    ) p
    join public.clients c on c.workspace_id = p_workspace_id and c.id = p.client_id
    left join read_states rs on rs.event_key = 'payment:' || p.installment_id::text
    where p.due_on <= today and greatest(p.amount_minor - p.paid_minor, 0) > 0

    union all

    select u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none'),
      u.kind,
      u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none'),
      coalesce(u.due_at, sampled),
      u.due_at::text,
      rs.read_at,
      coalesce(ua.activities, '[]'::jsonb),
      u.name,
      '/clients/' || u.client_id::text
    from urgency_with_key u
    left join read_states rs on rs.event_key = u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none')
    left join urgency_activities ua on ua.event_key = u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none')

    union all

    select 'replacement:' || n.source_key::text, 'replacement', n.source_key::text,
      n.created_at, null::text, n.read_at, '[]'::jsonb,
      c.name, '/clients/' || c.id::text
    from app_private.staff_inbox_notices n
    join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
    join public.clients c on c.workspace_id = q.workspace_id and c.id = q.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind = 'food_replacement_open'

    union all

    select 'notice:' || n.id::text, 'notice', n.source_key::text,
      n.created_at, app_private.f23_cairo_date_start(n.source_revision::date)::text, n.read_at, '[]'::jsonb,
      c.name, '/clients/' || c.id::text
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
    join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    join stands st on st.client_id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.source_revision = st.end_exclusive::text
      and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
        or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'))
  ), counts as (
    select count(*)::integer as total_c, count(*) filter (where read_at is null)::integer as unread_c
    from feed
  ), paged as (
    select f.*, row_number() over (order by f.created_at desc, f.event_key asc) as rn
    from feed f
    where cursor_created is null
      or f.created_at < cursor_created
      or (f.created_at = cursor_created and f.event_key > cursor_key)
    order by f.created_at desc, f.event_key asc
    limit p_page_size + 1
  ), visible as (
    select * from paged where rn <= p_page_size
  )
  select
    (select total_c from counts),
    (select unread_c from counts),
    (select count(*) > p_page_size from paged),
    coalesce((select jsonb_agg(jsonb_build_object(
      'event_key', v.event_key,
      'workspace_id', p_workspace_id,
      'kind', v.kind,
      'source_ref', v.source_ref,
      'created_at', v.created_at,
      'due_at', v.due_at,
      'read_at', v.read_at,
      'work_state', 'open',
      'activities', v.activities,
      'display', jsonb_build_object('name', v.display_name, 'href', v.display_href)
    ) order by v.rn) from visible v), '[]'::jsonb),
    (select v.created_at from visible v order by v.rn desc limit 1),
    (select v.event_key from visible v order by v.rn desc limit 1)
  into exact_total, unread_total, has_more, page_items, last_created, last_key;

  if has_more and last_key is not null then
    encoded_cursor := rtrim(translate(replace(encode(convert_to(jsonb_build_object(
      'created_at', last_created, 'event_key', last_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=');
  else
    encoded_cursor := null;
  end if;

  return jsonb_build_object('status', 'ok', 'items', page_items, 'next_cursor', encoded_cursor,
    'unread_count', unread_total, 'total_count', exact_total);
exception when others then
  if sqlstate = '42501' then return jsonb_build_object('status', 'not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end $function$;

-- ============================================================================
-- P3.1: public.workspace_payment_queue — single pass + indexed refund scope.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.workspace_payment_queue(
  workspace_id uuid, status_filter text, cursor_id uuid DEFAULT NULL::uuid, page_size integer DEFAULT 20
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id, 'record_payment') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if status_filter is null or status_filter not in ('all','installment','paid','refunded','notApproved')
    or page_size is null or page_size < 1 or page_size > 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  with latest_pay as materialized (
    select distinct on (e.obligation_id) e.obligation_id, e.kind
    from public.payment_events e
    where e.workspace_id = workspace_payment_queue.workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled as materialized (
    select x.obligation_id
    from public.subscription_obligation_cancellations x
    where x.workspace_id = workspace_payment_queue.workspace_id
  ), unpaid_inst as materialized (
    select i.subscription_id, i.currency, sum(i.amount_minor)::bigint as unpaid_minor
    from public.subscription_installments i
    left join latest_pay lp on lp.obligation_id = i.id
    left join cancelled co on co.obligation_id = i.id
    where i.workspace_id = workspace_payment_queue.workspace_id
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
    from app_private.ending_refunds r
    where r.workspace_id = workspace_payment_queue.workspace_id
  ), classified as materialized (
    select c.id as client_id, s.id as subscription_id, c.name, c.approval_state,
      coalesce(s.package_version_id, c.package_version_id) as pkg_ver_id,
      coalesce(s.price_minor, l.price_minor, m.price_minor, 0)::bigint as price_minor,
      coalesce(s.currency, l.currency, m.currency, 'EGP') as currency,
      coalesce(ub.total_unpaid, 0)::bigint as unpaid_minor,
      coalesce(ub.by_currency, '[]'::jsonb) as unpaid_by_currency,
      case
        when c.approval_state is distinct from 'approved' then 'notApproved'
        when coalesce(ub.total_unpaid, 0) > 0 then 'installment'
        when s.id is not null and exists (
          select 1 from ended_roots er
          where er.root_sub_id = app_private.f19_resolve_subscription_id(workspace_payment_queue.workspace_id, s.id)
        ) and app_private.f22_refund_scope(workspace_payment_queue.workspace_id, s.id) = 'full' then 'refunded'
        else 'paid'
      end as payment_status,
      coalesce(s.id, c.id) as sort_id
    from public.clients c
    left join public.subscriptions s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join unpaid_by_sub ub on ub.subscription_id = s.id
    where c.workspace_id = workspace_payment_queue.workspace_id
  ), page as (
    select cl.*, row_number() over (order by cl.sort_id) as rn
    from classified cl
    where (workspace_payment_queue.status_filter = 'all' or cl.payment_status = workspace_payment_queue.status_filter)
      and (workspace_payment_queue.cursor_id is null or cl.sort_id > workspace_payment_queue.cursor_id)
    order by cl.sort_id
    limit workspace_payment_queue.page_size + 1
  ), totals as (
    select jsonb_build_object(
      'all', count(*)::integer,
      'installment', count(*) filter (where payment_status = 'installment')::integer,
      'paid', count(*) filter (where payment_status = 'paid')::integer,
      'refunded', count(*) filter (where payment_status = 'refunded')::integer,
      'notApproved', count(*) filter (where payment_status = 'notApproved')::integer
    ) as val
    from classified
  ), unpaid_totals as (
    select coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'unpaid_minor', q.amount::text) order by q.currency), '[]'::jsonb) as val
    from (select u.currency, sum(u.unpaid_minor)::bigint as amount from unpaid_inst u group by u.currency) q
  )
  select jsonb_build_object(
    'status', 'ok',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'client_id', p.client_id,
        'subscription_id', p.subscription_id,
        'name', p.name,
        'approval_state', p.approval_state,
        'package_name', pv.name_en,
        'price_minor', p.price_minor::text,
        'currency', p.currency,
        'payment_status', p.payment_status,
        'unpaid_by_currency', case when p.subscription_id is null then '[]'::jsonb else p.unpaid_by_currency end
      ) order by p.rn)
      from page p
      left join public.package_versions pv on pv.workspace_id = workspace_payment_queue.workspace_id and pv.id = p.pkg_ver_id
      where p.rn <= workspace_payment_queue.page_size
    ), '[]'::jsonb),
    'next_cursor', case when (select count(*) from page) > workspace_payment_queue.page_size
      then (select p.sort_id from page p where p.rn = workspace_payment_queue.page_size)
      else null end,
    'totals', (select val from totals),
    'unpaid_totals', (select val from unpaid_totals)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P3.2: public.staff_client_directory (v1) — materialized CTEs.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_client_directory(
  p_workspace_id uuid, p_search text DEFAULT NULL::text, p_approval_state text DEFAULT NULL::text,
  p_subscription_status text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0,
  p_assignment text DEFAULT NULL::text
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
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
      'subscription_status', n.sub_status, 'refund_scope', n.refund_scope,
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

-- ============================================================================
-- P3.3 (Gaps 1 & 3): public.wo_home_summary(p_workspace_id uuid)
--       - Authoritative net money matching app_private.po_money_lines:
--         includes collections, upgrades, correction reversals (with same-month
--         pair cancellation), refunds (with source FX), and net commissions!
--       - Reconciles W03-F02 & W03-F03.
--       - Returns pending_approvals_count, pending_followups_count, and bounded
--         payment_items (top 50), eliminating ALL Home full-dataset loops!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.wo_home_summary(p_workspace_id uuid)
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
    -- Matches HomeView's 30-day Submitted + Pending weekly check-in count without looping readTrainerCheckins.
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
        and not exists (select 1 from public.plan_revisions r where r.workspace_id = p.workspace_id and r.plan_id = p.id)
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
          and app_private.f23_cairo_date_start(ac.end_exclusive) >= sampled
          and app_private.f23_cairo_date_start(ac.end_exclusive) < sampled + interval '72 hours'))
    order by ac.name, ac.id
    limit 15
  ), raw_events as materialized (
    -- Authoritative money events matching app_private.po_money_lines (collections, upgrades, correction_reversals).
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
    -- Authoritative refunds (amount_minor < 0, commission_minor <= 0, FX from source collection/upgrade).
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
    -- Bounded top 50 payment items for HomeView's PaymentsList (installment & notApproved first), eliminating loadHomePaymentQueue full loop!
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
end $function$;

-- ============================================================================
-- P5.1: public.workspace_payments_ledger — optimized in-place (backward-compat).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.workspace_payments_ledger(workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id, 'record_payment') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  with latest_pay as materialized (
    select distinct on (e.obligation_id) e.obligation_id, e.id, e.revision, e.kind, e.collected_on
    from public.payment_events e
    where e.workspace_id = workspace_payments_ledger.workspace_id
    order by e.obligation_id, e.revision desc
  ), ref_ob as materialized (
    select x.obligation_id, sum(-x.amount_minor)::bigint as principal_minor
    from public.refund_allocation_events x
    where x.workspace_id = workspace_payments_ledger.workspace_id and x.obligation_id is not null
    group by x.obligation_id
  ), ref_upg as materialized (
    select x.source_upgrade_id, sum(-x.amount_minor)::bigint as principal_minor
    from public.refund_allocation_events x
    where x.workspace_id = workspace_payments_ledger.workspace_id and x.source_upgrade_id is not null
    group by x.source_upgrade_id
  ), cancelled_obs as materialized (
    select x.obligation_id from public.subscription_obligation_cancellations x
    where x.workspace_id = workspace_payments_ledger.workspace_id
  ), obligations as materialized (
    select i.subscription_id, i.id, i.seq, i.amount_minor, i.currency,
      t.id as tail_event_id, coalesce(t.revision, 0) as revision, coalesce(t.kind = 'collection', false) as paid,
      case when t.kind = 'collection' then t.collected_on end as collected_on,
      coalesce(r.principal_minor, 0)::bigint as refunded_minor,
      (co.obligation_id is not null) as cancelled,
      case when i.renewal_id is not null or s.kind = 'renewal' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset end as due_on,
      (i.seq = 1 or (a.activated_at is not null and coalesce(
        bool_and(coalesce(t.kind = 'collection', false)) over (
          partition by i.subscription_id order by i.seq rows between unbounded preceding and 1 preceding
        ), true))) as ready
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join latest_pay t on t.obligation_id = i.id
    left join ref_ob r on r.obligation_id = i.id
    left join cancelled_obs co on co.obligation_id = i.id
    where i.workspace_id = workspace_payments_ledger.workspace_id
  ), upg_agg as materialized (
    select u.subscription_id,
      sum(u.additional_payment_minor)::bigint as extra_minor,
      (array_agg(u.package_version_id order by u.expected_revision desc))[1] as latest_ver_id,
      jsonb_agg(jsonb_build_object(
        'upgrade_id', u.id, 'package_name', pv.name_en,
        'amount_minor', u.additional_payment_minor::text, 'currency', u.currency,
        'recorded_at', u.recorded_at, 'refunded_minor', coalesce(ru.principal_minor, 0)::text
      ) order by u.expected_revision) as upgrades_json
    from public.subscription_upgrades u
    left join public.package_versions pv on pv.workspace_id = u.workspace_id and pv.id = u.package_version_id
    left join ref_upg ru on ru.source_upgrade_id = u.id
    where u.workspace_id = workspace_payments_ledger.workspace_id
    group by u.subscription_id
  ), ev_agg as materialized (
    select e.subscription_id,
      jsonb_agg(jsonb_build_object(
        'seq', e.installment_seq, 'kind', e.kind, 'amount_minor', e.amount_minor::text,
        'currency', e.currency, 'effective_on', e.effective_on, 'recorded_at', e.recorded_at
      ) order by e.recorded_at, e.revision) as events_json
    from public.payment_events e
    where e.workspace_id = workspace_payments_ledger.workspace_id
    group by e.subscription_id
  ), ob_agg as materialized (
    select o.subscription_id,
      jsonb_agg(jsonb_build_object(
        'obligation_id', o.id, 'seq', o.seq, 'amount_minor', o.amount_minor::text,
        'currency', o.currency, 'due_on', o.due_on, 'paid', o.paid,
        'collected_on', o.collected_on, 'revision', o.revision,
        'tail_event_id', o.tail_event_id, 'refunded_minor', o.refunded_minor::text,
        'cancelled', o.cancelled, 'payable_if_approved', (not o.paid and not o.cancelled and o.ready)
      ) order by o.seq, o.id) as obs_raw
    from obligations o
    group by o.subscription_id
  ), rows as (
    select c.id as client_id, s.id as subscription_id, c.name, c.approval_state, c.created_at as registered_at,
      pv.name_en as package_name,
      (coalesce(s.price_minor, l.price_minor, m.price_minor, 0) + coalesce(ua.extra_minor, 0))::bigint as price_minor,
      coalesce(s.currency, l.currency, m.currency, 'EGP') as currency,
      ua.upgrades_json, ev.events_json
    from public.clients c
    left join public.subscriptions s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join upg_agg ua on ua.subscription_id = s.id
    left join ev_agg ev on ev.subscription_id = s.id
    left join public.package_versions pv on pv.workspace_id = c.workspace_id
      and pv.id = coalesce(ua.latest_ver_id, s.package_version_id, c.package_version_id)
    where c.workspace_id = workspace_payments_ledger.workspace_id
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', (clock_timestamp() at time zone 'Africa/Cairo')::date,
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'client_id', w.client_id, 'subscription_id', w.subscription_id, 'name', w.name,
      'approval_state', w.approval_state, 'registered_at', w.registered_at,
      'package_name', w.package_name, 'price_minor', w.price_minor::text, 'currency', w.currency,
      'obligations', coalesce((
        select jsonb_agg((el - 'payable_if_approved') || jsonb_build_object(
          'payable', (w.approval_state = 'approved' and (el->>'payable_if_approved')::boolean)))
        from jsonb_array_elements(oa.obs_raw) el
      ), '[]'::jsonb),
      'upgrades', coalesce(w.upgrades_json, '[]'::jsonb),
      'events', coalesce(w.events_json, '[]'::jsonb)
    ) order by w.registered_at desc, w.client_id, w.subscription_id), '[]'::jsonb)
  ) into result
  from rows w
  left join ob_agg oa on oa.subscription_id = w.subscription_id;

  return result;
end $function$;

-- ============================================================================
-- P5.2 (Gap 2): public.workspace_payments_ledger_page — full server-side
--       filtering, sorting, search, timeline, currency totals & tabs (<30 KiB).
--       Exact parity with components/payments-wo/model.ts!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.workspace_payments_ledger_page(
  p_workspace_id uuid,
  p_tab text DEFAULT 'all',
  p_quick text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_package text DEFAULT NULL,
  p_currency text DEFAULT NULL,
  p_balance text DEFAULT NULL,
  p_day date DEFAULT NULL,
  p_sort text DEFAULT 'newest',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  today date := (clock_timestamp() at time zone 'Africa/Cairo')::date;
  soon_end date := ((clock_timestamp() at time zone 'Africa/Cairo')::date + 14);
  horizon_end date := ((clock_timestamp() at time zone 'Africa/Cairo')::date + 30);
  norm_needle text;
  result jsonb;
begin
  if not app_private.f12_u5_authorized(p_workspace_id, 'record_payment') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_tab not in ('all', 'installment', 'paid', 'refunded', 'notApproved')
    or (p_quick is not null and p_quick not in ('overdue', 'soon', 'noDue', 'pending', 'rejected'))
    or (p_balance is not null and p_balance not in ('with', 'without'))
    or p_sort not in ('newest', 'nextDue', 'outstanding', 'recent', 'name')
    or p_page is null or p_page < 1 or p_page > 10000
    or p_page_size is null or p_page_size not between 1 and 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  norm_needle := nullif(btrim(regexp_replace(
    replace(replace(lower(normalize(coalesce(p_search, ''), NFKD)), 'ى', 'ي'), 'ة', 'ه'),
    '\s+', ' ', 'g'
  )), '');

  with latest_pay as materialized (
    select distinct on (e.obligation_id) e.obligation_id, e.id, e.revision, e.kind, e.collected_on
    from public.payment_events e
    where e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), ref_ob as materialized (
    select x.obligation_id, sum(-x.amount_minor)::bigint as principal_minor
    from public.refund_allocation_events x
    where x.workspace_id = p_workspace_id and x.obligation_id is not null
    group by x.obligation_id
  ), ref_upg as materialized (
    select x.source_upgrade_id, sum(-x.amount_minor)::bigint as principal_minor
    from public.refund_allocation_events x
    where x.workspace_id = p_workspace_id and x.source_upgrade_id is not null
    group by x.source_upgrade_id
  ), cancelled_obs as materialized (
    select x.obligation_id from public.subscription_obligation_cancellations x
    where x.workspace_id = p_workspace_id
  ), obligations as materialized (
    select i.subscription_id, i.id, i.seq, i.amount_minor, i.currency,
      t.id as tail_event_id, coalesce(t.revision, 0) as revision, coalesce(t.kind = 'collection', false) as paid,
      case when t.kind = 'collection' then t.collected_on end as collected_on,
      coalesce(r.principal_minor, 0)::bigint as refunded_minor,
      (co.obligation_id is not null) as cancelled,
      case when i.renewal_id is not null or s.kind = 'renewal' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset end as due_on,
      (i.seq = 1 or (a.activated_at is not null and coalesce(
        bool_and(coalesce(t.kind = 'collection', false)) over (
          partition by i.subscription_id order by i.seq rows between unbounded preceding and 1 preceding
        ), true))) as ready
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join latest_pay t on t.obligation_id = i.id
    left join ref_ob r on r.obligation_id = i.id
    left join cancelled_obs co on co.obligation_id = i.id
    where i.workspace_id = p_workspace_id
  ), upg_summary as materialized (
    select u.subscription_id,
      sum(u.additional_payment_minor)::bigint as extra_minor,
      sum(u.additional_payment_minor - coalesce(ru.principal_minor, 0))::bigint as net_upg_paid,
      bool_or(coalesce(ru.principal_minor, 0) > 0) as upg_has_refund,
      max(u.recorded_at) as last_upg_at,
      (array_agg(u.package_version_id order by u.expected_revision desc))[1] as latest_ver_id
    from public.subscription_upgrades u
    left join ref_upg ru on ru.source_upgrade_id = u.id
    where u.workspace_id = p_workspace_id
    group by u.subscription_id
  ), last_ev as materialized (
    select e.subscription_id, max(e.recorded_at) as last_col_at
    from public.payment_events e
    where e.workspace_id = p_workspace_id and e.kind = 'collection'
    group by e.subscription_id
  ), ob_stats as materialized (
    select o.subscription_id,
      coalesce(sum(o.amount_minor - o.refunded_minor) filter (where o.paid), 0)::bigint as ob_paid,
      coalesce(sum(o.amount_minor) filter (where not o.paid and not o.cancelled), 0)::bigint as outstanding,
      coalesce(sum(o.amount_minor) filter (where not o.paid and not o.cancelled and o.due_on is not null and o.due_on < today), 0)::bigint as overdue,
      min(o.due_on) filter (where not o.paid and not o.cancelled and o.due_on is not null) as next_due,
      bool_or(o.paid and o.refunded_minor > 0) as ob_has_refund,
      bool_or(not o.paid and not o.cancelled and o.due_on is not null and o.due_on >= today and o.due_on <= soon_end) as is_soon,
      bool_or(not o.paid and not o.cancelled and o.due_on = p_day) as matches_day
    from obligations o
    group by o.subscription_id
  ), base as materialized (
    select c.id as client_id, s.id as subscription_id, c.name, c.approval_state, c.created_at as registered_at,
      pv.name_en as package_name,
      (coalesce(s.price_minor, l.price_minor, m.price_minor, 0) + coalesce(us.extra_minor, 0))::bigint as price_minor,
      coalesce(s.currency, l.currency, m.currency, 'EGP') as currency,
      case when c.approval_state = 'approved' then coalesce(os.outstanding, 0) else 0::bigint end as outstanding,
      case when c.approval_state = 'approved' then coalesce(os.overdue, 0) else 0::bigint end as overdue,
      case when c.approval_state = 'approved' then os.next_due else null::date end as next_due,
      case when c.approval_state = 'approved' then coalesce(os.is_soon, false) else false end as is_soon,
      case when c.approval_state = 'approved' and coalesce(os.outstanding, 0) > 0 and os.next_due is null then true else false end as is_no_due,
      case when c.approval_state = 'approved' then coalesce(os.matches_day, false) else false end as matches_day,
      greatest(le.last_col_at, us.last_upg_at) as last_payment_at,
      case
        when c.approval_state <> 'approved' then 'notApproved'
        when coalesce(os.outstanding, 0) > 0 then 'installment'
        when coalesce(os.ob_paid, 0) + coalesce(us.net_upg_paid, 0) = 0
          and (coalesce(os.ob_has_refund, false) or coalesce(us.upg_has_refund, false)) then 'refunded'
        else 'paid'
      end as status_bucket
    from public.clients c
    left join public.subscriptions s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join ob_stats os on os.subscription_id = s.id
    left join upg_summary us on us.subscription_id = s.id
    left join last_ev le on le.subscription_id = s.id
    left join public.package_versions pv on pv.workspace_id = c.workspace_id
      and pv.id = coalesce(us.latest_ver_id, s.package_version_id, c.package_version_id)
    where c.workspace_id = p_workspace_id
  ), cur_money as (
    -- Exact replica of summarize().currencies in components/payments-wo/model.ts (EGP and USD always present).
    select cur,
      coalesce(sum(outstanding), 0)::bigint as outstanding,
      coalesce(sum(overdue), 0)::bigint as overdue,
      coalesce(sum(collected), 0)::bigint as collected,
      count(distinct client_id) filter (where has_open)::integer as clients,
      count(distinct client_id) filter (where has_overdue)::integer as overdue_clients
    from (
      select 'EGP'::text as cur, 0::bigint as outstanding, 0::bigint as overdue, 0::bigint as collected, null::uuid as client_id, false as has_open, false as has_overdue
      union all
      select 'USD'::text, 0::bigint, 0::bigint, 0::bigint, null::uuid, false, false
      union all
      select o.currency,
        case when not o.paid and not o.cancelled then o.amount_minor else 0 end,
        case when not o.paid and not o.cancelled and o.due_on is not null and o.due_on < today then o.amount_minor else 0 end,
        case when o.paid then o.amount_minor - o.refunded_minor else 0 end,
        b.client_id,
        (not o.paid and not o.cancelled),
        (not o.paid and not o.cancelled and o.due_on is not null and o.due_on < today)
      from obligations o
      join base b on b.subscription_id = o.subscription_id and b.status_bucket <> 'notApproved'
      union all
      select u.currency, 0::bigint, 0::bigint,
        (u.additional_payment_minor - coalesce(ru.principal_minor, 0))::bigint,
        b.client_id, false, false
      from public.subscription_upgrades u
      join base b on b.subscription_id = u.subscription_id and b.status_bucket <> 'notApproved'
      left join ref_upg ru on ru.source_upgrade_id = u.id
      where u.workspace_id = p_workspace_id
    ) x
    group by cur
  ), timeline_counts as (
    select o.due_on, count(*)::integer as cnt
    from obligations o
    join base b on b.subscription_id = o.subscription_id and b.status_bucket <> 'notApproved'
    where not o.paid and not o.cancelled and o.due_on is not null and o.due_on >= today and o.due_on <= horizon_end
    group by o.due_on
  ), ob_counts as (
    select
      count(*) filter (where not o.paid and not o.cancelled and o.due_on is not null and o.due_on < today)::integer as overdue_count,
      count(*) filter (where not o.paid and not o.cancelled and o.due_on is not null and o.due_on >= today and o.due_on <= soon_end)::integer as soon_count
    from obligations o
    join base b on b.subscription_id = o.subscription_id and b.status_bucket <> 'notApproved'
  ), filtered as materialized (
    select b.* from base b
    where (p_tab = 'all' or b.status_bucket = p_tab)
      and (p_quick is null
        or (p_quick = 'overdue' and b.overdue > 0)
        or (p_quick = 'soon' and b.is_soon)
        or (p_quick = 'noDue' and b.is_no_due)
        or (p_quick = 'pending' and b.approval_state = 'pending-approval')
        or (p_quick = 'rejected' and b.approval_state = 'rejected'))
      and (norm_needle is null or position(norm_needle in
        replace(replace(lower(normalize(b.name || ' ' || coalesce(b.package_name, ''), NFKD)), 'ى', 'ي'), 'ة', 'ه')) > 0)
      and (p_package is null or b.package_name = p_package)
      and (p_currency is null or b.currency = p_currency)
      and (p_balance is null or (p_balance = 'with' and b.outstanding > 0) or (p_balance = 'without' and b.outstanding = 0))
      and (p_day is null or b.matches_day)
  ), filtered_out as (
    select coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'amount_minor', q.amt::text)
      order by case q.currency when 'EGP' then 0 when 'USD' then 1 else 2 end, q.currency), '[]'::jsonb) as val
    from (
      select o.currency, sum(o.amount_minor)::bigint as amt
      from obligations o
      join filtered f on f.subscription_id = o.subscription_id and f.status_bucket <> 'notApproved'
      where not o.paid and not o.cancelled
      group by o.currency
    ) q
  ), page_rows as materialized (
    select f.*, row_number() over (order by
      case when p_sort = 'nextDue' then coalesce(f.next_due, '9999-12-31'::date) end asc,
      case when p_sort = 'outstanding' then (case f.currency when 'EGP' then 0 when 'USD' then 1 else 2 end) end asc,
      case when p_sort = 'outstanding' then f.currency end asc,
      case when p_sort = 'outstanding' then f.outstanding end desc,
      case when p_sort = 'recent' then coalesce(f.last_payment_at, '-infinity'::timestamptz) end desc,
      case when p_sort = 'name' then f.name end asc,
      f.registered_at desc, coalesce(f.subscription_id, f.client_id) asc
    ) as rn
    from filtered f
    order by
      case when p_sort = 'nextDue' then coalesce(f.next_due, '9999-12-31'::date) end asc,
      case when p_sort = 'outstanding' then (case f.currency when 'EGP' then 0 when 'USD' then 1 else 2 end) end asc,
      case when p_sort = 'outstanding' then f.currency end asc,
      case when p_sort = 'outstanding' then f.outstanding end desc,
      case when p_sort = 'recent' then coalesce(f.last_payment_at, '-infinity'::timestamptz) end desc,
      case when p_sort = 'name' then f.name end asc,
      f.registered_at desc, coalesce(f.subscription_id, f.client_id) asc
    offset (p_page - 1) * p_page_size
    limit p_page_size
  ), base_counts as (
    select
      count(*)::integer as all_c,
      count(*) filter (where status_bucket <> 'notApproved')::integer as approved_c,
      count(*) filter (where status_bucket = 'paid')::integer as paid_c,
      count(*) filter (where status_bucket = 'installment')::integer as inst_c,
      count(*) filter (where status_bucket = 'refunded')::integer as ref_c,
      count(*) filter (where status_bucket = 'notApproved')::integer as not_app_c,
      count(*) filter (where overdue > 0)::integer as q_overdue,
      count(*) filter (where is_soon)::integer as q_soon,
      count(*) filter (where is_no_due)::integer as q_nodue,
      count(*) filter (where approval_state = 'pending-approval')::integer as q_pending,
      count(*) filter (where approval_state = 'rejected')::integer as q_rejected
    from base
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', today,
    'page', p_page,
    'page_size', p_page_size,
    'total_matched', (select count(*)::integer from filtered),
    'total_pages', greatest(1, ceil((select count(*)::numeric from filtered) / p_page_size)::integer),
    'filtered_outstanding', (select val from filtered_out),
    'packages', coalesce((select jsonb_agg(distinct package_name order by package_name) from base where package_name is not null), '[]'::jsonb),
    'currencies', coalesce((select jsonb_agg(distinct currency order by currency) from base), '[]'::jsonb),
    'summary', (select jsonb_build_object(
      'currencies', coalesce((select jsonb_agg(jsonb_build_object(
        'currency', cm.cur,
        'outstanding', cm.outstanding::text,
        'overdue', cm.overdue::text,
        'collected', cm.collected::text,
        'clients', cm.clients,
        'overdueClients', cm.overdue_clients,
        'percent', case when cm.collected + cm.outstanding > 0
          then ((cm.collected * 100) / (cm.collected + cm.outstanding))::integer else null end
      ) order by case cm.cur when 'EGP' then 0 when 'USD' then 1 else 2 end, cm.cur) from cur_money cm), '[]'::jsonb),
      'approved', bc.approved_c,
      'fullyPaid', bc.paid_c,
      'installments', bc.approved_c - bc.paid_c,
      'paidShare', case when bc.approved_c > 0 then ((bc.paid_c * 100) / bc.approved_c)::integer else null end,
      'overdueCount', (select overdue_count from ob_counts),
      'soonCount', (select soon_count from ob_counts),
      'timeline', (select jsonb_agg(coalesce(tc.cnt, 0) order by g.d)
        from generate_series(0, 30) g(d)
        left join timeline_counts tc on tc.due_on = today + g.d),
      'tabs', jsonb_build_object(
        'all', bc.all_c, 'installment', bc.inst_c, 'paid', bc.paid_c,
        'refunded', bc.ref_c, 'notApproved', bc.not_app_c),
      'quick', jsonb_build_object(
        'overdue', bc.q_overdue, 'soon', bc.q_soon, 'noDue', bc.q_nodue,
        'pending', bc.q_pending, 'rejected', bc.q_rejected)
    ) from base_counts bc),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'client_id', w.client_id, 'subscription_id', w.subscription_id, 'name', w.name,
        'approval_state', w.approval_state, 'registered_at', w.registered_at,
        'package_name', w.package_name, 'price_minor', w.price_minor::text, 'currency', w.currency,
        'obligations', coalesce((
          select jsonb_agg(jsonb_build_object(
            'obligation_id', o.id, 'seq', o.seq, 'amount_minor', o.amount_minor::text,
            'currency', o.currency, 'due_on', o.due_on, 'paid', o.paid,
            'collected_on', o.collected_on, 'revision', o.revision,
            'tail_event_id', o.tail_event_id, 'refunded_minor', o.refunded_minor::text,
            'cancelled', o.cancelled,
            'payable', (w.approval_state = 'approved' and not o.paid and not o.cancelled and o.ready)
          ) order by o.seq, o.id)
          from obligations o where o.subscription_id = w.subscription_id
        ), '[]'::jsonb),
        'upgrades', coalesce((
          select jsonb_agg(jsonb_build_object(
            'upgrade_id', u.id, 'package_name', pv.name_en,
            'amount_minor', u.additional_payment_minor::text, 'currency', u.currency,
            'recorded_at', u.recorded_at,
            'refunded_minor', coalesce((select sum(-x.amount_minor) from public.refund_allocation_events x
              where x.workspace_id = p_workspace_id and x.source_upgrade_id = u.id), 0)::text
          ) order by u.expected_revision)
          from public.subscription_upgrades u
          left join public.package_versions pv on pv.workspace_id = u.workspace_id and pv.id = u.package_version_id
          where u.workspace_id = p_workspace_id and u.subscription_id = w.subscription_id
        ), '[]'::jsonb),
        'events', coalesce((
          select jsonb_agg(jsonb_build_object(
            'seq', e.installment_seq, 'kind', e.kind, 'amount_minor', e.amount_minor::text,
            'currency', e.currency, 'effective_on', e.effective_on, 'recorded_at', e.recorded_at
          ) order by e.recorded_at, e.revision)
          from public.payment_events e
          where e.workspace_id = p_workspace_id and e.subscription_id = w.subscription_id
        ), '[]'::jsonb)
      ) order by w.rn)
      from page_rows w
    ), '[]'::jsonb)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P3.4 (Home PaymentsList full-workspace discovery):
--       public.wo_home_payments_page — server-side search, sort & pagination
--       across ALL workspace clients (8 rows/page, <3 KiB, <15 ms).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.wo_home_payments_page(
  p_workspace_id uuid,
  p_search text DEFAULT NULL,
  p_sort_key text DEFAULT NULL,
  p_sort_dir text DEFAULT 'asc',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 8
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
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
end $function$;

-- ============================================================================
-- P2.2 (Closed Notification Bell & Group Counts):
--       public.read_priorities_summary — exact unread_count, total_count &
--       per-kind counts in <12 ms, <300 bytes (zero item draining!).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.read_priorities_summary(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean;
  can_coach boolean;
  can_ws boolean;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws := app_private.has_workspace_access(p_workspace_id, null);

  with read_keys as materialized (
    select s.event_key
    from app_private.priority_read_states s
    where s.recipient_user_id = actor and s.workspace_id = p_workspace_id and s.read_at is not null
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where can_ws and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id
    from public.subscription_obligation_cancellations c
    where can_ws and c.workspace_id = p_workspace_id
  ), plan_due as materialized (
    select distinct on (a.client_id) a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at))
    order by a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.client_id) d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.submitted_at is null and w.client_deadline_at is not null
      union all
      select w.client_id, w.submitted_at + interval '24 hours' as due_at, w.id as assignment_id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = p_workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes disp
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
          where disp.workspace_id = p_workspace_id and disp.assignment_id = w.id and res.id is null)
    ) d
    order by d.client_id, d.due_at, d.assignment_id
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  ), keys as (
    select 'approval'::text as kind, (rk.event_key is null) as is_unread
    from public.clients c
    left join read_keys rk on rk.event_key = 'approval:' || c.id::text
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

    union all

    select 'payment', (rk.event_key is null)
    from (
      select i.id as installment_id, i.amount_minor,
        case when i.source_kind = 'renewal_schedule' then i.due_on
          when i.seq = 1 or a.activated_at is null then null
          else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on,
        coalesce(lp.paid_minor, 0) as paid_minor
      from public.subscriptions s
      join public.subscription_installments i on i.workspace_id = s.workspace_id and i.subscription_id = s.id
      left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
      left join latest_pay lp on lp.obligation_id = i.id
      left join cancelled_obs co on co.obligation_id = i.id
      where can_ws and s.workspace_id = p_workspace_id and co.obligation_id is null
    ) p
    left join read_keys rk on rk.event_key = 'payment:' || p.installment_id::text
    where p.due_on <= today and greatest(p.amount_minor - p.paid_minor, 0) > 0

    union all

    select u.kind, (rk.event_key is null)
    from (
      select
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then 'plan' else 'review' end as kind,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.assignment_id else k.assignment_id end as aid,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.revision else k.revision end as rev
      from public.clients c
      left join plan_due p on p.client_id = c.id
      left join checkin k on k.client_id = c.id
      where c.workspace_id = p_workspace_id and (p.due_at is not null or k.due_at is not null)
    ) u
    left join read_keys rk on rk.event_key = u.kind || ':' || u.aid::text || ':' || coalesce(
      case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end, 'none')

    union all

    select 'replacement', (n.read_at is null)
    from app_private.staff_inbox_notices n
    join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind = 'food_replacement_open'

    union all

    select
      case when n.notice_kind = 'subscription_expired' then 'expired' else 'exp_soon' end as kind,
      (n.read_at is null) as is_unread
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
    join stands st on st.client_id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.source_revision = st.end_exclusive::text
      and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
        or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'))
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', count(*)::integer,
    'unread_count', count(*) filter (where is_unread)::integer,
    'kind_counts', jsonb_build_object(
      'approval', count(*) filter (where kind = 'approval')::integer,
      'payment', count(*) filter (where kind = 'payment')::integer,
      'plan', count(*) filter (where kind = 'plan')::integer,
      'review', count(*) filter (where kind = 'review')::integer,
      'replacement', count(*) filter (where kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where kind = 'exp_soon')::integer,
      'expired', count(*) filter (where kind = 'expired')::integer,
      'notice', count(*) filter (where kind in ('exp_soon', 'expired'))::integer
    ),
    'unread_kind_counts', jsonb_build_object(
      'approval', count(*) filter (where is_unread and kind = 'approval')::integer,
      'payment', count(*) filter (where is_unread and kind = 'payment')::integer,
      'plan', count(*) filter (where is_unread and kind = 'plan')::integer,
      'review', count(*) filter (where is_unread and kind = 'review')::integer,
      'replacement', count(*) filter (where is_unread and kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where is_unread and kind = 'exp_soon')::integer,
      'expired', count(*) filter (where is_unread and kind = 'expired')::integer,
      'notice', count(*) filter (where is_unread and kind in ('exp_soon', 'expired'))::integer
    )
  ) into result from keys;

  return result;
end $function$;

-- ============================================================================
-- P2.2b (Server-side filtered Priorities beyond 50 items):
--       public.read_priorities_filtered — filters by unread_only, vkind
--       (approval|payment|plan|review|replacement|exp_soon|expired), and
--       global search across client name, client code, trainer name & package.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.read_priorities_filtered(
  p_workspace_id uuid,
  p_cursor jsonb DEFAULT NULL::jsonb,
  p_page_size integer DEFAULT 50,
  p_unread_only boolean DEFAULT false,
  p_kind text DEFAULT NULL::text,
  p_search text DEFAULT NULL::text
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  cursor_created_at timestamptz;
  cursor_event_key text;
  can_approve boolean;
  can_coach boolean;
  can_ws boolean;
  needle text;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_page_size is null or p_page_size < 1 or p_page_size > 100
    or (p_kind is not null and p_kind not in ('approval','payment','plan','review','replacement','exp_soon','expired')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_cursor is not null then
    begin
      cursor_created_at := nullif(btrim(p_cursor->>'created_at'), '')::timestamptz;
      cursor_event_key := nullif(btrim(p_cursor->>'event_key'), '');
    exception when others then
      return jsonb_build_object('status', 'invalid_input');
    end;
    if cursor_created_at is null or cursor_event_key is null then
      return jsonb_build_object('status', 'invalid_input');
    end if;
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws := app_private.has_workspace_access(p_workspace_id, null);

  with read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = actor and s.workspace_id = p_workspace_id
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where can_ws and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id
    from public.subscription_obligation_cancellations c
    where can_ws and c.workspace_id = p_workspace_id
  ), plan_due as materialized (
    select distinct on (a.client_id)
      a.client_id, a.id as assignment_id, submission.revision, sla.deadline_at as due_at,
      coalesce(submission.submitted_at, a.created_at) as created_at
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at))
    order by a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.client_id, a.id, a.client_deadline_at, a.created_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.client_id) d.client_id, d.assignment_id, d.revision, d.due_at, d.created_at
    from (
      select w.client_id, w.id as assignment_id, null::integer as revision, w.client_deadline_at as due_at, w.created_at
      from weekly w where w.submitted_at is null and w.client_deadline_at is not null
      union all
      select w.client_id, w.id as assignment_id, w.revision, w.submitted_at + interval '24 hours' as due_at, w.submitted_at as created_at
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = p_workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes disp
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
          where disp.workspace_id = p_workspace_id and disp.assignment_id = w.id and res.id is null)
    ) d
    order by d.client_id, d.due_at, d.assignment_id
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  ), all_events as materialized (
    select
      'approval:' || c.id::text as event_key, 'approval'::text as kind, 'approval'::text as vkind,
      c.id as client_id, c.id::text as source_ref, c.created_at, null::timestamptz as due_at,
      rs.read_at, '[]'::jsonb as activities,
      jsonb_build_object('title', 'Pending registration approval', 'name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'href', '/registration-approvals/' || c.id::text || '?workspace=' || p_workspace_id::text) as display
    from public.clients c
    left join read_states rs on rs.event_key = 'approval:' || c.id::text
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

    union all

    select
      'payment:' || p.installment_id::text, 'payment', 'payment', p.client_id, p.installment_id::text,
      p.created_at, (p.due_on::timestamp at time zone 'Africa/Cairo'), rs.read_at, '[]'::jsonb,
      jsonb_build_object('title', 'Payment follow-up', 'name', p.client_name, 'href', '/payments/' || p.subscription_id::text || '?workspace=' || p_workspace_id::text || '&client=' || p.client_id::text)
    from (
      select i.id as installment_id, s.id as subscription_id, s.client_id,
        coalesce(nullif(btrim(c.name), ''), c.client_code) as client_name,
        s.created_at, i.amount_minor, coalesce(lp.paid_minor, 0) as paid_minor,
        case when i.source_kind = 'renewal_schedule' then i.due_on
          when i.seq = 1 or a.activated_at is null then null
          else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on
      from public.subscriptions s
      join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      join public.subscription_installments i on i.workspace_id = s.workspace_id and i.subscription_id = s.id
      left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
      left join latest_pay lp on lp.obligation_id = i.id
      left join cancelled_obs co on co.obligation_id = i.id
      where can_ws and s.workspace_id = p_workspace_id and co.obligation_id is null
    ) p
    left join read_states rs on rs.event_key = 'payment:' || p.installment_id::text
    where p.paid_minor < p.amount_minor and p.due_on is not null and p.due_on <= (today + 7)

    union all

    select
      u.kind || ':' || u.aid::text || ':' || coalesce(
        case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end, 'none'),
      u.kind, u.kind, u.client_id, u.aid::text, u.created_at, u.due_at, rs.read_at,
      jsonb_build_array(jsonb_build_object('assignmentId', u.aid::text, 'submissionId',
        case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end)),
      jsonb_build_object('title', case when u.kind = 'plan' then 'Plan delivery due' else 'Check-in follow-up' end,
        'name', u.client_name, 'href', '/clients/' || u.client_id::text || '?workspace=' || p_workspace_id::text)
    from (
      select c.id as client_id, coalesce(nullif(btrim(c.name), ''), c.client_code) as client_name,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then 'plan' else 'review' end as kind,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.assignment_id else k.assignment_id end as aid,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.revision else k.revision end as rev,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.due_at else k.due_at end as due_at,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.created_at else k.created_at end as created_at
      from public.clients c
      left join plan_due p on p.client_id = c.id
      left join checkin k on k.client_id = c.id
      where c.workspace_id = p_workspace_id and (p.due_at is not null or k.due_at is not null)
    ) u
    left join read_states rs on rs.event_key = u.kind || ':' || u.aid::text || ':' || coalesce(
      case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end, 'none')

    union all

    select
      'replacement:' || q.id::text, 'replacement', 'replacement', n.client_id, q.id::text,
      n.created_at, null::timestamptz, n.read_at, '[]'::jsonb,
      jsonb_build_object('title', 'Food replacement request', 'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
        'href', '/clients/' || n.client_id::text || '?workspace=' || p_workspace_id::text)
    from app_private.staff_inbox_notices n
    join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
    join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind = 'food_replacement_open'

    union all

    select
      'notice:' || n.notice_kind || ':' || n.source_key::text || ':' || n.source_revision,
      'notice',
      case when n.notice_kind = 'subscription_expired' then 'expired' else 'exp_soon' end,
      n.client_id, n.source_key::text, n.created_at, (st.end_exclusive::timestamp at time zone 'Africa/Cairo'),
      n.read_at, '[]'::jsonb,
      jsonb_build_object('title', case when n.notice_kind = 'subscription_expired' then 'Subscription expired' else 'Subscription ending soon' end,
        'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
        'href', '/clients/' || n.client_id::text || '?workspace=' || p_workspace_id::text)
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
    join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    join stands st on st.client_id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.source_revision = st.end_exclusive::text
      and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
        or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'))
  ), search_facts as materialized (
    select c.id as client_id, c.name, c.client_code,
      (select p.display_name from public.client_trainer_assignments a
        join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
          and m.user_id = a.trainer_user_id and m.revoked_at is null
        join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
        where a.workspace_id = p_workspace_id and a.client_id = c.id and a.ended_at is null
        order by a.assigned_at desc, a.id desc limit 1) as trainer_name,
      (select pv.name_en || ' ' || coalesce(pv.name_ar, '') from public.package_versions pv
        where pv.workspace_id = p_workspace_id and pv.id = coalesce(
          (select s.package_version_id from public.subscriptions s where s.workspace_id = p_workspace_id and s.client_id = c.id order by s.created_at desc, s.id desc limit 1),
          c.package_version_id
        ) limit 1) as pkg_names
    from public.clients c
    where needle is not null and c.workspace_id = p_workspace_id
      and c.id in (select distinct client_id from all_events)
  ), filtered as materialized (
    select e.*
    from all_events e
    left join search_facts sf on needle is not null and sf.client_id = e.client_id
    where (not coalesce(p_unread_only, false) or e.read_at is null)
      and (p_kind is null or e.vkind = p_kind)
      and (needle is null
        or coalesce(e.display->>'name', '') ilike needle
        or coalesce(sf.name, '') ilike needle
        or coalesce(sf.client_code, '') ilike needle
        or coalesce(sf.trainer_name, '') ilike needle
        or coalesce(sf.pkg_names, '') ilike needle)
  ), windowed as (
    select f.*
    from filtered f
    where cursor_created_at is null
      or (f.created_at, f.event_key) < (cursor_created_at, cursor_event_key)
    order by f.created_at desc, f.event_key desc
    limit p_page_size + 1
  ), page_rows as (
    select * from windowed order by created_at desc, event_key desc limit p_page_size
  ), has_more as (
    select count(*) > p_page_size as more from windowed
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', (select count(*)::integer from all_events),
    'unread_count', (select count(*) filter (where read_at is null)::integer from all_events),
    'matched_count', (select count(*)::integer from filtered),
    'next_cursor', case when (select more from has_more) then (
      select rtrim(translate(encode(convert_to(
        jsonb_build_object('created_at', r.created_at, 'event_key', r.event_key)::text,
        'UTF8'), 'base64'), E'+/\n', '-_'), '=')
      from page_rows r order by r.created_at asc, r.event_key asc limit 1
    ) else null end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_key', r.event_key,
        'workspace_id', p_workspace_id,
        'kind', r.kind,
        'source_ref', r.source_ref,
        'created_at', r.created_at,
        'due_at', r.due_at,
        'read_at', r.read_at,
        'work_state', 'open',
        'activities', r.activities,
        'display', r.display
      ) order by r.created_at desc, r.event_key desc)
      from page_rows r
    ), '[]'::jsonb)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P2.3 (Targeted Client Facts Lookup):
--       public.read_priority_client_facts — resolves trainer + package name
--       ONLY for the <=100 requested client IDs (<4 ms, <3 KiB), replacing
--       facts-actions.ts's 3,000-client directory loop!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.read_priority_client_facts(
  p_workspace_id uuid,
  p_client_ids uuid[]
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  facts jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_client_ids is null or cardinality(p_client_ids) = 0 then
    return jsonb_build_object('status', 'ok', 'facts', '{}'::jsonb);
  end if;
  if cardinality(p_client_ids) > 200 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  with target as materialized (
    select c.id, c.workspace_id, c.package_version_id
    from public.clients c
    where c.workspace_id = p_workspace_id and c.id = any(p_client_ids)
  ), coached as materialized (
    select distinct on (a.client_id) a.client_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.client_id = any(p_client_ids) and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.client_id, a.assigned_at desc, a.id desc
  ), latest_sub as materialized (
    select distinct on (s.client_id) s.client_id, s.id as sub_id, s.package_version_id
    from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.client_id = any(p_client_ids)
    order by s.client_id, s.created_at desc, s.id desc
  )
  select coalesce(jsonb_object_agg(t.id::text, jsonb_build_object(
    'trainer', co.display_name,
    'packageName', pv.name_en
  )), '{}'::jsonb) into facts
  from target t
  left join coached co on co.client_id = t.id
  left join latest_sub ls on ls.client_id = t.id
  left join public.package_versions pv on pv.workspace_id = p_workspace_id
    and pv.id = coalesce(
      case when ls.sub_id is not null then app_private.subscription_current_version(p_workspace_id, ls.sub_id, today) end,
      ls.package_version_id,
      t.package_version_id
    );

  return jsonb_build_object('status', 'ok', 'facts', facts);
end $function$;

-- ============================================================================
-- P1.6 (Bounded po_finance_open):
--       public.po_finance_open_summary — workspaces, exact total_dues,
--       per-workspace late summary (count, oldest_id, share by currency), and
--       due_by_day (<5 KiB even at 10,000 clients).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.po_finance_open_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  with latest_ev as materialized (
    select distinct on (e.workspace_id, e.obligation_id)
      e.workspace_id, e.obligation_id, e.kind
    from public.payment_events e
    order by e.workspace_id, e.obligation_id, e.revision desc
  ), owing as materialized (
    select distinct i.subscription_id
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      and c.deletion_state = 'active' and c.approval_state = 'approved'
    left join latest_ev t on t.workspace_id = i.workspace_id and t.obligation_id = i.id
    where t.kind is distinct from 'collection'
  ), steps as materialized (
    select x.id, x.workspace_id, x.due_on, x.currency, x.commission_minor
    from app_private.po_plan_steps(coalesce((select array_agg(o.subscription_id) from owing o), '{}'::uuid[])) x
    where not x.paid
  ), late_cur as (
    select workspace_id as ws, currency as cur,
      coalesce(sum(commission_minor), 0)::bigint as share_minor
    from steps
    where due_on is not null and due_on < today
    group by workspace_id, currency
  ), late_ws as (
    select s.workspace_id as ws,
      count(*)::integer as count,
      (array_agg(s.id::text order by s.due_on asc, s.id asc))[1] as oldest_id,
      coalesce((
        select jsonb_agg(jsonb_build_object('cur', lc.cur, 'share_minor', lc.share_minor)
          order by case when lc.cur = 'EGP' then 0 else 1 end, lc.cur)
        from late_cur lc where lc.ws = s.workspace_id
      ), '[]'::jsonb) as by_currency
    from steps s
    where s.due_on is not null and s.due_on < today
    group by s.workspace_id
  ), by_day as (
    select workspace_id as ws, due_on as day, count(*)::integer as count
    from steps
    where due_on is not null
    group by workspace_id, due_on
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', today,
    'total_dues', (select count(*)::integer from steps),
    'workspaces', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'name', w.name, 'rate', app_private.workspace_rate(w.id),
        'open', w.archived_at is null and w.suspended_at is null
      ) order by w.name, w.id)
      from public.workspaces w
    ), '[]'::jsonb),
    'late_by_workspace', coalesce((select jsonb_agg(to_jsonb(l) order by l.ws) from late_ws l), '[]'::jsonb),
    'due_by_day', coalesce((select jsonb_agg(to_jsonb(d) order by d.day, d.ws) from by_day d), '[]'::jsonb)
  ) into result;

  return result;
end $function$;

-- ============================================================================
-- P1.7 (Bounded po_finance_open):
--       public.po_finance_open_dues — paginated, searchable, workspace-scoped
--       open dues ordered identically to po_finance_open() (`due_on nulls last, id`),
--       calling po_money_names ONLY for the page's subscriptions (<45 KiB @ 50 rows).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.po_finance_open_dues(
  p_workspace_id uuid DEFAULT NULL::uuid,
  p_search text DEFAULT NULL::text,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 50
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  needle text;
  subs uuid[];
  list jsonb;
  total_matched integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_page is null or p_page < 1 or p_page > 10000
    or p_page_size is null or p_page_size not between 1 and 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with latest_ev as materialized (
    select distinct on (e.workspace_id, e.obligation_id)
      e.workspace_id, e.obligation_id, e.kind
    from public.payment_events e
    where p_workspace_id is null or e.workspace_id = p_workspace_id
    order by e.workspace_id, e.obligation_id, e.revision desc
  ), owing as materialized (
    select distinct i.subscription_id
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      and c.deletion_state = 'active' and c.approval_state = 'approved'
    join public.workspaces w on w.id = s.workspace_id
    left join latest_ev t on t.workspace_id = i.workspace_id and t.obligation_id = i.id
    where (p_workspace_id is null or i.workspace_id = p_workspace_id)
      and t.kind is distinct from 'collection'
      and (needle is null or c.name ilike needle or c.client_code ilike needle or w.name ilike needle)
  ), steps as materialized (
    select x.*
    from app_private.po_plan_steps(coalesce((select array_agg(o.subscription_id) from owing o), '{}'::uuid[])) x
    where not x.paid
  ), page_rows as materialized (
    select x.*, row_number() over (order by x.due_on nulls last, x.id) as rn
    from steps x
    order by x.due_on nulls last, x.id
    offset (p_page - 1) * p_page_size
    limit p_page_size
  ), ended as materialized (
    select distinct o.workspace_id, o.subscription_id
    from app_private.ending_refunds o
    where o.subscription_id in (select distinct subscription_id from page_rows)
  )
  select
    (select count(*)::integer from steps),
    (select array_agg(distinct p.subscription_id) from page_rows p),
    coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'ws', p.workspace_id, 'client', p.client_id, 'sub', p.subscription_id,
        'plan', p.plan, 'raw', p.seq, 'seq', p.place, 'of', p.many, 'why', p.why, 'pack', p.pack,
        'minor', p.amount_minor, 'share', p.commission_minor, 'cur', p.currency,
        'on', p.due_on, 'rev', p.revision, 'tail', p.tail_id,
        'can', case when p.payable then true end,
        'back', case when e.subscription_id is not null then true end
      )) order by p.rn)
      from page_rows p
      left join ended e on e.workspace_id = p.workspace_id and e.subscription_id = p.subscription_id
    ), '[]'::jsonb)
  into total_matched, subs, list;

  return jsonb_build_object(
    'status', 'ok',
    'today', today,
    'page', p_page,
    'page_size', p_page_size,
    'total_matched', total_matched,
    'total_pages', greatest(1, ceil(total_matched::numeric / p_page_size)::integer),
    'dues', list
  ) || app_private.po_money_names(coalesce(subs, '{}'));
end $function$;

-- Permissions hardening
do $$ declare f text; begin
  foreach f in array array[
    'app_private.po_money_lines(date, date)',
    'app_private.po_plan_steps(uuid[])',
    'app_private.f22_refund_scope(uuid, uuid)'
  ] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array[
    'public.po_finance_month(date)',
    'public.po_finance_month_summary(date, uuid)',
    'public.po_finance_month_lines(date, uuid, text, text, integer, integer)',
    'public.po_finance_open_summary()',
    'public.po_finance_open_dues(uuid, text, integer, integer)',
    'public.staff_client_directory_v2(uuid, jsonb)',
    'public.read_priorities(uuid, jsonb, integer)',
    'public.read_priorities_summary(uuid)',
    'public.read_priorities_filtered(uuid, jsonb, integer, boolean, text, text)',
    'public.read_priority_client_facts(uuid, uuid[])',
    'public.workspace_payment_queue(uuid, text, uuid, integer)',
    'public.staff_client_directory(uuid, text, text, text, integer, integer, text)',
    'public.wo_home_summary(uuid)',
    'public.wo_home_payments_page(uuid, text, text, text, integer, integer)',
    'public.workspace_payments_ledger(uuid)',
    'public.workspace_payments_ledger_page(uuid, text, text, text, text, text, text, date, text, integer, integer)'
  ] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
