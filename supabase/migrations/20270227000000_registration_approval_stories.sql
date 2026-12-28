-- The Platform Owner's Registration approvals page reads a page of people together with what happened to each of them, so
-- opening someone shows everything at once. The three new functions only read.
--
-- What was missing from registration_approval_detail:
--   * when it was decided (app_private.registration_decisions),
--   * when the subscription really started, and whether by delivered plans or by the owner. A single payment has no later
--     due date to work it out from, so such a client always looked as if their plans had never been delivered,
--   * whether the account is being deleted, which is why an approval would be refused.
-- Prices, schedule and receipt keep their one definition: registration_approval_detail.

create function app_private.registration_approval_story(p_workspace_id uuid, p_client_id uuid, p_with_dues boolean)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  item jsonb;
  sid uuid;
  leaving boolean;
  decided timestamptz;
  started timestamptz;
  source text;
  dues jsonb;
begin
  item := public.registration_approval_detail(p_workspace_id, p_client_id);
  if item->>'status' is distinct from 'ok' then return null; end if;
  item := item->'item';
  sid := (item->>'subscription_id')::uuid;
  select c.deletion_state <> 'active' into leaving from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_client_id;
  if item->>'approval_state' <> 'pending-approval' then
    -- A rejected registration can be approved later: the decision that counts is the last one that led to where it stands.
    select d.recorded_at into decided from app_private.registration_decisions d
      where d.workspace_id = p_workspace_id and d.client_id = p_client_id and d.to_state = item->>'approval_state'
      order by d.recorded_at desc, d.id desc limit 1;
  end if;
  if sid is not null then
    select a.activated_at, a.activation_source into started, source from public.subscription_activations a
      where a.workspace_id = p_workspace_id and a.subscription_id = sid;
    if p_with_dues then
      -- The dates of registration_approval_payment_context, for the first subscription's own payments.
      select jsonb_agg(jsonb_build_object('seq', i.seq,
          'due_on', case when i.seq > 1 and started is not null
            then (started at time zone 'Africa/Cairo')::date + i.issued_day_offset end,
          'paid', coalesce(t.kind = 'collection', false),
          'collected_on', case when t.kind = 'collection' then t.collected_on end) order by i.seq) into dues
        from public.subscription_installments i
        left join lateral (select e.kind, e.collected_on from public.payment_events e
          where e.workspace_id = i.workspace_id and e.obligation_id = i.id order by e.revision desc limit 1) t on true
        where i.workspace_id = p_workspace_id and i.subscription_id = sid and i.renewal_id is null;
    end if;
  end if;
  return item || jsonb_build_object(
    'leaving', coalesce(leaving, false),
    'decided_on', (decided at time zone 'Africa/Cairo')::date,
    'started_on', (started at time zone 'Africa/Cairo')::date,
    'started_by', case when started is null then null when source = 'po_override' then 'owner' else 'plans' end,
    'dues', dues);
end $$;

