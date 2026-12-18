-- PO-BG-19: server-side paged search over payroll-eligible employees (trainer/sales).
-- PO only. Returns identity + role only, never salary data. Keyset on (display_name, user_id).
create or replace function public.po_search_payroll_employees(
  p_text text default null,
  p_after_name text default null,
  p_after_user uuid default null,
  p_limit integer default 50
) returns table(user_id uuid, display_name text, role text)
language plpgsql stable security definer set search_path = '' as $$
declare needle text;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
     or length(coalesce(p_text, '')) > 100
     or (p_after_name is null) <> (p_after_user is null) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  needle := nullif(btrim(coalesce(p_text, '')), '');
  return query
  select sp.user_id, sp.display_name, sp.role::text
  from public.staff_profiles sp
  where sp.role in ('trainer', 'sales')
    and (needle is null or sp.display_name ilike
      '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\')
    and (p_after_name is null
      or (sp.display_name, sp.user_id) > (p_after_name, p_after_user))
  order by sp.display_name, sp.user_id
  limit p_limit;
end; $$;
alter function public.po_search_payroll_employees(text, text, uuid, integer) owner to postgres;
revoke all on function public.po_search_payroll_employees(text, text, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.po_search_payroll_employees(text, text, uuid, integer)
  to authenticated;
