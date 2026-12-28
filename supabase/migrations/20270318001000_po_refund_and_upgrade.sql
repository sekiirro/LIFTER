-- The platform owner records a refund and an upgrade from the money pages (owner's decision, 2026-12-26).
--
-- Clients pay, and get money back, outside LIFTER. Nothing here moves money: record_refund and record_subscription_upgrade already
-- decide what is valid, who may do it and what follows from it, and stay as they are. What is added is one answer that says beforehand
-- what is possible and for how much, a written reason for every refund, and a check that what is saved is what was on the screen.

-- What can still be given back on a purchase, and what already was. The same sources as record_refund: the original package and its
-- upgrades. A renewal is a purchase of its own and is not part of it.
create function app_private.po_refund_state(p_workspace_id uuid, p_subscription_id uuid)
returns table (available bigint, returned bigint, revision integer)
language sql stable security definer set search_path = '' as $$
  with paid as (
    select e.amount_minor as minor, coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a
        where a.workspace_id = e.workspace_id and a.source_collection_event_id = e.id), 0) as back
    from public.payment_events e
    join public.subscription_installments i on i.workspace_id = e.workspace_id and i.id = e.obligation_id and i.renewal_id is null
    where e.workspace_id = p_workspace_id and e.subscription_id = p_subscription_id and e.kind = 'collection'
      and not exists (select 1 from public.payment_events c where c.workspace_id = e.workspace_id and c.reverses_event_id = e.id)
    union all
    select u.additional_payment_minor, coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a
        where a.workspace_id = u.workspace_id and a.source_upgrade_id = u.id), 0)
    from public.subscription_upgrades u
    where u.workspace_id = p_workspace_id and u.subscription_id = p_subscription_id and u.additional_payment_minor > 0
  )
  select coalesce((select sum(greatest(p.minor - p.back, 0)) from paid p), 0)::bigint,
    coalesce((select sum(o.amount_minor) from public.refund_operations o
      where o.workspace_id = p_workspace_id and o.subscription_id = p_subscription_id), 0)::bigint,
    ((select count(*) from public.payment_events e where e.workspace_id = p_workspace_id and e.subscription_id = p_subscription_id)
      + (select count(*) from public.subscription_upgrades u where u.workspace_id = p_workspace_id and u.subscription_id = p_subscription_id))::integer
$$;
alter function app_private.po_refund_state(uuid, uuid) owner to postgres;
revoke all on function app_private.po_refund_state(uuid, uuid) from public, anon, authenticated, service_role;

-- What the owner can do about one purchase. Each upgrade is tried by the function that will record it and then taken back inside this
-- same statement, so the price on the screen is the one that will be saved and the rule stays written in one place.
create function public.po_finance_purchase(p_subscription uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.subscriptions%rowtype; c public.clients%rowtype; r record; o record; tried jsonb; offers jsonb := '[]'::jsonb;
  rev integer; state text; owes bigint; owes_all bigint; unpaid integer; renewed bigint; upgrade jsonb; pack text; pack_days integer; today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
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
  -- A renewal that is not paid yet is no part of a refund, and still has to come before an upgrade.
  select coalesce(sum(i.amount_minor - i.paid), 0)::bigint into owes_all from (
    select x.amount_minor, coalesce((select sum(e.amount_minor) from public.payment_events e
      where e.workspace_id = x.workspace_id and e.obligation_id = x.id), 0) as paid
    from public.subscription_installments x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) i;
  select coalesce(sum(e.amount_minor), 0)::bigint into renewed from public.payment_events e
    join public.subscription_installments i on i.workspace_id = e.workspace_id and i.id = e.obligation_id and i.renewal_id is not null
    where e.workspace_id = s.workspace_id and e.subscription_id = s.id;
  select (select count(*) from public.subscription_renewals x where x.workspace_id = s.workspace_id and x.subscription_id = s.id)
    + (select count(*) from public.subscription_upgrades x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) into rev;
  select v.name_en, v.duration_days into pack, pack_days from public.package_versions v where v.workspace_id = s.workspace_id and v.id = coalesce(
    (select u.package_version_id from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id
      order by u.expected_revision desc limit 1), s.package_version_id);
  state := case when r.returned > 0 then 'back' when c.deactivated_at is not null or c.approval_state <> 'approved' or s.kind <> 'initial' then 'closed'
    when exists (select 1 from public.subscription_installments i
      where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.amount_minor <> coalesce((select sum(e.amount_minor)
        from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id), 0)) then 'owes'
    else app_private.f13_project_entitlement(s.workspace_id, s.id, today) ->> 'status' end;
  if state not in ('back', 'closed', 'owes', 'frozen', 'expired', 'refunded') then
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
          'share', app_private.f12_commission_minor((upgrade ->> 'additional_payment_minor')::bigint, s.commission_rate_bp),
          'until', (upgrade ->> 'service_end_exclusive')::date - 1);
      end if;
    end loop;
    state := case when jsonb_array_length(offers) = 0 then 'none' end;
  end if;
  return jsonb_build_object('status', 'ok', 'cur', s.currency, 'pack', pack, 'days', pack_days,
    'refund', jsonb_build_object('left', r.available, 'back', r.returned, 'rev', r.revision, 'owes', owes, 'unpaid', unpaid, 'renewed', renewed),
    'upgrade', jsonb_strip_nulls(jsonb_build_object('rev', rev, 'owes', owes_all, 'why', state, 'offers', offers)));
