-- PB4b: suspension/archive controls and review-confirm overage handling.

alter table public.workspaces
  add column if not exists suspended_at timestamptz,
  add column if not exists archived_at timestamptz;

-- Shared coaching_work is intentionally not a feature switch. Feature entry points
-- make their own checks; this helper only maps capabilities with one feature owner.
create or replace function app_private.workspace_feature_allows_capability(p_workspace_id uuid,p_capability text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_capability
    when 'generate_registration_link' then app_private.workspace_feature_enabled(p_workspace_id,'registration_links')
    when 'configure_installment_schedule' then app_private.workspace_feature_enabled(p_workspace_id,'installments')
    when 'manage_freeze' then app_private.workspace_feature_enabled(p_workspace_id,'freezes')
    when 'record_refund' then app_private.workspace_feature_enabled(p_workspace_id,'refunds')
    when 'author_forms' then app_private.workspace_feature_enabled(p_workspace_id,'intake_forms')
    when 'assign_intake_form' then app_private.workspace_feature_enabled(p_workspace_id,'intake_forms')
    when 'read_form_answers' then app_private.workspace_feature_enabled(p_workspace_id,'intake_forms')
    else true end
$$;
alter function app_private.workspace_feature_allows_capability(uuid,text) owner to postgres;
revoke all on function app_private.workspace_feature_allows_capability(uuid,text) from public,anon,authenticated,service_role;

create or replace function app_private.has_workspace_access(ws uuid, cap text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    app_private.is_platform_owner() or (
      app_private.current_staff_role() is not null
      and exists (select 1 from public.workspace_memberships m
        join public.workspaces w on w.id=m.workspace_id
        where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null and w.suspended_at is null)
      and (cap is null or app_private.role_has_capability(app_private.current_staff_role(),cap))
      and (cap is null or app_private.workspace_feature_allows_capability(ws,cap))
    )
  );
$$;
alter function app_private.has_workspace_access(uuid,text) owner to postgres;
revoke all on function app_private.has_workspace_access(uuid,text) from public,anon;
grant execute on function app_private.has_workspace_access(uuid,text) to authenticated;

create or replace function app_private.f12_actor_allowed(ws uuid,cap text,po_only boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare actor_role public.staff_role;
begin
  if auth.uid() is null or not exists(select 1 from public.workspaces where id=ws) then return false; end if;
  select role into actor_role from public.staff_profiles where user_id=auth.uid() for share;
  if not found or (po_only and actor_role<>'platform_owner'::public.staff_role)
    or not app_private.role_has_capability(actor_role,cap)
    or not app_private.workspace_feature_allows_capability(ws,cap) then return false; end if;
  if cap='record_payment' and actor_role not in ('platform_owner','workspace_owner','sales') then return false; end if;
  if actor_role='platform_owner' then return true; end if;
  perform 1 from public.workspace_memberships m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null and w.suspended_at is null for share of m;
  return found;
end $$;
alter function app_private.f12_actor_allowed(uuid,text,boolean) owner to postgres;
revoke all on function app_private.f12_actor_allowed(uuid,text,boolean) from public,anon,authenticated,service_role;

create or replace function app_private.f13_actor_preflight(ws uuid,cap text,po_only boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists(select 1 from app_private.account_deletion_intents where target_user_id=auth.uid())
    and exists(select 1 from public.workspaces w join public.staff_profiles p on p.user_id=auth.uid()
      where w.id=ws and (p.role='platform_owner' or w.suspended_at is null)
        and (not po_only or p.role='platform_owner')
        and app_private.role_has_capability(p.role,cap)
        and app_private.workspace_feature_allows_capability(ws,cap)
        and (p.role='platform_owner' or exists(select 1 from public.workspace_memberships m
          where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null)))
$$;
alter function app_private.f13_actor_preflight(uuid,text,boolean) owner to postgres;
revoke all on function app_private.f13_actor_preflight(uuid,text,boolean) from public,anon,authenticated,service_role;

create or replace function app_private.client_has_access(ws uuid, cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.clients c join public.workspaces w on w.id=c.workspace_id
    where c.workspace_id=ws and c.id=cid and c.auth_user_id=auth.uid()
      and c.approval_state='approved' and c.deactivated_at is null and c.deletion_state='active'
      and w.suspended_at is null
  );
$$;
alter function app_private.client_has_access(uuid,uuid) owner to postgres;
revoke all on function app_private.client_has_access(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.client_has_access(uuid,uuid) to authenticated;

create or replace function public.client_self_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select case
    when c.deactivated_at is null and c.deletion_state='active' and c.approval_state='approved'
      and w.suspended_at is null then jsonb_build_object('status','ok','approval_state',c.approval_state)
    when w.suspended_at is not null then jsonb_build_object('status','workspace_suspended')
    else jsonb_build_object('status','not_permitted') end
    from public.clients c join public.workspaces w on w.id=c.workspace_id where c.auth_user_id=auth.uid()),
    jsonb_build_object('status','not_permitted'))
$$;
alter function public.client_self_status() owner to postgres;
revoke all on function public.client_self_status() from public,anon,authenticated,service_role;
grant execute on function public.client_self_status() to authenticated;

create or replace function app_private.f22_portal_client()
returns table(workspace_id uuid,client_id uuid)
language sql stable security definer set search_path = '' as $$
  select c.workspace_id,c.id from public.clients c join public.workspaces w on w.id=c.workspace_id
  where auth.uid() is not null and c.auth_user_id=auth.uid() and c.approval_state='approved'
    and c.deactivated_at is null and c.deletion_state='active' and w.suspended_at is null
$$;
alter function app_private.f22_portal_client() owner to postgres;
revoke all on function app_private.f22_portal_client() from public,anon,authenticated,service_role;

create or replace function app_private.po_client_seat_count(p_workspace_id uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.clients c
  cross join lateral (select app_private.f22_subscription_core(c.workspace_id,c.id) as state) p
  where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
    and p.state->>'status' in ('active','expired','frozen')
$$;
alter function app_private.po_client_seat_count(uuid) owner to postgres;
revoke all on function app_private.po_client_seat_count(uuid) from public,anon,authenticated,service_role;

create or replace function public.po_workspace_capacity(p_workspace_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lim public.workspace_limits%rowtype; clients_used integer; trainers_used integer; sales_used integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id;
  clients_used:=app_private.po_client_seat_count(p_workspace_id);
  select count(*)::integer into trainers_used from public.workspace_memberships m join public.staff_profiles p using(user_id)
    where m.workspace_id=p_workspace_id and m.revoked_at is null and p.role='trainer';
  select count(*)::integer into sales_used from public.workspace_memberships m join public.staff_profiles p using(user_id)
    where m.workspace_id=p_workspace_id and m.revoked_at is null and p.role='sales';
  return jsonb_build_object('status','ok','seats',jsonb_build_array(
    jsonb_build_object('kind','clients','used',clients_used,'limit',lim.max_clients),
    jsonb_build_object('kind','trainers','used',trainers_used,'limit',lim.max_trainers),
    jsonb_build_object('kind','sales','used',sales_used,'limit',lim.max_sales)));
end $$;
alter function public.po_workspace_capacity(uuid) owner to postgres;
revoke all on function public.po_workspace_capacity(uuid) from public,anon,authenticated,service_role;
grant execute on function public.po_workspace_capacity(uuid) to authenticated;

create or replace function public.po_set_workspace_limits(
  p_workspace_id uuid,p_max_clients integer,p_max_trainers integer,p_max_sales integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare old_row public.workspace_limits%rowtype; used integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or (p_max_clients is not null and p_max_clients<=0)
    or (p_max_trainers is not null and p_max_trainers<=0) or (p_max_sales is not null and p_max_sales<=0) then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into old_row from public.workspace_limits where workspace_id=p_workspace_id for update;
  used:=app_private.po_client_seat_count(p_workspace_id);
  if p_max_clients is not null and p_max_clients<used then return jsonb_build_object('status','review_required','used',used); end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace_limits.changed','workspace_limits',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',jsonb_build_object('max_clients',old_row.max_clients,'max_trainers',old_row.max_trainers,'max_sales',old_row.max_sales),
      'after',jsonb_build_object('max_clients',p_max_clients,'max_trainers',p_max_trainers,'max_sales',p_max_sales)));
  update public.workspace_limits set max_clients=p_max_clients,max_trainers=p_max_trainers,max_sales=p_max_sales,
    updated_by=auth.uid(),updated_at=now() where workspace_id=p_workspace_id;
  return jsonb_build_object('status','ok');
end $$;
alter function public.po_set_workspace_limits(uuid,integer,integer,integer) owner to postgres;
revoke all on function public.po_set_workspace_limits(uuid,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.po_set_workspace_limits(uuid,integer,integer,integer) to authenticated;

create or replace function app_private.enforce_workspace_seat_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; kind text; lim integer; used integer; role_value public.staff_role;
begin
  if tg_table_name='workspace_memberships' then
    if tg_op='UPDATE' or new.revoked_at is not null then return new; end if;
    ws:=new.workspace_id;
    select role into role_value from public.staff_profiles where user_id=new.user_id;
    kind:=case role_value when 'trainer' then 'trainers' when 'sales' then 'sales' else null end;
    if kind is null then return new; end if;
  else
    ws:=new.workspace_id;
    if not (new.approval_state='approved' and new.deactivated_at is null)
      or (tg_op='UPDATE' and old.approval_state='approved' and old.deactivated_at is null) then return new; end if;
    kind:='clients';
  end if;
  if exists(select 1 from public.workspaces where id=ws and suspended_at is not null) then
    raise exception 'workspace_suspended' using errcode='P0001';
  end if;
  insert into public.workspace_limits(workspace_id) values(ws) on conflict do nothing;
  perform 1 from public.workspace_limits where workspace_id=ws for update;
  if kind='clients' then
    select max_clients into lim from public.workspace_limits where workspace_id=ws;
    select app_private.po_client_seat_count(ws) into used;
    if tg_op='UPDATE' and app_private.f22_subscription_core(new.workspace_id,new.id)->>'status' not in ('active','expired','frozen') then return new; end if;
  elsif kind='trainers' then
    select max_trainers into lim from public.workspace_limits where workspace_id=ws;
    select count(*)::integer into used from public.workspace_memberships m join public.staff_profiles p using(user_id)
      where m.workspace_id=ws and m.revoked_at is null and p.role='trainer';
  else
    select max_sales into lim from public.workspace_limits where workspace_id=ws;
    select count(*)::integer into used from public.workspace_memberships m join public.staff_profiles p using(user_id)
      where m.workspace_id=ws and m.revoked_at is null and p.role='sales';
  end if;
  if lim is not null and used>=lim then raise exception 'capacity_reached' using errcode='P0001'; end if;
  return new;
end $$;
alter function app_private.enforce_workspace_seat_limit() owner to postgres;
revoke all on function app_private.enforce_workspace_seat_limit() from public,anon,authenticated,service_role;

create or replace function public.po_preview_client_overage(p_workspace_id uuid,p_new_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare used integer; overage integer; candidates jsonb; selected jsonb; eligible integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or (p_new_limit is not null and p_new_limit<=0) then return jsonb_build_object('status','invalid_input'); end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  used:=app_private.po_client_seat_count(p_workspace_id);
  overage:=case when p_new_limit is null then 0 else greatest(used-p_new_limit,0) end;
  with expired as (
    select c.id,c.auth_user_id,c.name,p.state->>'effective_end_exclusive' as expired_on,c.created_at
    from public.clients c cross join lateral (select app_private.f22_subscription_core(c.workspace_id,c.id) as state) p
    where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
      and c.deletion_state='active' and p.state->>'status'='expired'
      and c.auth_user_id is not null
      and not exists(select 1 from public.account_deletion_intents i where i.target_user_id=c.auth_user_id)
      and not exists(select 1 from public.subscriptions s where s.workspace_id=c.workspace_id and s.client_id=c.id
        and not exists(select 1 from public.refund_operations r where r.workspace_id=s.workspace_id and r.subscription_id=s.id)
        and ((app_private.f13_project_entitlement(s.workspace_id,s.id,(clock_timestamp() at time zone 'Africa/Cairo')::date)->>'status') in ('active','frozen','awaiting_activation','future')
          or exists(select 1 from public.subscription_installments i where i.workspace_id=s.workspace_id and i.subscription_id=s.id
            and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
            and (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) is distinct from 'collection')))
  ), ordered as (select * from expired order by expired_on nulls first,created_at,id), chosen as (
    select * from ordered limit overage
  )
  select (select count(*)::integer from expired),
    coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'expired_on',expired_on) order by expired_on nulls first,created_at,id) from ordered),'[]'::jsonb),
    coalesce((select jsonb_agg(id order by expired_on nulls first,created_at,id) from chosen),'[]'::jsonb)
    into eligible,candidates,selected;
  return jsonb_build_object('status','ok','used',used,'overage',overage,'eligible',candidates,
    'selected_ids',selected,'shortfall',greatest(overage-eligible,0));
end $$;
alter function public.po_preview_client_overage(uuid,integer) owner to postgres;
revoke all on function public.po_preview_client_overage(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.po_preview_client_overage(uuid,integer) to authenticated;

create or replace function public.po_confirm_client_limit(p_workspace_id uuid,p_new_limit integer,p_reviewed_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare preview jsonb; actual_ids uuid[]; lim public.workspace_limits%rowtype; client_id uuid; user_id uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or p_new_limit is null or p_new_limit<=0 or p_reviewed_ids is null then return jsonb_build_object('status','invalid_input'); end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id for update;
  preview:=public.po_preview_client_overage(p_workspace_id,p_new_limit);
  select coalesce(array_agg(value::uuid order by ordinality),'{}'::uuid[]) into actual_ids
    from jsonb_array_elements_text(preview->'selected_ids') with ordinality;
  if actual_ids is distinct from p_reviewed_ids then return jsonb_build_object('status','changed','preview',preview); end if;
  for client_id,user_id in select c.id,c.auth_user_id from public.clients c where c.workspace_id=p_workspace_id and c.id=any(actual_ids) order by c.id loop
    perform public.request_account_deletion(user_id,null,null);
  end loop;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace_limits.client_overage_confirmed','workspace_limits',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',lim.max_clients,'after',p_new_limit,'deleted_client_ids',to_jsonb(actual_ids)));
  update public.workspace_limits set max_clients=p_new_limit,updated_by=auth.uid(),updated_at=now() where workspace_id=p_workspace_id;
  return jsonb_build_object('status','ok','queued_deletions',cardinality(actual_ids),'shortfall',(preview->>'shortfall')::integer);
end $$;
alter function public.po_confirm_client_limit(uuid,integer,uuid[]) owner to postgres;
revoke all on function public.po_confirm_client_limit(uuid,integer,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.po_confirm_client_limit(uuid,integer,uuid[]) to authenticated;

create or replace function public.po_set_workspace_lifecycle(p_workspace_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old_suspended timestamptz; old_archived timestamptz; next_suspended timestamptz; next_archived timestamptz;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_action not in ('suspend','reactivate','archive','unarchive') then return jsonb_build_object('status','invalid_input'); end if;
  select suspended_at,archived_at into old_suspended,old_archived from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  next_suspended:=case p_action when 'suspend' then coalesce(old_suspended,now()) when 'reactivate' then null else old_suspended end;
  next_archived:=case p_action when 'archive' then coalesce(old_archived,now()) when 'unarchive' then null else old_archived end;
  update public.workspaces set suspended_at=next_suspended,archived_at=next_archived where id=p_workspace_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace.'||p_action,'workspaces',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',jsonb_build_object('suspended_at',old_suspended,'archived_at',old_archived),
      'after',jsonb_build_object('suspended_at',next_suspended,'archived_at',next_archived)));
  return jsonb_build_object('status','ok','suspended_at',next_suspended,'archived_at',next_archived);
end $$;
alter function public.po_set_workspace_lifecycle(uuid,text) owner to postgres;
revoke all on function public.po_set_workspace_lifecycle(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.po_set_workspace_lifecycle(uuid,text) to authenticated;
