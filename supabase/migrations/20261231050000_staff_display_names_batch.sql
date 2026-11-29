create function public.get_staff_display_names(p_target_user_ids uuid[])
returns table(user_id uuid, display_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'staff_display_name_denied' using errcode = '42501';
  end if;

  if coalesce(cardinality(p_target_user_ids), 0) > 200 then
    raise exception 'staff_display_name_request_invalid' using errcode = '22023';
  end if;

  return query
  select distinct profile.user_id, profile.display_name
  from unnest(coalesce(p_target_user_ids, array[]::uuid[])) as requested(user_id)
  join public.staff_profiles profile on profile.user_id = requested.user_id
  where app_private.can_read_staff_display_name(profile.user_id);
end;
$$;

alter function public.get_staff_display_names(uuid[]) owner to postgres;
revoke all on function public.get_staff_display_names(uuid[])
  from public, anon, service_role;
grant execute on function public.get_staff_display_names(uuid[])
  to authenticated;
