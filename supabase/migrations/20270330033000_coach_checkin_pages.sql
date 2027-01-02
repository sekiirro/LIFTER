-- The coach's Check-ins page and My work (owner's decision 20, 2026-12-30): a coach sees every check-in of the gym they are in,
-- a page at a time, with their own clients marked and an optional filter; what is called theirs is counted for them alone.
--   1. app_private.coach_checkins: every weekly check-in of one gym as one coach reads it, no answers
--   2. public.coach_checkin_page: totals, one page of rows and the deadline chart, for the gym or for own clients
--   3. public.coach_checkin_open: one check-in with its answers, the one before it, and the next in the queue
--   4. public.coach_my_work: own clients, own open work and own follow-ups of a month
-- "Mine" is a client whose coach I am now, as in Today and Priorities. Done and on time look back: the coach when it was sent.
-- Nothing that exists is changed. Only a coach of the gym may ask. No phone, no other coach's name or id leaves here.

create function app_private.coach_checkins(p_workspace_id uuid, p_actor uuid, p_from date, p_to date, p_search text)
returns table (
  id uuid, client_id uuid, name text, telegram text, mine boolean, found boolean, week date,
  scheduled_at timestamptz, submitted_at timestamptz, due_at timestamptz, reviewed_at timestamptz,
  form_status text, rejected text, tab text, bucket text, slot text
) language plpgsql stable security definer set search_path = '' set jit = off set plan_cache_mode = 'force_custom_plan' as $$
declare
  sampled timestamptz := statement_timestamp();
  needle text := nullif(btrim(app_private.normalize_search_text_v2(ltrim(btrim(coalesce(p_search, '')), '@'))), '');
  handle text := nullif(lower(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  digits text := nullif(regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g'), '');
  own uuid[];
begin
  select array_agg(a.client_id) into own
  from public.client_trainer_assignments a
  join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
    and m.user_id = a.trainer_user_id and m.revoked_at is null
  where a.workspace_id = p_workspace_id and a.trainer_user_id = p_actor and a.ended_at is null
    and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = p_actor);
  return query
  with disputed as materialized (
    select distinct d.assignment_id from app_private.workforce_checkin_disputes d
    left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
    where d.workspace_id = p_workspace_id and r.id is null
  ), refused as materialized (
    -- As rejected_checkin_followups: a coach learns of it for their own follow-up or their own client.
    select f.assignment_id, coalesce(f.reason, '') as reason, f.reported_by
    from app_private.checkin_followups f where f.workspace_id = p_workspace_id and f.state = 'rejected'
  ), people as materialized (
    select c.id, c.name, c.telegram_username as telegram, c.id = any (coalesce(own, '{}')) as mine,
      handle is null
        or (needle is not null and position(needle in app_private.normalize_search_text_v2(c.name)) > 0)
        or position(handle in lower(coalesce(c.username_normalized, ''))) > 0
        or position(handle in lower(coalesce(c.telegram_username, ''))) > 0
        or (length(digits) >= 4 and position(ltrim(digits, '0') in regexp_replace(coalesce(c.phone_e164, ''), '[^0-9]', '', 'g')) > 0) as found
    from public.clients c where c.workspace_id = p_workspace_id
  ), weeks as (
    select a.id, a.client_id, k.name, k.telegram, k.mine, k.found, substring(a.occurrence_key from 16)::date as week,
      a.created_at as scheduled_at, s.assignment_id is not null as sent, s.submitted_at, s.submitted_at + interval '24 hours' as due_at,
      t.occurred_at as reviewed_at, a.client_deadline_at, d.assignment_id is not null as disputed,
      case when r.reported_by = p_actor or k.mine then r.reason end as rejected
    from app_private.form_assignment_policies p
    join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
    join people k on k.id = a.client_id
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.workforce_checkin_transitions t on t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
    left join disputed d on d.assignment_id = a.id
    left join refused r on r.assignment_id = a.id
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin'
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  )
  select w.id, w.client_id, w.name, w.telegram, w.mine, w.found, w.week, w.scheduled_at, w.submitted_at, w.due_at, w.reviewed_at,
    case
      when w.week > (sampled at time zone 'Africa/Cairo')::date then 'Scheduled'
      when not w.sent and w.client_deadline_at <= sampled then 'Client Overdue'
      when not w.sent then 'Awaiting Client'
      else 'Submitted' end,
    w.rejected,
    case when w.disputed then 'disputed' when w.reviewed_at is not null then 'done' when w.sent then 'review' else 'waiting' end,
    case
      when w.disputed then 'disputed'
      when not w.sent then 'missing'
      when w.reviewed_at is not null then case when w.reviewed_at <= w.due_at and w.rejected is null then 'onTime' else 'late' end
      when sampled > w.due_at then 'overdue' else 'awaiting' end,
    case
      when w.disputed or not w.sent or w.reviewed_at is not null then null
      when w.due_at <= sampled - interval '72 hours' then 'o72'
      when w.due_at <= sampled - interval '24 hours' then 'o24'
      when w.due_at < sampled then 'o0'
      when w.due_at <= sampled + interval '6 hours' then 'h6'
      when w.due_at <= sampled + interval '12 hours' then 'h12'
      else 'h24' end
  from weeks w
  -- Whatever waits for a review is there however old it is; the rest is the period the page speaks of.
  where w.week between p_from and p_to or (w.sent and w.reviewed_at is null);
end $$;
alter function app_private.coach_checkins(uuid,uuid,date,date,text) owner to postgres;
revoke all on function app_private.coach_checkins(uuid,uuid,date,date,text) from public, anon, authenticated, service_role;

create function app_private.is_coach_of(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_workspace_id is not null
    and app_private.current_staff_role() is not distinct from 'trainer'::public.staff_role
    and app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
$$;
alter function app_private.is_coach_of(uuid) owner to postgres;
revoke all on function app_private.is_coach_of(uuid) from public, anon, authenticated, service_role;

create function public.coach_checkin_page(
  p_workspace_id uuid, p_mine boolean default false, p_view text default 'review', p_search text default null,
  p_sort text default 'urgent', p_limit integer default 8, p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  answer jsonb;
begin
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_mine is null or p_view is null or p_sort is null or p_limit is null or p_offset is null
    or p_view not in ('review','waiting','done','disputed','all','onTime','late','overdue','awaiting','missing','o72','o24','o0','h6','h12','h24')
    or p_sort not in ('urgent','newest','oldest','name')
    or p_limit not between 1 and 100 or p_offset not between 0 and 1000000 or length(coalesce(p_search, '')) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  with every as materialized (
    select * from app_private.coach_checkins(p_workspace_id, auth.uid(), today - 90, today + 14, p_search)
  ), scope as materialized (
    select * from every where not p_mine or mine
  ), chosen as materialized (
    select s.* from scope s where s.found and (p_view = 'all' or p_view in (s.tab, s.bucket, s.slot))
  ), page as (
    select c.*, row_number() over () as n from (
      select * from chosen c
      order by
        case when p_sort = 'urgent' then case c.tab when 'review' then 0 when 'waiting' then 1 else 2 end end,
        case when p_sort = 'urgent' and c.tab = 'review' then c.due_at end,
        case when p_sort = 'urgent' then coalesce(c.submitted_at, c.scheduled_at) end desc,
        case when p_sort = 'newest' then c.submitted_at end desc nulls last,
        case when p_sort = 'oldest' then c.submitted_at end nulls last,
        lower(c.name), c.id
      limit p_limit offset p_offset
    ) c
  ), line as (
    select s.*, row_number() over (partition by s.slot order by s.due_at, s.id) as n from scope s where s.slot is not null
  )
  select jsonb_build_object(
    'status', 'ok',
    'open', (select jsonb_build_object('gym', count(*) filter (where e.tab = 'review'), 'mine', count(*) filter (where e.tab = 'review' and e.mine)) from every e),
    'buckets', (select coalesce(jsonb_object_agg(b.bucket, b.n), '{}') from (select s.bucket, count(*) as n from scope s group by 1) b),
    'tabs', (select coalesce(jsonb_object_agg(b.tab, b.n), '{}') from (select s.tab, count(*) as n from scope s where s.found group by 1) b),
    'total', (select count(*) from chosen),
    'slots', (select coalesce(jsonb_object_agg(b.slot, b.n), '{}') from (select s.slot, count(*) as n from scope s where s.slot is not null group by 1) b),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'slot', l.slot, 'submitted_at', l.submitted_at, 'mine', l.mine)
      order by l.due_at, l.id), '[]') from line l where l.n <= 12),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'client_id', g.client_id, 'name', g.name, 'telegram', g.telegram,
      'mine', g.mine, 'scheduled_at', g.scheduled_at, 'submitted_at', g.submitted_at, 'reviewed_at', g.reviewed_at,
      'form_status', g.form_status, 'tab', g.tab, 'rejected', g.rejected) order by g.n), '[]') from page g)
  ) into answer;
  return answer;
