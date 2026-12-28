-- Four corrections after the independent review of 2026-12-28 (R44 to R47).
--
-- * Payments did not open for a client whose way up costs nothing, because LIFTER's share of nothing was asked for.
-- * A refund given for a smaller package in a renewed term did not lower the credit of an upgrade, and stood in Payments as if it had come out of the
--   first purchase.
-- * An upgrade started from an old package after a renewal had moved them on, and offered them the one they had.
-- * A full refund that was nobody's fault left the question whose fault it was open.

-- The money of the renewed term they are in: its instalments, and the upgrades since it began. No row while they are in their first term.
create function app_private.renewed_term_money(ws uuid, sid uuid, today date)
returns table(paid bigint, back bigint) language sql stable security definer set search_path = '' as $$
  with term as (
    select r.id, r.recorded_at, x.start_on from public.subscription_renewals r
      cross join lateral (select coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
        and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) as start_on) x
      where r.workspace_id = ws and r.subscription_id = sid and x.start_on <= today order by r.expected_revision desc, r.recorded_at desc limit 1
  ), money as (
    select e.amount_minor as minor, coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.source_collection_event_id = e.id), 0) as back
      from term t join public.subscription_installments i on i.workspace_id = ws and i.subscription_id = sid and i.renewal_id = t.id
      join public.payment_events e on e.workspace_id = ws and e.obligation_id = i.id and e.kind = 'collection'
        and not exists (select 1 from public.payment_events z where z.workspace_id = e.workspace_id and z.reverses_event_id = e.id)
    union all
    select u.additional_payment_minor, coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.source_upgrade_id = u.id), 0)
      from term t join public.subscription_upgrades u on u.workspace_id = ws and u.subscription_id = sid and u.recorded_at > t.recorded_at and (u.recorded_at at time zone 'Africa/Cairo')::date >= t.start_on
  )
  select coalesce((select sum(m.minor - m.back) from money m), 0)::bigint, coalesce((select sum(m.back) from money m), 0)::bigint from term
