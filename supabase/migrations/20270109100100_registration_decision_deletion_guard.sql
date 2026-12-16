-- Restore the F11 deletion guard (20261215010000) that 20270102090000 dropped when it
-- redefined f12_u3_operation. Body is otherwise identical to 20270102090000.
create or replace function app_private.f12_u3_operation(kind text,request jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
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
  return jsonb_build_object('status','unavailable');
end $$;
alter function app_private.f12_u3_operation(text,jsonb) owner to postgres;
revoke all on function app_private.f12_u3_operation(text,jsonb) from public,anon,authenticated,service_role;
