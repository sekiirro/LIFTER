-- PB4: workspace limits, restrict-only feature controls, and PO audit history.

create table if not exists public.workspace_limits (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  max_clients integer check (max_clients is null or max_clients > 0),
  max_trainers integer check (max_trainers is null or max_trainers > 0),
  max_sales integer check (max_sales is null or max_sales > 0),
  updated_by uuid references public.staff_profiles(user_id),
  updated_at timestamptz not null default now()
);
alter table public.workspace_limits enable row level security;
alter table public.workspace_limits force row level security;
revoke all on public.workspace_limits from public, anon, authenticated, service_role;
grant select on public.workspace_limits to authenticated;
drop policy if exists workspace_limits_po_read on public.workspace_limits;
create policy workspace_limits_po_read on public.workspace_limits for select to authenticated
  using (app_private.is_platform_owner());

insert into public.workspace_limits(workspace_id)
select id from public.workspaces on conflict (workspace_id) do nothing;

create table if not exists public.workspace_features (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  feature_id text not null check (feature_id in (
    'registration_links','installments','freezes','refunds','intake_forms',
    'nutrition_planner','workout_planner','check_ins','progress_tracking',
    'leaderboard','client_tours'
  )),
  enabled boolean not null,
  updated_by uuid not null references public.staff_profiles(user_id),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, feature_id)
);
alter table public.workspace_features enable row level security;
alter table public.workspace_features force row level security;
revoke all on public.workspace_features from public, anon, authenticated, service_role;
grant select on public.workspace_features to authenticated;
drop policy if exists workspace_features_po_read on public.workspace_features;
create policy workspace_features_po_read on public.workspace_features for select to authenticated
  using (app_private.is_platform_owner());

create or replace function app_private.workspace_feature_enabled(p_workspace_id uuid, p_feature_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select f.enabled from public.workspace_features f
    where f.workspace_id = p_workspace_id and f.feature_id = p_feature_id), true)
$$;
alter function app_private.workspace_feature_enabled(uuid,text) owner to postgres;
revoke all on function app_private.workspace_feature_enabled(uuid,text) from public, anon, authenticated, service_role;
grant execute on function app_private.workspace_feature_enabled(uuid,text) to authenticated;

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
    -- coaching_work is shared by these registry entries; requiring all keeps the broad capability
    -- fail-closed until its callers can pass a feature-specific intent.
    when 'coaching_work' then app_private.workspace_feature_enabled(p_workspace_id,'nutrition_planner')
      and app_private.workspace_feature_enabled(p_workspace_id,'workout_planner')
      and app_private.workspace_feature_enabled(p_workspace_id,'check_ins')
    else true end
$$;
alter function app_private.workspace_feature_allows_capability(uuid,text) owner to postgres;
revoke all on function app_private.workspace_feature_allows_capability(uuid,text) from public,anon,authenticated,service_role;
grant execute on function app_private.workspace_feature_allows_capability(uuid,text) to authenticated;

