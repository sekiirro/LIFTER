-- Workspace seats: one lock order, so changing a workspace never deadlocks with adding people to it.
--
-- Cause: the limit, suspension, feature and staff functions locked public.workspaces FOR UPDATE and then the
-- workspace_limits row. Adding a member or client did the opposite: the seat check locked the limits row, and the
-- foreign keys (membership, audit event) then needed KEY SHARE on the workspace, which FOR UPDATE refuses.
--
-- Order from now on. Take only what is needed, never go back up:
--   1 idempotency key   2 platform owner count   3 person: deletion   4 person: governance
--   5 workspaces, by id, FOR NO KEY UPDATE   6 staff_profiles row, FOR NO KEY UPDATE
--   7 workspace team lock   8 workspace_limits, by workspace id   9 full-state lock, at commit
-- NO KEY UPDATE still allows one change at a time but lets foreign keys through; no function here changes a key.
--
-- Also: a suspension and an addition now wait for each other, and p_seen refuses to overwrite limits that
-- someone else changed after they were read. Without p_seen both limit functions behave as before.

-- A new optional argument needs a new signature; keeping the old one would make calls ambiguous.
drop function public.po_set_workspace_limits(uuid, integer, integer, integer);
drop function public.po_confirm_workspace_limits(uuid, integer, integer, integer, uuid[]);

CREATE OR REPLACE FUNCTION public.po_set_workspace_limits(p_workspace_id uuid, p_max_clients integer, p_max_trainers integer, p_max_sales integer, p_seen jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old_row public.workspace_limits%rowtype; used integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or (p_max_clients is not null and p_max_clients<=0)
    or (p_max_trainers is not null and p_max_trainers<=0) or (p_max_sales is not null and p_max_sales<=0) then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into old_row from public.workspace_limits where workspace_id=p_workspace_id for update;
  if p_seen is not null and p_seen is distinct from jsonb_build_object('max_clients',old_row.max_clients,
      'max_trainers',old_row.max_trainers,'max_sales',old_row.max_sales) then
    return jsonb_build_object('status','changed_elsewhere','max_clients',old_row.max_clients,'max_trainers',old_row.max_trainers,'max_sales',old_row.max_sales);
  end if;
  used:=app_private.po_client_seat_count(p_workspace_id);
  if p_max_clients is not null and p_max_clients<used then return jsonb_build_object('status','review_required','used',used); end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace_limits.changed','workspace_limits',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',jsonb_build_object('max_clients',old_row.max_clients,'max_trainers',old_row.max_trainers,'max_sales',old_row.max_sales),
      'after',jsonb_build_object('max_clients',p_max_clients,'max_trainers',p_max_trainers,'max_sales',p_max_sales)));
  update public.workspace_limits set max_clients=p_max_clients,max_trainers=p_max_trainers,max_sales=p_max_sales,
    updated_by=auth.uid(),updated_at=now() where workspace_id=p_workspace_id;
  return jsonb_build_object('status','ok');
