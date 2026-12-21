create or replace function public.po_people_directory_search(
  p_q text default '',
  p_role public.staff_role default null,
  p_workspace_id uuid default null,
  p_page integer default 1,
  p_limit integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  total_count bigint;
  q text := left(btrim(coalesce(p_q, '')), 120);
  esc_q text;
  ql text;
  off integer;
  lim integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_role is not null and p_role not in ('workspace_owner', 'trainer', 'sales') then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_page is null or p_page < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lim := least(greatest(coalesce(p_limit, 25), 1), 50);
  off := (least(p_page, 10000) - 1) * lim;
  esc_q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  ql := lower(q);

  with matched as (
    select
      s.user_id,
      s.display_name,
      s.role,
      s.created_at,
      u.email,
      u.email_confirmed_at,
      u.last_sign_in_at
    from public.staff_profiles s
    join auth.users u on u.id = s.user_id
    where s.role in ('workspace_owner', 'trainer', 'sales')
      and (p_role is null or s.role = p_role)
      and (
        p_workspace_id is null
        or exists (
          select 1
          from public.workspace_memberships m
          where m.user_id = s.user_id
            and m.workspace_id = p_workspace_id
            and m.revoked_at is null
        )
      )
      and (
        q = ''
        or s.display_name ilike '%' || esc_q || '%' escape '\'
        or u.email ilike '%' || esc_q || '%' escape '\'
        or s.role::text ilike '%' || esc_q || '%' escape '\'
        or replace(s.role::text, '_', ' ') ilike '%' || esc_q || '%' escape '\'
        or (s.role = 'workspace_owner' and (ql like '%owner%' or q like '%مالك%' or q like '%ملاك%' or q like '%ملّاك%'))
        or (s.role = 'trainer' and (ql like '%trainer%' or ql like '%coach%' or q like '%مدرب%'))
        or (s.role = 'sales' and (ql like '%sales%' or q like '%سيلز%' or q like '%مبيعات%'))
        or exists (
          select 1
          from public.workspace_memberships m
          join public.workspaces w on w.id = m.workspace_id
          where m.user_id = s.user_id
            and m.revoked_at is null
            and (
              w.name ilike '%' || esc_q || '%' escape '\'
              or w.slug ilike '%' || esc_q || '%' escape '\'
            )
        )
      )
  ), page_rows as (
    select m.*
    from matched m
    order by
      case when q <> '' and lower(m.display_name) like lower(esc_q) || '%' escape '\' then 0
           when q <> '' and lower(coalesce(m.email, '')) like lower(esc_q) || '%' escape '\' then 1
           else 2
      end,
      m.display_name,
      m.user_id
    offset off limit lim
  )
  select
    (select count(*) from matched),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', user_id,
            'name', display_name,
            'email', email,
            'role', role,
            'created_at', created_at,
            'email_confirmed_at', email_confirmed_at,
            'last_sign_in_at', last_sign_in_at
          )
          order by
            case when q <> '' and lower(display_name) like lower(esc_q) || '%' escape '\' then 0
                 when q <> '' and lower(coalesce(email, '')) like lower(esc_q) || '%' escape '\' then 1
                 else 2
            end,
            display_name,
            user_id
        )
        from page_rows
      ),
      '[]'::jsonb
    )
  into total_count, result;

  return jsonb_build_object(
    'status', 'ok',
    'total', total_count,
    'rows', result,
    'page', least(p_page, 10000),
    'page_size', lim
  );
end $$;

alter function public.po_people_directory_search(text, public.staff_role, uuid, integer, integer) owner to postgres;
revoke all on function public.po_people_directory_search(text, public.staff_role, uuid, integer, integer) from public, anon, service_role;
grant execute on function public.po_people_directory_search(text, public.staff_role, uuid, integer, integer) to authenticated;
