-- 1. The list of clients in one workspace compared every client with every other: 3.5 seconds for 3,000 of them. Same answers, without that.
-- 2. A workspace whose leaderboard is switched off still showed it to its owner. The switch says it is hidden from clients and staff.

CREATE OR REPLACE FUNCTION app_private.client_entitlements(p_workspaces uuid[], p_today date)
 RETURNS TABLE(workspace_id uuid, client_id uuid, subscription_id uuid, status text, end_exclusive date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with subs as materialized (
    select s.workspace_id, s.client_id, s.id, s.kind, s.duration_days, a.activated_at,
      (a.activated_at at time zone 'Africa/Cairo')::date as began, count(*) over (partition by s.workspace_id, s.client_id) as many
    from public.subscriptions s
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    where cardinality(p_workspaces) = 0 or s.workspace_id = any(p_workspaces)
  ), plain as materialized (
    select s.workspace_id, s.client_id, s.id, s.began, coalesce(m.new_service_start_date, s.began) as start_on,
      coalesce(m.new_service_end_exclusive, s.began + s.duration_days) as end_on, coalesce(m.recorded_at, s.activated_at) as since
    from subs s
    left join lateral (select d.new_service_start_date, d.new_service_end_exclusive, d.recorded_at from public.subscription_manual_date_adjustments d
      where d.workspace_id = s.workspace_id and d.subscription_id = s.id order by d.recorded_at desc, d.id desc limit 1) m on true
    where s.many = 1 and s.kind = 'initial'
      and not exists (select 1 from app_private.ending_refunds r where r.workspace_id = s.workspace_id and r.subscription_id = s.id)
      and not exists (select 1 from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id)
      and not exists (select 1 from app_private.subscription_reattachments j where j.successor_subscription_id = s.id or j.continuous_subscription_id = s.id)
      and not exists (select 1 from public.subscription_freeze_events e where e.workspace_id = s.workspace_id and e.subscription_id = s.id and e.kind = 'remove')
  ), ice as materialized (
    select p.id, f.applied_on, case when x.stopped is null then f.duration_days else greatest(x.stopped - f.applied_on, 1) end as days
    from plain p
    join public.subscription_freezes f on f.workspace_id = p.workspace_id and f.subscription_id = p.id and f.recorded_at > p.since
    left join lateral (select min(e.effective_on) as stopped from public.subscription_freeze_events e
      where e.workspace_id = f.workspace_id and e.freeze_id = f.id and e.kind = 'stop') x on true
  ), terms as materialized (
    select p.id, 0::bigint as n, p.start_on, p.end_on, null::date as floor_on from plain p where p.began is not null
    union all
    select p.id, row_number() over (partition by p.id order by r.expected_revision), coalesce(d.service_start_date, r.service_start_date),
      coalesce(d.service_end_exclusive, r.service_end_exclusive), r.recording_date
    from plain p
    join public.subscription_renewals r on r.workspace_id = p.workspace_id and r.subscription_id = p.id and r.predecessor_subscription_id = p.id and r.recorded_at > p.since
    left join lateral (select x.service_start_date, x.service_end_exclusive from public.subscription_renewal_date_revisions x
      where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id order by x.revision desc limit 1) d on true
    where p.began is not null
  ), once as (
    select t.id, t.n, t.start_on, t.end_on, t.floor_on, coalesce(sum(i.days) filter (where i.applied_on >= t.start_on and i.applied_on < t.end_on), 0)::integer as more
    from terms t left join ice i on i.id = t.id group by 1, 2, 3, 4, 5
  ), twice as (
    select o.id, o.n, o.start_on, o.end_on + o.more as last_on, o.floor_on, o.more,
      coalesce(sum(i.days) filter (where i.applied_on >= o.start_on and i.applied_on < o.end_on + o.more), 0)::integer as again
    from once o left join ice i on i.id = o.id group by 1, 2, 3, 4, 5, 6
  ), dated as (
    select w.*, lag(w.last_on) over (partition by w.id order by w.n) as before_on from twice w
  ), known as (
    -- A freeze that reaches another freeze, or a renewal that would have to move, is left to the full rules.
    select d.id, max(d.last_on) as last_on, min(d.start_on) as first_on, bool_or(p_today >= d.start_on and p_today < d.last_on) as inside
    from dated d group by d.id
    having bool_and(d.more = d.again and (d.n = 0 or (d.start_on >= d.before_on and d.start_on >= d.floor_on)))
  ), one as (
    -- Each plan beside what is known of it, put together by its id in one pass: a join here compared every client with every other.
    select b.id, (array_agg(b.workspace_id) filter (where not b.told))[1] as workspace_id, (array_agg(b.client_id) filter (where not b.told))[1] as client_id,
      max(b.began) as began, max(b.last_on) as last_on, max(b.first_on) as first_on, bool_or(b.inside) as inside, bool_or(b.told) as told
    from (
      select p.id, p.workspace_id, p.client_id, p.began, null::date as last_on, null::date as first_on, null::boolean as inside, false as told from plain p
      union all
      select k.id, null, null, null, k.last_on, k.first_on, k.inside, true from known k) b
    group by b.id
  ), quick as materialized (
    select o.workspace_id, o.client_id, o.id,
      case when o.began is null then 'awaiting_activation' when o.inside and exists (select 1 from ice i where i.id = o.id and i.days > 0
          and p_today >= i.applied_on and p_today < i.applied_on + i.days) then 'frozen'
        when o.inside then 'active' when p_today < o.first_on then 'future' else 'expired' end as status,
      o.last_on
    from one o where o.began is null or o.told
  ), rest as (
    select distinct s.workspace_id, s.client_id from subs s where s.id not in (select q.id from quick q)
  )
  select q.workspace_id, q.client_id, q.id, q.status, q.last_on from quick q
  union all
  select r.workspace_id, r.client_id, (c.v->>'subscription_id')::uuid, c.v->>'status', (c.v->>'effective_end_exclusive')::date
  from rest r cross join lateral (select app_private.f22_subscription_core(r.workspace_id, r.client_id) as v offset 0) c
$function$;

CREATE OR REPLACE FUNCTION public.staff_workspace_leaderboard_read(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Switched off, it is hidden from the workspace's own people too. The platform owner has a page of their own.
  if role = 'workspace_owner' and not app_private.workspace_feature_enabled(p_workspace_id, 'leaderboard') then
    return '{"status":"not_available"}'::jsonb;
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
$function$;
