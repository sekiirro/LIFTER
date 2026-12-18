create or replace function app_private.f15_builder_has_missing_translations(p_definition jsonb)
returns boolean
language plpgsql immutable set search_path = '' as $$
declare item jsonb;
begin
  if jsonb_typeof(p_definition->'title') is distinct from 'object'
    or jsonb_typeof(p_definition->'title'->'en') is distinct from 'string'
    or jsonb_typeof(p_definition->'title'->'ar') is distinct from 'string' then
    return false;
  end if;
  if btrim(p_definition->'title'->>'en') = '' or btrim(p_definition->'title'->>'ar') = '' then
    return true;
  end if;
  if jsonb_typeof(p_definition->'sections') is distinct from 'array'
    or jsonb_typeof(p_definition->'questions') is distinct from 'array' then
    return false;
  end if;
  for item in select value from jsonb_array_elements(p_definition->'sections') loop
    if jsonb_typeof(item->'title') is distinct from 'object'
      or jsonb_typeof(item->'title'->'en') is distinct from 'string'
      or jsonb_typeof(item->'title'->'ar') is distinct from 'string' then
      return false;
    end if;
    if btrim(item->'title'->>'en') = '' or btrim(item->'title'->>'ar') = '' then
      return true;
    end if;
  end loop;
  for item in select value from jsonb_array_elements(p_definition->'questions') loop
    if jsonb_typeof(item->'label') is distinct from 'object'
      or jsonb_typeof(item->'label'->'en') is distinct from 'string'
      or jsonb_typeof(item->'label'->'ar') is distinct from 'string' then
      return false;
    end if;
    if btrim(item->'label'->>'en') = '' or btrim(item->'label'->>'ar') = '' then
      return true;
    end if;
  end loop;
  return false;
end
$$;
alter function app_private.f15_builder_has_missing_translations(jsonb) owner to postgres;
revoke all on function app_private.f15_builder_has_missing_translations(jsonb) from public, anon, authenticated, service_role;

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
  raise log 'f12_u3_operation failed: SQLSTATE=% MESSAGE=%', SQLSTATE, SQLERRM;
  if SQLSTATE='42501' or SQLERRM='not_permitted' then return jsonb_build_object('status','not_permitted'); end if;
  if SQLERRM='missing_intake' then return jsonb_build_object('status','missing_intake'); end if;
  if SQLERRM='invalid_translation' then return jsonb_build_object('status','invalid_translation'); end if;
  if SQLERRM='invalid_subscription_snapshot' then return jsonb_build_object('status','invalid_input'); end if;
  return jsonb_build_object('status','unavailable');
end $$;
alter function app_private.f12_u3_operation(text,jsonb) owner to postgres;
revoke all on function app_private.f12_u3_operation(text,jsonb) from public,anon,authenticated,service_role;

create or replace function public.publish_workspace_form(p_workspace_id uuid,p_form_id uuid,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_role public.staff_role; definition jsonb;
begin
  actor_role:=app_private.current_staff_role();
  if auth.uid() is null or p_workspace_id is null or actor_role is null
    or not app_private.role_has_capability(actor_role,'author_forms')
    or not app_private.has_workspace_access(p_workspace_id,'author_forms')
    or not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then return null; end if;
  select v.definition into definition from public.form_versions v
    where v.workspace_id=p_workspace_id and v.form_id=p_form_id and v.status='draft'
    order by v.version_number desc limit 1;
  if found and app_private.f15_builder_has_missing_translations(definition) then
    return jsonb_build_object('status','invalid_translation');
  end if;
  return app_private.publish_workspace_form(p_workspace_id,p_form_id,p_request_id,auth.uid());
exception when others then
  raise log 'publish_workspace_form failed: SQLSTATE=% MESSAGE=%', SQLSTATE, SQLERRM;
  if SQLSTATE='42501' or SQLERRM='not_permitted' then return jsonb_build_object('status','not_permitted'); end if;
  if SQLERRM='missing_intake' then return jsonb_build_object('status','missing_intake'); end if;
  if SQLERRM='invalid_translation' then return jsonb_build_object('status','invalid_translation'); end if;
  return jsonb_build_object('status','unavailable');
end
$$;
alter function public.publish_workspace_form(uuid,uuid,uuid) owner to postgres;
revoke all on function public.publish_workspace_form(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function public.publish_workspace_form(uuid,uuid,uuid) to authenticated;
