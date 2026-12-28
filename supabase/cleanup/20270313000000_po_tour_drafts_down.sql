-- Takes back 20270313000000_po_tour_drafts.sql. The code of the Product Tours studio has to go back first: it calls the
-- functions that are dropped here.
-- Drafts of tours people have live only in the column that is dropped. Look before running it:
--   select id, content->>'name' as tour, draft from public.po_tours where draft is not null;
begin;
drop function if exists public.po_read_tour(uuid);
drop function if exists public.po_discard_tour_draft(uuid,integer);
drop function if exists public.po_save_tour_draft(jsonb,integer);
drop function if exists public.po_save_tour(jsonb,integer,boolean);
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
drop function if exists app_private.po_tour_json(public.po_tours);
drop function if exists app_private.po_tour_is_live(uuid);
alter table public.po_tours drop column if exists draft, drop column if exists revision;
alter function public.po_release_catalog() owner to postgres;
alter function public.po_save_tour(jsonb) owner to postgres;
revoke all on function public.po_release_catalog(),public.po_save_tour(jsonb) from public,anon,service_role;
grant execute on function public.po_release_catalog(),public.po_save_tour(jsonb) to authenticated;
delete from supabase_migrations.schema_migrations where version='20270313000000';
notify pgrst,'reload schema';
commit;
