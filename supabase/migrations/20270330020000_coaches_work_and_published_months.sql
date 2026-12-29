-- The gym owner's Team, Follow-ups and Leaderboard (W02-E-team).
--   1. every client has a drawing: a preset of the approved family, drawn at random once and kept
--   2. public.wo_team_work, public.wo_team_work_rows: what waits with each coach, counted here
--   3. public.wo_checkins_reviewed: the follow-ups recorded in the last seven Cairo days
--   4. public.wo_leaderboard_month: one published month, with the rule between two shown neighbours
-- Nothing that exists is changed: no function, no right, no rule of the ranking.

-- ── 1. Drawings ──────────────────────────────────────────────────────────────────────────────────────────────────
-- A key says which ready-made drawing, never anything about the person. The set is small, so many share one.
create table app_private.client_avatars (
  workspace_id uuid not null,
  client_id uuid not null,
  preset text not null check (preset ~ '^[a-z][a-z0-9-]{1,23}$'),
  chosen_at timestamptz,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (workspace_id, client_id),
  foreign key (workspace_id, client_id) references public.clients (workspace_id, id) on delete cascade
);
alter table app_private.client_avatars owner to postgres;
alter table app_private.client_avatars enable row level security;
alter table app_private.client_avatars force row level security;
revoke all on app_private.client_avatars from public, anon, authenticated, service_role;
comment on table app_private.client_avatars is
  'Which ready-made drawing stands for a client. chosen_at null: drawn at random, nobody chose it. Not proof of identity: several clients share a drawing.';

-- The drawings anybody may be given without being asked. Beards, headscarves, dresses and grey hair are not among them:
-- those say something about a person, so only the person may choose them (app_private.client_avatar_choices).
create function app_private.client_avatar_defaults() returns text[]
language sql immutable set search_path = '' as $$
  select array['sol','nilo','rio','kai','juno','remy','ari','noa','milo','luca','zuri','indi',
    'sami','lou','maro','tala','yuki','oz','bo','kit','ravi','eli','coco','uma']
$$;
create function app_private.client_avatar_choices() returns text[]
language sql immutable set search_path = '' as $$
  select app_private.client_avatar_defaults() || array['noor','hana','layal','farah','ziad','omar','gado','teta']
$$;
create function app_private.any_client_avatar() returns text
language sql volatile set search_path = '' as $$
  select d.list[1 + pg_catalog.floor(pg_catalog.random() * pg_catalog.cardinality(d.list))::integer]
  from (select app_private.client_avatar_defaults() as list) d
$$;

create function app_private.give_client_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.client_avatars (workspace_id, client_id, preset)
  values (new.workspace_id, new.id, app_private.any_client_avatar()) on conflict do nothing;
  return null;
end $$;
create trigger clients_give_avatar after insert on public.clients
  for each row execute function app_private.give_client_avatar();

-- Goes with the personal data when an account is released.
create function app_private.drop_client_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from app_private.client_avatars a where a.workspace_id = new.workspace_id and a.client_id = new.id;
  return null;
end $$;
create trigger clients_drop_avatar after update of deletion_state on public.clients
  for each row when (new.deletion_state = 'released') execute function app_private.drop_client_avatar();

insert into app_private.client_avatars (workspace_id, client_id, preset)
select c.workspace_id, c.id, app_private.any_client_avatar() from public.clients c where c.deletion_state <> 'released';

