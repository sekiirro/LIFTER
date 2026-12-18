-- S93 BE-12: status-filtered approval queue, exact status totals, explicit later-payment eligibility.
-- Authorization and collection mutation rules remain unchanged.

drop function if exists public.registration_approval_queue(uuid,uuid,integer);
create function public.registration_approval_queue(
  workspace_id uuid,
  status_filter text,
  cursor_id uuid default null,
  page_size integer default 20
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; next_id uuid; more boolean; totals jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'approve_registration',true) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if status_filter is null or status_filter not in ('pending-approval','approved','rejected')
    or page_size is null or page_size<1 or page_size>100 then
    return jsonb_build_object('status','invalid_input');
  end if;

  select jsonb_build_object(
    'pending',count(*) filter(where c.approval_state='pending-approval'),
    'approved',count(*) filter(where c.approval_state='approved'),
    'rejected',count(*) filter(where c.approval_state='rejected')
  ) into totals
  from public.clients c
  where c.workspace_id=registration_approval_queue.workspace_id
    and c.approval_state in ('pending-approval','approved','rejected');

  with candidates as (
    select c.id,c.name,c.created_at,c.approval_state,v.name_en as version_label,
      coalesce(l.price_minor,m.price_minor) as price_minor,
      coalesce(l.currency,m.currency) as currency
    from public.clients c
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    where c.workspace_id=registration_approval_queue.workspace_id
      and c.approval_state=registration_approval_queue.status_filter
      and (registration_approval_queue.cursor_id is null or (c.created_at,c.id)>(
        select x.created_at,x.id from public.clients x
        where x.id=registration_approval_queue.cursor_id
          and x.workspace_id=registration_approval_queue.workspace_id
          and x.approval_state=registration_approval_queue.status_filter
      ))
    order by c.created_at,c.id
    limit registration_approval_queue.page_size+1
  ), numbered as (
    select row_number() over(order by c.created_at,c.id) as rn,c.* from candidates c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'client_id',q.id,'name',q.name,'signup_time',q.created_at,
      'approval_state',q.approval_state,'offer_version_label',q.version_label,
      'price_minor',q.price_minor::text,'currency',q.currency
    ) order by q.rn) filter(where q.rn<=registration_approval_queue.page_size),'[]'::jsonb),
    count(*)>registration_approval_queue.page_size,
    (array_agg(q.id order by q.rn) filter(where q.rn<=registration_approval_queue.page_size))[registration_approval_queue.page_size]
    into result,more,next_id from numbered q;
  return jsonb_build_object('status','ok','items',result,
    'next_cursor',case when more then next_id else null end,'totals',totals);
