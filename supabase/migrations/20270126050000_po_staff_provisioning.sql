create table if not exists app_private.po_staff_provision_requests (
  idempotency_key uuid primary key,
  request_hash bytea not null,
  email text not null,
  user_id uuid,
  created_at timestamptz not null default now(),
  setup_email_sent_at timestamptz,
  provisioned_at timestamptz
);
alter table app_private.po_staff_provision_requests
  add column if not exists setup_email_sent_at timestamptz;
alter table app_private.po_staff_provision_requests owner to postgres;
alter table app_private.po_staff_provision_requests enable row level security;
alter table app_private.po_staff_provision_requests force row level security;
revoke all on app_private.po_staff_provision_requests from public, anon, authenticated, service_role;

create or replace function public.po_claim_staff_provision(
  p_idempotency_key uuid, p_name text, p_email text, p_role public.staff_role,
  p_workspace_ids uuid[], p_salary jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare payload jsonb; req_hash bytea; prior app_private.po_staff_provision_requests%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_idempotency_key is null or p_name is null or char_length(btrim(p_name)) not between 2 and 80
    or not app_private.staff_display_name_is_valid(app_private.normalize_staff_display_name(p_name))
    or p_email is null or char_length(p_email)>254 or p_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_role is null or p_role not in ('workspace_owner','trainer','sales') or coalesce(cardinality(p_workspace_ids),0)<1
    or exists(select 1 from unnest(p_workspace_ids) x where x is null)
    or (p_role='workspace_owner' and p_salary is not null)
    or (p_role in ('trainer','sales') and (p_salary is null
      or p_salary->>'amountMinor' is null or p_salary->>'amountMinor' !~ '^[1-9][0-9]{0,15}$'
      or p_salary->>'currency' is null or p_salary->>'currency' !~ '^[A-Z]{3}$'
      or p_salary->>'market' is null or p_salary->>'market' not in ('Egypt','International')
      or p_salary->>'effectiveMonth' is null or p_salary->>'effectiveMonth' !~ '^\d{4}-\d{2}-01$'
      or substring(p_salary->>'effectiveMonth',1,4) !~ '^[0-9]{4}$'
      or substring(p_salary->>'effectiveMonth',1,4)='0000'
      or substring(p_salary->>'effectiveMonth',6,2) !~ '^(0[1-9]|1[0-2])$'
      or not ((p_salary->>'market'='Egypt' and p_salary->>'currency'='EGP')
        or (p_salary->>'market'='International' and p_salary->>'currency' in ('EGP','USD','SAR'))))) then
    return jsonb_build_object('status','invalid');
  end if;
  if exists(select 1 from unnest(p_workspace_ids) x group by x having count(*)>1) then
    return jsonb_build_object('status','invalid');
  end if;
  if exists(select 1 from unnest(p_workspace_ids) x left join public.workspaces w on w.id=x where w.id is null) then
    return jsonb_build_object('status','workspace_missing');
  end if;
  payload:=jsonb_build_object('name',btrim(p_name),'email',lower(btrim(p_email)),'role',p_role,
    'workspace_ids',(select jsonb_agg(id order by id) from (select distinct unnest(p_workspace_ids) id) q),'salary',p_salary);
  req_hash:=extensions.digest(convert_to(payload::text,'UTF8'),'sha256');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.staff.provision:'||p_idempotency_key::text,0));
  select * into prior from app_private.po_staff_provision_requests where idempotency_key=p_idempotency_key for update;
  if found then
    if prior.request_hash is distinct from req_hash then return jsonb_build_object('status','invalid'); end if;
    return jsonb_build_object('status',case when prior.provisioned_at is null then 'claimed' else 'provisioned' end,
      'user_id',prior.user_id,'setup_email_sent',prior.setup_email_sent_at is not null);
  end if;
  insert into app_private.po_staff_provision_requests(idempotency_key,request_hash,email)
    values(p_idempotency_key,req_hash,lower(btrim(p_email)));
  return jsonb_build_object('status','claimed');
end $$;
alter function public.po_claim_staff_provision(uuid,text,text,public.staff_role,uuid[],jsonb) owner to postgres;
revoke all on function public.po_claim_staff_provision(uuid,text,text,public.staff_role,uuid[],jsonb) from public,anon,service_role;
grant execute on function public.po_claim_staff_provision(uuid,text,text,public.staff_role,uuid[],jsonb) to authenticated;

create or replace function public.po_find_staff_provision_orphan(p_email text,p_idempotency_key uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare found_id uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select u.id into found_id from auth.users u
  join app_private.po_staff_provision_requests r on r.idempotency_key=p_idempotency_key
  where lower(u.email)=lower(btrim(p_email)) and r.email=lower(btrim(p_email))
    and u.raw_user_meta_data->>'po_provision_key'=p_idempotency_key::text;
  return found_id;
end $$;
alter function public.po_find_staff_provision_orphan(text,uuid) owner to postgres;
revoke all on function public.po_find_staff_provision_orphan(text,uuid) from public,anon,service_role;
grant execute on function public.po_find_staff_provision_orphan(text,uuid) to authenticated;

create or replace function public.po_provision_staff(
  p_user_id uuid, p_name text, p_email text, p_role public.staff_role,
  p_workspace_ids uuid[], p_salary jsonb, p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  for ws in select distinct unnest(p_workspace_ids) order by 1 loop
    perform 1 from public.workspaces where id=ws for update;
    if not found then return jsonb_build_object('status','workspace_missing'); end if;
  end loop;
  insert into public.staff_profiles(user_id,role,display_name) values(p_user_id,p_role,btrim(p_name));
  foreach ws in array p_workspace_ids loop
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
end $$;
alter function public.po_provision_staff(uuid,text,text,public.staff_role,uuid[],jsonb,uuid) owner to postgres;
revoke all on function public.po_provision_staff(uuid,text,text,public.staff_role,uuid[],jsonb,uuid) from public,anon,service_role;
grant execute on function public.po_provision_staff(uuid,text,text,public.staff_role,uuid[],jsonb,uuid) to authenticated;

create or replace function public.po_grant_membership(p_user_id uuid,p_workspace_id uuid,p_idempotency_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','workspace_missing'); end if;
  select role into r from public.staff_profiles where user_id=p_user_id for update;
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
end $$;
alter function public.po_grant_membership(uuid,uuid,uuid) owner to postgres;
revoke all on function public.po_grant_membership(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function public.po_grant_membership(uuid,uuid,uuid) to authenticated;

create or replace function public.po_revoke_membership(p_user_id uuid,p_workspace_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.staff_role; active_count integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null or p_workspace_id is null then return jsonb_build_object('status','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','workspace_missing'); end if;
  select role into r from public.staff_profiles where user_id=p_user_id for update;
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
end $$;
alter function public.po_revoke_membership(uuid,uuid) owner to postgres;
revoke all on function public.po_revoke_membership(uuid,uuid) from public,anon,service_role;
grant execute on function public.po_revoke_membership(uuid,uuid) to authenticated;

create or replace function public.po_deactivate_staff(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.staff_role; ws uuid; changed integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null then return jsonb_build_object('status','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  select role into r from public.staff_profiles where user_id=p_user_id;
  if r is null or r='platform_owner' then return jsonb_build_object('status','not_found'); end if;
  for ws in select workspace_id from public.workspace_memberships where user_id=p_user_id and revoked_at is null order by workspace_id loop
    perform 1 from public.workspaces where id=ws for update;
  end loop;
  select role into r from public.staff_profiles where user_id=p_user_id for update;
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
end $$;
alter function public.po_deactivate_staff(uuid) owner to postgres;
revoke all on function public.po_deactivate_staff(uuid) from public,anon,service_role;
grant execute on function public.po_deactivate_staff(uuid) to authenticated;

create or replace function public.po_people_search(p_q text,p_role public.staff_role,p_workspace_id uuid,p_page integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; total_count bigint; q text:=left(btrim(coalesce(p_q,'')),120); off integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_role is not null and p_role not in ('workspace_owner','trainer','sales') then return jsonb_build_object('status','invalid'); end if;
  if p_page is null or p_page<1 then return jsonb_build_object('status','invalid'); end if;
  off:=(least(p_page,10000)-1)*25;
  with matched as (
    select s.user_id,s.display_name,s.role,s.created_at,u.email,u.email_confirmed_at,u.last_sign_in_at
    from public.staff_profiles s join auth.users u on u.id=s.user_id
    where s.role in ('workspace_owner','trainer','sales') and (p_role is null or s.role=p_role)
      and (p_workspace_id is null or exists(select 1 from public.workspace_memberships m where m.user_id=s.user_id and m.workspace_id=p_workspace_id and m.revoked_at is null))
      and (q='' or s.display_name ilike '%'||replace(replace(q,'%','\%'),'_','\_')||'%' or u.email ilike '%'||replace(replace(q,'%','\%'),'_','\_')||'%')
  ), page_rows as (
    select m.* from matched m order by m.display_name,m.user_id offset off limit 25
  )
  select (select count(*) from matched),coalesce((select jsonb_agg(jsonb_build_object(
    'user_id',user_id,'name',display_name,'email',email,'role',role,'created_at',created_at,
    'email_confirmed_at',email_confirmed_at,'last_sign_in_at',last_sign_in_at
  ) order by display_name,user_id) from page_rows),'[]'::jsonb) into total_count,result;
  return jsonb_build_object('status','ok','total',total_count,'rows',result,'page',least(p_page,10000),'page_size',25);
end $$;
alter function public.po_people_search(text,public.staff_role,uuid,integer) owner to postgres;
revoke all on function public.po_people_search(text,public.staff_role,uuid,integer) from public,anon,service_role;
grant execute on function public.po_people_search(text,public.staff_role,uuid,integer) to authenticated;

create or replace function public.po_audit_staff_salary(p_user_id uuid,p_idempotency_key uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare revision public.p7_salary_revisions%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select * into revision from public.p7_salary_revisions where employee_id=p_user_id and idempotency_key=p_idempotency_key;
  if not found then return false; end if;
  if not exists(select 1 from public.audit_events where action='staff.salary_set'
    and target_id=p_user_id and details->>'idempotency_key'=p_idempotency_key::text) then
    insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
      values(auth.uid(),'staff.salary_set','staff_profiles',p_user_id,
        jsonb_build_object('revision_id',revision.id,'amount_minor',revision.amount_minor::text,
          'currency',revision.currency,'market',revision.market,'effective_month',revision.effective_month,
          'idempotency_key',p_idempotency_key));
  end if;
  return true;
end $$;
alter function public.po_audit_staff_salary(uuid,uuid) owner to postgres;
revoke all on function public.po_audit_staff_salary(uuid,uuid) from public,anon,service_role;
grant execute on function public.po_audit_staff_salary(uuid,uuid) to authenticated;

create or replace function public.po_staff_recovery_record(p_target_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ws uuid; limits record;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_target_user_id is null or p_target_user_id=auth.uid()
    or exists(select 1 from app_private.account_deletion_intents where target_user_id=p_target_user_id) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if not exists(select 1 from public.staff_profiles where user_id=p_target_user_id
    and role in ('workspace_owner','trainer','sales')) then
    return jsonb_build_object('status','not_found');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_target_user_id::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,0));
  if not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select m.workspace_id into ws from public.workspace_memberships m
    where m.user_id=p_target_user_id and m.revoked_at is null order by m.workspace_id limit 1;
  if ws is null then return jsonb_build_object('status','not_found'); end if;
  select * into limits from app_private.recovery_link_limits();
  if (select count(*) from public.recovery_link_issuances
      where issued_by=auth.uid() and issued_at>=now()-limits.per_actor_win)>=limits.per_actor
    or (select count(*) from public.recovery_link_issuances
      where target_user_id=p_target_user_id and issued_at>=now()-limits.per_target_win)>=limits.per_target then
    raise exception 'rate_limited' using errcode='P0001';
  end if;
  insert into public.recovery_link_issuances(workspace_id,target_user_id,issued_by)
    values(ws,p_target_user_id,auth.uid());
  return jsonb_build_object('status','ok','workspace_id',ws);
end $$;
alter function public.po_staff_recovery_record(uuid) owner to postgres;
revoke all on function public.po_staff_recovery_record(uuid) from public,anon,service_role;
grant execute on function public.po_staff_recovery_record(uuid) to authenticated;

create or replace function public.po_mark_staff_setup_email_sent(p_idempotency_key uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  update app_private.po_staff_provision_requests set setup_email_sent_at=coalesce(setup_email_sent_at,now())
    where idempotency_key=p_idempotency_key and user_id=p_user_id and provisioned_at is not null;
  return found;
end $$;
alter function public.po_mark_staff_setup_email_sent(uuid,uuid) owner to postgres;
revoke all on function public.po_mark_staff_setup_email_sent(uuid,uuid) from public,anon,service_role;
grant execute on function public.po_mark_staff_setup_email_sent(uuid,uuid) to authenticated;

create or replace function public.po_person_account(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select jsonb_build_object('email',u.email,'email_confirmed_at',u.email_confirmed_at,
    'last_sign_in_at',u.last_sign_in_at,'salary',case when r.amount_minor is null then null else jsonb_build_object(
      'amount_minor',r.amount_minor::text,'currency',r.currency,'market',r.market,'effective_month',r.effective_month) end)
    into result
  from public.staff_profiles s join auth.users u on u.id=s.user_id
  left join lateral (select x.amount_minor,x.currency,x.market,x.effective_month from public.p7_salary_revisions x
    where x.employee_id=s.user_id and x.effective_month <= (now() at time zone 'Africa/Cairo')::date
    order by x.effective_month desc,x.revision desc limit 1) r on true
  where s.user_id=p_user_id and s.role in ('workspace_owner','trainer','sales');
  return result;
end $$;
alter function public.po_person_account(uuid) owner to postgres;
revoke all on function public.po_person_account(uuid) from public,anon,service_role;
grant execute on function public.po_person_account(uuid) to authenticated;

create or replace function public.po_delete_staff(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
      perform 1 from public.workspaces where id=ws for update;
    end loop;
  end if;
  select role into r from public.staff_profiles where user_id=p_user_id for update;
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
end $$;
alter function public.po_delete_staff(uuid) owner to postgres;
revoke all on function public.po_delete_staff(uuid) from public,anon,service_role;
grant execute on function public.po_delete_staff(uuid) to authenticated;