end $$;
alter function public.coach_checkin_page(uuid,boolean,text,text,text,integer,integer) owner to postgres;
revoke all on function public.coach_checkin_page(uuid,boolean,text,text,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_checkin_page(uuid,boolean,text,text,text,integer,integer) to authenticated;

create function public.coach_checkin_open(p_workspace_id uuid, p_assignment_id uuid, p_mine boolean default false, p_search text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  found jsonb;
  earlier uuid;
begin
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_id is null or p_mine is null or length(coalesce(p_search, '')) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  with every as materialized (
    select * from app_private.coach_checkins(p_workspace_id, auth.uid(), '-infinity', 'infinity', p_search)
  ), me as (
    select * from every e where e.id = p_assignment_id
  ), queue as (
    select e.id, e.name, e.due_at from every e where e.tab = 'review' and e.found and (not p_mine or e.mine) and e.id <> p_assignment_id
  ), next as (
    -- The one after this in the queue, oldest first; after the last one it begins again.
    select q.id, q.name from queue q left join me on true
    order by (me.tab is not distinct from 'review' and (q.due_at, q.id) < (me.due_at, me.id)), q.due_at, q.id limit 1
  )
  select jsonb_build_object('status', 'ok',
      'row', jsonb_build_object('id', m.id, 'client_id', m.client_id, 'name', m.name, 'telegram', m.telegram, 'mine', m.mine,
        'scheduled_at', m.scheduled_at, 'submitted_at', m.submitted_at, 'reviewed_at', m.reviewed_at,
        'form_status', m.form_status, 'tab', m.tab, 'rejected', m.rejected),
      'next', (select jsonb_build_object('id', n.id, 'name', n.name) from next n),
      'history', (select coalesce(jsonb_agg(h.v order by h.week desc), '[]') from (
        select e.week, jsonb_build_object('id', e.id, 'scheduled_at', e.scheduled_at, 'submitted_at', e.submitted_at,
          'reviewed_at', e.reviewed_at, 'form_status', e.form_status, 'tab', e.tab, 'rejected', e.rejected) as v
        from every e where e.client_id = m.client_id and e.id <> m.id and e.week <= today order by e.week desc, e.id limit 6) h)),
    (select e.id from every e where e.client_id = m.client_id and e.week < m.week and e.submitted_at is not null order by e.week desc, e.id limit 1)
  into found, earlier from me m;
  if found is null then return '{"status":"gone"}'::jsonb; end if;
  found := found || jsonb_build_object(
    'answers', public.read_form_answer(p_workspace_id, p_assignment_id),
    'previous', case when earlier is not null and (found->'row'->>'submitted_at') is not null
      then jsonb_build_object('id', earlier, 'answers', public.read_form_answer(p_workspace_id, earlier)) end);
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return found;
end $$;
alter function public.coach_checkin_open(uuid,uuid,boolean,text) owner to postgres;
revoke all on function public.coach_checkin_open(uuid,uuid,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.coach_checkin_open(uuid,uuid,boolean,text) to authenticated;

create function public.coach_my_work(p_workspace_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  opens timestamptz;
  answer jsonb;
begin
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  opens := app_private.f23_cairo_date_start(p_month);
  with own as materialized (
    select a.client_id from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    where a.workspace_id = p_workspace_id and a.trainer_user_id = actor and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor)
  ), stands as (
    -- The five parts of "My clients", as the client list names them (72 hours are "ending soon").
    select case
        when c.approval_state = 'pending-approval' or e.status = 'awaiting_activation' then 'waiting'
        when e.status in ('expired', 'refunded') then 'expired'
        when e.status = 'frozen' then 'frozen'
        when e.status = 'active' and app_private.f23_cairo_date_start(e.end_exclusive) <= sampled + interval '72 hours' then 'expiring'
        else 'active' end as part, count(*) as n
    from own o
    join public.clients c on c.workspace_id = p_workspace_id and c.id = o.client_id
    left join app_private.client_entitlements(array[p_workspace_id], today) e on e.workspace_id = c.workspace_id and e.client_id = c.id
    group by 1
  ), checkins as materialized (
    select * from app_private.coach_checkins(p_workspace_id, actor, p_month, (p_month + interval '1 month')::date - 1, null)
  ), work as (
    select 'checkin' as kind, k.due_at from checkins k where k.tab = 'review' and k.mine
    union all
    select 'plan', w.due_at from app_private.wo_priorities_work(p_workspace_id) w where w.kind = 'plan' and w.client_id in (select client_id from own)
    union all
    select 'swap', null from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.status = 'open' and q.client_id in (select client_id from own)
  ), looked as materialized (
    select k.tab, k.bucket, k.reviewed_at from checkins k
    where k.submitted_at is not null and k.week between p_month and (p_month + interval '1 month')::date - 1
      and actor = (select h.trainer_user_id from public.client_trainer_assignments h
        where h.workspace_id = p_workspace_id and h.client_id = k.client_id
          and h.assigned_at <= k.submitted_at and (h.ended_at is null or h.ended_at > k.submitted_at)
        order by h.assigned_at desc, h.id desc limit 1)
  ), weeks as (
    select least(4, greatest(0, floor(extract(epoch from (l.reviewed_at - opens)) / 604800)))::integer as i,
      count(*) as done, count(*) filter (where l.bucket = 'onTime') as on_time
    from looked l where l.tab = 'done' group by 1
  )
  select jsonb_build_object('status', 'ok',
    'clients', (select coalesce(jsonb_object_agg(s.part, s.n), '{}') from stands s),
    'open', (select jsonb_build_object('checkin', count(*) filter (where kind = 'checkin'), 'plan', count(*) filter (where kind = 'plan'),
      'swap', count(*) filter (where kind = 'swap'), 'overdue', count(*) filter (where due_at < sampled)) from work),
    'month', (select jsonb_build_object('sent', count(*), 'done', count(*) filter (where tab = 'done'),
      'on_time', count(*) filter (where tab = 'done' and bucket = 'onTime')) from looked),
    'opens', opens,
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('i', w.i, 'done', w.done, 'on_time', w.on_time) order by w.i), '[]') from weeks w)
  ) into answer;
  return answer;
end $$;
alter function public.coach_my_work(uuid,date) owner to postgres;
revoke all on function public.coach_my_work(uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.coach_my_work(uuid,date) to authenticated;
notify pgrst, 'reload schema';