end $$;
alter function public.registration_approval_queue(uuid,text,uuid,integer) owner to postgres;
revoke all on function public.registration_approval_queue(uuid,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_queue(uuid,text,uuid,integer) to authenticated;

create or replace function public.registration_approval_payment_context(workspace_id uuid,client_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor_role public.staff_role; sid uuid; result jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.workspaces w where w.id=registration_approval_payment_context.workspace_id) then
    return jsonb_build_object('status','not_permitted');
  end if;
  select s.role into actor_role from public.staff_profiles s where s.user_id=auth.uid();
  if not found or actor_role not in ('platform_owner','workspace_owner','sales')
    or not app_private.role_has_capability(actor_role,'record_payment')
    or not app_private.has_workspace_access(registration_approval_payment_context.workspace_id,'record_payment') then
    return jsonb_build_object('status','not_permitted');
  end if;
  if actor_role<>'platform_owner' and not exists(select 1 from public.workspace_memberships m
    where m.workspace_id=registration_approval_payment_context.workspace_id and m.user_id=auth.uid() and m.revoked_at is null) then
    return jsonb_build_object('status','not_permitted');
  end if;
  select s.id into sid from public.clients c join public.subscriptions s
    on s.workspace_id=c.workspace_id and s.client_id=c.id
    where c.workspace_id=registration_approval_payment_context.workspace_id and c.id=registration_approval_payment_context.client_id
      and c.approval_state='approved' order by s.created_at,s.id limit 1;
  if sid is null then return jsonb_build_object('status','not_permitted'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'obligation_id',i.id,'seq',i.seq,'amount_minor',i.amount_minor::text,'currency',i.currency,
    'due_on',case when i.renewal_id is not null or s.kind='renewal' then i.due_on
      when i.seq=1 or a.activated_at is null then null
      else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end,
    'paid',coalesce(t.kind='collection',false),'collected_on',t.collected_on,
    'revision',coalesce(t.revision,0),'tail_event_id',t.id,'kind',t.kind,
    'activation_eligible',i.seq>1 and a.activated_at is not null and not exists(
      select 1 from public.subscription_installments prior
      left join lateral (select e.kind from public.payment_events e
        where e.workspace_id=prior.workspace_id and e.obligation_id=prior.id
        order by e.revision desc limit 1) prior_tail on true
      where prior.workspace_id=i.workspace_id and prior.subscription_id=i.subscription_id
        and prior.seq<i.seq and coalesce(prior_tail.kind,'')<>'collection'
    )
  ) order by i.seq),'[]'::jsonb) into result
  from public.subscriptions s join public.subscription_installments i
    on i.workspace_id=s.workspace_id and i.subscription_id=s.id
  left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  left join lateral (select e.id,e.kind,e.revision,e.collected_on from public.payment_events e
    where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
  where s.workspace_id=registration_approval_payment_context.workspace_id and s.id=sid;
  return jsonb_build_object('status','ok','subscription_id',sid,'obligations',result);
end $$;
alter function public.registration_approval_payment_context(uuid,uuid) owner to postgres;
revoke all on function public.registration_approval_payment_context(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_payment_context(uuid,uuid) to authenticated;

-- Keep the same explicit eligibility contract on the payment-detail reader.
create or replace function public.subscription_payment_status(workspace_id uuid,client_id uuid,subscription_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  select jsonb_agg(jsonb_build_object(
      'obligation_id',i.id,'seq',i.seq,'amount_minor',i.amount_minor::text,'currency',i.currency,
      'revision',coalesce(t.revision,0),'tail_event_id',t.id,'kind',t.kind,
      'paid',coalesce(t.kind='collection',false),'refunded_minor',coalesce(r.principal_minor,0)::text,
      'refund_state',case when coalesce(r.principal_minor,0)=0 then 'none'
        when coalesce(r.principal_minor,0)>=coalesce(t.amount_minor,0) then 'refunded' else 'partial' end,
      'due_on',case when i.renewal_id is not null or s.kind='renewal' then i.due_on
        when i.seq=1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end,
      'activation_eligible',i.seq>1 and a.activated_at is not null and not exists(
        select 1 from public.subscription_installments prior
        left join lateral (select e.kind from public.payment_events e
          where e.workspace_id=prior.workspace_id and e.obligation_id=prior.id
          order by e.revision desc limit 1) prior_tail on true
        where prior.workspace_id=i.workspace_id and prior.subscription_id=i.subscription_id
          and prior.seq<i.seq and coalesce(prior_tail.kind,'')<>'collection'
      ),
      'collected_on',t.collected_on,'effective_on',t.effective_on,'recorded_by',t.recorded_by
    ) order by i.seq) into result
  from public.clients c join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
  join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
  left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  left join lateral (select e.* from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
  left join lateral (select sum(-x.amount_minor) as principal_minor from public.refund_allocation_events x
    where x.workspace_id=i.workspace_id and x.subscription_id=i.subscription_id and x.obligation_id=i.id) r on true
  where c.workspace_id=subscription_payment_status.workspace_id and c.id=subscription_payment_status.client_id
    and s.id=subscription_payment_status.subscription_id;
  if result is null then return jsonb_build_object('status','not_permitted'); end if;
  return jsonb_build_object('status','ok','obligations',result);
end $$;
alter function public.subscription_payment_status(uuid,uuid,uuid) owner to postgres;
revoke all on function public.subscription_payment_status(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.subscription_payment_status(uuid,uuid,uuid) to authenticated;
