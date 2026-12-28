-- Takes 20270318000000, 20270318001000 and 20270318002000 out again. It refuses when something was recorded with them that the
-- earlier version could not keep: a refund with a reason, a typed rate of an upgrade, or a month the calendar closed.
begin;
do $$ begin
  if exists (select 1 from app_private.refund_reasons) or exists (select 1 from app_private.upgrade_rates where provider_key = 'TYPED')
    or exists (select 1 from public.p7_month_snapshots where finalized_by is null) then raise exception 'finance_records_exist'; end if;
end $$;
select cron.unschedule(jobid) from cron.job where jobname = 'lifter-p7-salary-month';
CREATE OR REPLACE FUNCTION app_private.po_money_lines(p_from date, p_to date)
 RETURNS TABLE(id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid, day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with events as materialized (
    select e.id, e.kind, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.collected_on, e.amount_minor, e.commission_minor,
      e.currency::text as currency, fx.status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from public.payment_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= p_from::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < p_to::timestamp at time zone 'Africa/Cairo'
  ), nothing as (
    select c.id as a, r.id as b from events r
    join events c on c.workspace_id = r.workspace_id and c.id = r.reverses_event_id
    where date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.status is not distinct from r.status and c.rate is not distinct from r.rate))
  )
  select e.id, case e.kind when 'collection' then 'in' else 'undo' end, e.workspace_id, e.subscription_id, e.obligation_id,
    e.revision, e.reverses_event_id, e.day, e.collected_on, e.amount_minor, e.commission_minor, e.currency, e.rate, e.egp,
    e.commission_minor * e.rate
  from events e
  where not exists (select 1 from nothing n where n.a = e.id or n.b = e.id)
  union all
  -- A refund uses the rate of the payment it gives back, as the report does.
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null, a.source_collection_event_id,
    a.effective_on, null, a.amount_minor, a.commission_minor, a.currency::text, r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id = a.workspace_id and fx.payment_event_id = a.source_collection_event_id
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= p_from and a.effective_on < p_to
$function$;