create or replace function public.po_set_workspace_limits(
  p_workspace_id uuid, p_max_clients integer, p_max_trainers integer, p_max_sales integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare old_row public.workspace_limits%rowtype; new_row public.workspace_limits%rowtype;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or (p_max_clients is not null and p_max_clients <= 0)
    or (p_max_trainers is not null and p_max_trainers <= 0)
    or (p_max_sales is not null and p_max_sales <= 0) then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  insert into public.workspace_limits(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into old_row from public.workspace_limits where workspace_id=p_workspace_id for update;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(auth.uid(),'workspace_limits.changed','workspace_limits',p_workspace_id,p_workspace_id,
    jsonb_build_object('before',jsonb_build_object('max_clients',old_row.max_clients,'max_trainers',old_row.max_trainers,'max_sales',old_row.max_sales),
      'after',jsonb_build_object('max_clients',p_max_clients,'max_trainers',p_max_trainers,'max_sales',p_max_sales)));
  update public.workspace_limits set max_clients=p_max_clients,max_trainers=p_max_trainers,
    max_sales=p_max_sales,updated_by=auth.uid(),updated_at=now()
    where workspace_id=p_workspace_id returning * into new_row;
  return jsonb_build_object('status','ok','workspace_id',p_workspace_id,
    'max_clients',new_row.max_clients,'max_trainers',new_row.max_trainers,'max_sales',new_row.max_sales);
end $$;
alter function public.po_set_workspace_limits(uuid,integer,integer,integer) owner to postgres;
revoke all on function public.po_set_workspace_limits(uuid,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.po_set_workspace_limits(uuid,integer,integer,integer) to authenticated;

create or replace function public.po_workspace_capacity(p_workspace_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lim public.workspace_limits%rowtype; clients_used integer; trainers_used integer; sales_used integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then
    return jsonb_build_object('status','not_found');
  end if;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id;
  select count(*)::integer into clients_used from public.clients c
    where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null;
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

create or replace function public.po_workspace_features_read(p_workspace_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then
    return jsonb_build_object('status','not_found');
  end if;
  select jsonb_object_agg(ids.id, app_private.workspace_feature_enabled(p_workspace_id,ids.id))
    into result from (values ('registration_links'),('installments'),('freezes'),('refunds'),('intake_forms'),
      ('nutrition_planner'),('workout_planner'),('check_ins'),('progress_tracking'),('leaderboard'),('client_tours')) ids(id);
  return jsonb_build_object('status','ok','features',result);
end $$;
alter function public.po_workspace_features_read(uuid) owner to postgres;
revoke all on function public.po_workspace_features_read(uuid) from public,anon,authenticated,service_role;
grant execute on function public.po_workspace_features_read(uuid) to authenticated;

create or replace function public.po_set_workspace_feature(p_workspace_id uuid,p_feature_id text,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare affected text[]; ids text[]; item text; before_state jsonb := '{}'::jsonb; after_state jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_enabled is null or p_feature_id not in ('registration_links','installments','freezes','refunds','intake_forms',
    'nutrition_planner','workout_planner','check_ins','progress_tracking','leaderboard','client_tours') then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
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
end $$;
alter function public.po_set_workspace_feature(uuid,text,boolean) owner to postgres;
revoke all on function public.po_set_workspace_feature(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.po_set_workspace_feature(uuid,text,boolean) to authenticated;

-- Every direct membership/client write and every status transition takes the same workspace lock.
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
  insert into public.workspace_limits(workspace_id) values(ws) on conflict do nothing;
  perform 1 from public.workspace_limits where workspace_id=ws for update;
  if kind='clients' then
    select max_clients into lim from public.workspace_limits where workspace_id=ws;
    select count(*)::integer into used from public.clients c where c.workspace_id=ws
      and c.approval_state='approved' and c.deactivated_at is null
      and (tg_op='INSERT' or c.id<>new.id);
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
drop trigger if exists workspace_membership_capacity_guard on public.workspace_memberships;
create trigger workspace_membership_capacity_guard before insert on public.workspace_memberships
  for each row execute function app_private.enforce_workspace_seat_limit();
drop trigger if exists client_capacity_guard on public.clients;
create trigger client_capacity_guard before insert or update of approval_state,deactivated_at on public.clients
  for each row execute function app_private.enforce_workspace_seat_limit();

create or replace function app_private.guard_staff_role_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare member_row record; capacity_limit integer; current_count integer; added integer;
begin
  if new.role is not distinct from old.role or new.role not in ('trainer','sales') then return new; end if;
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
end $$;
alter function app_private.guard_staff_role_capacity() owner to postgres;
revoke all on function app_private.guard_staff_role_capacity() from public,anon,authenticated,service_role;
drop trigger if exists staff_role_capacity_guard on public.staff_profiles;
create trigger staff_role_capacity_guard before update of role on public.staff_profiles
  for each row execute function app_private.guard_staff_role_capacity();

-- Feature checks are additive to role capabilities. Existing feature state defaults to enabled.
create or replace function app_private.has_workspace_access(ws uuid, cap text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    app_private.is_platform_owner() or (
      app_private.current_staff_role() is not null
      and exists (select 1 from public.workspace_memberships m
        where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null)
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
  if not found or (po_only and actor_role<>'platform_owner') or not app_private.role_has_capability(actor_role,cap)
    or not app_private.workspace_feature_allows_capability(ws,cap) then return false; end if;
  if cap='record_payment' and actor_role not in ('platform_owner','workspace_owner','sales') then return false; end if;
  if actor_role='platform_owner' then return true; end if;
  perform 1 from public.workspace_memberships where workspace_id=ws and user_id=auth.uid() and revoked_at is null for share;
  return found;
end $$;
alter function app_private.f12_actor_allowed(uuid,text,boolean) owner to postgres;
revoke all on function app_private.f12_actor_allowed(uuid,text,boolean) from public,anon,authenticated,service_role;

create or replace function app_private.f13_actor_preflight(ws uuid,cap text,po_only boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists(select 1 from app_private.account_deletion_intents where target_user_id=auth.uid())
    and exists(select 1 from public.workspaces w join public.staff_profiles p on p.user_id=auth.uid()
      where w.id=ws and (not po_only or p.role='platform_owner')
        and app_private.role_has_capability(p.role,cap)
        and app_private.workspace_feature_allows_capability(ws,cap)
        and (p.role='platform_owner' or exists(select 1 from public.workspace_memberships m
          where m.workspace_id=ws and m.user_id=auth.uid() and m.revoked_at is null)))
$$;
alter function app_private.f13_actor_preflight(uuid,text,boolean) owner to postgres;
revoke all on function app_private.f13_actor_preflight(uuid,text,boolean) from public,anon,authenticated,service_role;

-- Progress tracking and leaderboard have dedicated feature ids rather than capability strings.
create or replace function app_private.f23_client_progress_visible(p_workspace_id uuid,p_client_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.workspace_feature_enabled(p_workspace_id,'progress_tracking')
    and app_private.client_has_access(p_workspace_id,p_client_id)
    and exists(select 1 from public.subscriptions s
      cross join lateral app_private.f13_project_entitlement(s.workspace_id,s.id,
        (statement_timestamp() at time zone 'Africa/Cairo')::date) as e(value)
      where s.workspace_id=p_workspace_id and s.client_id=p_client_id and e.value->>'status' in ('active','frozen'))
    and not coalesce((case when exists(select 1 from public.clients c where c.workspace_id=p_workspace_id and c.id=p_client_id)
      then (app_private.f13_client_overdue_state(p_workspace_id,p_client_id,
        (statement_timestamp() at time zone 'Africa/Cairo')::date)->>'overdue')::boolean end),false)
$$;
alter function app_private.f23_client_progress_visible(uuid,uuid) owner to postgres;
revoke all on function app_private.f23_client_progress_visible(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function app_private.guard_workspace_feature_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; feature text;
begin
  ws := new.workspace_id;
  feature := case tg_table_name when 'progress_measurements' then 'progress_tracking' else 'leaderboard' end;
  if tg_table_name='leaderboard_publications' and new.state='rejected' then return new; end if;
  if not app_private.workspace_feature_enabled(ws,feature) then
    raise exception 'feature_disabled' using errcode='P0001';
  end if;
  return new;
end $$;
alter function app_private.guard_workspace_feature_write() owner to postgres;
revoke all on function app_private.guard_workspace_feature_write() from public,anon,authenticated,service_role;
drop trigger if exists progress_measurement_feature_guard on public.progress_measurements;
create trigger progress_measurement_feature_guard before insert or update on public.progress_measurements
  for each row execute function app_private.guard_workspace_feature_write();
drop trigger if exists leaderboard_publication_feature_guard on public.leaderboard_publications;
create trigger leaderboard_publication_feature_guard before insert or update on public.leaderboard_publications
  for each row execute function app_private.guard_workspace_feature_write();

create or replace function app_private.f24_current_view(ws uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pub public.leaderboard_publications%rowtype; entries jsonb;
begin
  if not app_private.workspace_feature_enabled(ws,'leaderboard') then return '{"status":"not_available"}'::jsonb; end if;
  select p.* into pub from public.leaderboard_current_publications cur
    join public.leaderboard_publications p on p.workspace_id=cur.workspace_id and p.id=cur.publication_id
    where cur.workspace_id=ws and p.state='approved';
  if not found then return '{"status":"empty"}'::jsonb; end if;
  entries := app_private.f24_public_entries(ws,pub.id);
  if jsonb_array_length(entries)=0 then return '{"status":"empty"}'::jsonb; end if;
  return jsonb_build_object('status','available','period_month',to_char(pub.period_month,'YYYY-MM-DD'),'entries',entries);
end $$;
alter function app_private.f24_current_view(uuid) owner to postgres;
revoke all on function app_private.f24_current_view(uuid) from public,anon,authenticated,service_role;

create or replace function public.po_workspace_audit_history(
  p_workspace_id uuid,p_before timestamptz default null,p_before_id bigint default null,p_limit integer default 25
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare rows jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 101 then return jsonb_build_object('status','invalid_input'); end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  select coalesce(jsonb_agg(to_jsonb(page) order by page.occurred_at desc,page.id desc),'[]'::jsonb) into rows
  from (select id,occurred_at,actor_user_id,action,target_table,target_id,workspace_id,details
    from public.audit_events a where a.workspace_id=p_workspace_id
      and (a.action like 'workspace_limits.%' or a.action like 'workspace_features.%'
        or a.action like 'workspace_theme.%' or a.action like 'branding.%' or a.action like 'theme.%'
        or a.action like 'workspace_membership.%'
        or a.action like 'membership.%' or a.action like 'workspace.%')
      and (p_before is null or (a.occurred_at,a.id)<(p_before,coalesce(p_before_id,9223372036854775807)))
    order by a.occurred_at desc,a.id desc limit p_limit) page;
  return jsonb_build_object('status','ok','rows',rows);
end $$;
alter function public.po_workspace_audit_history(uuid,timestamptz,bigint,integer) owner to postgres;
revoke all on function public.po_workspace_audit_history(uuid,timestamptz,bigint,integer) from public,anon,authenticated,service_role;
grant execute on function public.po_workspace_audit_history(uuid,timestamptz,bigint,integer) to authenticated;
