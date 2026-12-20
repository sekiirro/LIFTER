-- Staff-scoped (Platform Owner and Workspace Owner) full approved monthly ranking reader (F24).
-- Keeps trainer and client views strictly at public Top 5 / private own rank,
-- and never mixes live candidate recomputations with approved publications.

create or replace function public.staff_workspace_leaderboard_read(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  pub public.leaderboard_publications%rowtype;
  entries jsonb;
  total_count integer;
begin
  if actor is null or p_workspace_id is null
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return '{"status":"not_permitted"}'::jsonb;
  end if;

  role := app_private.current_staff_role();
  if role is null or role not in ('platform_owner', 'workspace_owner') then
    return '{"status":"not_permitted"}'::jsonb;
  end if;

  if not app_private.has_workspace_access(p_workspace_id, null) then
    return '{"status":"not_permitted"}'::jsonb;
  end if;

  select p.* into pub
  from public.leaderboard_current_publications cur
  join public.leaderboard_publications p
    on p.workspace_id = cur.workspace_id
   and p.id = cur.publication_id
  where cur.workspace_id = p_workspace_id
    and p.state = 'approved';

  if not found then
    return '{"status":"empty"}'::jsonb;
  end if;

  select count(*)::integer into total_count
  from public.leaderboard_entries e
  where e.workspace_id = p_workspace_id
    and e.publication_id = pub.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('rank', t.public_rank, 'username', t.username)
      order by t.public_rank
    ),
    '[]'::jsonb
  ) into entries
  from (
    select
      v.username,
      row_number() over (order by v.rank) as public_rank
    from (
      select
        e.rank,
        app_private.f24_visible_username(e.workspace_id, e.client_id) as username
      from public.leaderboard_entries e
      where e.workspace_id = p_workspace_id
        and e.publication_id = pub.id
    ) v
    where v.username is not null
  ) t;

  if jsonb_array_length(entries) = 0 then
    return '{"status":"empty"}'::jsonb;
  end if;

  return jsonb_build_object(
    'status', 'available',
    'period_month', to_char(pub.period_month, 'YYYY-MM-DD'),
    'total_participants', total_count,
    'entries', entries
  );
end
$$;

alter function public.staff_workspace_leaderboard_read(uuid) owner to postgres;
revoke all on function public.staff_workspace_leaderboard_read(uuid) from public, anon, service_role;
grant execute on function public.staff_workspace_leaderboard_read(uuid) to authenticated;