CREATE OR REPLACE FUNCTION app_private.po_fx_waiting_lines(p_workspace_id uuid, p_month_start date)
 RETURNS TABLE(workspace_id uuid, kind text, line_id uuid, currency text, rate_day date, waiting_since timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.workspace_id, e.kind::text, e.id, e.currency::text,
    (e.recorded_at at time zone 'Africa/Cairo')::date, e.recorded_at
  from public.payment_events e
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
  where e.currency <> 'EGP' and fx.status is distinct from 'ready'
    and e.kind in ('collection', 'correction_reversal')
    and (p_workspace_id is null or e.workspace_id = p_workspace_id)
    and (p_month_start is null or (e.recorded_at >= p_month_start::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < (p_month_start + interval '1 month')::timestamp at time zone 'Africa/Cairo'))
  union all
  -- A refund uses the rate of the payment it gives back. A refund of an upgrade has no such payment, so the
  -- day of its rate is unknown and stays null.
  select a.workspace_id, 'refund', a.id, a.currency::text,
    (e.recorded_at at time zone 'Africa/Cairo')::date, a.recorded_at
  from public.refund_allocation_events a
  left join public.payment_events e
    on e.workspace_id = a.workspace_id and e.id = a.source_collection_event_id
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
  where a.currency <> 'EGP' and fx.status is distinct from 'ready'
    and (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and (p_month_start is null or (a.effective_on >= p_month_start
      and a.effective_on < (p_month_start + interval '1 month')))
$function$;

CREATE OR REPLACE FUNCTION public.po_reporting_aggregate(p_workspace_id uuid DEFAULT NULL::uuid, p_month_start date DEFAULT NULL::date, p_package_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_month_start is not null and (not isfinite(p_month_start) or extract(day from p_month_start)<>1) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if p_workspace_id is not null and not exists (
    select 1 from public.workspaces w where w.id=p_workspace_id
  ) then return jsonb_build_object('status','not_permitted'); end if;
  if p_package_id is not null and not exists (
    select 1 from public.package_offers o
    where o.package_id=p_package_id and (p_workspace_id is null or o.workspace_id=p_workspace_id)
  ) then return jsonb_build_object('status','not_permitted'); end if;

  with payment_source as (
    select e.id,e.workspace_id,e.subscription_id,e.kind,e.amount_minor,e.commission_minor,e.currency,
      e.recorded_at,s.client_id,o.package_id,to_char(e.recorded_at at time zone 'Africa/Cairo','YYYY-MM') month_key,
      fx.status fx_status,
      case when e.currency='EGP' then e.amount_minor::numeric when fx.status='ready' then fx.exact_egp_minor else null end converted_exact,
      case when e.currency='EGP' then e.commission_minor::numeric when fx.status='ready' then e.commission_minor::numeric*fx.rate else null end converted_commission_exact
    from public.payment_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id
    where (p_workspace_id is null or e.workspace_id=p_workspace_id)
      and (p_month_start is null or (e.recorded_at>=p_month_start::timestamp at time zone 'Africa/Cairo'
        and e.recorded_at<(p_month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo'))
      and (p_package_id is null or o.package_id=p_package_id) and e.kind in ('collection','correction_reversal')
  ), refund_source as (
    select a.id,a.workspace_id,a.subscription_id,'refund'::text kind,a.amount_minor,a.commission_minor,a.currency,
      a.effective_on::timestamp at time zone 'Africa/Cairo' recorded_at,s.client_id,o.package_id,
      to_char(a.effective_on,'YYYY-MM') month_key,fx.status fx_status,
      case when a.currency='EGP' then a.amount_minor::numeric when fx.status='ready' then a.amount_minor::numeric*fx.rate else null end converted_exact,
      case when a.currency='EGP' then a.commission_minor::numeric when fx.status='ready' then a.commission_minor::numeric*fx.rate else null end converted_commission_exact
    from public.refund_allocation_events a
    join public.subscriptions s on s.workspace_id=a.workspace_id and s.id=a.subscription_id
    left join public.payment_events source_event
      on source_event.workspace_id=a.workspace_id and source_event.id=a.source_collection_event_id
    left join public.subscription_upgrades source_upgrade
      on source_upgrade.workspace_id=a.workspace_id and source_upgrade.subscription_id=a.subscription_id
      and source_upgrade.id=a.source_upgrade_id
    join public.package_versions v on v.workspace_id=s.workspace_id
      and v.id=coalesce(source_upgrade.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=source_event.workspace_id and fx.payment_event_id=source_event.id
    where (p_workspace_id is null or a.workspace_id=p_workspace_id)
      and (p_month_start is null or (a.effective_on>=p_month_start and a.effective_on<(p_month_start+interval '1 month')))
      and (p_package_id is null or o.package_id=p_package_id)
  ), source as (select * from payment_source union all select * from refund_source), currency_totals as (
    select currency,
      sum(amount_minor) filter (where kind='collection') collection_minor,
      sum(amount_minor) filter (where kind='correction_reversal') reversal_minor,
      sum(amount_minor) filter (where kind='refund') refund_minor,
      count(distinct client_id) distinct_clients,count(distinct subscription_id) distinct_subscriptions,
      sum(commission_minor) commission_minor,
      sum(converted_exact) converted_exact,
      sum(converted_commission_exact) converted_commission_exact,
      count(*) filter (where currency<>'EGP' and fx_status is distinct from 'ready')::integer pending_fx_count
    from source group by currency
  ), workspace_totals as (
    select workspace_id,currency,
      sum(amount_minor) filter (where kind='collection') collection_minor,
      sum(amount_minor) filter (where kind='correction_reversal') reversal_minor,
      sum(amount_minor) filter (where kind='refund') refund_minor,
      count(distinct client_id) distinct_clients,count(distinct subscription_id) distinct_subscriptions,
      sum(commission_minor) commission_minor,
      sum(converted_exact) converted_exact,
      sum(converted_commission_exact) converted_commission_exact,
      count(*) filter (where currency<>'EGP' and fx_status is distinct from 'ready')::integer pending_fx_count
    from source group by workspace_id,currency
  ), month_totals as (
    select month_key,currency,
      sum(amount_minor) filter (where kind='collection') collection_minor,
      sum(amount_minor) filter (where kind='correction_reversal') reversal_minor,
      sum(amount_minor) filter (where kind='refund') refund_minor,
      count(distinct client_id) distinct_clients,count(distinct subscription_id) distinct_subscriptions,
      sum(commission_minor) commission_minor,
      sum(converted_exact) converted_exact,
      sum(converted_commission_exact) converted_commission_exact,
      count(*) filter (where currency<>'EGP' and fx_status is distinct from 'ready')::integer pending_fx_count
    from source group by month_key,currency
  ), package_totals as (
    select package_id,currency,
      sum(amount_minor) filter (where kind='collection') collection_minor,
      sum(amount_minor) filter (where kind='correction_reversal') reversal_minor,
      sum(amount_minor) filter (where kind='refund') refund_minor,
      count(distinct client_id) distinct_clients,count(distinct subscription_id) distinct_subscriptions,
      sum(commission_minor) commission_minor,
      sum(converted_exact) converted_exact,
      sum(converted_commission_exact) converted_commission_exact,
      count(*) filter (where currency<>'EGP' and fx_status is distinct from 'ready')::integer pending_fx_count
    from source group by package_id,currency
  ), count_source as (
    select c.workspace_id,to_char(c.created_at at time zone 'Africa/Cairo','YYYY-MM') month_key,o.package_id,
      'client'::text count_kind,c.id entity_id
    from public.clients c join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    where (p_workspace_id is null or c.workspace_id=p_workspace_id)
      and (p_month_start is null or (c.created_at>=p_month_start::timestamp at time zone 'Africa/Cairo'
        and c.created_at<(p_month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo'))
      and (p_package_id is null or o.package_id=p_package_id)
    union all
    select s.workspace_id,to_char(s.created_at at time zone 'Africa/Cairo','YYYY-MM'),o.package_id,
      'subscription'::text,s.id
    from public.subscriptions s join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    where (p_workspace_id is null or s.workspace_id=p_workspace_id)
      and (p_month_start is null or (s.created_at>=p_month_start::timestamp at time zone 'Africa/Cairo'
        and s.created_at<(p_month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo'))
      and (p_package_id is null or o.package_id=p_package_id)
  )
  select jsonb_build_object(
    'status','ok',
    'workspace_id',p_workspace_id,
    'month',case when p_month_start is null then null else to_char(p_month_start,'YYYY-MM') end,
    'counts',(select jsonb_build_object('distinct_clients',coalesce(count(distinct entity_id) filter(where count_kind='client'),0),
      'distinct_subscriptions',coalesce(count(distinct entity_id) filter(where count_kind='subscription'),0)) from count_source),
    'workspace_counts',coalesce((select jsonb_agg(jsonb_build_object('workspace_id',workspace_id,
      'workspace_name',(select w.name from public.workspaces w where w.id=grouped_counts.workspace_id),
      'distinct_clients',distinct_clients,'distinct_subscriptions',distinct_subscriptions) order by workspace_id)
      from (select workspace_id,count(distinct entity_id) filter(where count_kind='client') distinct_clients,
        count(distinct entity_id) filter(where count_kind='subscription') distinct_subscriptions
        from count_source group by workspace_id) grouped_counts),'[]'::jsonb),
    'month_counts',coalesce((select jsonb_agg(jsonb_build_object('month',month_key,
      'distinct_clients',distinct_clients,'distinct_subscriptions',distinct_subscriptions) order by month_key)
      from (select month_key,count(distinct entity_id) filter(where count_kind='client') distinct_clients,
        count(distinct entity_id) filter(where count_kind='subscription') distinct_subscriptions
        from count_source group by month_key) grouped_counts),'[]'::jsonb),
    'package_counts',coalesce((select jsonb_agg(jsonb_build_object('package_id',package_id,
      'distinct_clients',distinct_clients,'distinct_subscriptions',distinct_subscriptions) order by package_id)
      from (select package_id,count(distinct entity_id) filter(where count_kind='client') distinct_clients,
        count(distinct entity_id) filter(where count_kind='subscription') distinct_subscriptions
        from count_source group by package_id) grouped_counts),'[]'::jsonb),
    'currency_totals',coalesce((select jsonb_agg(jsonb_build_object(
      'currency',currency,'collection_minor',coalesce(collection_minor,0)::text,
      'reversal_minor',coalesce(reversal_minor,0)::text,'refund_minor',coalesce(refund_minor,0)::text,
      'commission_minor',coalesce(commission_minor,0)::text,
      'converted_egp_exact',converted_exact::text,'converted_commission_egp_exact',converted_commission_exact::text,
      'converted_egp_minor',case when converted_exact is null then null else case when converted_exact<0 then ceil(converted_exact-0.5)::bigint::text else floor(converted_exact+0.5)::bigint::text end end,
      'converted_commission_egp_minor',case when converted_commission_exact is null then null
        when converted_commission_exact<0 then ceil(converted_commission_exact-0.5)::bigint::text
        else floor(converted_commission_exact+0.5)::bigint::text end,
      'pending_fx_count',pending_fx_count
    ) order by currency) from currency_totals),'[]'::jsonb),
    'workspaces',coalesce((select jsonb_agg(jsonb_build_object(
      'workspace_id',workspace_id,'workspace_name',(select w.name from public.workspaces w where w.id=workspace_totals.workspace_id),'currency',currency,'collection_minor',coalesce(collection_minor,0)::text,
      'reversal_minor',coalesce(reversal_minor,0)::text,'refund_minor',coalesce(refund_minor,0)::text,
      'commission_minor',coalesce(commission_minor,0)::text,
      'converted_egp_exact',converted_exact::text,'converted_commission_egp_exact',converted_commission_exact::text,
      'converted_egp_minor',case when converted_exact is null then null else case when converted_exact<0 then ceil(converted_exact-0.5)::bigint::text else floor(converted_exact+0.5)::bigint::text end end,
      'converted_commission_egp_minor',case when converted_commission_exact is null then null
        when converted_commission_exact<0 then ceil(converted_commission_exact-0.5)::bigint::text
        else floor(converted_commission_exact+0.5)::bigint::text end,
      'pending_fx_count',pending_fx_count
    ) order by workspace_id,currency) from workspace_totals),'[]'::jsonb),
    'months',coalesce((select jsonb_agg(jsonb_build_object(
      'month',month_key,'currency',currency,'collection_minor',coalesce(collection_minor,0)::text,
      'reversal_minor',coalesce(reversal_minor,0)::text,'refund_minor',coalesce(refund_minor,0)::text,
      'commission_minor',coalesce(commission_minor,0)::text,
      'converted_egp_exact',converted_exact::text,'converted_commission_egp_exact',converted_commission_exact::text,
      'converted_egp_minor',case when converted_exact is null then null else case when converted_exact<0 then ceil(converted_exact-0.5)::bigint::text else floor(converted_exact+0.5)::bigint::text end end,
      'converted_commission_egp_minor',case when converted_commission_exact is null then null
        when converted_commission_exact<0 then ceil(converted_commission_exact-0.5)::bigint::text
        else floor(converted_commission_exact+0.5)::bigint::text end,
      'pending_fx_count',pending_fx_count
    ) order by month_key,currency) from month_totals),'[]'::jsonb),
    'packages',coalesce((select jsonb_agg(jsonb_build_object(
      'package_id',package_id,'currency',currency,'collection_minor',coalesce(collection_minor,0)::text,
      'reversal_minor',coalesce(reversal_minor,0)::text,'refund_minor',coalesce(refund_minor,0)::text,
      'commission_minor',coalesce(commission_minor,0)::text,
      'converted_egp_exact',converted_exact::text,'converted_commission_egp_exact',converted_commission_exact::text,
      'converted_egp_minor',case when converted_exact is null then null else case when converted_exact<0 then ceil(converted_exact-0.5)::bigint::text else floor(converted_exact+0.5)::bigint::text end end,
      'converted_commission_egp_minor',case when converted_commission_exact is null then null
        when converted_commission_exact<0 then ceil(converted_commission_exact-0.5)::bigint::text
        else floor(converted_commission_exact+0.5)::bigint::text end,
      'pending_fx_count',pending_fx_count
    ) order by package_id,currency) from package_totals),'[]'::jsonb)
  ) into result;
  return result;
end; $function$;

CREATE OR REPLACE FUNCTION public.po_reporting_source_rows(p_workspace_id uuid, p_month_start date DEFAULT NULL::date, p_package_id uuid DEFAULT NULL::uuid, p_page_size integer DEFAULT 50, p_cursor_recorded_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_event_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; actor uuid:=auth.uid();
begin
  if actor is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_page_size is null or p_page_size not between 1 and 100
    or (p_month_start is not null and (not isfinite(p_month_start) or extract(day from p_month_start)<>1))
    or ((p_cursor_recorded_at is null)<>(p_cursor_event_id is null)) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if not exists(select 1 from public.workspaces w where w.id=p_workspace_id)
    or (p_package_id is not null and not exists(
      select 1 from public.package_offers o where o.workspace_id=p_workspace_id and o.package_id=p_package_id
    )) then return jsonb_build_object('status','not_permitted'); end if;
  with payment_rows as (
    select e.id,e.workspace_id,e.subscription_id,s.client_id,c.name client_name,o.package_id,
      e.kind,e.amount_minor::text amount_minor,e.commission_minor::text commission_minor,e.currency,e.recorded_at,
      fx.status fx_status,fx.provider_key,fx.rate,fx.publication_date,
      case when e.currency='EGP' then e.amount_minor::numeric
        when fx.status='ready' then fx.exact_egp_minor else null end converted_egp_exact,
      case when e.currency='EGP' then e.commission_minor::numeric
        when fx.status='ready' then e.commission_minor::numeric*fx.rate else null end converted_commission_egp_exact
    from public.payment_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id
    where e.workspace_id=p_workspace_id and e.kind in ('collection','correction_reversal')
      and (p_month_start is null or (
        e.recorded_at >= p_month_start::timestamp at time zone 'Africa/Cairo'
        and e.recorded_at < (p_month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo'
      ))
      and (p_package_id is null or o.package_id=p_package_id)
      and (p_cursor_recorded_at is null or (e.recorded_at,e.id)<(p_cursor_recorded_at,p_cursor_event_id))
    ), refund_rows as (
    select a.id,a.workspace_id,a.subscription_id,s.client_id,c.name client_name,o.package_id,'refund'::text kind,
      a.amount_minor::text amount_minor,a.commission_minor::text commission_minor,a.currency,
      a.effective_on::timestamp at time zone 'Africa/Cairo' recorded_at,fx.status fx_status,fx.provider_key,fx.rate,fx.publication_date,
      case when a.currency='EGP' then a.amount_minor::numeric when fx.status='ready' then a.amount_minor::numeric*fx.rate else null end converted_egp_exact,
      case when a.currency='EGP' then a.commission_minor::numeric when fx.status='ready' then a.commission_minor::numeric*fx.rate else null end converted_commission_egp_exact
    from public.refund_allocation_events a
    join public.subscriptions s on s.workspace_id=a.workspace_id and s.id=a.subscription_id
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    left join public.payment_events source_event
      on source_event.workspace_id=a.workspace_id and source_event.id=a.source_collection_event_id
    left join public.subscription_upgrades source_upgrade
      on source_upgrade.workspace_id=a.workspace_id and source_upgrade.subscription_id=a.subscription_id
      and source_upgrade.id=a.source_upgrade_id
    join public.package_versions v on v.workspace_id=s.workspace_id
      and v.id=coalesce(source_upgrade.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=source_event.workspace_id and fx.payment_event_id=source_event.id
    where a.workspace_id=p_workspace_id
      and (p_month_start is null or (a.effective_on>=p_month_start and a.effective_on<(p_month_start+interval '1 month')))
      and (p_package_id is null or o.package_id=p_package_id)
      and (p_cursor_recorded_at is null or ((a.effective_on::timestamp at time zone 'Africa/Cairo'),a.id)<(p_cursor_recorded_at,p_cursor_event_id))
  ), client_rows as (
    select md5('client-count:'||c.id::text)::uuid id,c.workspace_id,null::uuid subscription_id,c.id client_id,
      c.name client_name,o.package_id,'client_count'::text kind,null::text amount_minor,null::text commission_minor,
      null::text currency,c.created_at recorded_at,null::text fx_status,null::text provider_key,null::numeric rate,
      null::date publication_date,null::numeric converted_egp_exact,null::numeric converted_commission_egp_exact
    from public.clients c
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    where c.workspace_id=p_workspace_id
      and (p_month_start is null or (c.created_at>=p_month_start::timestamp at time zone 'Africa/Cairo'
        and c.created_at<(p_month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo'))
      and (p_package_id is null or o.package_id=p_package_id)
      and (p_cursor_recorded_at is null or (c.created_at,md5('client-count:'||c.id::text)::uuid)<(p_cursor_recorded_at,p_cursor_event_id))
  ), subscription_rows as (
    select md5('subscription-count:'||s.id::text)::uuid id,s.workspace_id,s.id subscription_id,s.client_id,
      c.name client_name,o.package_id,'subscription_count'::text kind,null::text amount_minor,null::text commission_minor,
      null::text currency,s.created_at recorded_at,null::text fx_status,null::text provider_key,null::numeric rate,
      null::date publication_date,null::numeric converted_egp_exact,null::numeric converted_commission_egp_exact
    from public.subscriptions s
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    where s.workspace_id=p_workspace_id
      and (p_month_start is null or (s.created_at>=p_month_start::timestamp at time zone 'Africa/Cairo'
        and s.created_at<(p_month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo'))
      and (p_package_id is null or o.package_id=p_package_id)
      and (p_cursor_recorded_at is null or (s.created_at,md5('subscription-count:'||s.id::text)::uuid)<(p_cursor_recorded_at,p_cursor_event_id))
  ), rows as (select * from payment_rows union all select * from refund_rows
    union all select * from client_rows union all select * from subscription_rows), page as (
    select * from rows order by recorded_at desc,id desc limit p_page_size
  )
  select jsonb_build_object('status','ok','workspace_id',p_workspace_id,
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
      'event_id',id,'workspace_id',workspace_id,'subscription_id',subscription_id,'client_id',client_id,
      'client_name',client_name,'package_id',package_id,'kind',kind,'amount_minor',amount_minor,
      'commission_minor',commission_minor,'currency',currency,'recorded_at',recorded_at,
      'fx',case when currency='EGP' then jsonb_build_object('status','ready','provider',null,'rate','1','publication_date',null)
        when fx_status='ready' then jsonb_build_object('status','ready','provider',provider_key,'rate',rate::text,'publication_date',publication_date)
        else jsonb_build_object('status','pending') end,
      'converted_egp_exact',converted_egp_exact::text,
      'converted_commission_egp_exact',converted_commission_egp_exact::text
    ) order by recorded_at desc,id desc) from page),'[]'::jsonb),
    'has_more',(select count(*)>p_page_size from rows),
    'next_cursor',(select case when count(*)>p_page_size then jsonb_build_object(
      'recorded_at',(array_agg(recorded_at order by recorded_at desc,id desc))[p_page_size],
      'event_id',(array_agg(id order by recorded_at desc,id desc))[p_page_size]
    ) else null end from rows)) into result;
  return result;
end; $function$;

CREATE OR REPLACE FUNCTION public.po_platform_month_compare(p_month_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  now_local timestamp := statement_timestamp() at time zone 'Africa/Cairo';
  prev_start date;
  month_end date;
  running boolean;
  point timestamptz;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month_start is null or not isfinite(p_month_start) or extract(day from p_month_start) <> 1 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  prev_start := (p_month_start - interval '1 month')::date;
  month_end := (p_month_start + interval '1 month')::date;
  running := now_local >= p_month_start and now_local < month_end;
  -- The 31st of a month reads against the whole of a shorter month before it.
  point := case when running then
    least(prev_start + (now_local - p_month_start::timestamp), p_month_start::timestamp) at time zone 'Africa/Cairo' end;

  with money as (
    select e.workspace_id, e.currency::text as currency, e.recorded_at as at,
      case when e.currency = 'EGP' then e.amount_minor::numeric
        when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from public.payment_events e
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= prev_start::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < month_end::timestamp at time zone 'Africa/Cairo'
    union all
    select a.workspace_id, a.currency::text, a.effective_on::timestamp at time zone 'Africa/Cairo',
      case when a.currency = 'EGP' then a.amount_minor::numeric
        when fx.status = 'ready' then a.amount_minor::numeric * fx.rate end
    from public.refund_allocation_events a
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id = a.workspace_id and fx.payment_event_id = a.source_collection_event_id
    where a.effective_on >= prev_start and a.effective_on < month_end
  ), spans(span, lo, hi) as (
    values ('now', p_month_start::timestamp at time zone 'Africa/Cairo', month_end::timestamp at time zone 'Africa/Cairo'),
      ('previous', prev_start::timestamp at time zone 'Africa/Cairo', p_month_start::timestamp at time zone 'Africa/Cairo'),
      ('same_point', prev_start::timestamp at time zone 'Africa/Cairo', point)
  ), money_currency as (
    -- Null workspace is the whole platform. Rounding is per currency, as in the report.
    select s.span, m.workspace_id, m.currency, sum(m.egp) as exact,
      count(*) filter (where m.currency <> 'EGP' and m.egp is null)::integer as waiting
    from spans s join money m on m.at >= s.lo and m.at < s.hi
    group by grouping sets ((s.span, m.workspace_id, m.currency), (s.span, m.currency))
  ), money_total as (
    select c.span, c.workspace_id,
      coalesce(sum(case when c.exact < 0 then ceil(c.exact - 0.5) else floor(c.exact + 0.5) end), 0)::bigint::text as egp,
      sum(c.waiting)::integer as waiting
    from money_currency c group by c.span, c.workspace_id
  ), joined as (
    select s.span, c.workspace_id, count(*)::integer as n
    from spans s join public.clients c on c.created_at >= s.lo and c.created_at < s.hi
    group by grouping sets ((s.span, c.workspace_id), (s.span))
  ), scopes as (
    select null::uuid as id union all select w.id from public.workspaces w where w.archived_at is null
  ), rows as (
    select sc.id,
      jsonb_object_agg(s.span, case when s.hi is null then null else jsonb_build_object(
        'clients', coalesce(j.n, 0), 'egp_minor', coalesce(m.egp, '0'), 'fx_waiting', coalesce(m.waiting, 0)) end) as value
    from scopes sc cross join spans s
    left join joined j on j.span = s.span and j.workspace_id is not distinct from sc.id
    left join money_total m on m.span = s.span and m.workspace_id is not distinct from sc.id
    group by sc.id
  )
  select jsonb_build_object('status', 'ok', 'month', to_char(p_month_start, 'YYYY-MM'),
    'previous_month', to_char(prev_start, 'YYYY-MM'), 'running', running,
    'platform', (select r.value from rows r where r.id is null),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('workspace_id', r.id) || r.value order by r.id)
      from rows r where r.id is not null), '[]'::jsonb)
  ) into result;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.po_workspace_year(p_workspace_id uuid, p_last_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  now_local timestamp := statement_timestamp() at time zone 'Africa/Cairo';
  last_month date := coalesce(p_last_month, date_trunc('month', statement_timestamp() at time zone 'Africa/Cairo')::date);
  first_month date; month_end date; prev_start date; opened date; point timestamptz; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or not isfinite(last_month) or extract(day from last_month)<>1 then
    return jsonb_build_object('status','invalid_input');
  end if;
  select date_trunc('month',w.created_at at time zone 'Africa/Cairo')::date into opened from public.workspaces w where w.id=p_workspace_id;
  if not found then return jsonb_build_object('status','not_found'); end if;
  first_month := (last_month-interval '11 months')::date;
  month_end := (last_month+interval '1 month')::date;
  prev_start := (last_month-interval '1 month')::date;
  -- The same day and time one month earlier, exactly as po_platform_month_compare places it.
  point := case when now_local>=last_month and now_local<month_end then
    least(prev_start+(now_local-last_month::timestamp),last_month::timestamp) at time zone 'Africa/Cairo' end;
  with money as (
    -- The lines and rates of po_platform_month_compare, for one workspace and twelve months.
    select e.currency::text as currency,e.recorded_at as at,(e.recorded_at at time zone 'Africa/Cairo')::date as rate_day,
      e.kind::text as kind,e.amount_minor::numeric as amount,
      case when e.currency='EGP' then e.amount_minor::numeric when fx.status='ready' then fx.exact_egp_minor end as egp
    from public.payment_events e
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id
    where e.workspace_id=p_workspace_id and e.kind in ('collection','correction_reversal')
      and e.recorded_at>=first_month::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at<month_end::timestamp at time zone 'Africa/Cairo'
    union all
    select a.currency::text,a.effective_on::timestamp at time zone 'Africa/Cairo',(e.recorded_at at time zone 'Africa/Cairo')::date,
      'refund',a.amount_minor::numeric,
      case when a.currency='EGP' then a.amount_minor::numeric when fx.status='ready' then a.amount_minor::numeric*fx.rate end
    from public.refund_allocation_events a
    left join public.payment_events e on e.workspace_id=a.workspace_id and e.id=a.source_collection_event_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=a.workspace_id and fx.payment_event_id=a.source_collection_event_id
    where a.workspace_id=p_workspace_id and a.effective_on>=first_month and a.effective_on<month_end
  ), spans as (
    select m::date as month,m::timestamp at time zone 'Africa/Cairo' as lo,(m+interval '1 month')::timestamp at time zone 'Africa/Cairo' as hi
      from generate_series(first_month::timestamp,last_month::timestamp,interval '1 month') m
    union all select null,prev_start::timestamp at time zone 'Africa/Cairo',point where point is not null
  ), by_currency as (
    select s.month,m.currency,sum(m.egp) as exact,sum(m.amount) filter(where m.egp is null) as apart,
      count(*) filter(where m.egp is null and m.kind='collection')::integer as payments
    from spans s join money m on m.at>=s.lo and m.at<s.hi group by s.month,m.currency
  ), filled as (
    select s.month,
      (select count(*)::integer from public.clients c where c.workspace_id=p_workspace_id and c.created_at>=s.lo and c.created_at<s.hi) as joined,
      -- Rounded per currency, as in every report.
      (select coalesce(sum(case when b.exact<0 then ceil(b.exact-0.5) else floor(b.exact+0.5) end),0)::bigint::text
        from by_currency b where b.month is not distinct from s.month) as egp_minor,
      (select coalesce(jsonb_agg(jsonb_build_object('currency',b.currency,'amount_minor',b.apart::bigint::text) order by b.currency),'[]'::jsonb)
        from by_currency b where b.month=s.month and b.apart<>0) as apart,
      (select coalesce(sum(b.payments),0)::integer from by_currency b where b.month=s.month) as payments,
      -- Null when a line has no known rate day: a smaller number would claim too much.
      (select case when count(*) filter(where m.rate_day is null)=0 then count(distinct (m.currency,m.rate_day))::integer end
        from money m where m.egp is null and m.at>=s.lo and m.at<s.hi) as rates
    from spans s
  )
  select jsonb_build_object('status','ok','as_of',statement_timestamp(),'today',now_local::date,
    'months',(select jsonb_agg(jsonb_build_object('month',to_char(f.month,'YYYY-MM'),'open',f.month>=opened,'joined',f.joined,
      'egp_minor',f.egp_minor,'apart',f.apart,'payments',f.payments,'rates',f.rates) order by f.month) from filled f where f.month is not null),
    -- Only when the workspace was already there.
    'same_point',(select jsonb_build_object('joined',f.joined,'egp_minor',f.egp_minor) from filled f where f.month is null and prev_start>=opened))
  into result;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.package_monthly_collections(workspace_id uuid, month_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; local_start timestamptz; local_end timestamptz;
begin
  if auth.uid() is null or app_private.current_staff_role() is null then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if app_private.current_staff_role() not in ('platform_owner','workspace_owner')
    or not app_private.has_workspace_access(workspace_id,null) or month_start is null
    or extract(day from month_start)<>1 then return jsonb_build_object('status','not_permitted'); end if;
  local_start:=month_start::timestamp at time zone 'Africa/Cairo';
  local_end:=(month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo';
  with source as (
    select e.id,e.workspace_id,e.subscription_id,e.kind,e.amount_minor,e.currency,e.commission_minor,
      e.recorded_at,e.effective_on,e.obligation_id,s.client_id,c.name client_name,v.offer_id,o.package_id,
      fx.status fx_status,fx.provider_key,fx.rate,fx.publication_date,fx.exact_egp_minor,
      case when e.currency='EGP' then e.amount_minor::numeric
        when fx.status='ready' then fx.exact_egp_minor else null end converted_exact
    from public.payment_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    left join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id
    where e.workspace_id=package_monthly_collections.workspace_id
      and e.recorded_at>=local_start and e.recorded_at<local_end
      and e.kind in ('collection','correction_reversal')
  )
  select jsonb_build_object('status','ok','month',to_char(month_start,'YYYY-MM'),
    'collections',coalesce((select jsonb_agg(jsonb_build_object(
      'event_id',id,'subscription_id',subscription_id,'client_id',client_id,'client_name',client_name,'package_id',package_id,
      'kind',kind,'amount_minor',amount_minor::text,'currency',currency,
      'recorded_at',recorded_at,
      'fx',case when currency='EGP' then jsonb_build_object('status','ready','provider',null,'rate','1','publication_date',null)
        when fx_status='ready' then jsonb_build_object('status','ready','provider',provider_key,'rate',rate::text,'publication_date',publication_date)
        else jsonb_build_object('status','pending') end,
      'converted_egp_exact',converted_exact::text
    ) order by recorded_at,id) from source where kind='collection'),'[]'::jsonb),
    'accounting_events',coalesce((select jsonb_agg(jsonb_build_object(
      'event_id',id,'subscription_id',subscription_id,'client_id',client_id,'client_name',client_name,'package_id',package_id,
      'kind',kind,'amount_minor',amount_minor::text,'currency',currency,
      'recorded_at',recorded_at
    ) order by recorded_at,id) from source where kind='correction_reversal'),'[]'::jsonb),
    'pending_event_ids',coalesce((select jsonb_agg(id order by id) from source
      where currency<>'EGP' and fx_status is distinct from 'ready'),'[]'::jsonb),
    'converted_egp_minor',coalesce((select floor(sum(converted_exact)+0.5)::bigint::text from source
      where kind='collection' and converted_exact is not null),'0')) into result;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.package_commission_report(workspace_id uuid, month_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; local_start timestamptz; local_end timestamptz;
begin
  if auth.uid() is null or app_private.current_staff_role() is null then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if app_private.current_staff_role() not in ('platform_owner','workspace_owner')
    or not app_private.has_workspace_access(workspace_id,null) or month_start is null
    or extract(day from month_start)<>1 then return jsonb_build_object('status','not_permitted'); end if;
  local_start:=month_start::timestamp at time zone 'Africa/Cairo';
  local_end:=(month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo';
  with source as (
    select o.package_id,e.currency,e.commission_minor,
      case when e.currency='EGP' then e.commission_minor::numeric
        when fx.status='ready' then e.commission_minor::numeric*fx.rate else null end converted_exact
    from public.payment_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id and fx.status='ready'
    where e.workspace_id=package_commission_report.workspace_id
      and e.recorded_at>=local_start and e.recorded_at<local_end
      and e.kind in ('collection','correction_reversal')
  ), grouped as (
    select package_id,
      jsonb_object_agg(currency,commission_minor::text) original_commission_by_currency,
      sum(converted_exact) converted_exact,
      sum(pending_event_count)::integer pending_event_count
    from (
      select package_id,currency,sum(commission_minor)::numeric commission_minor,
        sum(converted_exact) converted_exact,
        count(*) filter (where converted_exact is null and currency<>'EGP') pending_event_count
      from source group by package_id,currency
    ) by_currency group by package_id
  )
  select jsonb_build_object('status','ok','month',to_char(month_start,'YYYY-MM'),
    'commissions',coalesce((select jsonb_agg(jsonb_build_object(
      'package_id',package_id,'original_commission_by_currency',original_commission_by_currency,
      'converted_egp_exact',converted_exact::text,
      'converted_egp_minor',case when converted_exact is null then null
        when converted_exact < 0 then ceil(converted_exact-0.5)::bigint::text
        else floor(converted_exact+0.5)::bigint::text end,
      'pending_event_count',pending_event_count
    ) order by package_id) from grouped),'[]'::jsonb)) into result;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.package_collection_commissions(workspace_id uuid, month_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; local_start timestamptz; local_end timestamptz;
begin
  if auth.uid() is null or app_private.current_staff_role() is null then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if app_private.current_staff_role() not in ('platform_owner','workspace_owner')
    or not app_private.has_workspace_access(workspace_id,null) or month_start is null
    or extract(day from month_start)<>1 then return jsonb_build_object('status','not_permitted'); end if;
  local_start:=month_start::timestamp at time zone 'Africa/Cairo';
  local_end:=(month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo';
  select jsonb_build_object('status','ok','commissions',coalesce(jsonb_agg(jsonb_build_object(
    'event_id',e.id,
    'commission_minor',e.commission_minor::text,
    'converted_egp_exact',(case when e.currency='EGP' then e.commission_minor::numeric
      when fx.status='ready' then e.commission_minor::numeric*fx.rate else null end)::text
  ) order by e.recorded_at,e.id),'[]'::jsonb)) into result
  from public.payment_events e
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id and fx.status='ready'
  where e.workspace_id=package_collection_commissions.workspace_id
    and e.recorded_at>=local_start and e.recorded_at<local_end
    and e.kind='collection';
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.workspace_payments_ledger(workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  with obligations as (
    select i.subscription_id,i.id,i.seq,i.amount_minor,i.currency,
      t.id tail_event_id,coalesce(t.revision,0) revision,coalesce(t.kind='collection',false) paid,
      case when t.kind='collection' then t.collected_on end collected_on,
      coalesce(r.principal_minor,0)::bigint refunded_minor,
      exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id) cancelled,
      case when i.renewal_id is not null or s.kind='renewal' then i.due_on when i.seq=1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end due_on,
      (i.seq=1 or (a.activated_at is not null and not exists(select 1 from public.subscription_installments prior
        left join lateral (select e.kind from public.payment_events e where e.workspace_id=prior.workspace_id and e.obligation_id=prior.id order by e.revision desc limit 1) prior_tail on true
        where prior.workspace_id=i.workspace_id and prior.subscription_id=i.subscription_id and prior.seq<i.seq and coalesce(prior_tail.kind,'')<>'collection'))) ready
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    left join lateral (select e.id,e.revision,e.kind,e.collected_on from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
    left join lateral (select sum(-x.amount_minor) principal_minor from public.refund_allocation_events x where x.workspace_id=i.workspace_id and x.subscription_id=i.subscription_id and x.obligation_id=i.id) r on true
    where i.workspace_id=workspace_payments_ledger.workspace_id
  ), rows as (
    select c.id client_id,s.id subscription_id,c.name,c.approval_state,c.created_at registered_at,
      (select v.name_en from public.package_versions v where v.workspace_id=c.workspace_id and v.id=coalesce(s.package_version_id,c.package_version_id)) package_name,
      coalesce(s.price_minor,l.price_minor,m.price_minor,0)::bigint price_minor,
      coalesce(s.currency,l.currency,m.currency,'EGP') currency
    from public.clients c
    left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    where c.workspace_id=workspace_payments_ledger.workspace_id
  )
  select jsonb_build_object('status','ok',
    'today',(clock_timestamp() at time zone 'Africa/Cairo')::date,
    'rows',coalesce(jsonb_agg(jsonb_build_object(
      'client_id',w.client_id,'subscription_id',w.subscription_id,'name',w.name,'approval_state',w.approval_state,
      'registered_at',w.registered_at,'package_name',w.package_name,'price_minor',w.price_minor::text,'currency',w.currency,
      'obligations',coalesce((select jsonb_agg(jsonb_build_object(
          'obligation_id',o.id,'seq',o.seq,'amount_minor',o.amount_minor::text,'currency',o.currency,'due_on',o.due_on,
          'paid',o.paid,'collected_on',o.collected_on,'revision',o.revision,'tail_event_id',o.tail_event_id,
          'refunded_minor',o.refunded_minor::text,'cancelled',o.cancelled,
          'payable',w.approval_state='approved' and not o.paid and not o.cancelled and o.ready) order by o.seq,o.id)
        from obligations o where o.subscription_id=w.subscription_id),'[]'::jsonb),
      'events',coalesce((select jsonb_agg(jsonb_build_object(
          'seq',e.installment_seq,'kind',e.kind,'amount_minor',e.amount_minor::text,'currency',e.currency,
          'effective_on',e.effective_on,'recorded_at',e.recorded_at) order by e.recorded_at,e.revision)
        from public.payment_events e where e.workspace_id=workspace_payments_ledger.workspace_id and e.subscription_id=w.subscription_id),'[]'::jsonb)
    ) order by w.registered_at desc,w.client_id,w.subscription_id),'[]'::jsonb))
  into result from rows w;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION app_private.po_rate_may_be_typed(p_currency text, p_day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p_currency in ('USD', 'SAR') and (statement_timestamp() at time zone 'Africa/Cairo')::date >= p_day + 3
    and not exists (select 1 from app_private.package_reporting_fx_snapshots s
      where s.source_currency = p_currency and s.status = 'ready' and s.provider_key <> 'TYPED'
        and s.transaction_at >= p_day::timestamp at time zone 'Africa/Cairo'
        and s.transaction_at < (p_day + 1)::timestamp at time zone 'Africa/Cairo')
$function$;

CREATE OR REPLACE FUNCTION public.po_finance_rate(p_currency text, p_day date, p_rate text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare value numeric; changed integer; typed_before boolean;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_currency is null or p_currency not in ('USD', 'SAR') or p_day is null or not isfinite(p_day)
    or p_rate is null or p_rate !~ '^[0-9]{1,4}(\.[0-9]{1,6})?$' then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  value := p_rate::numeric;
  -- The same limits as for the bank's own.
  if (p_currency = 'USD' and value not between 1 and 1000) or (p_currency = 'SAR' and value not between 0.5 and 300) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  -- Two windows that type for the same day wait for each other.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po_finance_rate:' || p_currency || ':' || p_day::text, 0));
  if app_private.po_rate_may_be_typed(p_currency, p_day) then
    update app_private.package_reporting_fx_snapshots s
      set status = 'ready', provider_key = 'TYPED', rate = value, exact_egp_minor = e.amount_minor::numeric * value,
        typed_by = auth.uid(), typed_at = clock_timestamp()
      from public.payment_events e
      where e.workspace_id = s.workspace_id and e.id = s.payment_event_id and s.status = 'pending' and s.source_currency = p_currency
        and s.transaction_at >= p_day::timestamp at time zone 'Africa/Cairo'
        and s.transaction_at < (p_day + 1)::timestamp at time zone 'Africa/Cairo';
    get diagnostics changed = row_count;
    if changed > 0 then return jsonb_build_object('status', 'ok', 'payments', changed); end if;
    -- The same rate again is an answer that got lost, not a second change.
    select exists (select 1 from app_private.package_reporting_fx_snapshots s
      where s.source_currency = p_currency and s.provider_key = 'TYPED' and s.rate = value and s.typed_by = auth.uid()
        and s.transaction_at >= p_day::timestamp at time zone 'Africa/Cairo'
        and s.transaction_at < (p_day + 1)::timestamp at time zone 'Africa/Cairo') into typed_before;
    if typed_before then return jsonb_build_object('status', 'ok', 'payments', 0); end if;
  end if;
  return jsonb_build_object('status', 'changed');
end $function$;

CREATE OR REPLACE FUNCTION public.list_pending_package_reporting_fx_snapshots(p_limit integer)
 RETURNS TABLE(workspace_id uuid, payment_event_id uuid, source_currency text, transaction_at timestamp with time zone, provider_key text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.role() <> 'service_role' then
    return;
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 100 then
    return;
  end if;

  return query
    select s.workspace_id,
      s.payment_event_id,
      s.source_currency,
      s.transaction_at,
      s.provider_key
    from app_private.package_reporting_fx_snapshots s
    where s.status = 'pending'
    order by s.transaction_at asc, s.workspace_id asc, s.payment_event_id asc
    limit p_limit;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_package_reporting_fx_snapshot(p_workspace_id uuid, p_payment_event_id uuid, p_status text, p_provider_key text, p_rate text, p_publication_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ev public.payment_events%rowtype; prev app_private.package_reporting_fx_snapshots%rowtype;
declare rate_value numeric; provider text; next_status text; exact_value numeric;
begin
  if auth.role() <> 'service_role' then return jsonb_build_object('status','not_permitted'); end if;
  select * into ev from public.payment_events e
    where e.workspace_id=p_workspace_id and e.id=p_payment_event_id;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select * into prev from app_private.package_reporting_fx_snapshots s
    where s.workspace_id=p_workspace_id and s.payment_event_id=p_payment_event_id;
  if found and prev.status='ready' then
    return jsonb_build_object('status','ready','provider',prev.provider_key,'rate',prev.rate::text,
      'publication_date',prev.publication_date,'exact_egp_minor',prev.exact_egp_minor::text);
  end if;
  if p_status not in ('pending','ready') then return jsonb_build_object('status','invalid_input'); end if;
  if ev.currency='EGP' then
    if p_status<>'ready' or p_provider_key is not null or p_rate is distinct from '1' or p_publication_date is not null then
      return jsonb_build_object('status','invalid_input');
    end if;
    next_status:='ready'; provider:=null; rate_value:=1; exact_value:=ev.amount_minor;
  else
    provider:=case ev.currency when 'USD' then 'CBE' when 'SAR' then 'SAMA' else null end;
    if provider is null or p_provider_key is distinct from provider then
      return jsonb_build_object('status','invalid_input');
    end if;
    if p_status='pending' then
      if p_rate is not null or p_publication_date is not null then return jsonb_build_object('status','invalid_input'); end if;
      next_status:='pending'; rate_value:=null; exact_value:=null;
    else
      begin rate_value:=p_rate::numeric; exception when others then return jsonb_build_object('status','invalid_input'); end;
      if p_publication_date is null or p_publication_date >= (ev.recorded_at at time zone 'Africa/Cairo')::date
        or rate_value <= 0 or rate_value::text in ('NaN','Infinity','-Infinity')
        or (ev.currency='USD' and (rate_value < 1 or rate_value > 1000))
        or (ev.currency='USD' and extract(dow from p_publication_date) in (5,6))
        or (ev.currency='SAR' and (rate_value < 0.5 or rate_value > 300)) then
        return jsonb_build_object('status','invalid_input');
      end if;
      next_status:='ready'; exact_value:=ev.amount_minor::numeric*rate_value;
    end if;
  end if;
  if prev.payment_event_id is null then
    insert into app_private.package_reporting_fx_snapshots(
      workspace_id,payment_event_id,status,source_currency,provider_key,rate,publication_date,
      transaction_at,exact_egp_minor
    ) values (
      p_workspace_id,p_payment_event_id,next_status,ev.currency,provider,rate_value,p_publication_date,
      ev.recorded_at,exact_value
    );
  elsif prev.status='pending' and next_status='ready' then
    update app_private.package_reporting_fx_snapshots set status='ready',rate=rate_value,
      publication_date=p_publication_date,exact_egp_minor=exact_value
      where workspace_id=p_workspace_id and payment_event_id=p_payment_event_id;
  end if;
  return jsonb_build_object('status',next_status,'provider',provider,'rate',rate_value::text,
    'publication_date',p_publication_date,'exact_egp_minor',exact_value::text);
end $function$;

CREATE OR REPLACE FUNCTION public.po_finance_month(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;

  with lines as materialized (
    select l.* from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(distinct l.subscription_id) from lines l)) x
  )
  select (select array_agg(distinct l.subscription_id) from lines l),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', s.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
      'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
      'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
      -- A rate that is missing: may it be typed already, or can the bank still send it? A refund waits with the payment it gives back.
      'type', case when l.rate is null and l.kind <> 'back' and app_private.po_rate_may_be_typed(l.currency, l.day) then true end,
      'typed', case when fx.provider_key = 'TYPED' then (fx.typed_at at time zone 'Africa/Cairo')::date end,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', x.why,
      'pack', coalesce(x.pack, (select v.name_en from public.package_versions v where v.workspace_id = s.workspace_id and v.id = s.package_version_id)),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end, 'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      -- Only the last word about an instalment can be taken back, and not after a refund.
      'can', case when l.kind = 'in' and x.tail_id = l.id and not exists (select 1 from public.refund_operations o
        where o.workspace_id = l.workspace_id and o.subscription_id = l.subscription_id) then true end
    )) order by l.day, l.id), '[]'::jsonb)
    into subs, list
  from lines l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join steps x on x.id = l.obligation_id
  left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id = l.workspace_id
    and fx.payment_event_id = case when l.kind = 'back' then l.source_id else l.id end;
  return jsonb_build_object('status', 'ok', 'month', to_char(p_month, 'YYYY-MM'), 'lines', list,
      -- The newest saved rate of each currency, to compare a typed one with.
      'rates', coalesce((select jsonb_object_agg(q.source_currency, q.rate::text) from (
        select distinct on (s.source_currency) s.source_currency, s.rate from app_private.package_reporting_fx_snapshots s
        where s.status = 'ready' and s.source_currency <> 'EGP' order by s.source_currency, s.transaction_at desc, s.payment_event_id) q), '{}'::jsonb))
    || app_private.po_money_names(coalesce(subs, '{}'));
end $function$;

CREATE OR REPLACE FUNCTION public.p7_finalize_month(p_workspace_id uuid, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid; snapshot_id uuid; totals jsonb; split jsonb; watermark timestamptz;
  month_end timestamptz; unsettled integer := 0; waiting integer := 0;
begin
  actor := auth.uid();
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_month is null or extract(day from p_month) <> 1
    or p_month >= app_private.p7_month_for_trigger(statement_timestamp()) then
    return jsonb_build_object('status', 'invalid_period');
  end if;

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
  if actor is distinct from auth.uid() or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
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
  values (p_workspace_id, p_month, 'p7-net-points-v1', watermark, totals, split, actor)
  returning id into snapshot_id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id,
    workspace_id, details)
  values (actor, 'workforce.month_finalized', 'p7_month_snapshots', snapshot_id,
    p_workspace_id, jsonb_build_object('reference', 'p7-month:' || snapshot_id::text));
  return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
    'effective_month', p_month) || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end
    || case when waiting > 0 then jsonb_build_object('waiting', waiting) else '{}'::jsonb end;
end $function$;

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
  select 'payroll:'||s.effective_month::text,'payroll',null::uuid,'Platform',min(s.created_at),count(*)::integer,'/payroll',max(s.created_at)
  from public.p7_payroll_snapshots s
  where s.version=(select max(s2.version) from public.p7_payroll_snapshots s2 where s2.employee_id=s.employee_id and s2.effective_month=s.effective_month)
    and not exists(select 1 from public.p7_payroll_approvals a where a.employee_id=s.employee_id and a.effective_month=s.effective_month and a.snapshot_id=s.id)
  group by s.effective_month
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
  ), payroll as (
    select f.event_key, row_number() over(partition by f.event_key order by p.display_name,s.employee_id) as rn,
      jsonb_build_object('employee_id',s.employee_id,'name',coalesce(p.display_name,u.email),'role',p.role,
        'snapshot_id',s.id,'version',s.version,'amount_minor',s.amount_minor::text,'currency',s.currency,
        'base_minor',s.lineage->>'salary_amount_minor') as line
    from feed f
    join public.p7_payroll_snapshots s on 'payroll:'||s.effective_month::text=f.event_key
    left join public.staff_profiles p on p.user_id=s.employee_id
    left join auth.users u on u.id=s.employee_id
    where f.kind='payroll'
      and s.version=(select max(x.version) from public.p7_payroll_snapshots x
        where x.employee_id=s.employee_id and x.effective_month=s.effective_month)
      and not exists(select 1 from public.p7_payroll_approvals a
        where a.employee_id=s.employee_id and a.effective_month=s.effective_month and a.snapshot_id=s.id)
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

drop function public.my_salary_adjustments(date), public.po_finance_find(text), public.po_finance_upgrade(jsonb), public.po_finance_refund(jsonb),
  public.po_finance_purchase(uuid);
drop function app_private.po_refund_state(uuid, uuid), app_private.p7_salaries_due(), app_private.p7_close_due_months(date),
  app_private.p7_close_month(uuid, date, uuid), app_private.p7_salary_stage(date, date);
alter table public.p7_month_snapshots alter column finalized_by set not null;
drop trigger subscription_upgrade_rate on public.subscription_upgrades;
drop view app_private.income_events, app_private.income_rates;
delete from app_private.retention_purge_allowlist where table_oid in ('app_private.upgrade_rates'::regclass, 'app_private.refund_reasons'::regclass);
drop table app_private.upgrade_rates, app_private.refund_reasons;
drop function app_private.guard_upgrade_rate(), app_private.guard_refund_reason(), app_private.seed_upgrade_rate();
delete from supabase_migrations.schema_migrations where version in ('20270318000000', '20270318001000', '20270318002000');
notify pgrst, 'reload schema';
commit;