end $function$;
alter function public.po_set_workspace_limits(uuid, integer, integer, integer, jsonb) owner to postgres;
revoke all on function public.po_set_workspace_limits(uuid, integer, integer, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.po_set_workspace_limits(uuid, integer, integer, integer, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.po_confirm_workspace_limits(p_workspace_id uuid, p_max_clients integer, p_max_trainers integer, p_max_sales integer, p_reviewed_ids uuid[], p_seen jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare preview jsonb; actual_ids uuid[]; lim public.workspace_limits%rowtype; client_id uuid; user_id uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or p_reviewed_ids is null
    or (p_max_clients is not null and p_max_clients<=0)
    or (p_max_trainers is not null and p_max_trainers<=0)
    or (p_max_sales is not null and p_max_sales<=0) then return jsonb_build_object('status','invalid_input'); end if;
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.responsible_trainer.workspace:'||p_workspace_id::text,0)
  );
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id for update;
  if p_seen is not null and p_seen is distinct from jsonb_build_object('max_clients',lim.max_clients,
      'max_trainers',lim.max_trainers,'max_sales',lim.max_sales) then
    return jsonb_build_object('status','changed_elsewhere','max_clients',lim.max_clients,'max_trainers',lim.max_trainers,'max_sales',lim.max_sales);
  end if;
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
end $function$;
alter function public.po_confirm_workspace_limits(uuid, integer, integer, integer, uuid[], jsonb) owner to postgres;
revoke all on function public.po_confirm_workspace_limits(uuid, integer, integer, integer, uuid[], jsonb) from public, anon, authenticated, service_role;
grant execute on function public.po_confirm_workspace_limits(uuid, integer, integer, integer, uuid[], jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.po_confirm_client_limit(p_workspace_id uuid, p_new_limit integer, p_reviewed_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare preview jsonb; actual_ids uuid[]; lim public.workspace_limits%rowtype; client_id uuid; user_id uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or p_new_limit is null or p_new_limit<=0 or p_reviewed_ids is null then return jsonb_build_object('status','invalid_input'); end if;
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.responsible_trainer.workspace:'||p_workspace_id::text,0)
  );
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
end $function$;

CREATE OR REPLACE FUNCTION public.po_set_workspace_lifecycle(p_workspace_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old_suspended timestamptz; old_archived timestamptz; next_suspended timestamptz; next_archived timestamptz;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_action not in ('suspend','reactivate','archive','unarchive') then return jsonb_build_object('status','invalid_input'); end if;
  select suspended_at,archived_at into old_suspended,old_archived from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  -- Adding a client or staff member holds this row while it checks for a suspension, so one always sees the other.
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  perform 1 from public.workspace_limits where workspace_id=p_workspace_id for update;
  next_suspended:=case p_action when 'suspend' then coalesce(old_suspended,now()) when 'reactivate' then null else old_suspended end;
  next_archived:=case p_action when 'archive' then coalesce(old_archived,now()) when 'unarchive' then null else old_archived end;
  update public.workspaces set suspended_at=next_suspended,archived_at=next_archived where id=p_workspace_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace.'||p_action,'workspaces',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',jsonb_build_object('suspended_at',old_suspended,'archived_at',old_archived),
      'after',jsonb_build_object('suspended_at',next_suspended,'archived_at',next_archived)));
  return jsonb_build_object('status','ok','suspended_at',next_suspended,'archived_at',next_archived);
end $function$;

CREATE OR REPLACE FUNCTION public.po_set_workspace_feature(p_workspace_id uuid, p_feature_id text, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare affected text[]; ids text[]; item text; before_state jsonb := '{}'::jsonb; after_state jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_enabled is null or p_feature_id not in ('registration_links','installments','freezes','refunds','intake_forms',
    'nutrition_planner','workout_planner','check_ins','progress_tracking','leaderboard','client_tours') then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if p_enabled then
    with recursive needs(id) as (
      select case p_feature_id when 'installments' then 'registration_links' when 'check_ins' then 'intake_forms'
        when 'leaderboard' then 'progress_tracking' else null end
      union all select case needs.id when 'installments' then 'registration_links' when 'check_ins' then 'intake_forms'
        when 'leaderboard' then 'progress_tracking' else null end from needs where id is not null
    ) select array_agg(distinct id) filter(where id is not null) into affected from needs;
  else
    with recursive needs(id) as (
      select case p_feature_id when 'registration_links' then 'installments' when 'intake_forms' then 'check_ins'
        when 'progress_tracking' then 'leaderboard' else null end
      union all select case needs.id when 'registration_links' then 'installments' when 'intake_forms' then 'check_ins'
        when 'progress_tracking' then 'leaderboard' else null end from needs where id is not null
    ) select array_agg(distinct id) filter(where id is not null) into affected from needs;
  end if;
  ids := coalesce(affected,'{}') || array[p_feature_id];
  foreach item in array ids loop
    before_state := before_state || jsonb_build_object(item,app_private.workspace_feature_enabled(p_workspace_id,item));
  end loop;
  insert into public.workspace_features(workspace_id,feature_id,enabled,updated_by)
    select p_workspace_id,x,p_enabled,auth.uid() from unnest(ids) x
    on conflict(workspace_id,feature_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
  foreach item in array ids loop
    after_state := after_state || jsonb_build_object(item,p_enabled);
  end loop;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace_features.changed','workspace_features',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',before_state,'after',after_state));
  return jsonb_build_object('status','ok','features',after_state);
end $function$;

CREATE OR REPLACE FUNCTION public.po_grant_membership(p_user_id uuid, p_workspace_id uuid, p_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.staff_role; m public.workspace_memberships%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null or p_workspace_id is null or p_idempotency_key is null then return jsonb_build_object('status','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.staff.membership.grant:'||p_idempotency_key::text,0));
  if exists(select 1 from public.audit_events where action='staff.membership_granted'
    and details->>'idempotency_key'=p_idempotency_key::text
    and (target_id is distinct from p_user_id or workspace_id is distinct from p_workspace_id)) then
    return jsonb_build_object('status','invalid');
  end if;
  if exists(select 1 from public.audit_events where action='staff.membership_granted'
    and target_id=p_user_id and workspace_id=p_workspace_id
    and details->>'idempotency_key'=p_idempotency_key::text) then
    return jsonb_build_object('status','ok');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.staff_deletion_target:'||p_user_id::text,0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','workspace_missing'); end if;
  select role into r from public.staff_profiles where user_id=p_user_id for no key update;
  if r is null or r='platform_owner' then return jsonb_build_object('status','not_found'); end if;
  if exists(select 1 from app_private.account_deletion_intents where target_user_id=p_user_id) then
    return jsonb_build_object('status','not_found');
  end if;
  select * into m from public.workspace_memberships where user_id=p_user_id and workspace_id=p_workspace_id and revoked_at is null;
  if found then return jsonb_build_object('status','ok'); end if;
  insert into public.workspace_memberships(workspace_id,user_id,granted_by) values(p_workspace_id,p_user_id,auth.uid());
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'staff.membership_granted','workspace_memberships',p_user_id,p_workspace_id,jsonb_build_object('idempotency_key',p_idempotency_key));
  return jsonb_build_object('status','ok');