create function public.registration_approval_story(p_workspace_id uuid, p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare story jsonb;
begin
  if not app_private.f12_u5_authorized(p_workspace_id, 'approve_registration', true) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  story := app_private.registration_approval_story(p_workspace_id, p_client_id,
    app_private.f12_u5_authorized(p_workspace_id, 'record_payment', true));
  if story is null then return jsonb_build_object('status', 'not_found'); end if;
  return jsonb_build_object('status', 'ok', 'item', story);
end $$;

-- `p_find` answers a link to one person: their own list, on the page they are on.
create function public.registration_approval_page(p_workspace_id uuid, p_status text, p_search text default null,
  p_package text default null, p_currency text default null, p_sort text default 'oldest', p_page integer default 1,
  p_find uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  list jsonb;
  who public.clients%rowtype;
  want integer := p_page;
  tried integer;
begin
  if not app_private.f12_u5_authorized(p_workspace_id, 'approve_registration', true) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_find is not null then
    select c.* into who from public.clients c where c.workspace_id = p_workspace_id and c.id = p_find
      and c.approval_state in ('pending-approval', 'approved', 'rejected');
  end if;
  if who.id is not null then
    p_status := who.approval_state;
    p_search := null; p_package := null; p_currency := null;
    p_sort := case when p_status = 'pending-approval' then 'oldest' else 'newest' end;
    select count(*)::integer / 15 + 1 into want from public.clients c
      where c.workspace_id = p_workspace_id and c.approval_state = p_status
        and case when p_sort = 'oldest' then (c.created_at, c.id) < (who.created_at, who.id)
          else c.created_at > who.created_at or (c.created_at = who.created_at and c.id < who.id) end;
  end if;
  list := public.registration_approval_inbox(p_workspace_id, p_status, p_search, p_package, p_currency, p_sort, want);
  if list->>'status' is distinct from 'ok' then return list; end if;
  if who.id is not null and not list->'items' @> jsonb_build_array(jsonb_build_object('client_id', who.id)) then
    -- The list leaves out a client without terms, so the count above can run one page ahead.
    foreach tried in array array[want - 1, want + 1] loop
      exit when list->'items' @> jsonb_build_array(jsonb_build_object('client_id', who.id));
      if tried > 0 then
        list := public.registration_approval_inbox(p_workspace_id, p_status, null, null, null, p_sort, tried);
      end if;
    end loop;
  end if;
  return list || jsonb_build_object(
    'tab', p_status,
    -- Only what can be found in this list: the inbox offers every package and currency of the workspace, so choosing one
    -- could lead to nobody.
    'packages', (select coalesce(jsonb_agg(distinct v.name_en order by v.name_en), '[]'::jsonb)
      from public.clients c join public.package_versions v on v.workspace_id = c.workspace_id and v.id = c.package_version_id
      where c.workspace_id = p_workspace_id and c.approval_state = p_status),
    'currencies', (select coalesce(jsonb_agg(distinct x.currency order by x.currency), '[]'::jsonb)
      from (select coalesce(l.currency, m.currency) as currency from public.clients c
        left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
        left join app_private.manual_client_terms m
          on c.registration_link_id is null and m.workspace_id = c.workspace_id and m.client_id = c.id
        where c.workspace_id = p_workspace_id and c.approval_state = p_status) x where x.currency is not null),
    -- In the order of the list itself: the currency of whoever has waited longest comes first.
    'pending_first_payments', (select coalesce(jsonb_agg(e.value order by o.since nulls last, e.value->>'currency'), '[]'::jsonb)
      from jsonb_array_elements(list->'pending_first_payments') e
      left join (select coalesce(l.currency, m.currency) as currency, min(c.created_at) as since from public.clients c
        left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
        left join app_private.manual_client_terms m
          on c.registration_link_id is null and m.workspace_id = c.workspace_id and m.client_id = c.id
        where c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval' group by 1) o
        on o.currency = e.value->>'currency'),
    'stories', coalesce((select jsonb_agg(app_private.registration_approval_story(p_workspace_id,
        (i.value->>'client_id')::uuid, p.dues) order by i.ordinality)
      from jsonb_array_elements(list->'items') with ordinality i,
        (select app_private.f12_u5_authorized(p_workspace_id, 'record_payment', true) as dues) p), '[]'::jsonb));
end $$;

do $$ declare f text; begin
  foreach f in array array['app_private.registration_approval_story(uuid,uuid,boolean)',
    'public.registration_approval_story(uuid,uuid)',
    'public.registration_approval_page(uuid,text,text,text,text,text,integer,uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.registration_approval_story(uuid,uuid),
  public.registration_approval_page(uuid,text,text,text,text,text,integer,uuid) to authenticated;

-- An approval in a suspended workspace is refused by client_trainer_assignments, and nothing is recorded. The answer used
-- to be 'unavailable', which means "nobody knows whether it was recorded": the owner was told to try again, for ever. The
-- one new line names the reason. Everything else is the function as it was (20270128100300_w3_error_observability.sql).
CREATE OR REPLACE FUNCTION app_private.f12_u3_operation(kind text, request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ws uuid; cid uuid; key uuid; canonical jsonb; binding bytea; previous app_private.registration_operations%rowtype;
  c public.clients%rowtype; l public.registration_links%rowtype; m app_private.manual_client_terms%rowtype;
  first_amount bigint; sampled timestamptz; opid uuid; receipt jsonb; result jsonb; expected text;
begin
  if auth.uid() is null then return jsonb_build_object('status','not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object' then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
  if jsonb_typeof(request->'workspace_id') is distinct from 'string' or jsonb_typeof(request->'client_id') is distinct from 'string'
    or (request->>'workspace_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (request->>'client_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('status','invalid_input','fields','[]'::jsonb);
  end if;
  ws:=(request->>'workspace_id')::uuid; cid:=(request->>'client_id')::uuid;
  if not app_private.f12_u3_can_decide(ws,kind='reconsider') then return jsonb_build_object('status','not_permitted'); end if;
  canonical:=app_private.f12_u3_canonical(kind,request);
  if canonical is null then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
  key:=(canonical->>'request_key')::uuid;
  binding:=extensions.digest(convert_to(jsonb_build_array(1,kind,ws::text,cid::text,canonical->>'expected_state',
    null::text,null::text,null::text,canonical->'expected_installment_seq',case when kind='reject' then null::integer else 0 end,null::text,
    canonical->>'expected_amount_minor',canonical->>'currency',canonical->>'collected_on',canonical->'payment_confirmed',canonical->>'reason_code')::text,'UTF8'),'sha256');
  select * into c from public.clients where workspace_id=ws and id=cid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  perform s.id from public.subscriptions s where s.workspace_id=ws and s.client_id=cid order by s.id for update;
  perform i.id from public.subscription_installments i join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    where s.workspace_id=ws and s.client_id=cid order by i.subscription_id,i.seq,i.id for update of i;
  perform e.id from public.payment_events e join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    where s.workspace_id=ws and s.client_id=cid order by e.subscription_id,e.obligation_id,e.revision for update of e;
  if not app_private.f12_u3_lock_authorization(ws,kind='reconsider') then return jsonb_build_object('status','not_permitted'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f12.operation:'||auth.uid()::text||':'||key::text,0));
  if not app_private.f12_u3_lock_authorization(ws,kind='reconsider') then return jsonb_build_object('status','not_permitted'); end if;
  select * into previous from app_private.registration_operations o where o.actor_user_id=auth.uid() and o.request_key=key;
  if found then
    if previous.canonical_version<>1 or previous.workspace_id<>ws or previous.client_id<>cid or previous.operation<>kind or previous.canonical_args_hash is distinct from binding then return jsonb_build_object('status','key_conflict'); end if;
    set constraints all immediate;
    return previous.result_receipt;
  end if;
  expected:=case when kind='reconsider' then 'rejected' else 'pending-approval' end;
  if canonical->>'expected_state'<>expected or (kind<>'reject' and (canonical->'payment_confirmed'<>'true'::jsonb or (canonical->>'expected_installment_seq')::integer<>1)) then
    return jsonb_build_object('status','invalid_input','fields','[]'::jsonb);
  end if;
  if c.deletion_state<>'active' or c.approval_state<>expected then return jsonb_build_object('status','stale_state'); end if;
  sampled:=clock_timestamp(); opid:=gen_random_uuid();
  if kind<>'reject' then
    if (canonical->>'collected_on')::date>(sampled at time zone 'Africa/Cairo')::date then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
    if c.registration_link_id is not null then
      select r.* into strict l from public.registration_links r where r.workspace_id=ws and r.id=c.registration_link_id and r.package_version_id=c.package_version_id;
      select i.amount_minor into first_amount from public.registration_link_installments i where i.workspace_id=ws and i.link_id=l.id and i.seq=1;
      first_amount:=coalesce(first_amount,l.price_minor);
      if (canonical->>'expected_amount_minor')::bigint<>first_amount or canonical->>'currency'<>l.currency then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
    else
      select x.* into strict m from app_private.manual_client_terms x where x.workspace_id=ws and x.client_id=cid and x.package_version_id=c.package_version_id for update;
      select i.amount_minor into first_amount from app_private.manual_client_installments i where i.workspace_id=ws and i.client_id=cid and i.seq=1;
      first_amount:=coalesce(first_amount,m.price_minor);
      if (canonical->>'expected_amount_minor')::bigint<>first_amount or canonical->>'currency'<>m.currency then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
    end if;
  end if;
  set constraints all deferred;
  if kind='reject' then
    insert into app_private.registration_decisions(workspace_id,client_id,operation_id,actor_user_id,kind,from_state,to_state,rejection_reason_code)
      values(ws,cid,opid,auth.uid(),'reject','pending-approval','rejected','registration_rejected');
    update public.clients set approval_state='rejected' where workspace_id=ws and id=cid;
    receipt:=jsonb_build_object('id',opid,'operation',kind,'workspace_id',ws,'client_id',cid,'subscription_id',null,'obligation_id',null,'event_id',null,
      'installment_seq',null,'revision',null,'outcome','rejected','amount_minor',null,'currency',null,'collected_on',null,'recorded_at',sampled);
  else
    receipt:=app_private.f12_u3_purchase(ws,cid,opid,c.registration_link_id,kind,(canonical->>'collected_on')::date,sampled);
  end if;
  result:=jsonb_build_object('status','ok','receipt',receipt);
  insert into app_private.registration_operations(id,workspace_id,actor_user_id,request_key,operation,client_id,subscription_id,obligation_id,event_id,
    expected_installment_seq,expected_revision,canonical_args_hash,result_receipt,recorded_at)
    values(opid,ws,auth.uid(),key,kind,cid,(receipt->>'subscription_id')::uuid,(receipt->>'obligation_id')::uuid,(receipt->>'event_id')::uuid,
      case when kind='reject' then null else 1 end,case when kind='reject' then null else 0 end,binding,result,sampled);
  set constraints all immediate;
  return result;
exception when others then
  raise log 'f12_u3_operation failed: SQLSTATE=% MESSAGE=%', SQLSTATE, SQLERRM;
  if SQLSTATE='42501' or SQLERRM='not_permitted' then return jsonb_build_object('status','not_permitted'); end if;
  if SQLERRM='missing_intake' then return jsonb_build_object('status','missing_intake'); end if;
  if SQLERRM='workspace_suspended' then return jsonb_build_object('status','workspace_suspended'); end if;
  if SQLERRM='invalid_translation' then return jsonb_build_object('status','invalid_translation'); end if;
  if SQLERRM='invalid_subscription_snapshot' then return jsonb_build_object('status','invalid_input'); end if;
  return jsonb_build_object('status','unavailable');
end $function$;

notify pgrst, 'reload schema';
