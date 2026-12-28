-- The platform owner may type an exchange rate when the bank has none (owner's decision, 2026-12-25).
--
-- The bank stays first. LIFTER looks for the bank's rate every hour and may still settle on one until three days after the payment was
-- recorded (FX_SETTLE_DAYS), so a rate can be typed from that day on, and only while none is there. A typed rate is kept like a bank's:
-- fixed on the payment and never changed. It carries who typed it and when, and is never written down as a bank's own.
-- Nothing already saved is touched, and which day a payment counts on does not change.

alter table app_private.package_reporting_fx_snapshots add column typed_by uuid, add column typed_at timestamptz;
alter table app_private.package_reporting_fx_snapshots drop constraint package_reporting_fx_snapshots_check;
alter table app_private.package_reporting_fx_snapshots add constraint package_reporting_fx_snapshots_check check (
  (status = 'pending' and source_currency <> 'EGP' and provider_key is not null and provider_key <> 'TYPED' and rate is null
    and publication_date is null and exact_egp_minor is null and typed_by is null and typed_at is null)
  or (status = 'ready' and rate is not null and rate > 0 and exact_egp_minor is not null and (
    (typed_by is null and typed_at is null and (
      (source_currency = 'EGP' and provider_key is null and rate = 1 and publication_date is null)
      or (source_currency = 'USD' and provider_key = 'CBE' and publication_date is not null)
      or (source_currency = 'SAR' and provider_key = 'SAMA' and publication_date is not null)))
    or (provider_key is not null and provider_key = 'TYPED' and source_currency in ('USD', 'SAR') and publication_date is null
      and typed_by is not null and typed_at is not null))));
comment on column app_private.package_reporting_fx_snapshots.typed_by is 'The platform owner who typed this rate. Null for a bank''s rate.';

-- Whether the bank has had its time for payments recorded on this Cairo day, and has given no rate for any of them.
create function app_private.po_rate_may_be_typed(p_currency text, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_currency in ('USD', 'SAR') and (statement_timestamp() at time zone 'Africa/Cairo')::date >= p_day + 3
    and not exists (select 1 from app_private.package_reporting_fx_snapshots s
      where s.source_currency = p_currency and s.status = 'ready' and s.provider_key <> 'TYPED'
        and s.transaction_at >= p_day::timestamp at time zone 'Africa/Cairo'
        and s.transaction_at < (p_day + 1)::timestamp at time zone 'Africa/Cairo')
$$;
alter function app_private.po_rate_may_be_typed(text, date) owner to postgres;
revoke all on function app_private.po_rate_may_be_typed(text, date) from public, anon, authenticated, service_role;

-- One rate for everything that was recorded in one currency on one Cairo day and still waits.
create function public.po_finance_rate(p_currency text, p_day date, p_rate text)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;
alter function public.po_finance_rate(text, date, text) owner to postgres;
revoke all on function public.po_finance_rate(text, date, text) from public, anon, service_role;
grant execute on function public.po_finance_rate(text, date, text) to authenticated;

-- The month now also says which missing rates may be typed, which ones were, and the newest rate of each currency.
create or replace function public.po_finance_month(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
end $$;
notify pgrst, 'reload schema';