-- For the client's own choice after the intake, later. Nobody can call it yet, and it only ever speaks for whoever is signed in.
create function app_private.choose_client_avatar(p_preset text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_preset is null or p_preset <> all (app_private.client_avatar_choices()) then return false; end if;
  insert into app_private.client_avatars as a (workspace_id, client_id, preset, chosen_at)
  select c.workspace_id, c.id, p_preset, pg_catalog.clock_timestamp() from public.clients c
  where c.auth_user_id = auth.uid() and c.approval_state = 'approved' and c.deactivated_at is null and c.deletion_state = 'active'
  on conflict (workspace_id, client_id) do update set preset = excluded.preset, chosen_at = excluded.chosen_at;
  return found;
end $$;

-- ── 2. What waits with each coach ────────────────────────────────────────────────────────────────────────────────
-- One definition with Priorities: its own rows, so the oldest one of a client and a kind stands for them there and here.
create function app_private.wo_team_waits(p_workspace_id uuid, p_actor uuid, p_kind text, p_search text)
returns table (kind text, coach_id uuid, client_id uuid, name text, handle text, ref uuid, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.kind, r.coach_id, r.client_id, r.name, r.handle, r.ref, r.at
  from app_private.wo_priorities_rows(p_workspace_id, p_actor, p_search, false) r
  where r.kind in ('checkin', 'plan', 'swap') and (p_kind is null or r.kind = p_kind)
$$;
create function app_private.wo_team_allowed(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_workspace_id is not null
    and app_private.current_staff_role() is not distinct from 'workspace_owner'::public.staff_role
    and app_private.has_workspace_access(p_workspace_id, 'coaching_work')
$$;

-- p_item: a check-in somebody came for by address, or just recorded. Its state comes from the same rows: `waiting` is on
-- the list, `older` means an older one of the same client goes first, `reviewed` says by whom, `closed` is none of these
-- (under a dispute, or no longer anybody's work) and can only be read in the client's file.
create function public.wo_team_work(p_workspace_id uuid, p_kind text default null, p_search text default null, p_item uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = 'off' as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := pg_catalog.statement_timestamp();
  since timestamptz := ((sampled at time zone 'Africa/Cairo')::date - 6)::timestamp at time zone 'Africa/Cairo';
  each_ integer := case when p_kind is null then 10 else 9 end;
  result jsonb;
begin
  if not app_private.wo_team_allowed(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_kind not in ('checkin', 'plan', 'swap') or pg_catalog.char_length(p_search) > 80 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  with waits as materialized (
    select * from app_private.wo_team_waits(p_workspace_id, actor, p_kind, p_search)
  ), item as materialized (
    select a.id, a.client_id, f.reported_at, f.reported_by
    from public.form_assignments a
    join app_private.form_assignment_policies y on y.workspace_id = a.workspace_id and y.id = a.policy_id and y.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.checkin_followups f on f.workspace_id = a.workspace_id and f.assignment_id = a.id
    where p_item is not null and a.workspace_id = p_workspace_id and a.id = p_item
  ), coaches as materialized (
    select m.user_id as id, p.display_name as name, p.look
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null and m.user_id <> actor
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), carried as materialized (
    select x.trainer_user_id as id, count(*)::integer as n
    from (select distinct on (a.client_id) a.client_id, a.trainer_user_id
      from public.client_trainer_assignments a
      join coaches t on t.id = a.trainer_user_id
      where a.workspace_id = p_workspace_id and a.ended_at is null
      order by a.client_id, a.assigned_at desc, a.id desc) x
    join public.clients c on c.workspace_id = p_workspace_id and c.id = x.client_id
    where c.approval_state = 'approved' and c.deletion_state = 'active'
    group by x.trainer_user_id
  ), counted as materialized (
    select w.coach_id, w.kind, count(*)::integer as n,
      count(*) filter (where w.kind = 'checkin' and w.at < sampled - interval '24 hours')::integer as late, min(w.at) as oldest
    from waits w group by w.coach_id, w.kind
  ), placed as (
    select w.*,
      pg_catalog.row_number() over (partition by w.coach_id order by w.at, w.client_id, w.kind) as in_all,
      pg_catalog.row_number() over (partition by w.coach_id, w.kind order by w.at, w.client_id) as in_kind
    from waits w
  ), first_rows as (
    select p.coach_id, jsonb_agg(jsonb_build_object('kind', p.kind, 'ref', p.ref, 'client', p.client_id,
        'name', p.name, 'handle', p.handle, 'at', p.at) order by p.at, p.client_id, p.kind) as items
    from placed p where p.in_all <= each_ or p.in_kind <= each_ or (p.kind = 'checkin' and p.client_id = (select i.client_id from item i))
    group by p.coach_id
  ), recent as materialized (
    select cc.trainer_user_id as id, count(*)::integer as n, count(*) filter (where f.state = 'rejected')::integer as rejected
    from app_private.checkin_followups f
    join public.form_assignments a on a.workspace_id = f.workspace_id and a.id = f.assignment_id
    left join lateral (select x.trainer_user_id from public.client_trainer_assignments x
      join coaches t on t.id = x.trainer_user_id
      where x.workspace_id = a.workspace_id and x.client_id = a.client_id and x.ended_at is null
      order by x.assigned_at desc, x.id desc limit 1) cc on true
    where p_kind = 'checkin' and f.workspace_id = p_workspace_id and f.reported_at >= since
    group by cc.trainer_user_id
  ), groups as (
    select c.id, c.name, c.look, coalesce(k.n, 0) as clients from coaches c left join carried k on k.id = c.id
    union all select null, null, null, 0
  )
  select jsonb_build_object('status', 'ok', 'as_of', sampled,
    'unsent', (select count(distinct u.client_id)::integer from app_private.wo_priorities_unsent(p_workspace_id, sampled) u),
    'coaches', coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'look', g.look, 'clients', g.clients,
        'kinds', coalesce((select jsonb_object_agg(n.kind, jsonb_build_object('count', n.n, 'late', n.late, 'oldest', n.oldest))
          from counted n where n.coach_id is not distinct from g.id), '{}'::jsonb),
        'items', coalesce((select r.items from first_rows r where r.coach_id is not distinct from g.id), '[]'::jsonb),
        'reviewed', coalesce((select r.n from recent r where r.id is not distinct from g.id), 0),
        'rejected', coalesce((select r.rejected from recent r where r.id is not distinct from g.id), 0))
      order by (select min(n.oldest) from counted n where n.coach_id is not distinct from g.id) nulls last,
        g.clients desc, g.name, g.id), '[]'::jsonb),
    'item', (select jsonb_build_object('client', i.client_id,
        'state', case when i.reported_at is not null then 'reviewed'
          when exists (select 1 from waits w where w.kind = 'checkin' and w.ref = i.id) then 'waiting'
          when exists (select 1 from waits w where w.kind = 'checkin' and w.client_id = i.client_id) then 'older'
          else 'closed' end,
        'at', i.reported_at, 'you', i.reported_by is not distinct from actor, 'by', case when q.role <> 'platform_owner' then q.display_name end,
        'lifter', coalesce(q.role = 'platform_owner', false))
      from item i left join public.staff_profiles q on q.user_id = i.reported_by))
  into result from groups g;
  return result;
end $$;

-- The rest of one coach's list, after the last one that is already there. p_coach null: clients without a coach.
create function public.wo_team_work_rows(p_workspace_id uuid, p_coach uuid, p_kind text default null, p_search text default null,
  p_after_at timestamptz default null, p_after_client uuid default null, p_after_kind text default null, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = 'off' as $$
declare result jsonb;
begin
  if not app_private.wo_team_allowed(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_kind not in ('checkin', 'plan', 'swap') or pg_catalog.char_length(p_search) > 80 or p_limit is null or p_limit not between 1 and 100
    or (p_after_at is null) <> (p_after_client is null) or (p_after_at is null) <> (p_after_kind is null) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'ref', x.ref, 'client', x.client_id, 'name', x.name,
    'handle', x.handle, 'at', x.at) order by x.at, x.client_id, x.kind), '[]'::jsonb) into result
  from (select * from app_private.wo_team_waits(p_workspace_id, auth.uid(), p_kind, p_search) w
    where w.coach_id is not distinct from p_coach
      and (p_after_at is null or (w.at, w.client_id, w.kind) > (p_after_at, p_after_client, p_after_kind))
    order by w.at, w.client_id, w.kind limit p_limit) x;
  return jsonb_build_object('status', 'ok', 'items', result);
end $$;

-- ── 3. Recorded in the last seven Cairo days, today included ─────────────────────────────────────────────────────
-- A follow-up the platform owner did not accept says so and why. It is history: it never waits again and is never on time.
create function public.wo_checkins_reviewed(p_workspace_id uuid, p_coach uuid, p_before timestamptz default null,
  p_before_ref uuid default null, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  since timestamptz := ((pg_catalog.statement_timestamp() at time zone 'Africa/Cairo')::date - 6)::timestamp at time zone 'Africa/Cairo';
  result jsonb;
begin
  if not app_private.wo_team_allowed(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_limit is null or p_limit not between 1 and 50 or (p_before is null) <> (p_before_ref is null) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('ref', x.assignment_id, 'client', x.client_id, 'name', x.name, 'at', x.reported_at,
      'sent', x.submitted_at,
      'state', case when x.state = 'rejected' then 'rejected' when x.reported_at <= x.submitted_at + interval '24 hours' then 'onTime' else 'late' end,
      'reason', case when x.state = 'rejected' then x.reason end,
      'you', x.reported_by is not distinct from actor,
      -- The platform owner is told as LIFTER. Somebody whose account is gone has no name and is not called LIFTER.
      'by', x.reviewer, 'lifter', coalesce(x.reviewer_role = 'platform_owner', false))
    order by x.reported_at desc, x.assignment_id desc), '[]'::jsonb) into result
  from (
    select f.*, a.client_id, c.name, s.submitted_at, q.role as reviewer_role,
      case when q.role <> 'platform_owner' then q.display_name end as reviewer
    from app_private.checkin_followups f
    join public.form_assignments a on a.workspace_id = f.workspace_id and a.id = f.assignment_id
    join app_private.form_submissions s on s.workspace_id = f.workspace_id and s.assignment_id = f.assignment_id
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    left join public.staff_profiles q on q.user_id = f.reported_by
    left join lateral (select t.trainer_user_id from public.client_trainer_assignments t
      join public.workspace_memberships m on m.workspace_id = t.workspace_id and m.user_id = t.trainer_user_id and m.revoked_at is null
      join public.staff_profiles p on p.user_id = t.trainer_user_id and p.role = 'trainer'::public.staff_role
      where t.workspace_id = a.workspace_id and t.client_id = a.client_id and t.ended_at is null and t.trainer_user_id <> actor
        and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = t.trainer_user_id)
      order by t.assigned_at desc, t.id desc limit 1) cc on true
    where f.workspace_id = p_workspace_id and f.reported_at >= since and cc.trainer_user_id is not distinct from p_coach
      and (p_before is null or (f.reported_at, f.assignment_id) < (p_before, p_before_ref))
    order by f.reported_at desc, f.assignment_id desc limit p_limit) x;
  return jsonb_build_object('status', 'ok', 'items', result);
end $$;

-- ── 4. One published month ───────────────────────────────────────────────────────────────────────────────────────
-- The numbers are the public ones: they count only the names that may be shown now, as clients see them. A place whose
-- owner may not be shown keeps its line without number, name, drawing or rule, and nothing says why. A rule is told only
-- between two shown neighbours. Whoever opted out is told by no reason, only as one of `hidden`.
create function public.wo_leaderboard_month(p_workspace_id uuid, p_month text default null, p_after integer default 0, p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = 'off' as $$
declare pub public.leaderboard_publications%rowtype; months jsonb; places jsonb; total integer; named integer; outside jsonb; hidden integer;
begin
  if auth.uid() is null or p_workspace_id is null
    or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, null) then
    return '{"status":"not_permitted"}'::jsonb;
  end if;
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

do $$
declare f text;
begin
  foreach f in array array[
    'app_private.client_avatar_defaults()', 'app_private.client_avatar_choices()', 'app_private.any_client_avatar()',
    'app_private.give_client_avatar()', 'app_private.drop_client_avatar()', 'app_private.choose_client_avatar(text)',
    'app_private.wo_team_waits(uuid,uuid,text,text)', 'app_private.wo_team_allowed(uuid)',
    'public.wo_team_work(uuid,text,text,uuid)',
    'public.wo_team_work_rows(uuid,uuid,text,text,timestamptz,uuid,text,integer)',
    'public.wo_checkins_reviewed(uuid,uuid,timestamptz,uuid,integer)',
    'public.wo_leaderboard_month(uuid,text,integer,integer)'
  ] loop
    execute pg_catalog.format('alter function %s owner to postgres', f);
    execute pg_catalog.format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if f like 'public.%' then execute pg_catalog.format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
