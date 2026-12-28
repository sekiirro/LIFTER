-- Product Tours: changes to a tour people already have wait on the server as a draft, and every save says which
-- version it was made from. Additive: a caller that sends only p_tour is served as before.
alter table public.po_tours
  add column if not exists draft jsonb,
  add column if not exists revision integer not null default 1;
comment on column public.po_tours.draft is 'Changes to a tour that a published release opens, until they are sent to everyone. Only the platform owner reads it.';
comment on column public.po_tours.revision is 'Goes up with every write. A save made from an older one is refused.';

create or replace function app_private.po_tour_is_live(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.po_releases r
    where (r.status='published' or (r.status='scheduled' and r.publish_at<=now())) and r.content->'tourIds' ? p_id::text)
$$;

create or replace function app_private.po_tour_json(p_row public.po_tours)
returns jsonb language sql stable security definer set search_path = '' as $$
  select p_row.content || jsonb_build_object('id',p_row.id,'portal',p_row.portal,'updatedAt',p_row.updated_at,'revision',p_row.revision,
    'draft',case when p_row.draft is null then null else p_row.draft || jsonb_build_object('id',p_row.id,'portal',p_row.portal,'updatedAt',p_row.updated_at) end)
$$;

create or replace function public.po_release_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; t jsonb;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 select coalesce(jsonb_agg((content || jsonb_build_object('id',id,'version',version,'status',status,'publishAt',publish_at,'updatedAt',updated_at)) order by updated_at desc),'[]') into r from public.po_releases;
 select coalesce(jsonb_agg(app_private.po_tour_json(p) order by p.updated_at desc),'[]') into t from public.po_tours p;
 return jsonb_build_object('status','ok','releases',r,'tours',t);
end $$;

-- p_revision: the version these words were made from; 0 for a tour that is new. Null skips both checks below.
-- p_live: the owner chose to send this to everyone. Without it, a tour people have cannot be changed by accident, for
-- example by a window that was open before its release went out.
drop function if exists public.po_save_tour(jsonb);
create or replace function public.po_save_tour(p_tour jsonb,p_revision integer default null,p_live boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare tid uuid; at public.po_tours;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 if jsonb_typeof(p_tour) is distinct from 'object' or coalesce(p_tour->>'portal','') not in ('trainer','workspace_owner','sales','client') then return jsonb_build_object('status','invalid'); end if;
 tid:=nullif(p_tour->>'id','')::uuid; if tid is null then tid:=gen_random_uuid(); end if;
 select * into at from public.po_tours where id=tid for update;
 if p_revision is not null then
   if at.id is null and p_revision<>0 then return jsonb_build_object('status','gone'); end if;
   if at.id is not null and at.revision<>p_revision then return jsonb_build_object('status','conflict','revision',at.revision); end if;
   if at.id is not null and not coalesce(p_live,false) and app_private.po_tour_is_live(tid) then return jsonb_build_object('status','live','revision',at.revision); end if;
 end if;
 insert into public.po_tours as mine(id,portal,content,updated_at)
 values(tid,p_tour->>'portal',p_tour-'id'-'portal'-'updatedAt'-'revision'-'draft',now())
 on conflict(id) do update set portal=excluded.portal,content=excluded.content,draft=null,revision=mine.revision+1,updated_at=now()
 returning * into at;
 return jsonb_build_object('status','ok','id',tid,'revision',at.revision,'updatedAt',at.updated_at);
exception when invalid_text_representation then return jsonb_build_object('status','invalid');
end $$;

create or replace function public.po_save_tour_draft(p_tour jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare tid uuid; at public.po_tours;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 if jsonb_typeof(p_tour) is distinct from 'object' or p_revision is null then return jsonb_build_object('status','invalid'); end if;
 tid:=nullif(p_tour->>'id','')::uuid;
 select * into at from public.po_tours where id=tid for update;
 if at.id is null then return jsonb_build_object('status','gone'); end if;
 if at.revision<>p_revision then return jsonb_build_object('status','conflict','revision',at.revision); end if;
 -- Whose tour it is never changes in a draft: people of another portal would be left with it.
 if p_tour->>'portal' is distinct from at.portal then return jsonb_build_object('status','invalid'); end if;
 update public.po_tours set draft=p_tour-'id'-'portal'-'updatedAt'-'revision'-'draft',revision=revision+1,updated_at=now() where id=tid returning * into at;
 return jsonb_build_object('status','ok','id',tid,'revision',at.revision,'updatedAt',at.updated_at);
exception when invalid_text_representation then return jsonb_build_object('status','invalid');
end $$;

create or replace function public.po_discard_tour_draft(p_id uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare at public.po_tours;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 select * into at from public.po_tours where id=p_id for update;
 if at.id is null then return jsonb_build_object('status','gone'); end if;
 if p_revision is null or at.revision<>p_revision then return jsonb_build_object('status','conflict','revision',at.revision); end if;
 update public.po_tours set draft=null,revision=revision+1,updated_at=now() where id=p_id returning * into at;
 return jsonb_build_object('status','ok','id',p_id,'revision',at.revision,'updatedAt',at.updated_at);
end $$;

create or replace function public.po_read_tour(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare at public.po_tours;
begin
 if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
 select * into at from public.po_tours where id=p_id;
 if at.id is null then return jsonb_build_object('status','gone'); end if;
 return jsonb_build_object('status','ok','tour',app_private.po_tour_json(at),'live',app_private.po_tour_is_live(p_id));
end $$;

alter function app_private.po_tour_is_live(uuid) owner to postgres;
alter function app_private.po_tour_json(public.po_tours) owner to postgres;
alter function public.po_release_catalog() owner to postgres;
alter function public.po_save_tour(jsonb,integer,boolean) owner to postgres;
alter function public.po_save_tour_draft(jsonb,integer) owner to postgres;
alter function public.po_discard_tour_draft(uuid,integer) owner to postgres;
alter function public.po_read_tour(uuid) owner to postgres;
revoke all on function app_private.po_tour_is_live(uuid),app_private.po_tour_json(public.po_tours) from public,anon,authenticated,service_role;
revoke all on function public.po_release_catalog(),public.po_save_tour(jsonb,integer,boolean),public.po_save_tour_draft(jsonb,integer),public.po_discard_tour_draft(uuid,integer),public.po_read_tour(uuid) from public,anon,service_role;
grant execute on function public.po_release_catalog(),public.po_save_tour(jsonb,integer,boolean),public.po_save_tour_draft(jsonb,integer),public.po_discard_tour_draft(uuid,integer),public.po_read_tour(uuid) to authenticated;
notify pgrst,'reload schema';