exception when raise_exception then
  if sqlerrm='capacity_reached' then return jsonb_build_object('status','limit_reached'); end if;
  if sqlerrm='workspace_suspended' then return jsonb_build_object('status','workspace_missing'); end if;
  raise;
end $function$;

CREATE OR REPLACE FUNCTION public.po_revoke_membership(p_user_id uuid, p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.staff_role; active_count integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null or p_workspace_id is null then return jsonb_build_object('status','invalid'); end if;
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','workspace_missing'); end if;
  select role into r from public.staff_profiles where user_id=p_user_id for no key update;
  if r is null or r='platform_owner' then return jsonb_build_object('status','not_found'); end if;
  if not exists(select 1 from public.workspace_memberships where user_id=p_user_id and workspace_id=p_workspace_id and revoked_at is null) then
    return jsonb_build_object('status','ok');
  end if;
  if r='workspace_owner' then
    select count(*) into active_count from public.workspace_memberships m join public.staff_profiles s using(user_id)
      where m.workspace_id=p_workspace_id and m.revoked_at is null and s.role='workspace_owner';
    if active_count<=1 then return jsonb_build_object('status','last_owner'); end if;
  end if;
  update public.workspace_memberships set revoked_at=now(),revoked_by=auth.uid()
    where user_id=p_user_id and workspace_id=p_workspace_id and revoked_at is null;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'staff.membership_revoked','workspace_memberships',p_user_id,p_workspace_id,jsonb_build_object('role',r));
  return jsonb_build_object('status','ok');
end $function$;

