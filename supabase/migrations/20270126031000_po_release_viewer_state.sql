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
    'viewerState',jsonb_build_object('seenAt',v.seen_at,'dismissedAt',v.dismissed_at,'finishedAt',v.finished_at,'tourCompletedAt',v.tour_completed_at,'lastStep',v.last_step),
    'screensByPortal',case when r.content->>'contentMode'='per_portal' then jsonb_build_object(p_portal,r.content->'screensByPortal'->p_portal) else '{}'::jsonb end
  ) as data,r.publish_at as published_at
  from public.po_releases r left join public.po_release_views v on v.release_id=r.id and v.user_id=auth.uid() where (r.status='published' or (r.status='scheduled' and r.publish_at<=now()))
   and exists(select 1 from public.po_release_targets a where a.release_id=r.id and a.portal=p_portal and (a.workspace_id is null or a.workspace_id=p_workspace))
 ) x;
 return jsonb_build_object('status','ok','releases',result,'tours',coalesce((select jsonb_agg(t.content || jsonb_build_object('id',t.id,'portal',t.portal,'updatedAt',t.updated_at)) from public.po_tours t where t.portal=p_portal and exists(select 1 from public.po_releases r where (r.status='published' or (r.status='scheduled' and r.publish_at<=now())) and r.content->'tourIds' ? t.id::text and exists(select 1 from public.po_release_targets a where a.release_id=r.id and a.portal=p_portal and (a.workspace_id is null or a.workspace_id=p_workspace)))),'[]'::jsonb));
end $$;
