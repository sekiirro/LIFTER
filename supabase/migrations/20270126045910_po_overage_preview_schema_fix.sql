-- Correct the F11 intent schema reference in the overage preview.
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
      and c.deletion_state='active' and p.state->>'status'='expired' and c.auth_user_id is not null
      and not exists(select 1 from app_private.account_deletion_intents i where i.target_user_id=c.auth_user_id)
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