CREATE OR REPLACE FUNCTION public.po_provision_staff(p_user_id uuid, p_name text, p_email text, p_role staff_role, p_workspace_ids uuid[], p_salary jsonb, p_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare req app_private.po_staff_provision_requests%rowtype; payload jsonb; req_hash bytea; ws uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null or p_idempotency_key is null or p_role is null or p_role not in ('workspace_owner','trainer','sales')
    or coalesce(cardinality(p_workspace_ids),0)<1 then return jsonb_build_object('status','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.staff.provision:'||p_idempotency_key::text,0));
  select * into req from app_private.po_staff_provision_requests where idempotency_key=p_idempotency_key for update;
  if not found then return jsonb_build_object('status','invalid'); end if;
  payload:=jsonb_build_object('name',btrim(p_name),'email',lower(btrim(p_email)),'role',p_role,
    'workspace_ids',(select jsonb_agg(id order by id) from (select distinct unnest(p_workspace_ids) id) q),
    'salary',p_salary);
  req_hash:=extensions.digest(convert_to(payload::text,'UTF8'),'sha256');
  if req.request_hash is distinct from req_hash then return jsonb_build_object('status','invalid'); end if;
  if req.email is distinct from lower(btrim(p_email)) then return jsonb_build_object('status','invalid'); end if;
  if req.provisioned_at is not null then
    if req.user_id is distinct from p_user_id then return jsonb_build_object('status','invalid'); end if;
    return jsonb_build_object('status','ok','user_id',req.user_id);
  end if;
  if coalesce(cardinality(p_workspace_ids),0)<1 then
    return jsonb_build_object('status','invalid');
  end if;
  if (select count(*) from unnest(p_workspace_ids))<>(select count(distinct x) from unnest(p_workspace_ids) x) then
    return jsonb_build_object('status','invalid');
  end if;
  if not exists(select 1 from auth.users u where u.id=p_user_id and lower(u.email)=req.email
      and u.raw_user_meta_data->>'po_provision_key'=p_idempotency_key::text) then
    return jsonb_build_object('status','email_taken');
  end if;
  if exists(select 1 from public.staff_profiles where user_id=p_user_id) then
    return jsonb_build_object('status','email_taken');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.staff_deletion_target:'||p_user_id::text,0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  for ws in select distinct unnest(p_workspace_ids) order by 1 loop
    perform 1 from public.workspaces where id=ws for no key update;
    if not found then return jsonb_build_object('status','workspace_missing'); end if;
  end loop;
  insert into public.staff_profiles(user_id,role,display_name) values(p_user_id,p_role,btrim(p_name));
  for ws in select distinct unnest(p_workspace_ids) order by 1 loop
    insert into public.workspace_memberships(workspace_id,user_id,granted_by)
      values(ws,p_user_id,auth.uid());
    insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
      values(auth.uid(),'staff.membership_granted','workspace_memberships',p_user_id,ws,
        jsonb_build_object('provisioned',true,'idempotency_key',p_idempotency_key));
  end loop;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
    values(auth.uid(),'staff.provisioned','staff_profiles',p_user_id,
      jsonb_build_object('role',p_role,'workspace_ids',to_jsonb(p_workspace_ids),'idempotency_key',p_idempotency_key));
  update app_private.po_staff_provision_requests set user_id=p_user_id,provisioned_at=now()
    where idempotency_key=p_idempotency_key;
  return jsonb_build_object('status','ok','user_id',p_user_id);
exception when raise_exception then
  if sqlerrm='capacity_reached' then return jsonb_build_object('status','limit_reached'); end if;
  if sqlerrm='workspace_suspended' then return jsonb_build_object('status','workspace_missing'); end if;
  raise;
end $function$;

