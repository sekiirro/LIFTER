-- PB4b: atomically confirm overage review and the rest of a capacity edit.
create or replace function public.po_confirm_workspace_limits(
  p_workspace_id uuid,p_max_clients integer,p_max_trainers integer,p_max_sales integer,p_reviewed_ids uuid[]
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare preview jsonb; actual_ids uuid[]; lim public.workspace_limits%rowtype; client_id uuid; user_id uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or p_reviewed_ids is null
    or (p_max_clients is not null and p_max_clients<=0)
    or (p_max_trainers is not null and p_max_trainers<=0)
    or (p_max_sales is not null and p_max_sales<=0) then return jsonb_build_object('status','invalid_input'); end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id for update;
  preview:=public.po_preview_client_overage(p_workspace_id,p_max_clients);
  select coalesce(array_agg(value::uuid order by ordinality),'{}'::uuid[]) into actual_ids
    from jsonb_array_elements_text(preview->'selected_ids') with ordinality;
  if actual_ids is distinct from p_reviewed_ids then return jsonb_build_object('status','changed','preview',preview); end if;
  for client_id,user_id in select c.id,c.auth_user_id from public.clients c where c.workspace_id=p_workspace_id and c.id=any(actual_ids) order by c.id loop
    perform public.request_account_deletion(user_id,null,null);
  end loop;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace_limits.changed','workspace_limits',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',jsonb_build_object('max_clients',lim.max_clients,'max_trainers',lim.max_trainers,'max_sales',lim.max_sales),
      'after',jsonb_build_object('max_clients',p_max_clients,'max_trainers',p_max_trainers,'max_sales',p_max_sales),
      'deleted_client_ids',to_jsonb(actual_ids),'deletion_workflow','F11 request_account_deletion'));
  update public.workspace_limits set max_clients=p_max_clients,max_trainers=p_max_trainers,max_sales=p_max_sales,
    updated_by=auth.uid(),updated_at=now() where workspace_id=p_workspace_id;
  return jsonb_build_object('status','ok','queued_deletions',cardinality(actual_ids),'shortfall',(preview->>'shortfall')::integer);
end $$;
alter function public.po_confirm_workspace_limits(uuid,integer,integer,integer,uuid[]) owner to postgres;
revoke all on function public.po_confirm_workspace_limits(uuid,integer,integer,integer,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.po_confirm_workspace_limits(uuid,integer,integer,integer,uuid[]) to authenticated;

-- Guard planner operations at the shared storage boundary using the plan's own
-- feature id; broad coaching_work access remains available for other workflows.
create or replace function app_private.po_guard_plan_feature_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; pid uuid; kind text; feature text;
begin
  ws:=new.workspace_id;
  pid:=case when tg_table_name='plan_roots' then new.id else new.plan_id end;
  select plan_kind into kind from public.plan_roots where workspace_id=ws and id=pid;
  if tg_table_name='plan_roots' then kind:=new.plan_kind; end if;
  feature:=case kind when 'nutrition' then 'nutrition_planner' when 'workout' then 'workout_planner' else null end;
  if feature is not null and not app_private.workspace_feature_enabled(ws,feature) then
    raise exception 'feature_disabled' using errcode='P0001';
  end if;
  return new;
end $$;
alter function app_private.po_guard_plan_feature_write() owner to postgres;
revoke all on function app_private.po_guard_plan_feature_write() from public,anon,authenticated,service_role;
drop trigger if exists po_plan_root_feature_guard on public.plan_roots;
create trigger po_plan_root_feature_guard before insert on public.plan_roots
  for each row execute function app_private.po_guard_plan_feature_write();
drop trigger if exists po_plan_draft_feature_guard on public.plan_drafts;
create trigger po_plan_draft_feature_guard before insert or update on public.plan_drafts
  for each row execute function app_private.po_guard_plan_feature_write();
drop trigger if exists po_plan_revision_feature_guard on public.plan_revisions;
create trigger po_plan_revision_feature_guard before insert on public.plan_revisions
  for each row execute function app_private.po_guard_plan_feature_write();
drop trigger if exists po_plan_delivery_feature_guard on public.plan_deliveries;
create trigger po_plan_delivery_feature_guard before insert on public.plan_deliveries
  for each row execute function app_private.po_guard_plan_feature_write();

create or replace function app_private.po_guard_checkin_feature_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.trigger_kind='weekly_checkin' and not app_private.workspace_feature_enabled(new.workspace_id,'check_ins') then
    raise exception 'feature_disabled' using errcode='P0001';
  end if;
  return new;
end $$;
alter function app_private.po_guard_checkin_feature_write() owner to postgres;
revoke all on function app_private.po_guard_checkin_feature_write() from public,anon,authenticated,service_role;
drop trigger if exists po_checkin_feature_guard on app_private.form_assignment_policies;
create trigger po_checkin_feature_guard before insert or update on app_private.form_assignment_policies
  for each row execute function app_private.po_guard_checkin_feature_write();
