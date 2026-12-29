-- Upgrades for a gym's owner and for Sales in their own gym (owner decisions 6 and 7), through the same flow the Platform Owner uses.
-- The price is the server's; the amount on the screen is only compared, and a price that moved is refused with nothing written.
-- No refund, no smaller package, no correction, no price: those functions still ask for the Platform Owner.

-- Which bigger packages a purchase can move to today, at the approved prices, or why it can't. It tries each one through the real upgrade and
-- throws the attempt away, so the page never knows another rule than the server. Taken out of po_finance_purchase unchanged; both use it.
create function app_private.upgrade_options(p_workspace uuid, p_subscription uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.subscriptions%rowtype; c public.clients%rowtype; r record; o record; tried jsonb; offers jsonb := '[]'::jsonb;
  rev integer; state text; owes_all bigint; upgrade jsonb; today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  select * into strict s from public.subscriptions x where x.workspace_id = p_workspace and x.id = p_subscription;
  select * into strict c from public.clients x where x.workspace_id = s.workspace_id and x.id = s.client_id;
  select * into strict r from app_private.po_refund_state(s.workspace_id, s.id);
  -- A renewal that is not paid yet is no part of a refund, and still has to come before an upgrade.
  select coalesce(sum(i.amount_minor - i.paid), 0)::bigint into owes_all from (
    select x.amount_minor, coalesce((select sum(e.amount_minor) from public.payment_events e
      where e.workspace_id = x.workspace_id and e.obligation_id = x.id), 0) as paid
    from public.subscription_installments x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) i;
  select (select count(*) from public.subscription_renewals x where x.workspace_id = s.workspace_id and x.subscription_id = s.id)
    + (select count(*) from public.subscription_upgrades x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) into rev;
  state := case when c.deactivated_at is not null or c.approval_state <> 'approved' or s.kind <> 'initial' then 'closed'
    when exists (select 1 from public.subscription_installments i
      where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.amount_minor <> coalesce((select sum(e.amount_minor)
        from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id), 0)) then 'owes'
    else app_private.f13_project_entitlement(s.workspace_id, s.id, today) ->> 'status' end;
  if state not in ('closed', 'owes', 'frozen', 'expired', 'refunded') then
    for o in select x.id, x.tier_rank, v.name_en, v.duration_days from public.package_offers x
      join public.package_versions v on v.workspace_id = x.workspace_id and v.id = x.current_version_id
      where x.workspace_id = s.workspace_id and x.available and v.currency = s.currency
      order by v.price_minor, x.tier_rank, v.duration_days, x.id
    loop
      tried := null;
      begin
        tried := public.record_subscription_upgrade(jsonb_build_object('workspace_id', s.workspace_id, 'client_id', s.client_id,
          'subscription_id', s.id, 'package_offer_id', o.id, 'request_key', gen_random_uuid(), 'expected_revision', rev, 'upgrade_confirmed', true));
        raise exception 'only_tried' using errcode = 'LFTRY';
      exception when sqlstate 'LFTRY' then null;
      end;
      if tried ->> 'status' = 'ok' then
        upgrade := tried -> 'receipt';
        offers := offers || jsonb_build_object('id', o.id, 'name', o.name_en, 'days', o.duration_days, 'tier', o.tier_rank,
          'price', (upgrade ->> 'package_price_minor')::bigint, 'credit', (upgrade ->> 'credit_minor')::bigint,
          'add', (upgrade ->> 'additional_payment_minor')::bigint,
          'share', case when (upgrade ->> 'additional_payment_minor')::bigint = 0 then 0 else app_private.f12_commission_minor((upgrade ->> 'additional_payment_minor')::bigint, s.commission_rate_bp) end,
          'until', (upgrade ->> 'service_end_exclusive')::date - 1);
      end if;
    end loop;
    state := case when jsonb_array_length(offers) = 0 then 'none' end;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('rev', rev, 'owes', owes_all, 'why', state, 'offers', offers,
      -- What went back and lowers the credit: from the renewed term they are in, or from the original purchase.
      'back', coalesce((select nullif(m.back, 0) from app_private.renewed_term_money(s.workspace_id, s.id, today) m), r.returned)));
end $$;