CREATE OR REPLACE FUNCTION public.po_end_staff_access(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.staff_role; ws uuid; changed integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null then return jsonb_build_object('status','invalid'); end if;
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  select role into r from public.staff_profiles where user_id=p_user_id;
  if r is null or r='platform_owner' then return jsonb_build_object('status','not_found'); end if;
  for ws in select workspace_id from public.workspace_memberships where user_id=p_user_id and revoked_at is null order by workspace_id loop
    perform 1 from public.workspaces where id=ws for no key update;
  end loop;
  select role into r from public.staff_profiles where user_id=p_user_id for no key update;
  if r is null or r='platform_owner' then return jsonb_build_object('status','not_found'); end if;
  if r='workspace_owner' and exists(
    select 1 from public.workspace_memberships target
    where target.user_id=p_user_id and target.revoked_at is null
      and not exists(select 1 from public.workspace_memberships other join public.staff_profiles s using(user_id)
        where other.workspace_id=target.workspace_id and other.revoked_at is null and other.user_id<>p_user_id and s.role='workspace_owner')
  ) then
    return jsonb_build_object('status','last_owner');
  end if;
  update public.workspace_memberships set revoked_at=now(),revoked_by=auth.uid()
    where user_id=p_user_id and revoked_at is null;
  get diagnostics changed = row_count;
  if changed>0 then
    insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
      values(auth.uid(),'staff.deactivated','staff_profiles',p_user_id,jsonb_build_object('role',r));
  end if;
  return jsonb_build_object('status','ok');
end $function$;

CREATE OR REPLACE FUNCTION public.po_delete_staff(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.staff_role; ws uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null then return jsonb_build_object('status','invalid'); end if;
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.staff_deletion_target:'||p_user_id::text,0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  if not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select role into r from public.staff_profiles where user_id=p_user_id;
  if r is null then return jsonb_build_object('status','not_found'); end if;
  if r='workspace_owner' then
    for ws in select workspace_id from public.workspace_memberships where user_id=p_user_id and revoked_at is null order by workspace_id loop
      perform 1 from public.workspaces where id=ws for no key update;
    end loop;
  end if;
  select role into r from public.staff_profiles where user_id=p_user_id for no key update;
  if r is null then return jsonb_build_object('status','not_found'); end if;
  if r='workspace_owner' then
    if exists(
      select 1 from public.workspace_memberships target
      where target.user_id=p_user_id and target.revoked_at is null
        and not exists(select 1 from public.workspace_memberships other join public.staff_profiles s using(user_id)
          where other.workspace_id=target.workspace_id and other.revoked_at is null and other.user_id<>p_user_id and s.role='workspace_owner')
    ) then return jsonb_build_object('status','last_owner'); end if;
  end if;
  perform public.request_account_deletion(p_user_id,null,null);
  return jsonb_build_object('status','ok');
end $function$;

CREATE OR REPLACE FUNCTION app_private.enforce_workspace_seat_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  insert into public.workspace_limits(workspace_id) values(ws) on conflict do nothing;
  -- Approving someone whose subscription has not started takes no seat, so it only waits for a change of the
  -- workspace itself, not for other people starting. A start holds its client, so this status cannot be stale.
  if kind='clients' and tg_op='UPDATE' and coalesce(app_private.f22_subscription_core(new.workspace_id,new.id)->>'status','')
    not in ('active','expired','frozen','future') then
    perform 1 from public.workspace_limits where workspace_id=ws for share;
    if exists(select 1 from public.workspaces where id=ws and suspended_at is not null) then
      raise exception 'workspace_suspended' using errcode='P0001';
    end if;
    return new;
  end if;
  perform 1 from public.workspace_limits where workspace_id=ws for update;
  -- Read after the wait above, so a suspension that finished meanwhile is seen.
  if exists(select 1 from public.workspaces where id=ws and suspended_at is not null) then
    raise exception 'workspace_suspended' using errcode='P0001';
  end if;
  if kind='clients' then
    select max_clients into lim from public.workspace_limits where workspace_id=ws;
    select app_private.po_client_seat_count(ws) into used;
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
end $function$;

CREATE OR REPLACE FUNCTION app_private.guard_staff_role_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member_row record; capacity_limit integer; current_count integer; added integer;
begin
  if new.role is not distinct from old.role or new.role not in ('trainer','sales') then return new; end if;
  -- Team locks before any limits row; the assignment trigger that runs after this one asks for them again.
  for member_row in
    select m.workspace_id from public.workspace_memberships m where m.user_id=new.user_id and m.revoked_at is null
    union select a.workspace_id from public.client_trainer_assignments a where a.trainer_user_id=new.user_id and a.ended_at is null
    order by 1 loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('f11.responsible_trainer.workspace:'||member_row.workspace_id::text,0)
    );
  end loop;
  for member_row in select workspace_id from public.workspace_memberships
    where user_id=new.user_id and revoked_at is null order by workspace_id loop
    insert into public.workspace_limits(workspace_id) values(member_row.workspace_id) on conflict do nothing;
    perform 1 from public.workspace_limits where workspace_id=member_row.workspace_id for update;
    if new.role='trainer' then
      select max_trainers into capacity_limit from public.workspace_limits where workspace_id=member_row.workspace_id;
      select count(*)::integer into current_count from public.workspace_memberships m join public.staff_profiles p using(user_id)
        where m.workspace_id=member_row.workspace_id and m.revoked_at is null and p.role='trainer' and p.user_id<>new.user_id;
    else
      select max_sales into capacity_limit from public.workspace_limits where workspace_id=member_row.workspace_id;
      select count(*)::integer into current_count from public.workspace_memberships m join public.staff_profiles p using(user_id)
        where m.workspace_id=member_row.workspace_id and m.revoked_at is null and p.role='sales' and p.user_id<>new.user_id;
    end if;
    select count(*)::integer into added from public.workspace_memberships
      where workspace_id=member_row.workspace_id and user_id=new.user_id and revoked_at is null;
    if capacity_limit is not null and current_count+added>capacity_limit then
      raise exception 'capacity_reached' using errcode='P0001';
    end if;
  end loop;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.manual_client_create(request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); role public.staff_role; ws uuid; version_id uuid; client_id uuid:=gen_random_uuid(); user_id uuid:=gen_random_uuid();
  fields jsonb; schedule jsonb; canonical record; version public.package_versions%rowtype; offer public.package_offers%rowtype;
  email_key text; phone_key text; normalized_username text; username_compact text; birth_date date; password_hash text;
  item jsonb; index_value integer:=0; prior_offset integer:=-1; total numeric:=0; cost integer; sampled timestamptz:=clock_timestamp();
  violated_constraint text; duplicate_field text;
begin
  if actor is null or not app_private.signup_auth_schema_compatible() then return '{"status":"unavailable"}'::jsonb; end if;
  role:=app_private.current_staff_role();
  if role not in ('platform_owner','workspace_owner') then return '{"status":"not_permitted"}'::jsonb; end if;
  if jsonb_typeof(request) is distinct from 'object' or (select count(*) from jsonb_object_keys(request))<>4
    or not request ?& array['workspace_id','package_version_id','fields','installments']
    or jsonb_typeof(request->'workspace_id') is distinct from 'string'
    or jsonb_typeof(request->'package_version_id') is distinct from 'string' then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  begin
    ws:=(request->>'workspace_id')::uuid; version_id:=(request->>'package_version_id')::uuid;
  exception when invalid_text_representation then
    return '{"status":"invalid_input"}'::jsonb;
  end;
  -- Workspace before membership, the order used when someone is removed from the team.
  perform 1 from public.workspaces w where w.id=ws for share;
  if not app_private.f12_actor_allowed(ws,'approve_registration',false)
    or not app_private.has_workspace_access(ws,'approve_registration') then return '{"status":"not_permitted"}'::jsonb; end if;
  fields:=request->'fields'; schedule:=nullif(request->'installments','null'::jsonb);
  if jsonb_typeof(fields) is distinct from 'object' or (select count(*) from jsonb_object_keys(fields)) not in (7,8)
    or not fields ?& array['name','date_of_birth','username','telegram_username','email','phone','password']
    or exists(select 1 from jsonb_object_keys(fields) k where k not in ('name','date_of_birth','username','telegram_username','email','phone','password','locale'))
    or exists(select 1 from jsonb_object_keys(fields) k where jsonb_typeof(fields->k) is distinct from 'string')
    or (fields ? 'locale' and fields->>'locale' not in ('en','ar'))
    or not app_private.signup_password_acceptable(fields->>'password')
    or cardinality(array_remove(regexp_split_to_array(fields->>'name','\s+'),''))<3
    or fields->>'date_of_birth' !~ '^\d{4}-\d{2}-\d{2}$'
    or length(btrim(fields->>'username'))=0
    or (fields->>'telegram_username'<>'' and fields->>'telegram_username' !~ '^@?[A-Za-z][A-Za-z0-9_]{4,31}$') then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  begin birth_date:=(fields->>'date_of_birth')::date; exception when others then return '{"status":"invalid_input"}'::jsonb; end;
  if birth_date >= (clock_timestamp() at time zone 'Africa/Cairo')::date then return '{"status":"invalid_input"}'::jsonb; end if;
  select * into canonical from app_private.signup_identity_normalization(fields->>'email',fields->>'phone');
  email_key:=canonical.email_key; phone_key:=canonical.phone_key;
  if email_key is null or phone_key is null then return '{"status":"invalid_input"}'::jsonb; end if;
  normalized_username:=lower(normalize(fields->>'username',NFKC));
  username_compact:=regexp_replace(normalized_username,'[\s_.-]+','','g');
  if normalized_username !~ '^[a-z0-9_.]{3,20}$' or username_compact=''
    or exists(select 1 from jsonb_array_elements_text(app_private.signup_reserved_usernames()) r(value)
      where regexp_replace(lower(normalize(r.value,NFKC)),'[\s_.-]+','','g')=username_compact)
    or exists(select 1 from public.workspaces w where w.id=ws and (normalized_username in (lower(normalize(w.slug,NFKC)),lower(normalize(w.name,NFKC)))
      or username_compact in (regexp_replace(lower(normalize(w.slug,NFKC)),'[\s_.-]+','','g'),regexp_replace(lower(normalize(w.name,NFKC)),'[\s_.-]+','','g')))) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  perform 1 from public.workspaces w where w.id=ws for share;
  if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  if role='workspace_owner' then
    perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=actor and m.revoked_at is null for share;
    if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  end if;
  select * into version from public.package_versions p where p.workspace_id=ws and p.id=version_id;
  if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  select * into offer from public.package_offers o where o.workspace_id=ws and o.id=version.offer_id for update;
  role:=app_private.current_staff_role();
  if role not in ('platform_owner','workspace_owner') then return '{"status":"not_permitted"}'::jsonb; end if;
  if not app_private.f12_actor_allowed(ws,'approve_registration',false)
    or not app_private.has_workspace_access(ws,'approve_registration') then return '{"status":"not_permitted"}'::jsonb; end if;
  if role='workspace_owner' then
    perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=actor and m.revoked_at is null for share;
    if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  end if;
  if offer.id is null or not offer.available or offer.current_version_id is distinct from version_id then return '{"status":"invalid_input"}'::jsonb; end if;
  if schedule is not null then
    if jsonb_typeof(schedule) is distinct from 'array' or jsonb_array_length(schedule)=0 then return '{"status":"invalid_input"}'::jsonb; end if;
    for item in select value from jsonb_array_elements(schedule) loop
      index_value:=index_value+1;
      if jsonb_typeof(item) is distinct from 'object' or (select count(*) from jsonb_object_keys(item))<>3
        or not item ?& array['seq','amount_minor','due_offset_days']
        or jsonb_typeof(item->'seq') is distinct from 'number' or (item->>'seq')::numeric<>index_value
        or jsonb_typeof(item->'amount_minor') is distinct from 'string' or item->>'amount_minor' !~ '^[0-9]+$'
        or length(ltrim(item->>'amount_minor','0'))>19 or (item->>'amount_minor')::numeric not between 1 and 9223372036854775807
        or jsonb_typeof(item->'due_offset_days') is distinct from 'number' or item->>'due_offset_days' !~ '^[0-9]+$'
        or (item->>'due_offset_days')::numeric not between 0 and 2147483647 then return '{"status":"invalid_input"}'::jsonb; end if;
      if (item->>'due_offset_days')::integer<=prior_offset then return '{"status":"invalid_input"}'::jsonb; end if;
      prior_offset:=(item->>'due_offset_days')::integer; total:=total+(item->>'amount_minor')::numeric;
    end loop;
    if total<>version.price_minor then return '{"status":"invalid_input"}'::jsonb; end if;
  end if;
  perform app_private.signup_lock_identity_keys(user_id,array['email:'||email_key,'phone:'||phone_key]);
  cost:=app_private.signup_bcrypt_cost();
  if cost is distinct from 10 then return '{"status":"unavailable"}'::jsonb; end if;
  password_hash:=extensions.crypt(fields->>'password',extensions.gen_salt('bf',cost));
  insert into app_private.manual_client_terms(workspace_id,client_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by)
    values(ws,client_id,version_id,version.price_minor,version.currency,version.commission_rate_bp,version.duration_days,version.duration_months,actor);
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,invited_at,
    confirmation_token,confirmation_sent_at,recovery_token,recovery_sent_at,email_change_token_new,email_change,email_change_sent_at,
    last_sign_in_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,phone,phone_confirmed_at,phone_change,phone_change_token,
    phone_change_sent_at,email_change_token_current,email_change_confirm_status,banned_until,reauthentication_token,
    reauthentication_sent_at,is_sso_user,deleted_at,is_anonymous)
  values('00000000-0000-0000-0000-000000000000',user_id,'authenticated','authenticated',email_key,password_hash,sampled,null,
    '',null,'',null,'','',null,null,'{"provider":"email","providers":["email"]}'::jsonb,case when fields->>'locale' in ('en','ar') then jsonb_build_object('email_verified',true,'locale',fields->>'locale') else '{"email_verified":true}'::jsonb end,
    sampled,sampled,null,null,'','',null,'',0,null,'',null,false,null,false);
  insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    values(gen_random_uuid(),user_id::text,user_id,jsonb_build_object('sub',user_id::text,'email',email_key,'email_verified',false,'phone_verified',false),'email',sampled,sampled,sampled);
  insert into public.clients(id,workspace_id,auth_user_id,registration_link_id,package_version_id,email_normalized,phone_e164,name,date_of_birth,username_normalized,telegram_username)
    values(client_id,ws,user_id,null,version_id,email_key,phone_key,fields->>'name',birth_date,normalized_username,nullif(fields->>'telegram_username',''));
  if schedule is not null then
    insert into app_private.manual_client_installments(workspace_id,client_id,seq,amount_minor,due_offset_days)
      select ws,client_id,(value->>'seq')::integer,(value->>'amount_minor')::bigint,(value->>'due_offset_days')::integer from jsonb_array_elements(schedule);
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'client.manual_created','clients',client_id,ws,jsonb_build_object('source','manual','timestamp',sampled,'workspace_id',ws));
  set constraints all immediate;
  return jsonb_build_object('status','ok','client_id',client_id);
