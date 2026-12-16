-- S93 BE-11: workspace-scoped later-installment context and explicit collection roles.
-- PO S93-PO-10: PO/WO/Sales may record paid later installments only; Trainer/Client denied.

create or replace function app_private.f12_actor_allowed(ws uuid,cap text,po_only boolean) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare actor_role public.staff_role;
begin
  if auth.uid() is null or not exists(select 1 from public.workspaces w where w.id=ws) then return false; end if;
  select s.role into actor_role from public.staff_profiles s where s.user_id=auth.uid() for share;
  if not found or (po_only and actor_role<>'platform_owner') or not app_private.role_has_capability(actor_role,cap) then return false; end if;
  if cap='record_payment' and actor_role not in ('platform_owner','workspace_owner','sales') then return false; end if;
  if actor_role='platform_owner' then return true; end if;
  perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null for share;
  return found;
end $$;
alter function app_private.f12_actor_allowed(uuid,text,boolean) owner to postgres;
revoke all on function app_private.f12_actor_allowed(uuid,text,boolean) from public,anon,authenticated,service_role;

create or replace function app_private.f12_u5_authorized(ws uuid, capability text, po_wo_only boolean default false)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare actor_role public.staff_role;
begin
  if auth.uid() is null or not exists(select 1 from public.workspaces w where w.id=ws) then return false; end if;
  select s.role into actor_role from public.staff_profiles s where s.user_id=auth.uid();
  if not found or (po_wo_only and actor_role not in ('platform_owner','workspace_owner'))
    or not app_private.role_has_capability(actor_role,capability)
    or (capability='record_payment' and actor_role not in ('platform_owner','workspace_owner','sales'))
    or not app_private.has_workspace_access(ws,capability) then return false; end if;
  if actor_role='platform_owner' then return true; end if;
  return exists(select 1 from public.workspace_memberships m
    where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null);
end $$;
alter function app_private.f12_u5_authorized(uuid,text,boolean) owner to postgres;
revoke all on function app_private.f12_u5_authorized(uuid,text,boolean) from public,anon,authenticated,service_role;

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
    'revision',coalesce(t.revision,0),'tail_event_id',t.id,'kind',t.kind
  ) order by i.seq),'[]'::jsonb) into result
  from public.subscriptions s join public.subscription_installments i
    on i.workspace_id=s.workspace_id and i.subscription_id=s.id
  left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  left join lateral (select e.id,e.kind,e.revision,e.collected_on from public.payment_events e
    where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
  where s.workspace_id=registration_approval_payment_context.workspace_id and s.id=sid;
  if actor_role in ('platform_owner','workspace_owner') then
    return jsonb_build_object('status','ok','subscription_id',sid,'obligations',result);
  end if;
  return jsonb_build_object('status','ok','subscription_id',sid,'obligations',result);
end $$;
alter function public.registration_approval_payment_context(uuid,uuid) owner to postgres;
revoke all on function public.registration_approval_payment_context(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_payment_context(uuid,uuid) to authenticated;