end $$;

-- Money that went back to a client, with its reason. `back` is what the page showed as already given back: with it, two windows cannot
-- give the same money back twice.
create function public.po_finance_refund(p_refund jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ws uuid; cid uuid; sid uuid; ask uuid; minor bigint; why text; sub public.subscriptions%rowtype; now_at record; answer jsonb; again boolean;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  begin
    ws := (p_refund ->> 'ws')::uuid; cid := (p_refund ->> 'client')::uuid; sid := (p_refund ->> 'sub')::uuid; ask := (p_refund ->> 'key')::uuid;
    minor := (p_refund ->> 'minor')::bigint;
    why := pg_catalog.btrim(coalesce(p_refund ->> 'reason', ''), E' \t\n\r');
    if ws is null or cid is null or sid is null or ask is null or minor is null or minor <= 0 or (p_refund ->> 'rev')::integer is null
      or (p_refund ->> 'back')::bigint is null or length(why) not between 3 and 500 then return jsonb_build_object('status', 'invalid_input'); end if;
  exception when others then return jsonb_build_object('status', 'invalid_input');
  end;
  -- The order record_refund locks in.
  perform 1 from public.clients c where c.workspace_id = ws and c.id = cid for update;
  select * into sub from public.subscriptions s where s.workspace_id = ws and s.client_id = cid and s.id = sid for update;
  if not found or sub.currency is distinct from p_refund ->> 'cur' then return jsonb_build_object('status', 'invalid_input'); end if;
  -- An answer that got lost: the same request gives the same receipt and writes nothing.
  again := exists (select 1 from app_private.registration_operations o where o.actor_user_id = auth.uid() and o.request_key = ask);
  if not again then
    select * into strict now_at from app_private.po_refund_state(ws, sid);
    if now_at.returned <> (p_refund ->> 'back')::bigint or now_at.revision <> (p_refund ->> 'rev')::integer then
      return jsonb_build_object('status', 'changed');
    end if;
    if minor > now_at.available then return jsonb_build_object('status', 'too_much', 'left', now_at.available); end if;
  end if;
  answer := public.record_refund(jsonb_build_object('workspace_id', ws, 'client_id', cid, 'purchase_id', sid, 'request_key', ask,
    'amount_minor', minor::text, 'external_confirmation', true, 'expected_revision', (p_refund ->> 'rev')::integer));
  if answer ->> 'status' = 'stale_state' then return jsonb_build_object('status', 'changed'); end if;
  if answer ->> 'status' <> 'ok' then return jsonb_build_object('status', answer ->> 'status'); end if;
  insert into app_private.refund_reasons(refund_operation_id, workspace_id, reason, recorded_by)
    select o.id, ws, why, auth.uid() from public.refund_operations o
    where o.workspace_id = ws and o.operation_id = (answer #>> '{receipt,operation_id}')::uuid
    on conflict (refund_operation_id) do nothing;
  -- The same request with another reason is another request.
  if again and not exists (select 1 from app_private.refund_reasons q join public.refund_operations o on o.id = q.refund_operation_id
    where o.workspace_id = ws and o.operation_id = (answer #>> '{receipt,operation_id}')::uuid and q.reason = why) then
    return jsonb_build_object('status', 'key_conflict');
  end if;
  return jsonb_build_object('status', 'ok', 'on', (select o.effective_on from public.refund_operations o
    where o.workspace_id = ws and o.operation_id = (answer #>> '{receipt,operation_id}')::uuid));
end $$;

-- A client added money and moved to a bigger package. If the price is not the one on the screen any more, nothing is saved.
create function public.po_finance_upgrade(p_upgrade jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare answer jsonb; got jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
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
end $$;

do $$ declare f text; begin
  foreach f in array array['po_finance_purchase(uuid)', 'po_finance_refund(jsonb)', 'po_finance_upgrade(jsonb)'] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';

-- A client by name, with the last payment they made, whatever month it was in. `open` is how the page names that payment.
create function public.po_finance_find(p_term text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare term text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_term, '')));
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if length(term) not between 2 and 80 then return jsonb_build_object('status', 'invalid_input'); end if;
  return jsonb_build_object('status', 'ok', 'found', coalesce((
    select jsonb_agg(jsonb_build_object('client', q.id, 'name', q.name, 'ws', q.workspace_id, 'on', q.day, 'open', q.open) order by q.day desc, q.id)
    from (
      select c.id, coalesce(nullif(btrim(c.name), ''), c.client_code) as name, c.workspace_id, p.day, p.open
      from public.clients c
      cross join lateral (
        select (e.recorded_at at time zone 'Africa/Cairo')::date as day, coalesce(e.obligation_id, e.id) as open
        from app_private.income_events e
        join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
        where s.workspace_id = c.workspace_id and s.client_id = c.id and e.kind = 'collection'
          and not exists (select 1 from public.payment_events r where r.workspace_id = e.workspace_id and r.reverses_event_id = e.id)
        order by e.recorded_at desc, e.id desc limit 1) p
      where position(term in lower(c.name)) > 0
      order by p.day desc, c.id limit 6) q), '[]'::jsonb));
end $$;
alter function public.po_finance_find(text) owner to postgres;
revoke all on function public.po_finance_find(text) from public, anon, service_role;
grant execute on function public.po_finance_find(text) to authenticated;