exception when unique_violation then
  get stacked diagnostics violated_constraint = constraint_name;
  duplicate_field:=case violated_constraint
    when 'users_email_partial_key' then 'email'
    when 'clients_email_normalized_key' then 'email'
    when 'account_identifier_claims_email_key_key' then 'email'
    when 'users_phone_key' then 'phone'
    when 'clients_phone_e164_key' then 'phone'
    when 'account_identifier_claims_phone_key_key' then 'phone'
    when 'clients_workspace_id_username_normalized_key' then 'username'
    else null
  end;
  if duplicate_field is null then return '{"status":"duplicate"}'::jsonb; end if;
  return jsonb_build_object('status','duplicate','field',duplicate_field);
when others then
  return '{"status":"unavailable"}'::jsonb;
end $function$;

-- The deletion guard was named to run first but sorted after the seat check. Now person and team locks precede the limits.
create or replace function public.po_change_workspace_limit(p_workspace_id uuid, p_kind text, p_expected integer, p_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare lim public.workspace_limits%rowtype; had integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_kind is null or p_kind not in ('clients','trainers','sales')
    or p_expected is null or p_limit is null or p_limit not between 1 and 99999 then
    return jsonb_build_object('status','invalid_input');
  end if;
  -- The workspace first, then its limits: the order po_set_workspace_limits takes them in.
  perform 1 from public.workspaces where id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id for update;
  had := case p_kind when 'clients' then lim.max_clients when 'trainers' then lim.max_trainers else lim.max_sales end;
  if had=p_limit then return jsonb_build_object('status','ok'); end if;
  if had is distinct from p_expected then return jsonb_build_object('status','stale_state'); end if;
  return public.po_set_workspace_limits(p_workspace_id,
    case when p_kind='clients' then p_limit else lim.max_clients end,
    case when p_kind='trainers' then p_limit else lim.max_trainers end,
    case when p_kind='sales' then p_limit else lim.max_sales end);
end $$;

alter trigger workspace_membership_capacity_guard on public.workspace_memberships rename to workspace_memberships_10_capacity_guard;

notify pgrst, 'reload schema';
