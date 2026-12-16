-- PB9: preserve anonymous registration-open payload and remove activation-named PO RPC.

grant create on schema public to branding_definer;
grant branding_definer to postgres;
revoke execute on function public.registration_link_package_description(text) from branding_definer;
set role branding_definer;
grant execute on function public.registration_link_open(text) to branding_definer;

create or replace function public.registration_link_open(token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; render_handle text; identity jsonb;
begin
  result:=public.registration_link_open_f10_base(token);
  if result->>'status' is distinct from 'valid'
    or result->>'render_handle' is null then
    return result;
  end if;
  render_handle:=result->>'render_handle';
  select jsonb_build_object(
      'name',v.fields->'name',
      'color',v.fields->'color',
      'bannerAlt',v.fields->'bannerAlt',
      'logo',exists(select 1 from app_private.branding_published_assets a
        where a.workspace_id=v.workspace_id and a.version_id=v.id and a.slot='logo'),
      'banner',exists(select 1 from app_private.branding_published_assets a
        where a.workspace_id=v.workspace_id and a.version_id=v.id and a.slot='banner')
    )
    into identity
    from app_private.branding_render_handles h
    join public.registration_links l on l.id=h.link_id and l.workspace_id=h.workspace_id
    join app_private.branding_published_versions v
      on v.workspace_id=h.workspace_id and v.id=h.version_id
    where l.token_hash=encode(extensions.digest(token,'sha256'),'hex')
      and h.handle_hash=encode(extensions.digest(render_handle,'sha256'),'hex')
      and h.expires_at>statement_timestamp();
  if identity is null then return result-'render_handle'; end if;
  return result||jsonb_build_object('branding',identity);
end;
$$;
revoke all on function public.registration_link_open(text) from public,anon,authenticated,service_role,branding_proxy,branding_validator,branding_definer;
grant execute on function public.registration_link_open(text) to anon,authenticated;
reset role;
revoke branding_definer from postgres;
revoke create on schema public from branding_definer;

create or replace function public.po_end_staff_access(p_user_id uuid)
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
alter function public.po_end_staff_access(uuid) owner to postgres;
revoke all on function public.po_end_staff_access(uuid) from public,anon,service_role;
grant execute on function public.po_end_staff_access(uuid) to authenticated;
drop function if exists public.po_deactivate_staff(uuid);
