-- Upgrade payments count as income, exactly once (owner's decision, 2026-12-26).
--
-- An upgrade keeps what the client added (additional_payment_minor), never the new package's whole price: 1,000 and then an upgrade
-- of 500 is 1,500. It counts on the Cairo day it was recorded, like every payment, and the platform's part is the one fixed with it.
-- Until now its refund was taken off every total and the payment itself was in none.
-- Every report below reads the same two lists, income_events and income_rates, so none of them can miss it or count it twice.
-- No saved record changes. Upgrades from before today are in the lists too; those in another currency start waiting for their rate.

/* ------------------------------------------------------------- a rate of its own */

create table app_private.upgrade_rates (
  workspace_id uuid not null,
  upgrade_id uuid not null,
  status text not null check (status in ('pending', 'ready')),
  source_currency text not null check (source_currency ~ '^[A-Z]{3}$'),
  target_currency text not null default 'EGP' check (target_currency = 'EGP'),
  provider_key text,
  rate numeric,
  publication_date date,
  transaction_at timestamptz not null,
  exact_egp_minor numeric,
  recorded_at timestamptz not null default clock_timestamp(),
  typed_by uuid,
  typed_at timestamptz,
  primary key (workspace_id, upgrade_id),
  foreign key (workspace_id, upgrade_id) references public.subscription_upgrades(workspace_id, id) on delete restrict,
  -- The same rules as for a payment (package_reporting_fx_snapshots).
  check (
    (status = 'pending' and source_currency <> 'EGP' and provider_key is not null and provider_key <> 'TYPED' and rate is null
      and publication_date is null and exact_egp_minor is null and typed_by is null and typed_at is null)
    or (status = 'ready' and rate is not null and rate > 0 and exact_egp_minor is not null and (
      (typed_by is null and typed_at is null and (
        (source_currency = 'EGP' and provider_key is null and rate = 1 and publication_date is null)
        or (source_currency = 'USD' and provider_key = 'CBE' and publication_date is not null)
        or (source_currency = 'SAR' and provider_key = 'SAMA' and publication_date is not null)))
      or (provider_key is not null and provider_key = 'TYPED' and source_currency in ('USD', 'SAR') and publication_date is null
        and typed_by is not null and typed_at is not null))))
);
comment on table app_private.upgrade_rates is 'The exchange rate of an upgrade payment, fixed once like the rate of any payment.';

-- Why money was given back, in the owner's words. record_refund keeps the refund itself.
create table app_private.refund_reasons (
  refund_operation_id uuid primary key,
  workspace_id uuid not null,
  reason text not null check (reason = btrim(reason, E' \t\n\r') and length(reason) between 3 and 500),
  recorded_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  recorded_at timestamptz not null default clock_timestamp(),
  foreign key (workspace_id, refund_operation_id) references public.refund_operations(workspace_id, id) on delete restrict
);
comment on table app_private.refund_reasons is 'What the platform owner wrote when a refund was recorded. Only they read it.';

do $$ declare t text; begin
  foreach t in array array['app_private.upgrade_rates', 'app_private.refund_reasons'] loop
    execute format('alter table %s owner to postgres', t);
    execute format('revoke all on %s from public, anon, authenticated, service_role', t);
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
  end loop;
end $$;

-- Both go with a client whose data is purged. The refund itself stays, without the client.
insert into app_private.retention_purge_allowlist(table_oid, can_delete, can_update, traverse) values
  ('app_private.upgrade_rates'::regclass, true, false, true), ('app_private.refund_reasons'::regclass, true, false, true);

create function app_private.guard_upgrade_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if app_private.retention_purge_context_allows(tg_relid, 'DELETE') then return old; end if;
    raise exception 'immutable_reporting_snapshot' using errcode = '23514';
  end if;
  -- A rate can arrive once. After that nothing about it changes.
  if old.status = 'ready' or new.status <> 'ready'
    or (new.workspace_id, new.upgrade_id, new.source_currency, new.target_currency, new.transaction_at, new.recorded_at)
      is distinct from (old.workspace_id, old.upgrade_id, old.source_currency, old.target_currency, old.transaction_at, old.recorded_at) then
    raise exception 'immutable_reporting_snapshot' using errcode = '23514';
  end if;
  return new;
end $$;
create function app_private.guard_refund_reason() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then return old; end if;
  raise exception 'immutable_refund_reason' using errcode = '23514';
end $$;
create trigger upgrade_rates_no_change before update or delete on app_private.upgrade_rates
  for each row execute function app_private.guard_upgrade_rate();
create trigger upgrade_rates_no_truncate before truncate on app_private.upgrade_rates
  for each statement execute function app_private.forbid_delete();
create trigger refund_reasons_no_change before update or delete on app_private.refund_reasons
  for each row execute function app_private.guard_refund_reason();
create trigger refund_reasons_no_truncate before truncate on app_private.refund_reasons
  for each statement execute function app_private.forbid_delete();

-- One row for each upgrade somebody paid for: ready at once in pounds, waiting for the bank in another currency.
create function app_private.seed_upgrade_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.additional_payment_minor > 0 and new.currency in ('EGP', 'USD', 'SAR') then
    insert into app_private.upgrade_rates(workspace_id, upgrade_id, status, source_currency, provider_key, rate, transaction_at, exact_egp_minor)
    values (new.workspace_id, new.id, case new.currency when 'EGP' then 'ready' else 'pending' end, new.currency,
      case new.currency when 'USD' then 'CBE' when 'SAR' then 'SAMA' end, case new.currency when 'EGP' then 1 end,
      new.recorded_at, case new.currency when 'EGP' then new.additional_payment_minor end);
  end if;
  return new;
end $$;
create trigger subscription_upgrade_rate after insert on public.subscription_upgrades
  for each row execute function app_private.seed_upgrade_rate();
insert into app_private.upgrade_rates(workspace_id, upgrade_id, status, source_currency, provider_key, rate, transaction_at, exact_egp_minor)
  select u.workspace_id, u.id, case u.currency when 'EGP' then 'ready' else 'pending' end, u.currency,
    case u.currency when 'USD' then 'CBE' when 'SAR' then 'SAMA' end, case u.currency when 'EGP' then 1 end,
    u.recorded_at, case u.currency when 'EGP' then u.additional_payment_minor end
  from public.subscription_upgrades u where u.additional_payment_minor > 0 and u.currency in ('EGP', 'USD', 'SAR');

/* --------------------------------------------------------- the two lists of income */

-- Every payment, every payment taken back, and what clients added for an upgrade. Only an upgrade names a package version: the one it bought.
create view app_private.income_events as
  select e.id, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.kind::text as kind, e.amount_minor::bigint as amount_minor,
    e.commission_minor::bigint as commission_minor, e.currency::text as currency, e.collected_on, e.effective_on, e.recorded_at,
    e.reverses_event_id, null::uuid as package_version_id
  from public.payment_events e
  union all
  select u.id, u.workspace_id, u.subscription_id, null, null, 'collection', u.additional_payment_minor, u.commission_minor, u.currency,
    (u.recorded_at at time zone 'Africa/Cairo')::date, (u.recorded_at at time zone 'Africa/Cairo')::date, u.recorded_at, null, u.package_version_id
  from public.subscription_upgrades u where u.additional_payment_minor > 0;
create view app_private.income_rates as
  select s.workspace_id, s.payment_event_id as event_id, s.status, s.source_currency, s.provider_key, s.rate, s.publication_date,
    s.transaction_at, s.exact_egp_minor, s.typed_by, s.typed_at
  from app_private.package_reporting_fx_snapshots s
  union all
  select r.workspace_id, r.upgrade_id, r.status, r.source_currency, r.provider_key, r.rate, r.publication_date,
    r.transaction_at, r.exact_egp_minor, r.typed_by, r.typed_at
  from app_private.upgrade_rates r;
comment on view app_private.income_events is 'Everything clients paid. Reports read this, never payment_events alone.';
comment on view app_private.income_rates is 'The exchange rate of each line in income_events.';

do $$ declare o text; begin
  foreach o in array array['app_private.income_events', 'app_private.income_rates'] loop
    execute format('alter view %s owner to postgres', o);
    execute format('revoke all on %s from public, anon, authenticated, service_role', o);
  end loop;
  foreach o in array array['guard_upgrade_rate', 'guard_refund_reason', 'seed_upgrade_rate'] loop
    execute format('alter function app_private.%s() owner to postgres', o);
    execute format('revoke all on function app_private.%s() from public, anon, authenticated, service_role', o);
  end loop;
end $$;

/* ------------------------------------------------- the reports, on the same two lists */


-- The money pages.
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
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.income_rates fx on fx.workspace_id = e.workspace_id and fx.event_id = e.id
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
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null, coalesce(a.source_collection_event_id, a.source_upgrade_id),
    a.effective_on, null, a.amount_minor, a.commission_minor, a.currency::text, r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.income_rates fx
    on fx.workspace_id = a.workspace_id and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= p_from and a.effective_on < p_to
$function$;

-- What waits for a rate.
CREATE OR REPLACE FUNCTION app_private.po_fx_waiting_lines(p_workspace_id uuid, p_month_start date)
 RETURNS TABLE(workspace_id uuid, kind text, line_id uuid, currency text, rate_day date, waiting_since timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.workspace_id, e.kind::text, e.id, e.currency::text,
    (e.recorded_at at time zone 'Africa/Cairo')::date, e.recorded_at
  from app_private.income_events e
  left join app_private.income_rates fx
    on fx.workspace_id = e.workspace_id and fx.event_id = e.id
  where e.currency <> 'EGP' and fx.status is distinct from 'ready'
    and e.kind in ('collection', 'correction_reversal')
    and (p_workspace_id is null or e.workspace_id = p_workspace_id)
    and (p_month_start is null or (e.recorded_at >= p_month_start::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < (p_month_start + interval '1 month')::timestamp at time zone 'Africa/Cairo'))
  union all
  -- A refund uses the rate of the payment it gives back, an upgrade payment too.
  select a.workspace_id, 'refund', a.id, a.currency::text,
    (e.recorded_at at time zone 'Africa/Cairo')::date, a.recorded_at
  from public.refund_allocation_events a
  left join app_private.income_events e
    on e.workspace_id = a.workspace_id and e.id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
  left join app_private.income_rates fx
    on fx.workspace_id = e.workspace_id and fx.event_id = e.id
  where a.currency <> 'EGP' and fx.status is distinct from 'ready'
    and (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and (p_month_start is null or (a.effective_on >= p_month_start
      and a.effective_on < (p_month_start + interval '1 month')))
$function$;

-- The platform report. An upgrade belongs to the package it bought, as its refund already did.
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
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=coalesce(e.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.income_rates fx on fx.workspace_id=e.workspace_id and fx.event_id=e.id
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
    left join public.subscription_upgrades source_upgrade
      on source_upgrade.workspace_id=a.workspace_id and source_upgrade.subscription_id=a.subscription_id
      and source_upgrade.id=a.source_upgrade_id
    join public.package_versions v on v.workspace_id=s.workspace_id
      and v.id=coalesce(source_upgrade.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.income_rates fx on fx.workspace_id=a.workspace_id and fx.event_id=coalesce(a.source_collection_event_id,a.source_upgrade_id)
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
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=coalesce(e.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.income_rates fx
      on fx.workspace_id=e.workspace_id and fx.event_id=e.id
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
    left join public.subscription_upgrades source_upgrade
      on source_upgrade.workspace_id=a.workspace_id and source_upgrade.subscription_id=a.subscription_id
      and source_upgrade.id=a.source_upgrade_id
    join public.package_versions v on v.workspace_id=s.workspace_id
      and v.id=coalesce(source_upgrade.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.income_rates fx on fx.workspace_id=a.workspace_id and fx.event_id=coalesce(a.source_collection_event_id,a.source_upgrade_id)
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

-- The dashboard and the workspace page.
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
    from app_private.income_events e
    left join app_private.income_rates fx
      on fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= prev_start::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < month_end::timestamp at time zone 'Africa/Cairo'
    union all
    select a.workspace_id, a.currency::text, a.effective_on::timestamp at time zone 'Africa/Cairo',
      case when a.currency = 'EGP' then a.amount_minor::numeric
        when fx.status = 'ready' then a.amount_minor::numeric * fx.rate end
    from public.refund_allocation_events a
    left join app_private.income_rates fx
      on fx.workspace_id = a.workspace_id and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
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
    from app_private.income_events e
    left join app_private.income_rates fx on fx.workspace_id=e.workspace_id and fx.event_id=e.id
    where e.workspace_id=p_workspace_id and e.kind in ('collection','correction_reversal')
      and e.recorded_at>=first_month::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at<month_end::timestamp at time zone 'Africa/Cairo'
    union all
    select a.currency::text,a.effective_on::timestamp at time zone 'Africa/Cairo',(e.recorded_at at time zone 'Africa/Cairo')::date,
      'refund',a.amount_minor::numeric,
      case when a.currency='EGP' then a.amount_minor::numeric when fx.status='ready' then a.amount_minor::numeric*fx.rate end
    from public.refund_allocation_events a
    left join app_private.income_events e on e.workspace_id=a.workspace_id and e.id=coalesce(a.source_collection_event_id,a.source_upgrade_id)
    left join app_private.income_rates fx on fx.workspace_id=a.workspace_id and fx.event_id=coalesce(a.source_collection_event_id,a.source_upgrade_id)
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

-- A workspace owner's own reports.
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
      e.recorded_at,e.effective_on,e.obligation_id,e.package_version_id,s.client_id,c.name client_name,v.offer_id,o.package_id,
      fx.status fx_status,fx.provider_key,fx.rate,fx.publication_date,fx.exact_egp_minor,
      case when e.currency='EGP' then e.amount_minor::numeric
        when fx.status='ready' then fx.exact_egp_minor else null end converted_exact
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    left join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=coalesce(e.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.income_rates fx
      on fx.workspace_id=e.workspace_id and fx.event_id=e.id
    where e.workspace_id=package_monthly_collections.workspace_id
      and e.recorded_at>=local_start and e.recorded_at<local_end
      and e.kind in ('collection','correction_reversal')
  )
  select jsonb_build_object('status','ok','month',to_char(month_start,'YYYY-MM'),
    'collections',coalesce((select jsonb_agg(jsonb_build_object(
      'event_id',id,'subscription_id',subscription_id,'client_id',client_id,'client_name',client_name,'package_id',package_id,
      'kind',kind,'amount_minor',amount_minor::text,'currency',currency,
      'recorded_at',recorded_at,'upgrade',package_version_id is not null,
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
    -- Money that went back to clients in this month, taken from the package it was paid for.
    'refunds',coalesce((select jsonb_agg(jsonb_build_object(
      'event_id',a.id,'subscription_id',a.subscription_id,'client_id',s.client_id,'client_name',c.name,'package_id',o.package_id,
      'amount_minor',(-a.amount_minor)::text,'commission_minor',(-a.commission_minor)::text,'currency',a.currency,'effective_on',a.effective_on,
      'converted_egp_exact',(case when a.currency='EGP' then -a.amount_minor::numeric when r.status='ready' then -a.amount_minor::numeric*r.rate end)::text,
      'converted_commission_egp_exact',(case when a.currency='EGP' then -a.commission_minor::numeric when r.status='ready' then -a.commission_minor::numeric*r.rate end)::text
    ) order by a.effective_on,a.id)
      from public.refund_allocation_events a
      join public.subscriptions s on s.workspace_id=a.workspace_id and s.id=a.subscription_id
      left join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
      left join public.subscription_upgrades u on u.workspace_id=a.workspace_id and u.id=a.source_upgrade_id
      join public.package_versions v on v.workspace_id=s.workspace_id and v.id=coalesce(u.package_version_id,s.package_version_id)
      join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
      left join app_private.income_rates r on r.workspace_id=a.workspace_id and r.event_id=coalesce(a.source_collection_event_id,a.source_upgrade_id)
      where a.workspace_id=package_monthly_collections.workspace_id
        and a.effective_on>=month_start and a.effective_on<(month_start+interval '1 month')),'[]'::jsonb),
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
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=coalesce(e.package_version_id,s.package_version_id)
    join public.package_offers o on o.workspace_id=v.workspace_id and o.id=v.offer_id
    left join app_private.income_rates fx
      on fx.workspace_id=e.workspace_id and fx.event_id=e.id and fx.status='ready'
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
  from app_private.income_events e
  left join app_private.income_rates fx
    on fx.workspace_id=e.workspace_id and fx.event_id=e.id and fx.status='ready'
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
      (select v.name_en from public.package_versions v where v.workspace_id=c.workspace_id and v.id=coalesce(
        (select u.package_version_id from public.subscription_upgrades u where u.workspace_id=s.workspace_id and u.subscription_id=s.id order by u.expected_revision desc limit 1),
        s.package_version_id,c.package_version_id)) package_name,
      -- What the plan costs with what was added for an upgrade.
      (coalesce(s.price_minor,l.price_minor,m.price_minor,0)+coalesce((select sum(u.additional_payment_minor) from public.subscription_upgrades u
        where u.workspace_id=s.workspace_id and u.subscription_id=s.id),0))::bigint price_minor,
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
      'upgrades',coalesce((select jsonb_agg(jsonb_build_object(
          'upgrade_id',u.id,'package_name',(select v.name_en from public.package_versions v where v.workspace_id=u.workspace_id and v.id=u.package_version_id),
          'amount_minor',u.additional_payment_minor::text,'currency',u.currency,'recorded_at',u.recorded_at,
          'refunded_minor',coalesce((select sum(-x.amount_minor) from public.refund_allocation_events x where x.workspace_id=u.workspace_id and x.source_upgrade_id=u.id),0)::text)
          order by u.expected_revision)
        from public.subscription_upgrades u where u.workspace_id=workspace_payments_ledger.workspace_id and u.subscription_id=w.subscription_id),'[]'::jsonb),
      'events',coalesce((select jsonb_agg(jsonb_build_object(
          'seq',e.installment_seq,'kind',e.kind,'amount_minor',e.amount_minor::text,'currency',e.currency,
          'effective_on',e.effective_on,'recorded_at',e.recorded_at) order by e.recorded_at,e.revision)
        from public.payment_events e where e.workspace_id=workspace_payments_ledger.workspace_id and e.subscription_id=w.subscription_id),'[]'::jsonb)
    ) order by w.registered_at desc,w.client_id,w.subscription_id),'[]'::jsonb))
  into result from rows w;
  return result;
end $function$;

-- Typing a missing rate reaches upgrade payments of that day too.
CREATE OR REPLACE FUNCTION app_private.po_rate_may_be_typed(p_currency text, p_day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p_currency in ('USD', 'SAR') and (statement_timestamp() at time zone 'Africa/Cairo')::date >= p_day + 3
    and not exists (select 1 from app_private.income_rates s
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
declare value numeric; changed integer; more integer; typed_before boolean;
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
    update app_private.upgrade_rates s
      set status = 'ready', provider_key = 'TYPED', rate = value, exact_egp_minor = u.additional_payment_minor::numeric * value,
        typed_by = auth.uid(), typed_at = clock_timestamp()
      from public.subscription_upgrades u
      where u.workspace_id = s.workspace_id and u.id = s.upgrade_id and s.status = 'pending' and s.source_currency = p_currency
        and s.transaction_at >= p_day::timestamp at time zone 'Africa/Cairo'
        and s.transaction_at < (p_day + 1)::timestamp at time zone 'Africa/Cairo';
    get diagnostics more = row_count;
    changed := changed + more;
    if changed > 0 then return jsonb_build_object('status', 'ok', 'payments', changed); end if;
    -- The same rate again is an answer that got lost, not a second change.
    select exists (select 1 from app_private.income_rates s
      where s.source_currency = p_currency and s.provider_key = 'TYPED' and s.rate = value and s.typed_by = auth.uid()
        and s.transaction_at >= p_day::timestamp at time zone 'Africa/Cairo'
        and s.transaction_at < (p_day + 1)::timestamp at time zone 'Africa/Cairo') into typed_before;
    if typed_before then return jsonb_build_object('status', 'ok', 'payments', 0); end if;
  end if;
  return jsonb_build_object('status', 'changed');
end $function$;

-- The bank's rates: the hourly worker asks what waits and saves it by the same id, a payment or an upgrade.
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
      s.event_id,
      s.source_currency,
      s.transaction_at,
      s.provider_key
    from app_private.income_rates s
    where s.status = 'pending'
    order by s.transaction_at asc, s.workspace_id asc, s.event_id asc
    limit p_limit;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_package_reporting_fx_snapshot(p_workspace_id uuid, p_payment_event_id uuid, p_status text, p_provider_key text, p_rate text, p_publication_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ev app_private.income_events%rowtype; prev app_private.income_rates%rowtype;
declare rate_value numeric; provider text; next_status text; exact_value numeric;
begin
  if auth.role() <> 'service_role' then return jsonb_build_object('status','not_permitted'); end if;
  select * into ev from app_private.income_events e
    where e.workspace_id=p_workspace_id and e.id=p_payment_event_id;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select * into prev from app_private.income_rates s
    where s.workspace_id=p_workspace_id and s.event_id=p_payment_event_id;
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
  if ev.package_version_id is not null then
    -- An upgrade payment. Its row is there since it was recorded.
    if prev.status='pending' and next_status='ready' then
      update app_private.upgrade_rates set status='ready',rate=rate_value,publication_date=p_publication_date,exact_egp_minor=exact_value
        where workspace_id=p_workspace_id and upgrade_id=p_payment_event_id;
    end if;
  elsif prev.event_id is null then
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

-- One month, line by line: an upgrade says so, and a refund says why.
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
      -- One refund can give back several payments. They carry the same `op`.
      'op', g.refund_operation_id, 'said', why.reason,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', case when u.id is not null then 'upgrade' else x.why end,
      'pack', coalesce(case when u.id is null then x.pack end, (select v.name_en from public.package_versions v where v.workspace_id = s.workspace_id
        and v.id = coalesce(u.package_version_id, s.package_version_id))),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end, 'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      -- Only the last word about an instalment can be taken back, and not after a refund.
      'can', case when l.kind = 'in' and x.tail_id = l.id and not exists (select 1 from public.refund_operations o
        where o.workspace_id = l.workspace_id and o.subscription_id = l.subscription_id) then true end
    )) order by l.day, l.id), '[]'::jsonb)
    into subs, list
  from lines l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join steps x on x.id = l.obligation_id
  left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
    and u.id = case when l.kind = 'back' then l.source_id else l.id end
  left join public.refund_allocation_events g on l.kind = 'back' and g.workspace_id = l.workspace_id and g.id = l.id
  left join app_private.refund_reasons why on why.refund_operation_id = g.refund_operation_id
  left join app_private.income_rates fx on fx.workspace_id = l.workspace_id
    and fx.event_id = case when l.kind = 'back' then l.source_id else l.id end;
  return jsonb_build_object('status', 'ok', 'month', to_char(p_month, 'YYYY-MM'), 'lines', list,
      -- The newest saved rate of each currency, to compare a typed one with.
      'rates', coalesce((select jsonb_object_agg(q.source_currency, q.rate::text) from (
        select distinct on (s.source_currency) s.source_currency, s.rate from app_private.income_rates s
        where s.status = 'ready' and s.source_currency <> 'EGP' order by s.source_currency, s.transaction_at desc, s.event_id) q), '{}'::jsonb))
    || app_private.po_money_names(coalesce(subs, '{}'));
end $function$;

notify pgrst, 'reload schema';
