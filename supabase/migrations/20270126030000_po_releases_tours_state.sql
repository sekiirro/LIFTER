-- PB3: persistent Platform Owner releases, tours, and per-viewer state.
create table if not exists public.po_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  status text not null default 'draft' check (status in ('draft','scheduled','published','archived')),
  publish_at timestamptz,
  content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
drop index if exists public.po_releases_published_version_uq;
create unique index po_releases_published_version_uq
  on public.po_releases(version) where status in ('published','scheduled');
create table if not exists public.po_release_targets (
  target_id bigint generated always as identity primary key,
  release_id uuid not null references public.po_releases(id) on delete cascade,
  portal text not null check (portal in ('trainer','workspace_owner','sales','client')),
  workspace_id uuid references public.workspaces(id) on delete cascade
);
create unique index if not exists po_release_targets_uq on public.po_release_targets(release_id,portal,coalesce(workspace_id,'00000000-0000-0000-0000-000000000000'::uuid));
create table if not exists public.po_tours (
  id uuid primary key default gen_random_uuid(),
  portal text not null check (portal in ('trainer','workspace_owner','sales','client')),
  content jsonb not null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists public.po_release_views (
  user_id uuid not null references auth.users(id) on delete cascade,
  release_id uuid not null references public.po_releases(id) on delete cascade,
  seen_at timestamptz,
  dismissed_at timestamptz,
  finished_at timestamptz,
  tour_completed_at timestamptz,
  last_step integer check (last_step is null or last_step >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id,release_id)
);
alter table public.po_releases enable row level security;
alter table public.po_release_targets enable row level security;
alter table public.po_tours enable row level security;
alter table public.po_release_views enable row level security;
drop policy if exists po_releases_po_all on public.po_releases;
create policy po_releases_po_all on public.po_releases for all to authenticated
  using (coalesce(app_private.is_platform_owner(),false))
  with check (coalesce(app_private.is_platform_owner(),false));
drop policy if exists po_release_targets_po_all on public.po_release_targets;
create policy po_release_targets_po_all on public.po_release_targets for all to authenticated
  using (coalesce(app_private.is_platform_owner(),false))
  with check (coalesce(app_private.is_platform_owner(),false));
drop policy if exists po_tours_po_all on public.po_tours;
create policy po_tours_po_all on public.po_tours for all to authenticated
  using (coalesce(app_private.is_platform_owner(),false))
  with check (coalesce(app_private.is_platform_owner(),false));
drop policy if exists po_release_views_self on public.po_release_views;
create policy po_release_views_self on public.po_release_views for select to authenticated using (user_id=auth.uid());
revoke all on public.po_releases,public.po_release_targets,public.po_tours,public.po_release_views from public,anon;
grant select,insert,update,delete on public.po_releases,public.po_release_targets,public.po_tours to authenticated;
grant select on public.po_release_views to authenticated;

create or replace function public.po_save_release(p_release jsonb,p_targets jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare rid uuid; st text; ver text; content jsonb; prior_status text;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 if jsonb_typeof(p_release)<>'object' or jsonb_typeof(p_targets)<>'array' then return jsonb_build_object('status','invalid'); end if;
 rid := nullif(p_release->>'id','')::uuid; st:=p_release->>'status'; ver:=coalesce(p_release->>'version','');
 if st not in ('draft','scheduled','published','archived') or length(ver)>80 then return jsonb_build_object('status','invalid'); end if;
 content:=p_release-'id'-'status'-'version'-'publishAt'-'updatedAt';
 if rid is null then rid:=gen_random_uuid(); end if;
 select status into prior_status from public.po_releases where id=rid;
 insert into public.po_releases(id,version,status,publish_at,content,updated_at)
 values(rid,ver,st,nullif(p_release->>'publishAt','')::timestamptz,content,now())
 on conflict(id) do update set version=excluded.version,status=excluded.status,publish_at=excluded.publish_at,content=excluded.content,updated_at=now();
 delete from public.po_release_targets where release_id=rid;
 insert into public.po_release_targets(release_id,portal,workspace_id)
 select rid,t->>'portal',nullif(t->>'workspaceId','')::uuid from jsonb_array_elements(p_targets) t;
 if prior_status is distinct from st then
   insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
   values(auth.uid(),'po.release_status_changed','po_releases',rid,jsonb_build_object('from',prior_status,'to',st,'version',ver));
 end if;
 return jsonb_build_object('status','ok','id',rid);
exception when unique_violation then return jsonb_build_object('status','version_conflict');
 when invalid_text_representation or datetime_field_overflow then return jsonb_build_object('status','invalid');
end $$;
create or replace function public.po_delete_release(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare current_status text;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 select status into current_status from public.po_releases where id=p_id for update;
 if current_status is null then return jsonb_build_object('status','not_found'); end if;
 if current_status in ('published','scheduled') then return jsonb_build_object('status','must_archive'); end if;
 delete from public.po_releases where id=p_id;
 insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
 values(auth.uid(),'po.release_deleted','po_releases',p_id,jsonb_build_object('from',current_status));
 return jsonb_build_object('status','ok');
end $$;
create or replace function public.po_release_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; t jsonb;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 select coalesce(jsonb_agg((content || jsonb_build_object('id',id,'version',version,'status',status,'publishAt',publish_at,'updatedAt',updated_at)) order by updated_at desc),'[]') into r from public.po_releases;
 select coalesce(jsonb_agg(content || jsonb_build_object('id',id,'portal',portal,'updatedAt',updated_at) order by updated_at desc),'[]') into t from public.po_tours;
 return jsonb_build_object('status','ok','releases',r,'tours',t);
end $$;
create or replace function public.po_save_tour(p_tour jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 if jsonb_typeof(p_tour)<>'object' or p_tour->>'portal' not in ('trainer','workspace_owner','sales','client') then return jsonb_build_object('status','invalid'); end if;
 tid:=nullif(p_tour->>'id','')::uuid; if tid is null then tid:=gen_random_uuid(); end if;
 insert into public.po_tours(id,portal,content,updated_at) values(tid,p_tour->>'portal',p_tour-'id'-'portal'-'updatedAt',now())
 on conflict(id) do update set portal=excluded.portal,content=excluded.content,updated_at=now();
 return jsonb_build_object('status','ok','id',tid);
end $$;
create or replace function public.po_delete_tour(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 if exists(select 1 from public.po_releases r where r.content->'tourIds' ? p_id::text and r.status in ('published','scheduled')) then return jsonb_build_object('status','in_use'); end if;
 delete from public.po_tours where id=p_id; return jsonb_build_object('status','ok');
end $$;
create or replace function public.po_read_eligible_releases(p_portal text,p_workspace uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if auth.uid() is null or p_portal not in ('trainer','workspace_owner','sales','client') then raise exception 'not_permitted' using errcode='42501'; end if;
 if p_portal='client' then
   if not exists(select 1 from public.clients c where c.auth_user_id=auth.uid() and c.deletion_state='active' and (p_workspace is null or c.workspace_id=p_workspace)) then raise exception 'not_permitted' using errcode='42501'; end if;
 elsif not exists(select 1 from public.staff_profiles s where s.user_id=auth.uid() and s.role=p_portal::public.staff_role) then raise exception 'not_permitted' using errcode='42501';
 elsif p_workspace is not null and not exists(select 1 from public.workspace_memberships m where m.user_id=auth.uid() and m.workspace_id=p_workspace and m.revoked_at is null) then raise exception 'not_permitted' using errcode='42501'; end if;
 select coalesce(jsonb_agg(x.data order by x.published_at desc),'[]') into result from (
  select (r.content-'screensByPortal'-'audience'-'portals') || jsonb_build_object(
    'id',r.id,'version',r.version,'status','published','publishAt',r.publish_at,'updatedAt',r.updated_at,
    'portals',jsonb_build_array(p_portal),'audience',jsonb_build_object('scope','all'),
    'tourIds',coalesce((select jsonb_agg(t.id) from public.po_tours t where t.portal=p_portal and r.content->'tourIds' ? t.id::text),'[]'::jsonb),
    'screensByPortal',case when r.content->>'contentMode'='per_portal' then jsonb_build_object(p_portal,r.content->'screensByPortal'->p_portal) else '{}'::jsonb end
  ) as data,r.publish_at as published_at
  from public.po_releases r where (r.status='published' or (r.status='scheduled' and r.publish_at<=now()))
   and exists(select 1 from public.po_release_targets a where a.release_id=r.id and a.portal=p_portal and (a.workspace_id is null or a.workspace_id=p_workspace))
 ) x;
 return jsonb_build_object('status','ok','releases',result,'tours',coalesce((select jsonb_agg(t.content || jsonb_build_object('id',t.id,'portal',t.portal,'updatedAt',t.updated_at)) from public.po_tours t where t.portal=p_portal and exists(select 1 from public.po_releases r where (r.status='published' or (r.status='scheduled' and r.publish_at<=now())) and r.content->'tourIds' ? t.id::text and exists(select 1 from public.po_release_targets a where a.release_id=r.id and a.portal=p_portal and (a.workspace_id is null or a.workspace_id=p_workspace)))),'[]'::jsonb));
end $$;
create or replace function public.po_record_release_state(p_release uuid,p_event text,p_step integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or p_event not in ('seen','dismissed','finished','tour_completed','last_step') then raise exception 'not_permitted' using errcode='42501'; end if;
 if not exists(
   select 1 from public.po_releases r join public.po_release_targets a on a.release_id=r.id
   where r.id=p_release and (r.status='published' or (r.status='scheduled' and r.publish_at<=now()))
     and case when a.portal='client' then
       exists(select 1 from public.clients c where c.auth_user_id=auth.uid() and c.deletion_state='active' and (a.workspace_id is null or c.workspace_id=a.workspace_id))
     else exists(select 1 from public.staff_profiles s where s.user_id=auth.uid() and s.role=a.portal::public.staff_role)
       and (a.workspace_id is null or exists(select 1 from public.workspace_memberships m where m.user_id=auth.uid() and m.workspace_id=a.workspace_id and m.revoked_at is null)) end
 ) then raise exception 'not_permitted' using errcode='42501'; end if;
 insert into public.po_release_views(user_id,release_id,seen_at,dismissed_at,finished_at,tour_completed_at,last_step)
 values(auth.uid(),p_release,case when p_event='seen' then now() end,case when p_event='dismissed' then now() end,case when p_event='finished' then now() end,case when p_event='tour_completed' then now() end,case when p_event='last_step' then p_step end)
 on conflict(user_id,release_id) do update set seen_at=coalesce(public.po_release_views.seen_at,excluded.seen_at),dismissed_at=coalesce(excluded.dismissed_at,public.po_release_views.dismissed_at),finished_at=coalesce(excluded.finished_at,public.po_release_views.finished_at),tour_completed_at=coalesce(excluded.tour_completed_at,public.po_release_views.tour_completed_at),last_step=coalesce(excluded.last_step,public.po_release_views.last_step),updated_at=now();
 return jsonb_build_object('status','ok');
end $$;
create or replace function public.po_release_reach(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 return (select jsonb_build_object('views',count(*) filter(where seen_at is not null),'dismissals',count(*) filter(where dismissed_at is not null),'completions',count(*) filter(where finished_at is not null),'tour_completions',count(*) filter(where tour_completed_at is not null),'drop_off_step',(select last_step from public.po_release_views where release_id=p_id and last_step is not null and finished_at is null group by last_step order by count(*) desc,last_step limit 1)) from public.po_release_views where release_id=p_id);
end $$;
alter function public.po_save_release(jsonb,jsonb) owner to postgres;
alter function public.po_delete_release(uuid) owner to postgres;
alter function public.po_release_catalog() owner to postgres;
alter function public.po_save_tour(jsonb) owner to postgres;
alter function public.po_delete_tour(uuid) owner to postgres;
alter function public.po_read_eligible_releases(text,uuid) owner to postgres;
alter function public.po_record_release_state(uuid,text,integer) owner to postgres;
alter function public.po_release_reach(uuid) owner to postgres;
revoke all on function public.po_save_release(jsonb,jsonb),public.po_delete_release(uuid),public.po_release_catalog(),public.po_save_tour(jsonb),public.po_delete_tour(uuid),public.po_read_eligible_releases(text,uuid),public.po_record_release_state(uuid,text,integer),public.po_release_reach(uuid) from public,anon,service_role;
grant execute on function public.po_save_release(jsonb,jsonb),public.po_delete_release(uuid),public.po_release_catalog(),public.po_save_tour(jsonb),public.po_delete_tour(uuid),public.po_read_eligible_releases(text,uuid),public.po_record_release_state(uuid,text,integer),public.po_release_reach(uuid) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('po-release-media','po-release-media',false,2097152,array['image/png','image/jpeg','image/webp','image/gif']) on conflict(id) do update set file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists po_release_media_read on storage.objects;
create policy po_release_media_read on storage.objects for select to authenticated using (bucket_id='po-release-media');
drop policy if exists po_release_media_write on storage.objects;
create policy po_release_media_write on storage.objects for all to authenticated using (bucket_id='po-release-media' and coalesce(app_private.is_platform_owner(),false)) with check(bucket_id='po-release-media' and coalesce(app_private.is_platform_owner(),false));
notify pgrst,'reload schema';
