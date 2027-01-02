-- T02-B R11: a coach reads published months. One body for both readers (W01, 2026-12-31): each door checks its own rights and
-- says which view; the coach's view has visible places only and pages by their number. Needs app_private.is_active_coach_in (T02-A).
create function app_private.leaderboard_month(p_workspace_id uuid, p_month text, p_after integer, p_limit integer, p_coach boolean)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = 'off' as $$
declare pub public.leaderboard_publications%rowtype; months jsonb; places jsonb; total integer; named integer; outside jsonb; hidden integer;
begin
  if not app_private.workspace_feature_enabled(p_workspace_id, 'leaderboard') then return '{"status":"off"}'::jsonb; end if;
  if p_after is null or p_after < 0 or p_limit is null or p_limit not between 1 and 100
    or (p_month is not null and p_month !~ '^\d{4}-(0[1-9]|1[0-2])$') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select jsonb_agg(to_char(x.period_month, 'YYYY-MM') order by x.period_month desc) into months
  from (select distinct p.period_month from public.leaderboard_publications p
    where p.workspace_id = p_workspace_id and p.state = 'approved') x;
  if months is null then return '{"status":"empty"}'::jsonb; end if;
  -- A month decided twice is its last decision. Without a month: the one clients see now.
  select p.* into pub from public.leaderboard_publications p
  left join public.leaderboard_current_publications c on c.workspace_id = p.workspace_id and c.publication_id = p.id
  where p.workspace_id = p_workspace_id and p.state = 'approved'
    and (p_month is null or to_char(p.period_month, 'YYYY-MM') = p_month)
  order by case when p_month is null then c.publication_id is not null end desc nulls last, p.period_month desc, p.decided_at desc, p.id desc
  limit 1;
  if not found then return jsonb_build_object('status', 'no_month', 'months', months); end if;

  if p_coach then
    with one as materialized (
      select e.client_id, pg_catalog.row_number() over (order by e.rank)::integer as at,
        app_private.f24_visible_username(e.workspace_id, e.client_id) as name
      from public.leaderboard_entries e where e.workspace_id = p_workspace_id and e.publication_id = pub.id
    ), seen as materialized (
      select o.client_id, o.name, pg_catalog.row_number() over (order by o.at)::integer as n from one o where o.name is not null
    )
    select (select count(*)::integer from seen),
      coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('n', t.n, 'name', t.name, 'drawing', a.preset)) order by t.n)
        from seen t left join app_private.client_avatars a on a.workspace_id = p_workspace_id and a.client_id = t.client_id
        where t.n > p_after and t.n <= p_after::bigint + p_limit), '[]'::jsonb)
    into named, places;
    return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'month', to_char(pub.period_month, 'YYYY-MM'), 'months', months,
      'current', exists (select 1 from public.leaderboard_current_publications c where c.workspace_id = p_workspace_id and c.publication_id = pub.id),
      'named', named, 'places', places, 'next', case when named > p_after::bigint + p_limit then p_after + p_limit end);
  end if;

  with one as materialized (
    select e.client_id, e.ahead_by, pg_catalog.row_number() over (order by e.rank)::integer as at,
      app_private.f24_visible_username(e.workspace_id, e.client_id) as name
    from public.leaderboard_entries e where e.workspace_id = p_workspace_id and e.publication_id = pub.id
  ), two as (
    select o.*, case when o.name is not null then count(o.name) over (order by o.at)::integer end as n,
      pg_catalog.lead(o.name) over (order by o.at) as under
    from one o
  )
  select (select count(*)::integer from one), (select count(o.name)::integer from one o),
    coalesce((select jsonb_agg(case when t.name is null then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object('n', t.n, 'name', t.name,
        'drawing', a.preset, 'rule', case when t.under is not null then t.ahead_by end)) end order by t.at)
      from two t left join app_private.client_avatars a on a.workspace_id = p_workspace_id and a.client_id = t.client_id
      where t.at > p_after and t.at <= p_after + p_limit), '[]'::jsonb)
  into total, named, places;

  if p_after = 0 and pub.left_out is not null then
    with gone as materialized (
      select o->>'reason' as why, (o->>'client_id')::uuid as client_id,
        app_private.f24_visible_username(p_workspace_id, (o->>'client_id')::uuid) as name,
        exists (select 1 from public.client_leaderboard_opt_outs x
          where x.workspace_id = p_workspace_id and x.client_id = (o->>'client_id')::uuid) as opted
      from jsonb_array_elements(pub.left_out) o
    ), told as (
      select g.*, not g.opted and g.why in ('checkin', 'weight', 'goal', 'days', 'frozen', 'overdue') as open from gone g
    ), lines as (
      select t.why, count(*)::integer as n, count(t.name)::integer as named,
        (select coalesce(jsonb_agg(z.name order by z.name), '[]'::jsonb) from (
          select y.name from told y where y.open and y.why = t.why and y.name is not null order by y.name limit 40) z) as names
      from told t where t.open group by t.why
    )
    select coalesce((select jsonb_agg(jsonb_build_object('why', l.why, 'count', l.n, 'named', l.named, 'names', l.names) order by l.n desc, l.why) from lines l), '[]'::jsonb),
      (select count(*)::integer from told t where not t.open)
    into outside, hidden;
  end if;
  return jsonb_build_object('status', 'ok', 'month', to_char(pub.period_month, 'YYYY-MM'), 'months', months,
    'current', exists (select 1 from public.leaderboard_current_publications c where c.workspace_id = p_workspace_id and c.publication_id = pub.id),
    'total', total, 'named', named, 'places', places)
    || case when p_after = 0 then jsonb_build_object('out', outside, 'hidden', hidden) else '{}'::jsonb end;
end $$;
alter function app_private.leaderboard_month(uuid, text, integer, integer, boolean) owner to postgres;
revoke all on function app_private.leaderboard_month(uuid, text, integer, integer, boolean) from public, anon, authenticated, service_role;

-- The owner's door: same signature, grants, settings and answer.
create or replace function public.wo_leaderboard_month(p_workspace_id uuid, p_month text default null, p_after integer default 0, p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = 'off' as $$
begin
  if auth.uid() is null or p_workspace_id is null
    or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, null) then
    return '{"status":"not_permitted"}'::jsonb;
  end if;
  return app_private.leaderboard_month(p_workspace_id, p_month, p_after, p_limit, false);
end $$;

create function public.coach_leaderboard_month(p_workspace_id uuid, p_month text default null, p_after integer default 0, p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = 'off' as $$
begin
  if not app_private.is_active_coach_in(p_workspace_id, auth.uid())
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return app_private.leaderboard_month(p_workspace_id, p_month, p_after, p_limit, true);
end $$;
alter function public.coach_leaderboard_month(uuid, text, integer, integer) owner to postgres;
revoke all on function public.coach_leaderboard_month(uuid, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_leaderboard_month(uuid, text, integer, integer) to authenticated;
notify pgrst, 'reload schema';
