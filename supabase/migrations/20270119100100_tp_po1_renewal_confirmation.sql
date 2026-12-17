-- TP-PO-1 #2 (TP-BG-03): record_renewal accepts confirm_renewal_payment.
-- Body is the 20261215010000 definition plus the capability checks and the atomic collection.
CREATE OR REPLACE FUNCTION public.record_renewal(request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ws uuid; cid uuid; predecessor_id uuid; requested_offer_id uuid; request_id uuid;
  expected integer; c public.clients%rowtype; predecessor public.subscriptions%rowtype;
  offer public.package_offers%rowtype; version public.package_versions%rowtype;
  previous app_private.subscription_renewal_operations%rowtype;
  canonical jsonb; binding bytea; legacy_canonical jsonb; legacy_binding bytea; sampled timestamptz; recording date; start_on date; end_on date;
  renewal_id uuid; operation_id uuid; revision integer; seq integer;
  row jsonb; total numeric := 0; amount bigint; offset_days integer;
  receipt jsonb; result jsonb; projected jsonb;
  cap text;
  take_payment boolean; obligation public.subscription_installments%rowtype; event_id uuid; collect_id uuid;
begin
  if auth.uid() is null then return jsonb_build_object('status', 'not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or coalesce(request->>'workspace_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true) then
    return jsonb_build_object('status', 'not_permitted'); end if;
  ws := (request->>'workspace_id')::uuid;
  -- TP-PO-1: record_payment holders keep the full path; confirm_renewal_payment
  -- alone authorizes this renewal only, without installment configuration.
  if app_private.f13_actor_preflight(ws, 'record_payment', false) then cap := 'record_payment';
  elsif app_private.f13_actor_preflight(ws, 'confirm_renewal_payment', false) then cap := 'confirm_renewal_payment';
  else return jsonb_build_object('status', 'not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or request->>'workspace_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(request->>'client_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'predecessor_subscription_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'package_offer_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'request_key' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'expected_revision' !~ '^(0|[1-9][0-9]{0,8})$', true)
    or request->'renewal_confirmed' is distinct from 'true'::jsonb
    or (request->'installments' is not null and request->'installments' <> 'null'::jsonb
      and (jsonb_typeof(request->'installments') <> 'array' or jsonb_array_length(request->'installments') = 0)) then
    return jsonb_build_object('status', 'invalid_input'); end if;
  if cap = 'confirm_renewal_payment' and coalesce(request->'installments', 'null'::jsonb) <> 'null'::jsonb then
    return jsonb_build_object('status', 'not_permitted'); end if;
  -- FR-011: a confirmed renewal payment is collected in the same transaction. Mandatory
  -- for confirm_renewal_payment; record_payment holders opt in with payment_received.
  if request->'payment_received' is not null and jsonb_typeof(request->'payment_received') <> 'boolean' then
    return jsonb_build_object('status', 'invalid_input'); end if;
  take_payment := cap = 'confirm_renewal_payment' or coalesce((request->>'payment_received')::boolean, false);
  if take_payment and coalesce(request->'installments', 'null'::jsonb) <> 'null'::jsonb then
    return jsonb_build_object('status', 'invalid_input'); end if;
  cid := (request->>'client_id')::uuid; predecessor_id := (request->>'predecessor_subscription_id')::uuid;
  requested_offer_id := (request->>'package_offer_id')::uuid; request_id := (request->>'request_key')::uuid;
  predecessor_id := app_private.f19_resolve_subscription_id(ws, predecessor_id);
  if predecessor_id is null then return jsonb_build_object('status', 'not_permitted'); end if;
  expected := (request->>'expected_revision')::integer;
  if not app_private.f12_actor_allowed(ws, cap, false) then return jsonb_build_object('status', 'not_permitted'); end if;
  canonical := jsonb_build_array(2, ws::text, cid::text, predecessor_id::text, requested_offer_id::text, expected,
    true, coalesce((select jsonb_agg(jsonb_build_array(x->>'amount_minor', x->>'due_offset_days') order by n)
      from jsonb_array_elements(case when jsonb_typeof(request->'installments') = 'array' then request->'installments' else '[]'::jsonb end)
        with ordinality as a(x, n)), '[]'::jsonb));
  binding := extensions.digest(convert_to(canonical::text, 'UTF8'), 'sha256');
  legacy_canonical := jsonb_build_array(1, ws::text, cid::text, predecessor_id::text, requested_offer_id::text, expected,
    true, coalesce((select jsonb_agg(jsonb_build_array(x->>'amount_minor', x->>'due_offset_days') order by n)
      from jsonb_array_elements(case when jsonb_typeof(request->'installments') = 'array' then request->'installments' else '[]'::jsonb end)
        with ordinality as a(x, n)), '[]'::jsonb));
  legacy_binding := extensions.digest(convert_to(legacy_canonical::text, 'UTF8'), 'sha256');
  select * into c from public.clients where workspace_id = ws and id = cid for update;
  if not found then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into predecessor from public.subscriptions where workspace_id = ws and client_id = cid and id = predecessor_id for update;
  if not found then return jsonb_build_object('status', 'not_permitted'); end if;
  perform i.id from public.subscription_installments i where i.workspace_id = ws
    and app_private.f19_resolve_subscription_id(i.workspace_id, i.subscription_id) = predecessor_id
    order by i.seq, i.id for update;
  if not app_private.f12_actor_allowed(ws, cap, false) then return jsonb_build_object('status', 'not_permitted'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f13.renewal:' || auth.uid()::text || ':' || request_id::text, 0));
  if not app_private.f12_actor_allowed(ws, cap, false) then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into previous from app_private.subscription_renewal_operations o where o.actor_user_id = auth.uid() and o.request_key = request_id;
  if found then
    if previous.workspace_id <> ws or previous.client_id <> cid
      or (previous.canonical_args_hash is distinct from binding and previous.canonical_args_hash is distinct from legacy_binding) then
      return jsonb_build_object('status', 'conflict'); end if;
    return previous.result_receipt;
  end if;
  if exists(select 1 from public.subscription_renewals r
    where r.workspace_id=ws and r.predecessor_subscription_id=predecessor_id
      and r.subscription_id<>predecessor_id
      and app_private.f19_resolve_subscription_id(r.workspace_id,r.subscription_id) is distinct from predecessor_id) then
    return jsonb_build_object('status','stale_state');
  end if;
  select count(*)::integer into revision from public.subscription_renewals r
    where r.workspace_id = ws and r.client_id = cid
      and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = predecessor_id
      and app_private.f19_resolve_subscription_id(r.workspace_id, r.predecessor_subscription_id) = predecessor_id;
  revision := revision + (select count(*)::integer from public.subscription_upgrades u
    where u.workspace_id = ws and u.client_id = cid
      and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = predecessor_id);
  if c.deletion_state <> 'active' or c.deactivated_at is not null or c.approval_state <> 'approved' or predecessor.kind <> 'initial'
    or not exists(select 1 from public.subscription_activations a where a.workspace_id = ws
      and app_private.f19_resolve_subscription_id(a.workspace_id, a.subscription_id) = predecessor_id)
    or exists(select 1 from public.refund_operations r where r.workspace_id = ws
      and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = predecessor_id)
    or expected <> revision then return jsonb_build_object('status', 'stale_state'); end if;
  select * into offer from public.package_offers o where o.workspace_id = ws and o.id = requested_offer_id;
  if not found or offer.available is not true then return jsonb_build_object('status', 'stale_state'); end if;
  select * into version from public.package_versions v where v.workspace_id = ws and v.id = offer.current_version_id and v.offer_id = requested_offer_id;
  if not found then return jsonb_build_object('status', 'stale_state'); end if;
  if request->'installments' is not null and request->'installments' <> 'null'::jsonb
    and jsonb_array_length(request->'installments') > 1 and not app_private.f12_actor_allowed(ws, 'configure_installment_schedule', false) then
    return jsonb_build_object('status', 'not_permitted'); end if;
  if request->'installments' is not null and request->'installments' <> 'null'::jsonb then
    for row in select value from jsonb_array_elements(request->'installments') loop
      if jsonb_typeof(row) <> 'object' or row->>'amount_minor' !~ '^[1-9][0-9]{0,17}$' or row->>'due_offset_days' !~ '^(0|[1-9][0-9]{0,8})$' then return jsonb_build_object('status', 'invalid_input'); end if;
      amount := (row->>'amount_minor')::bigint; offset_days := (row->>'due_offset_days')::integer;
      if amount <= 0 or offset_days < 0 then return jsonb_build_object('status', 'invalid_input'); end if; total := total + amount;
    end loop;
  else total := version.price_minor; end if;
  if total <> version.price_minor then return jsonb_build_object('status', 'invalid_input'); end if;
  sampled := clock_timestamp(); recording := (sampled at time zone 'Africa/Cairo')::date;
  projected := app_private.f13_project_entitlement(ws, predecessor_id, recording);
  if projected->>'status' = 'frozen' then return jsonb_build_object('status', 'stale_state'); end if;
  start_on := case when projected->>'status' = 'expired' then recording
    else greatest(recording, coalesce((projected->>'effective_end_exclusive')::date, recording)) end;
  end_on := start_on + version.duration_days;
  renewal_id := gen_random_uuid(); operation_id := gen_random_uuid();
  receipt := jsonb_build_object('operation_id', operation_id, 'renewal_id', renewal_id, 'workspace_id', ws, 'client_id', cid,
    'predecessor_subscription_id', predecessor_id, 'subscription_id', predecessor_id, 'package_version_id', version.id,
    'price_minor', version.price_minor::text, 'currency', version.currency, 'duration_days', version.duration_days,
    'recording_date', recording, 'service_start_date', start_on, 'service_end_exclusive', end_on);
  result := jsonb_build_object('status', 'ok', 'receipt', receipt); set constraints all deferred;
  insert into public.subscription_renewals(id, workspace_id, client_id, predecessor_subscription_id, subscription_id,
    package_offer_id, package_version_id, expected_revision, recording_date, service_start_date, service_end_exclusive, recorded_by, recorded_at)
    values(renewal_id, ws, cid, predecessor_id, predecessor_id, requested_offer_id, version.id, revision, recording, start_on, end_on, auth.uid(), sampled);
  insert into app_private.subscription_renewal_operations(id, workspace_id, client_id, actor_user_id, request_key,
    predecessor_subscription_id, subscription_id, expected_revision, canonical_args_hash, result_receipt, recorded_at, renewal_id, transaction_id)
    values(operation_id, ws, cid, auth.uid(), request_id, predecessor_id, predecessor_id, revision, binding, result, sampled, renewal_id, pg_current_xact_id());
  select coalesce(max(i.seq), 0) into seq from public.subscription_installments i
    where i.workspace_id = ws and app_private.f19_resolve_subscription_id(i.workspace_id, i.subscription_id) = predecessor_id;
  if request->'installments' is not null and request->'installments' <> 'null'::jsonb then
    for row in select value from jsonb_array_elements(request->'installments') loop
      seq := seq + 1; amount := (row->>'amount_minor')::bigint; offset_days := (row->>'due_offset_days')::integer;
      insert into public.subscription_installments(workspace_id, subscription_id, seq, amount_minor, currency, issued_day_offset, source_kind, due_on, renewal_id, renewal_commission_rate_bp)
        values(ws, predecessor_id, seq, amount, version.currency, offset_days, 'renewal_schedule', recording + offset_days, renewal_id, version.commission_rate_bp);
    end loop;
  else
    insert into public.subscription_installments(workspace_id, subscription_id, seq, amount_minor, currency, issued_day_offset, source_kind, due_on, renewal_id, renewal_commission_rate_bp)
      values(ws, predecessor_id, seq + 1, version.price_minor, version.currency, 0, 'renewal_schedule', recording, renewal_id, version.commission_rate_bp);
  end if;
  if take_payment then
    select * into strict obligation from public.subscription_installments i
      where i.workspace_id = ws and i.subscription_id = predecessor_id and i.renewal_id = record_renewal.renewal_id;
    event_id := gen_random_uuid(); collect_id := gen_random_uuid();
    insert into public.payment_events(id, workspace_id, subscription_id, obligation_id, installment_seq, revision, kind,
      amount_minor, currency, commission_minor, collected_on, effective_on, recorded_by, recorded_at, operation_id)
      values(event_id, ws, predecessor_id, obligation.id, obligation.seq, 1, 'collection', obligation.amount_minor, obligation.currency,
        app_private.f12_commission_minor(obligation.amount_minor, obligation.renewal_commission_rate_bp), recording, recording,
        auth.uid(), clock_timestamp(), collect_id);
    insert into app_private.registration_operations(id, workspace_id, actor_user_id, request_key, canonical_version, operation, client_id,
      subscription_id, obligation_id, event_id, expected_installment_seq, expected_revision, canonical_args_hash, result_receipt, recorded_at)
      values(collect_id, ws, auth.uid(), gen_random_uuid(), 1, 'collect', cid, predecessor_id, obligation.id, event_id, obligation.seq, 0,
        binding, jsonb_build_object('status', 'ok', 'receipt', jsonb_build_object('id', collect_id, 'operation', 'collect',
          'workspace_id', ws, 'client_id', cid, 'subscription_id', predecessor_id, 'obligation_id', obligation.id, 'event_id', event_id,
          'installment_seq', obligation.seq, 'revision', 1, 'outcome', 'collected', 'amount_minor', obligation.amount_minor::text,
          'currency', obligation.currency, 'collected_on', recording, 'recorded_at', clock_timestamp())), clock_timestamp());
  end if;
  set constraints all immediate; return result;
exception when others then return jsonb_build_object('status', 'unavailable');
end $function$;
alter function public.record_renewal(jsonb) owner to postgres;
revoke all on function public.record_renewal(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.record_renewal(jsonb) to authenticated;

-- Payment guard: unchanged, plus one narrow path for the obligation of the renewal
-- this same actor is recording in this same transaction.
create or replace function app_private.f12_guard_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.subscriptions s where s.workspace_id=new.workspace_id and s.id=new.subscription_id for update;
  if new.recorded_by is distinct from auth.uid() or new.recorded_at<statement_timestamp() or new.recorded_at>clock_timestamp()
    or not (app_private.f12_actor_allowed(new.workspace_id,case when new.kind='correction_reversal' then 'record_refund' else 'record_payment' end,new.kind='correction_reversal')
      or (new.kind='collection' and new.revision=1
        and app_private.f12_actor_allowed(new.workspace_id,'confirm_renewal_payment',false)
        and exists(select 1 from public.subscription_installments i
          join app_private.subscription_renewal_operations o on o.workspace_id=i.workspace_id
            and o.renewal_id=i.renewal_id and o.subscription_id=i.subscription_id
          where i.workspace_id=new.workspace_id and i.subscription_id=new.subscription_id and i.id=new.obligation_id
            and o.actor_user_id=auth.uid() and o.transaction_id=pg_current_xact_id()))) then
    raise exception 'invalid_payment_actor' using errcode='23514';
  end if;
  return new;
end $$;