$$;
alter function app_private.renewed_term_money(uuid, uuid, date) owner to postgres;
revoke all on function app_private.renewed_term_money(uuid, uuid, date) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.subscription_upgrade_credit(ws uuid, sid uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with renewed as (select * from app_private.renewed_term_money(ws, sid, (statement_timestamp() at time zone 'Africa/Cairo')::date)),
  original as (
  select (coalesce((select sum(e.amount_minor + coalesce((select sum(a.amount_minor) from public.refund_allocation_events a
        where a.workspace_id = ws and a.subscription_id = sid and a.source_collection_event_id = e.id), 0))
      from public.subscription_installments i
      cross join lateral (select x.id, x.kind, x.amount_minor from public.payment_events x
        where x.workspace_id = i.workspace_id and x.obligation_id = i.id order by x.revision desc limit 1) e
      where i.workspace_id = ws and i.subscription_id = sid and i.renewal_id is null and e.kind = 'collection'), 0)
    + case when exists (select 1 from public.subscription_renewals r where r.workspace_id = ws and r.subscription_id = sid) then 0
      else coalesce((select sum(u.additional_payment_minor + coalesce((select sum(a.amount_minor) from public.refund_allocation_events a
          where a.workspace_id = ws and a.subscription_id = sid and a.source_upgrade_id = u.id), 0))
        from public.subscription_upgrades u where u.workspace_id = ws and u.subscription_id = sid), 0) end)::bigint as net)
  -- Nothing went back from the renewed term they are in: the original payment alone, as FR-038 says. Something did: no more than what is left of
  -- that term's money either, or the way back up would be free.
  select case when exists (select 1 from renewed r where r.back > 0) then greatest(0, least(o.net, (select r.paid from renewed r))) else o.net end from original o
$function$;
CREATE OR REPLACE FUNCTION app_private.po_refund_state(p_workspace_id uuid, p_subscription_id uuid)
 RETURNS TABLE(available bigint, returned bigint, revision integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Out of the same payments. What went back from a renewal is not a part of this purchase.
    coalesce((select sum(p.back) from paid p), 0)::bigint,
    ((select count(*) from public.payment_events e where e.workspace_id = p_workspace_id and e.subscription_id = p_subscription_id)
      + (select count(*) from public.subscription_upgrades u where u.workspace_id = p_workspace_id and u.subscription_id = p_subscription_id))::integer
$function$;
CREATE OR REPLACE FUNCTION public.record_subscription_upgrade(request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ws uuid; cid uuid; sid uuid; requested_offer_id uuid; key uuid; expected integer;
  c public.clients%rowtype; s public.subscriptions%rowtype; offer public.package_offers%rowtype;
  target_version public.package_versions%rowtype; base_version public.package_versions%rowtype; base_offer public.package_offers%rowtype;
  latest_renewal public.subscription_renewals%rowtype;
  previous_op app_private.subscription_upgrade_operations%rowtype; previous_upgrade public.subscription_upgrades%rowtype;
  activation public.subscription_activations%rowtype; manual_adjustment public.subscription_manual_date_adjustments%rowtype;
  projected jsonb; canonical jsonb; binding bytea; sampled timestamptz; today date; revision integer;
  credit bigint; additional bigint; commission bigint; start_on date; end_on date; base_end date; extension_days integer;
  operation_id uuid; upgrade_id uuid; receipt jsonb; result jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('status','not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or coalesce((request->>'workspace_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true) then
    return jsonb_build_object('status','not_permitted'); end if;
  ws:=(request->>'workspace_id')::uuid;
  if not app_private.f13_actor_preflight(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  if (select count(*) from jsonb_object_keys(request))<>7
    or exists(select 1 from jsonb_object_keys(request) k where k not in
      ('workspace_id','client_id','subscription_id','package_offer_id','request_key','expected_revision','upgrade_confirmed'))
    or coalesce((request->>'client_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true)
    or coalesce((request->>'subscription_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[4][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',true)
    or coalesce((request->>'package_offer_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true)
    or coalesce((request->>'request_key')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true)
    or coalesce((request->>'expected_revision')!~'^(0|[1-9][0-9]{0,8})$',true)
    or request->'upgrade_confirmed' is distinct from 'true'::jsonb then return jsonb_build_object('status','invalid_input'); end if;
  cid:=(request->>'client_id')::uuid; sid:=(request->>'subscription_id')::uuid;
  requested_offer_id:=(request->>'package_offer_id')::uuid; key:=(request->>'request_key')::uuid; expected:=(request->>'expected_revision')::integer;
  if not app_private.f12_actor_allowed(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  canonical:=jsonb_build_array(1,ws::text,cid::text,sid::text,requested_offer_id::text,expected,true);
  binding:=extensions.digest(convert_to(canonical::text,'UTF8'),'sha256');
  select * into c from public.clients x where x.workspace_id=ws and x.id=cid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select * into s from public.subscriptions x where x.workspace_id=ws and x.client_id=cid and x.id=sid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  perform i.id from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid order by i.seq,i.id for update;
  if not app_private.f12_actor_allowed(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f13.upgrade:'||auth.uid()::text||':'||key::text,0));
  if not app_private.f12_actor_allowed(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  select * into previous_op from app_private.subscription_upgrade_operations o where o.actor_user_id=auth.uid() and o.request_key=key;
  if found then
    if previous_op.workspace_id<>ws or previous_op.client_id<>cid or previous_op.subscription_id<>sid
      or previous_op.canonical_args_hash is distinct from binding then return jsonb_build_object('status','conflict'); end if;
    return previous_op.result_receipt;
  end if;
  select count(*)::integer into revision from public.subscription_renewals r
    where r.workspace_id=ws and r.subscription_id=sid;
  revision:=revision+(select count(*)::integer from public.subscription_upgrades u where u.workspace_id=ws and u.subscription_id=sid);
  sampled:=clock_timestamp(); today:=(sampled at time zone 'Africa/Cairo')::date;
  if c.deactivated_at is not null or c.approval_state<>'approved' or s.kind<>'initial'
    or exists(select 1 from app_private.ending_refunds r where r.workspace_id=ws and r.subscription_id=sid)
    or expected<>revision then return jsonb_build_object('status','stale_state'); end if;
  select * into offer from public.package_offers o where o.workspace_id=ws and o.id=requested_offer_id and o.available is true;
  if not found then return jsonb_build_object('status','stale_state'); end if;
  select * into target_version from public.package_versions v where v.workspace_id=ws and v.id=offer.current_version_id and v.offer_id=requested_offer_id;
  if not found then return jsonb_build_object('status','stale_state'); end if;
  select * into previous_upgrade from public.subscription_upgrades u where u.workspace_id=ws and u.subscription_id=sid
    order by u.expected_revision desc,u.id desc limit 1;
  -- From the package they are on today, whatever brought them there: a renewal, an upgrade or a smaller package. A renewal paid ahead has not begun.
  select * into base_version from public.package_versions v where v.workspace_id=ws and v.id=app_private.subscription_current_version(ws,sid,today);
  select * into base_offer from public.package_offers o where o.workspace_id=ws and o.id=base_version.offer_id;
  if target_version.price_minor<base_version.price_minor then return jsonb_build_object('status','invalid_input'); end if;
  if target_version.currency<>s.currency then return jsonb_build_object('status','invalid_input'); end if;
  if offer.tier_rank<base_offer.tier_rank
    or (offer.tier_rank=base_offer.tier_rank and target_version.duration_days<=base_version.duration_days)
    then return jsonb_build_object('status','invalid_input'); end if;
  projected:=app_private.f13_project_entitlement(ws,sid,today);
  if projected->>'status' in ('frozen','expired','refunded') then return jsonb_build_object('status','stale_state'); end if;
  -- F12 payment writers serialize through the client, subscription, and installment locks above.
  -- Revalidate the net immutable event stream after those locks: every issued installment must be settled.
  if exists(
    select 1 from public.subscription_installments i
    left join lateral (
      select coalesce(sum(e.amount_minor),0)::bigint as collected_minor
      from public.payment_events e
      where e.workspace_id=i.workspace_id and e.subscription_id=i.subscription_id and e.obligation_id=i.id
    ) settled on true
    where i.workspace_id=ws and i.subscription_id=sid and settled.collected_minor<>i.amount_minor
  ) then return jsonb_build_object('status','invalid_input'); end if;
  select * into activation from public.subscription_activations a where a.workspace_id=ws and a.subscription_id=sid;
  if not found then start_on:=null; end_on:=null;
  else
    select * into manual_adjustment from public.subscription_manual_date_adjustments d where d.workspace_id=ws and d.subscription_id=sid
      order by d.recorded_at desc,d.id desc limit 1;
    if manual_adjustment.id is not null and (previous_upgrade.id is null or manual_adjustment.recorded_at>previous_upgrade.recorded_at) then
      start_on:=manual_adjustment.new_service_start_date;
      base_end:=manual_adjustment.new_service_end_exclusive;
    elsif previous_upgrade.id is not null then
      start_on:=(activation.activated_at at time zone 'Africa/Cairo')::date;
      base_end:=coalesce(previous_upgrade.service_start_date,start_on)+previous_upgrade.duration_days;
    else
      start_on:=(activation.activated_at at time zone 'Africa/Cairo')::date;
      base_end:=start_on+s.duration_days;
    end if;
    select * into latest_renewal from public.subscription_renewals r where r.workspace_id=ws and r.subscription_id=sid
      and r.service_start_date=r.recording_date
      and (manual_adjustment.id is null or r.recorded_at>manual_adjustment.recorded_at)
      order by r.expected_revision desc limit 1;
    if latest_renewal.id is not null then start_on:=latest_renewal.service_start_date; end if;
    if projected->>'status'='expired' then
      select r.service_start_date into start_on from public.subscription_renewals r where r.workspace_id=ws and r.subscription_id=sid
        order by r.expected_revision desc limit 1;
      start_on:=coalesce(start_on,today);
    elsif offer.tier_rank>base_offer.tier_rank and target_version.duration_days<base_version.duration_days then start_on:=today; end if;
    end_on:=start_on+target_version.duration_days;
    extension_days:=greatest(0,coalesce((projected->>'effective_end_exclusive')::date-greatest(today,base_end),0));
    end_on:=greatest(end_on+extension_days,
      coalesce((projected->>'effective_end_exclusive')::date,end_on));
  end if;
  credit:=app_private.subscription_upgrade_credit(ws,sid);
  if target_version.price_minor<credit then return jsonb_build_object('status','invalid_input'); end if;
  additional:=target_version.price_minor-credit;
  commission:=case when additional=0 then 0
    else app_private.f12_commission_minor(additional,s.commission_rate_bp) end;
  operation_id:=gen_random_uuid(); upgrade_id:=gen_random_uuid();
  receipt:=jsonb_build_object('operation_id',operation_id,'upgrade_id',upgrade_id,'workspace_id',ws,'client_id',cid,
    'subscription_id',sid,'package_offer_id',requested_offer_id,'package_version_id',target_version.id,
    'tier_rank',offer.tier_rank,'package_price_minor',target_version.price_minor::text,
    'credit_minor',credit::text,'additional_payment_minor',additional::text,'currency',target_version.currency,
    'service_start_date',start_on,'service_end_exclusive',end_on);
  result:=jsonb_build_object('status','ok','receipt',receipt);
  insert into app_private.subscription_upgrade_operations(id,workspace_id,client_id,subscription_id,actor_user_id,request_key,
    expected_revision,canonical_args_hash,result_receipt,recorded_at,transaction_id)
    values(operation_id,ws,cid,sid,auth.uid(),key,expected,binding,result,sampled,pg_current_xact_id());
  insert into public.subscription_upgrades(id,workspace_id,client_id,subscription_id,operation_id,package_offer_id,package_version_id,
    tier_rank,package_price_minor,currency,commission_rate_bp,duration_days,credit_minor,additional_payment_minor,commission_minor,
    service_start_date,service_end_exclusive,expected_revision,recorded_by,recorded_at)
    values(upgrade_id,ws,cid,sid,operation_id,requested_offer_id,target_version.id,offer.tier_rank,target_version.price_minor,
      target_version.currency,s.commission_rate_bp,target_version.duration_days,credit,additional,commission,
      start_on,end_on,revision,auth.uid(),sampled);
  return result;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format
  then return jsonb_build_object('status','invalid_input');
when others then return jsonb_build_object('status','unavailable');
end $function$;
CREATE OR REPLACE FUNCTION public.po_finance_purchase(p_subscription uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select v.name_en, v.duration_days into pack, pack_days from public.package_versions v where v.workspace_id = s.workspace_id and v.id = app_private.subscription_current_version(s.workspace_id, s.id, today);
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
  return jsonb_build_object('status', 'ok', 'cur', s.currency, 'pack', pack, 'days', pack_days,
    'refund', jsonb_build_object('left', r.available, 'back', r.returned, 'rev', r.revision, 'owes', owes, 'unpaid', unpaid, 'renewed', renewed,
      'ended', exists (select 1 from app_private.ending_refunds e where e.workspace_id = s.workspace_id and e.subscription_id = s.id) or c.deactivated_at is not null,
      -- Whose points a refund may cost: the coaches who work in this workspace now, the client's own marked.
      'coaches', coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.display_name,
          'own', p.user_id = app_private.current_assigned_trainer(s.workspace_id, s.client_id)) order by p.display_name, p.user_id)
        from public.staff_profiles p join public.workspace_memberships m on m.user_id = p.user_id and m.workspace_id = s.workspace_id and m.revoked_at is null
        where p.role = 'trainer'), '[]'::jsonb)),
    'upgrade', jsonb_strip_nulls(jsonb_build_object('rev', rev, 'owes', owes_all, 'why', state, 'offers', offers,
      -- What went back and lowers the credit: from the renewed term they are in, or from the original purchase.
      'back', coalesce((select nullif(m.back, 0) from app_private.renewed_term_money(s.workspace_id, s.id, today) m), r.returned))));
end $function$;
CREATE OR REPLACE FUNCTION public.po_finance_refund(p_refund jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ws uuid; cid uuid; sid uuid; ask uuid; minor bigint; why text; about text; coach uuid; cost numeric; whole boolean;
  sub public.subscriptions%rowtype; now_at record; answer jsonb; again boolean; op public.refund_operations%rowtype;
  review public.p7_refund_fault_reviews%rowtype; month date; entry uuid; settled jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  begin
    ws := (p_refund ->> 'ws')::uuid; cid := (p_refund ->> 'client')::uuid; sid := (p_refund ->> 'sub')::uuid; ask := (p_refund ->> 'key')::uuid;
    minor := (p_refund ->> 'minor')::bigint; whole := (p_refund ->> 'whole')::boolean; about := p_refund ->> 'about';
    why := nullif(pg_catalog.btrim(coalesce(p_refund ->> 'reason', ''), E' \t\n\r'), '');
    if about = 'coach' then
      coach := (p_refund ->> 'coach')::uuid;
      if coalesce(p_refund ->> 'points', '') !~ '^(0|[1-9][0-9]{0,7})\.[0-9]{2}$' then return jsonb_build_object('status', 'invalid_input'); end if;
      cost := (p_refund ->> 'points')::numeric;
    end if;
    if ws is null or cid is null or sid is null or ask is null or minor is null or minor <= 0 or (p_refund ->> 'rev')::integer is null
      or (p_refund ->> 'back')::bigint is null or whole is null or about is null or about not in ('other', 'coach')
      or (about = 'other' and why is null) or (why is not null and length(why) not between 3 and 500)
      or (about = 'coach' and (coach is null or cost <= 0)) then return jsonb_build_object('status', 'invalid_input'); end if;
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
    if whole <> (minor = now_at.available) then return jsonb_build_object('status', 'changed'); end if;
    if about = 'coach' and not exists (select 1 from public.staff_profiles p
      join public.workspace_memberships m on m.user_id = p.user_id and m.workspace_id = ws and m.revoked_at is null
      where p.user_id = coach and p.role = 'trainer') then return jsonb_build_object('status', 'changed'); end if;
  end if;
  answer := public.record_refund(jsonb_build_object('workspace_id', ws, 'client_id', cid, 'purchase_id', sid, 'request_key', ask,
    'amount_minor', minor::text, 'external_confirmation', true, 'expected_revision', (p_refund ->> 'rev')::integer));
  if answer ->> 'status' = 'stale_state' then return jsonb_build_object('status', 'changed'); end if;
  if answer ->> 'status' <> 'ok' then return jsonb_build_object('status', answer ->> 'status'); end if;
  select * into strict op from public.refund_operations o where o.workspace_id = ws and o.operation_id = (answer #>> '{receipt,operation_id}')::uuid;
  if again then
    -- The same request with another reason is another request.
    if not exists (select 1 from app_private.refund_reasons q where q.refund_operation_id = op.id and q.kind = about
      and q.reason is not distinct from why and q.coach_user_id is not distinct from coach and q.points is not distinct from cost) then
      return jsonb_build_object('status', 'key_conflict');
    end if;
    return jsonb_build_object('status', 'ok', 'on', op.effective_on);
  end if;
  if about = 'coach' then
    -- All of a first purchase went back, so the question whose fault it was has just been opened. This is its answer: the points go once.
    select r.* into review from public.p7_refund_fault_reviews r where r.workspace_id = ws and r.purchase_id = sid and r.state = 'open';
    if found then
      settled := public.p7_resolve_refund_fault_review(jsonb_build_object('workspace_id', ws, 'review_id', review.id, 'request_key', op.id,
        'expected_revision', 0, 'staff_fault', true, 'staff_deductions', jsonb_build_array(jsonb_build_object('staff_user_id', coach, 'points', '-' || cost::numeric(10,2)::text))));
      entry := (settled #>> '{deductions,0,entry_id}')::uuid;
      if settled ->> 'status' <> 'ok' or entry is null then raise exception 'refund_points_failed' using errcode = 'P0001'; end if;
    else
      -- The running month. A month that is closed sends it on by itself, as it does for every point.
      month := app_private.p7_month_for_trigger(clock_timestamp());
      perform app_private.p7_lock_period(ws, month);
      insert into public.p7_adjustment_entries(workspace_id, staff_user_id, points, effective_month, original_month, source_key, source_hash, reason_code, operation, actor_user_id)
        values (ws, coach, -cost, month, month, op.id,
          encode(extensions.digest(convert_to(op.id::text || '|' || coach::text || '|-' || cost::numeric(10,2)::text || '|refund-coach-v1', 'UTF8'), 'sha256'), 'hex'), 'refund_staff_fault', 'deduct', auth.uid())
        returning id into entry;
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
        values (auth.uid(), 'workforce.point_adjustment_recorded', 'p7_adjustment_entries', entry, ws, jsonb_build_object('reference', entry::text));
    end if;
  end if;
  if about = 'other' then
    -- It was nobody's fault: the same answer to the question all of a first purchase opens (027 FR-011), so it is not asked again and nobody pays for it later.
    select r.* into review from public.p7_refund_fault_reviews r where r.workspace_id = ws and r.purchase_id = sid and r.state = 'open';
    if found then
      settled := public.p7_resolve_refund_fault_review(jsonb_build_object('workspace_id', ws, 'review_id', review.id, 'request_key', op.id,
        'expected_revision', 0, 'staff_fault', false, 'staff_deductions', '[]'::jsonb));
      if settled ->> 'status' <> 'ok' then raise exception 'refund_question_failed' using errcode = 'P0001'; end if;
    end if;
  end if;
  insert into app_private.refund_reasons(refund_operation_id, workspace_id, reason, recorded_by, kind, coach_user_id, points, entry_id)
    values (op.id, ws, why, auth.uid(), about, coach, cost, entry);
  return jsonb_build_object('status', 'ok', 'on', op.effective_on);
end $function$;
notify pgrst, 'reload schema';