create or replace function public.po_finance_purchase(p_subscription uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.subscriptions%rowtype; c public.clients%rowtype; r record; owes bigint; unpaid integer; renewed bigint; pack text; pack_days integer; today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into s from public.subscriptions x where x.id = p_subscription;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into strict c from public.clients x where x.workspace_id = s.workspace_id and x.id = s.client_id;
  select * into strict r from app_private.po_refund_state(s.workspace_id, s.id);
  -- What is not paid yet on the original package: a refund cancels it, an upgrade waits for it.
  select coalesce(sum(i.amount_minor), 0)::bigint, count(*)::integer into owes, unpaid from public.subscription_installments i
    where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.renewal_id is null
      and not exists (select 1 from public.subscription_obligation_cancellations q where q.workspace_id = i.workspace_id and q.obligation_id = i.id)
      and (select e.kind from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id
        order by e.revision desc limit 1) is distinct from 'collection';
  select coalesce(sum(e.amount_minor), 0)::bigint into renewed from public.payment_events e
    join public.subscription_installments i on i.workspace_id = e.workspace_id and i.id = e.obligation_id and i.renewal_id is not null
    where e.workspace_id = s.workspace_id and e.subscription_id = s.id;
  select v.name_en, v.duration_days into pack, pack_days from public.package_versions v where v.workspace_id = s.workspace_id and v.id = app_private.subscription_current_version(s.workspace_id, s.id, today);
  return jsonb_build_object('status', 'ok', 'cur', s.currency, 'pack', pack, 'days', pack_days,
    'refund', jsonb_build_object('left', r.available, 'back', r.returned, 'rev', r.revision, 'owes', owes, 'unpaid', unpaid, 'renewed', renewed,
      'ended', exists (select 1 from app_private.ending_refunds e where e.workspace_id = s.workspace_id and e.subscription_id = s.id) or c.deactivated_at is not null,
      -- Whose points a refund may cost: the coaches who work in this workspace now, the client's own marked.
      'coaches', coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.display_name,
          'own', p.user_id = app_private.current_assigned_trainer(s.workspace_id, s.client_id)) order by p.display_name, p.user_id)
        from public.staff_profiles p join public.workspace_memberships m on m.user_id = p.user_id and m.workspace_id = s.workspace_id and m.revoked_at is null
        where p.role = 'trainer'), '[]'::jsonb)),
    'upgrade', app_private.upgrade_options(s.workspace_id, s.id));
end $function$;

-- The same guard for everybody who may record a payment: the Platform Owner everywhere, a gym's owner and Sales in a gym they work in now.
create or replace function public.po_finance_upgrade(p_upgrade jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare answer jsonb; got jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner() or case
      when coalesce(p_upgrade ->> 'ws', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then app_private.f12_u5_authorized((p_upgrade ->> 'ws')::uuid, 'record_payment') end, false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if jsonb_typeof(p_upgrade) is distinct from 'object' or coalesce(p_upgrade ->> 'add', '') !~ '^[0-9]{1,18}$' then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  answer := public.record_subscription_upgrade(jsonb_build_object('workspace_id', p_upgrade ->> 'ws', 'client_id', p_upgrade ->> 'client',
    'subscription_id', p_upgrade ->> 'sub', 'package_offer_id', p_upgrade ->> 'offer', 'request_key', p_upgrade ->> 'key',
    'expected_revision', p_upgrade ->> 'rev', 'upgrade_confirmed', true));
  if answer ->> 'status' in ('stale_state', 'invalid_input') then return jsonb_build_object('status', 'changed'); end if;
  if answer ->> 'status' <> 'ok' then return jsonb_build_object('status', answer ->> 'status'); end if;
  got := answer -> 'receipt';
  if got ->> 'additional_payment_minor' <> (p_upgrade ->> 'add')::bigint::text or got ->> 'currency' is distinct from p_upgrade ->> 'cur' then
    -- Not 40001: that one means "try again", and the same price would be refused again.
    raise exception 'upgrade_price_changed' using errcode = 'P0001';
  end if;
  return jsonb_build_object('status', 'ok', 'id', got ->> 'upgrade_id', 'on', (select (u.recorded_at at time zone 'Africa/Cairo')::date
    from public.subscription_upgrades u where u.id = (got ->> 'upgrade_id')::uuid));
end $function$;

-- What somebody at the gym sees before an upgrade. Never in it: what went back, coaches, points, LIFTER's rate.
create function public.staff_upgrade_options(p_workspace uuid, p_subscription uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare got jsonb; sub public.subscriptions%rowtype;
begin
  if auth.uid() is null or p_workspace is null or not coalesce(app_private.f12_u5_authorized(p_workspace, 'record_payment'), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into sub from public.subscriptions x where x.workspace_id = p_workspace and x.id = p_subscription;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  got := app_private.upgrade_options(p_workspace, p_subscription);
  return jsonb_strip_nulls(jsonb_build_object('status', 'ok', 'client_id', sub.client_id, 'currency', sub.currency, 'rev', got -> 'rev', 'why', got -> 'why',
    'owes', (got ->> 'owes'), 'offers', coalesce((select jsonb_agg(jsonb_build_object('id', x.v -> 'id', 'name', app_private.wo_pack_label(x.v ->> 'name', (x.v ->> 'days')::integer), 'days', x.v -> 'days',
      'price', x.v ->> 'price', 'credit', x.v ->> 'credit', 'add', x.v ->> 'add', 'until', x.v -> 'until') order by x.i)
      from jsonb_array_elements(got -> 'offers') with ordinality x(v, i)), '[]'::jsonb)));
end $$;

do $$ begin
  alter function app_private.upgrade_options(uuid, uuid) owner to postgres;
  revoke all on function app_private.upgrade_options(uuid, uuid) from public, anon, authenticated, service_role;
  alter function public.staff_upgrade_options(uuid, uuid) owner to postgres;
  revoke all on function public.staff_upgrade_options(uuid, uuid) from public, anon, service_role;
  grant execute on function public.staff_upgrade_options(uuid, uuid) to authenticated;
end $$;
notify pgrst, 'reload schema';
