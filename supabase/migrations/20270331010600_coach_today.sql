-- T02-B R1-R4 and the answer after a finished task. One source of a coach's personal work: responsibility windows (T02-A)
-- plus the items that have no window (same rules as coach_my_work, which reads this source from 20270331010700 on).
-- No colleague id or name, no money, no answers (except the preview, gate A).

create type app_private.coach_item as (
  kind text, ref uuid, client_id uuid, due_at timestamptz, sent_at timestamptz,
  began_at timestamptz, began_because text, fresh boolean, prepared boolean
);
alter type app_private.coach_item owner to postgres;

create function app_private.coach_own_clients(p_workspace_id uuid, p_actor uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.client_id from public.client_trainer_assignments a
  join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
    and m.user_id = a.trainer_user_id and m.revoked_at is null
  where a.workspace_id = p_workspace_id and a.trainer_user_id = p_actor and a.ended_at is null
    and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = p_actor)
$$;

-- One rule for an open check-in, for the whole gym (the queue) or for one coach (p_mine: every number). Planned anew each
-- time, so that the coach's own read still goes by their index.
create function app_private.coach_checkin_gym(p_workspace_id uuid, p_actor uuid, p_mine boolean, p_ref uuid default null)
returns table(item app_private.coach_item, mine boolean, assigned boolean)
language plpgsql stable security definer set search_path = '' set jit = off set plan_cache_mode = 'force_custom_plan' as $$
begin
  return query
  with own as materialized (select app_private.coach_own_clients(p_workspace_id, p_actor) as client_id)
  select row('checkin', rw.task_id, rw.client_id, rw.deadline_at, s.submitted_at, rw.started_at,
      case when rw.start_reason = 'migration_backfill' then 'sent' else rw.start_reason end,
      rw.start_reason in ('transfer', 'no_coach_before'), false)::app_private.coach_item,
    coalesce(rw.responsible_trainer_id = p_actor, false), rw.responsible_trainer_id is not null
  from app_private.responsibility_windows rw
  join public.form_assignments a on a.workspace_id = rw.workspace_id and a.id = rw.task_id
  left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.ended_at is null
    and (not p_mine or rw.responsible_trainer_id = p_actor) and (p_ref is null or rw.task_id = p_ref)
    and not exists (
      select 1 from app_private.workforce_checkin_disputes d
      left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
      where d.workspace_id = rw.workspace_id and d.assignment_id = rw.task_id and r.id is null)
  union all
  select row('checkin', a.id, a.client_id, s.submitted_at + interval '24 hours', s.submitted_at, null, null, false, false)::app_private.coach_item,
    a.client_id in (select o.client_id from own o),
    app_private.current_assigned_trainer(a.workspace_id, a.client_id) is not null
  from app_private.form_assignment_policies p
  join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
  join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin'
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and (not p_mine or a.client_id in (select o.client_id from own o)) and (p_ref is null or a.id = p_ref)
    and not exists (select 1 from app_private.responsibility_windows rw
      where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id)
    and not exists (select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id = p_workspace_id and t.assignment_id = a.id and t.status = 'Followed Up')
    and not exists (
      select 1 from app_private.workforce_checkin_disputes d
      left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
      where d.workspace_id = p_workspace_id and d.assignment_id = a.id and r.id is null);
end $$;

create function app_private.coach_checkin_items(p_workspace_id uuid, p_actor uuid) returns setof app_private.coach_item
language sql stable security definer set search_path = '' as $$
  select (g.item).* from app_private.coach_checkin_gym(p_workspace_id, p_actor, true) g
$$;

create function app_private.coach_plan_items(p_workspace_id uuid, p_actor uuid) returns setof app_private.coach_item
language sql stable security definer set search_path = '' as $$
  select distinct on (x.client_id)
    'plan'::text, x.ref, x.client_id, x.due_at, x.sent_at, x.began_at, x.began_because, x.fresh, false
  from (
    select coalesce(rw.source_assignment_id, rw.task_id) as ref, rw.client_id, rw.deadline_at as due_at,
      s.submitted_at as sent_at, rw.started_at as began_at,
      case when rw.start_reason in ('sent', 'migration_backfill') then 'plan_start' else rw.start_reason end as began_because,
      rw.start_reason in ('transfer', 'no_coach_before') as fresh
    from app_private.responsibility_windows rw
    join public.clients c on c.workspace_id = rw.workspace_id and c.id = rw.client_id
    left join app_private.form_submissions s on s.workspace_id = rw.workspace_id and s.assignment_id = rw.source_assignment_id
    where rw.workspace_id = p_workspace_id and rw.task_kind = 'initial_plan' and rw.ended_at is null
      and rw.responsible_trainer_id = p_actor
    union all
    select a.id, a.client_id, sla.deadline_at, s.submitted_at, null::timestamptz, null::text, false
    from app_private.form_submission_slas sla
    join public.form_assignments a on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where sla.workspace_id = p_workspace_id
      and a.client_id in (select app_private.coach_own_clients(p_workspace_id, p_actor))
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not exists (select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id and rw.task_kind = 'initial_plan' and rw.source_assignment_id = a.id)
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at))
  ) x
  order by x.client_id, x.sent_at, x.ref
$$;

create function app_private.coach_food_items(p_workspace_id uuid, p_actor uuid) returns setof app_private.coach_item
language sql stable security definer set search_path = '' as $$
  select 'food'::text, q.id, q.client_id, null::timestamptz, q.created_at, null::timestamptz, null::text, false,
    q.prepared_at is not null
  from public.food_replacement_requests q
  where q.workspace_id = p_workspace_id and q.status = 'open'
    and q.client_id in (select app_private.coach_own_clients(p_workspace_id, p_actor))
$$;

create function app_private.coach_work_items(p_workspace_id uuid, p_actor uuid) returns setof app_private.coach_item
language sql stable security definer set search_path = '' as $$
  select * from app_private.coach_checkin_items(p_workspace_id, p_actor)
  union all select * from app_private.coach_plan_items(p_workspace_id, p_actor)
  union all select * from app_private.coach_food_items(p_workspace_id, p_actor)
$$;

-- What this coach finished since p_since: sent_at holds the moment it was finished.
create function app_private.coach_done_items(p_workspace_id uuid, p_actor uuid, p_since timestamptz)
returns setof app_private.coach_item language sql stable security definer set search_path = '' as $$
  select 'checkin'::text, t.assignment_id, a.client_id, null::timestamptz, t.occurred_at, null::timestamptz, null::text, false, false
  from app_private.workforce_checkin_transitions t
  join public.form_assignments a on a.workspace_id = t.workspace_id and a.id = t.assignment_id
  where t.workspace_id = p_workspace_id and t.status = 'Followed Up' and t.actor_user_id = p_actor and t.occurred_at >= p_since
    and not exists (select 1 from app_private.checkin_followups f
      where f.workspace_id = t.workspace_id and f.assignment_id = t.assignment_id and f.state = 'rejected')
  union all
  (select distinct on (d.client_id)
    'plan'::text, coalesce(i.ref, d.client_id), d.client_id, null::timestamptz, d.delivered_at, null::timestamptz, null::text, false, false
  from public.plan_deliveries d
  left join lateral (
    select a.id as ref from public.form_assignments a
    where a.workspace_id = d.workspace_id and a.client_id = d.client_id
      and a.occurrence_key in ('initial:' || d.client_id::text, 'initial')
    order by a.id limit 1) i on true
  where d.workspace_id = p_workspace_id and d.delivered_by = p_actor and d.delivered_at >= p_since
    and not exists (select 1 from public.plan_deliveries e
      where e.workspace_id = d.workspace_id and e.client_id = d.client_id and e.plan_kind = d.plan_kind
        and (e.delivered_at, e.id) < (d.delivered_at, d.id))
  order by d.client_id, d.delivered_at desc)
  union all
  select 'food'::text, q.id, q.client_id, null::timestamptz, q.resolved_at, null::timestamptz, null::text, false, false
  from public.food_replacement_requests q
  where q.workspace_id = p_workspace_id and q.status in ('approved', 'rejected') and q.resolved_by = p_actor
    and q.resolved_at >= p_since
$$;

create function app_private.coach_band(p_due timestamptz, p_now timestamptz, p_day_end timestamptz) returns text
language sql immutable set search_path = '' as $$
  select case when p_due is null then 'undated' when p_due < p_now then 'late' when p_due < p_day_end then 'today' else 'later' end
$$;

create function app_private.coach_names(p_names jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('ar', coalesce(p_names->>'ar', p_names->>'en', '—'), 'en', coalesce(p_names->>'en', p_names->>'ar', '—'))
$$;

create function app_private.coach_food_json(p_workspace_id uuid, p_request uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'food', app_private.coach_names(coalesce(n.entry->'names', n.entry->'snapshot'->'names')),
      'request_text', q.request_text, 'asked_at', q.created_at,
      'state', case when q.prepared_at is null then 'open' else 'prepared' end,
      'plan_id', q.plan_id, 'item_id', q.item_id)
    || case when q.prepared_alternative_id is null then '{}'::jsonb else coalesce((
      select jsonb_build_object('prepared_food', app_private.coach_names(jsonb_build_object('ar', f.name_ar, 'en', f.name_en)))
      from public.plan_drafts d
      cross join lateral jsonb_path_query_first(d.content, '$.** ? (@.id == $a)',
        jsonb_build_object('a', q.prepared_alternative_id::text)) alt
      join public.food_versions f on f.food_id = (alt->>'foodId')::uuid and f.version = (alt->>'foodVersion')::integer
      where d.workspace_id = q.workspace_id and d.plan_id = q.plan_id), '{}'::jsonb) end
  from public.food_replacement_requests q
  left join lateral (
    select c.snapshot_map -> app_private.nutrition_snapshot_map_key(
        i.item->>'foodId', (i.item->>'foodVersion')::integer, i.item->'quantity'->'unit') as entry
    from public.nutrition_plan_version_contents c
    cross join lateral jsonb_path_query_first(c.document, '$.**.items[*] ? (@.id == $i)',
      jsonb_build_object('i', q.item_id)) i(item)
    where c.workspace_id = q.workspace_id and c.revision_id = q.plan_version_id and i.item is not null
  ) n on true
  where q.workspace_id = p_workspace_id and q.id = p_request
$$;

-- What a search for a food finds: the requested food's names, as the plan the client saw wrote them.
create function app_private.coach_food_search(p_workspace_id uuid, p_request uuid) returns text
language sql stable security definer set search_path = '' as $$
  select app_private.normalize_search_text_v2(concat_ws(' ', coalesce(e.entry->'names', e.entry->'snapshot'->'names')->>'ar',
    coalesce(e.entry->'names', e.entry->'snapshot'->'names')->>'en'))
  from public.food_replacement_requests q
  cross join lateral (
    select c.snapshot_map -> app_private.nutrition_snapshot_map_key(
        i.item->>'foodId', (i.item->>'foodVersion')::integer, i.item->'quantity'->'unit') as entry
    from public.nutrition_plan_version_contents c
    cross join lateral jsonb_path_query_first(c.document, '$.**.items[*] ? (@.id == $i)',
      jsonb_build_object('i', q.item_id)) i(item)
    where c.workspace_id = q.workspace_id and c.revision_id = q.plan_version_id and i.item is not null
  ) e
  where q.workspace_id = p_workspace_id and q.id = p_request
$$;

-- The day a check-in belongs to, shown when it has no week number.
create function app_private.coach_day(p_workspace_id uuid, p_assignment_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select substring(a.occurrence_key from 16) from public.form_assignments a
  where a.workspace_id = p_workspace_id and a.id = p_assignment_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
$$;

-- One open item as every list shows it. Asked only for the items of one page.
create function app_private.coach_item_json(p_workspace_id uuid, p_item app_private.coach_item, p_now timestamptz, p_day_end timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', p_item.kind, 'ref', p_item.ref,
      'band', app_private.coach_band(p_item.due_at, p_now, p_day_end), 'due_at', p_item.due_at, 'sent_at', p_item.sent_at,
      'from', coalesce(p_item.began_at, p_item.sent_at), 'began_because', p_item.began_because, 'fresh', p_item.fresh)
    || case p_item.kind
      -- No page shows a week number for a coach's check-in today, so none is made up.
      when 'checkin' then jsonb_build_object('week', null, 'on', app_private.coach_day(p_workspace_id, p_item.ref))
      when 'plan' then jsonb_build_object('began_at', p_item.began_at, 'halves', jsonb_build_object(
        'workout', exists (select 1 from public.plan_deliveries d where d.workspace_id = p_workspace_id
          and d.client_id = p_item.client_id and d.plan_kind = 'workout' and d.delivered_at >= p_item.sent_at),
        'nutrition', exists (select 1 from public.plan_deliveries d where d.workspace_id = p_workspace_id
          and d.client_id = p_item.client_id and d.plan_kind = 'nutrition' and d.delivered_at >= p_item.sent_at)))
      else coalesce(app_private.coach_food_json(p_workspace_id, p_item.ref), '{}'::jsonb) end
$$;

create function app_private.coach_done_json(p_workspace_id uuid, p_item app_private.coach_item) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p_item.kind || ':' || p_item.ref, 'kind', p_item.kind, 'ref', p_item.ref, 'at', p_item.sent_at)
    || case when p_item.kind = 'checkin' then jsonb_build_object('on', app_private.coach_day(p_workspace_id, p_item.ref))
      else '{}'::jsonb end
$$;

create function app_private.coach_people_json(p_workspace_id uuid, p_actor uuid, p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(c.id, jsonb_build_object('name', c.name, 'drawing', a.preset,
      'telegram', c.telegram_username, 'own', o.client_id is not null)), '{}'::jsonb)
  from public.clients c
  left join app_private.client_avatars a on a.workspace_id = c.workspace_id and a.client_id = c.id
  left join app_private.coach_own_clients(p_workspace_id, p_actor) o(client_id) on o.client_id = c.id
  where c.workspace_id = p_workspace_id and c.id = any(p_ids)
$$;

-- The order of every list: longest overdue, nearest deadline, undated by age, then id. Finished work: latest first.
create function app_private.coach_keys(p_items app_private.coach_item[], p_done boolean)
returns table(item app_private.coach_item, k1 numeric, k2 numeric, k3 text)
language sql immutable set search_path = '' as $$
  select i,
    case when p_done then -extract(epoch from i.sent_at) else coalesce(extract(epoch from i.due_at), 1000000000000000) end,
    case when p_done or i.due_at is not null then 0 else extract(epoch from i.sent_at) end,
    i.kind || ':' || i.ref
  from unnest(p_items) i
$$;

-- Each client once, at the place of their most urgent asked item. `more` and `others` always tell everything the client
-- still owes this coach (p_owed), whatever was asked. R2's people and R3 by client are this one query.
create function app_private.coach_by_client(p_asked app_private.coach_item[], p_owed app_private.coach_item[], p_done boolean)
returns table(client_id uuid, k1 numeric, k2 numeric, k3 text, lead app_private.coach_item, more app_private.coach_item[], others jsonb)
language sql immutable set search_path = '' as $$
  with head as (
    select distinct on ((x.item).client_id) (x.item).client_id as client, x.item, x.k1, x.k2, x.k3
    from app_private.coach_keys(p_asked, p_done) x
    order by (x.item).client_id, x.k1, x.k2, x.k3
  ), rest as (
    -- A finished item is never "the same" as an open one: a plan with one half delivered is both.
    select h.client, o.item, row_number() over (partition by h.client order by o.k1, o.k2, o.k3) as n
    from head h
    join app_private.coach_keys(p_owed, false) o on (o.item).client_id = h.client and (p_done or o.k3 <> h.k3)
  ), kinds as (
    select s.client, jsonb_object_agg(s.kind, s.n) as others
    from (select r.client, (r.item).kind as kind, count(*) as n from rest r group by 1, 2) s group by s.client
  )
  select h.client, h.k1, h.k2, h.k3, h.item,
    array(select m.item from rest m where m.client = h.client and m.n <= 3 order by m.n),
    coalesce(k.others, '{}'::jsonb)
  from head h left join kinds k on k.client = h.client
$$;

create function app_private.coach_summary_gym(p_workspace_id uuid, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  sampled timestamptz := statement_timestamp();
  unread bigint; n bigint; late_n bigint;
  counts jsonb := '{}'; sources jsonb := '{}';
  open_n bigint := 0; late_all bigint := 0; broken boolean := false;
  part text;
begin
  foreach part in array array['checkin', 'plan', 'food'] loop
    begin
      if part = 'checkin' then
        select count(*), count(*) filter (where i.due_at < sampled) into n, late_n from app_private.coach_checkin_items(p_workspace_id, p_actor) i;
      elsif part = 'plan' then
        select count(*), count(*) filter (where i.due_at < sampled) into n, late_n from app_private.coach_plan_items(p_workspace_id, p_actor) i;
      else
        select count(*), count(*) filter (where i.due_at < sampled) into n, late_n from app_private.coach_food_items(p_workspace_id, p_actor) i;
      end if;
      counts := counts || jsonb_build_object(part, n);
      sources := sources || jsonb_build_object(part, 'ok');
      open_n := open_n + n;
      late_all := late_all + late_n;
    exception when others then
      counts := counts || jsonb_build_object(part, null);
      sources := sources || jsonb_build_object(part, 'failed');
      broken := true;
    end;
  end loop;
  begin
    -- read_staff_notices' own predicates, over every unread notice of the gym.
    select count(*) into unread from app_private.staff_inbox_notices x
    where x.workspace_id = p_workspace_id and x.recipient_user_id = p_actor and x.dismissed_at is null and x.read_at is null
      and (x.notice_kind not in ('plan_due_soon', 'plan_overdue', 'checkin_due_soon', 'checkin_overdue')
        or app_private.current_assigned_trainer(x.workspace_id, x.client_id) = p_actor
        or exists (select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = x.workspace_id and rw.source_assignment_id = x.source_key
            and rw.responsible_trainer_id = p_actor and rw.ended_at is null));
  exception when others then
    unread := null;
  end;
  return jsonb_build_object('ws', p_workspace_id, 'unread', unread,
      'open', case when broken then null else open_n end, 'late', case when broken then null else late_all end,
      'sources', sources) || counts;
end $$;

create function public.coach_work_summary() returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); gyms jsonb;
begin
  -- Refused, not answered with nothing, to whoever is not a coach: as every public function does.
  if actor is null or not exists (select 1 from public.staff_profiles s where s.user_id = actor and s.role = 'trainer') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(app_private.coach_summary_gym(w.workspace_id, actor) order by w.workspace_id), '[]'::jsonb) into gyms
  from (select distinct m.workspace_id from public.workspace_memberships m where m.user_id = actor and m.revoked_at is null) w
  where app_private.coach_reads_clients(w.workspace_id);
  return jsonb_build_object('status', 'ok', 'as_of', statement_timestamp(), 'gyms', gyms,
    'at_least', exists (select 1 from jsonb_array_elements(gyms) g where g->'open' = 'null'::jsonb or g->'unread' = 'null'::jsonb));
end $$;

create function public.coach_today(p_workspace_id uuid, p_people integer default 30, p_marks integer default 40, p_sources text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  day_start timestamptz; day_end timestamptz;
  wanted text[] := coalesce(p_sources, array['checkin', 'plan', 'food', 'done', 'owed']);
  items app_private.coach_item[] := '{}';
  done app_private.coach_item[] := '{}';
  part_items app_private.coach_item[];
  sources jsonb := '{}';
  missing text[] := '{}';
  owed integer;
  part text;
  people jsonb; marks jsonb; marks_total integer; next_due jsonb; hours jsonb; days jsonb; totals jsonb; heads jsonb; ids uuid[];
  kinds_missing boolean; done_missing boolean;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_people is null or p_people not between 1 and 60 or p_marks is null or p_marks not between 1 and 120
    or not wanted <@ array['checkin', 'plan', 'food', 'done', 'owed'] then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  day_start := app_private.f23_cairo_date_start(today);
  day_end := app_private.f23_cairo_date_start(today + 1);

  foreach part in array array['checkin', 'plan', 'food', 'done', 'owed'] loop
    if not part = any(wanted) then
      sources := sources || jsonb_build_object(part, 'skipped');
      missing := missing || part;
      continue;
    end if;
    begin
      if part = 'checkin' then
        part_items := array(select i from app_private.coach_checkin_items(p_workspace_id, actor) i);
        items := items || part_items;
      elsif part = 'plan' then
        part_items := array(select i from app_private.coach_plan_items(p_workspace_id, actor) i);
        items := items || part_items;
      elsif part = 'food' then
        part_items := array(select i from app_private.coach_food_items(p_workspace_id, actor) i);
        items := items || part_items;
      elsif part = 'done' then
        done := array(select i from app_private.coach_done_items(p_workspace_id, actor, day_start) i);
      else
        owed := (public.coach_overdue_forms(p_workspace_id, null, null, 1)->>'total')::integer;
      end if;
      sources := sources || jsonb_build_object(part, 'ok');
    exception when others then
      sources := sources || jsonb_build_object(part, 'failed');
      missing := missing || part;
    end;
  end loop;
  kinds_missing := missing && array['checkin', 'plan', 'food'];
  done_missing := 'done' = any(missing);

  select jsonb_build_object(
    'open', cardinality(items),
    'kind', (select jsonb_object_agg(k, case when not k = any(missing) then
        (select count(*) from unnest(items) i where i.kind = k) end) from unnest(array['checkin', 'plan', 'food']) k),
    'band', (select jsonb_object_agg(b, (select count(*) from unnest(items) i where app_private.coach_band(i.due_at, sampled, day_end) = b))
      from unnest(array['late', 'today', 'later', 'undated']) b),
    'done', case when not done_missing then cardinality(done) end,
    'cross', (select jsonb_object_agg(b, (select jsonb_object_agg(k, case
          when k = any(missing) or (b = 'done' and done_missing) then null
          when b = 'done' then (select count(*) from unnest(done) i where i.kind = k)
          else (select count(*) from unnest(items) i where i.kind = k and app_private.coach_band(i.due_at, sampled, day_end) = b) end)
        from unnest(array['checkin', 'plan', 'food']) k))
      from unnest(array['late', 'today', 'later', 'undated', 'done']) b)
  ) into totals;

  with waiting as (select i.client_id, app_private.coach_band(i.due_at, sampled, day_end) as band from unnest(items) i)
  select jsonb_build_object(
    'late', case when not kinds_missing then (select count(distinct o.client_id) from waiting o where o.band = 'late') end,
    'today', case when not kinds_missing then (select count(distinct o.client_id) from waiting o where o.band = 'today') end,
    'later', case when not kinds_missing then (select count(distinct o.client_id) from waiting o where o.band = 'later') end,
    'undated', case when not kinds_missing then (select count(distinct o.client_id) from waiting o where o.band = 'undated') end,
    'open', case when not kinds_missing then (select count(distinct o.client_id) from waiting o) end,
    'ahead', case when not kinds_missing then (select count(distinct o.client_id) from waiting o where o.band in ('later', 'undated')) end,
    'done', case when not done_missing then (select count(distinct d.client_id) from unnest(done) d) end,
    'all', case when not kinds_missing and not done_missing then (select count(*) from
      (select o.client_id from waiting o union select d.client_id from unnest(done) d) u) end
  ) into heads;

  with page as materialized (
    select r.*, row_number() over (order by r.k1, r.k2, r.k3) as place
    from app_private.coach_by_client(items, items, false) r order by r.k1, r.k2, r.k3 limit p_people
  )
  select coalesce(jsonb_agg(jsonb_build_object('client', p.client_id,
      'lead', app_private.coach_item_json(p_workspace_id, p.lead, sampled, day_end),
      'more', (select coalesce(jsonb_agg(app_private.coach_item_json(p_workspace_id, m, sampled, day_end)), '[]'::jsonb)
        from unnest(p.more) m),
      'others', p.others) order by p.place), '[]'::jsonb),
    coalesce(array_agg(p.client_id), '{}')
  into people, ids from page p;

  select jsonb_build_object('client', x.client_id, 'item', app_private.coach_item_json(p_workspace_id, x.item, sampled, day_end)),
    ids || x.client_id
  into next_due, ids
  from (select (k.item).client_id as client_id, k.item from app_private.coach_keys(items, false) k
    where (k.item).due_at >= sampled order by k.k1, k.k2, k.k3 limit 1) x;
  -- With nothing ahead the statement above finds no row and empties both targets.
  if ids is null then
    ids := coalesce(array(select (p->>'client')::uuid from jsonb_array_elements(people) p), '{}');
  end if;

  select count(*) into marks_total from (
    select 1 from unnest(items) i where i.due_at >= day_start and i.due_at < day_end
    union all select 1 from unnest(done)) m;
  if marks_total <= p_marks then
    select coalesce(jsonb_agg(m.v order by m.at, m.v->>'ref'), '[]'::jsonb), ids || coalesce(array_agg(m.client_id), '{}')
    into marks, ids
    from (
      select i.due_at as at, i.client_id, app_private.coach_item_json(p_workspace_id, i, sampled, day_end)
          || jsonb_build_object('id', i.kind || ':' || i.ref, 'client', i.client_id, 'at', i.due_at, 'state', 'open') as v
      from unnest(items) i where i.due_at >= day_start and i.due_at < day_end
      union all
      select d.sent_at, d.client_id, app_private.coach_done_json(p_workspace_id, d) || jsonb_build_object('client', d.client_id, 'state', 'done')
      from unnest(done) d
    ) m;
  end if;

  select jsonb_agg(jsonb_build_object(
      'open', (select count(*) from unnest(items) i where i.due_at >= sampled and i.due_at < day_end
        and extract(hour from i.due_at at time zone 'Africa/Cairo') = h),
      'missed', (select count(*) from unnest(items) i where i.due_at >= day_start and i.due_at < sampled
        and extract(hour from i.due_at at time zone 'Africa/Cairo') = h),
      'done', (select count(*) from unnest(done) d where extract(hour from d.sent_at at time zone 'Africa/Cairo') = h)
    ) order by h) into hours
  from generate_series(0, 23) h;

  select jsonb_agg(jsonb_build_object('day', today + n, 'count',
      (select count(*) from unnest(items) i where (i.due_at at time zone 'Africa/Cairo')::date = today + n)) order by n) into days
  from generate_series(1, 7) n;

  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'as_of', sampled,
    'at_least', cardinality(missing) > 0, 'sources', sources, 'totals', totals,
    'ring', jsonb_build_object(
      'before', (select count(*) from unnest(items) i where i.due_at < day_start),
      'after', (select count(*) from unnest(items) i where i.due_at >= day_end)),
    'heads', heads, 'hours', hours, 'days', days,
    'clients', app_private.coach_people_json(p_workspace_id, actor, ids),
    'people', people, 'next_due', next_due, 'marks', marks, 'marks_total', marks_total, 'owed', owed);
end $$;

create function public.coach_work_list(
  p_workspace_id uuid, p_bands text[], p_by text default 'item', p_kinds text[] default null, p_day date default null,
  p_search text default null, p_after text default null, p_limit integer default 30, p_focus text default null,
  p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  day_start timestamptz; day_end timestamptz;
  is_done boolean;
  by_client boolean := p_by = 'client';
  needle text := nullif(btrim(app_private.normalize_search_text_v2(ltrim(btrim(coalesce(p_search, '')), '@'))), '');
  handle text := nullif(lower(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  after1 numeric; after2 numeric; after3 text;
  everything app_private.coach_item[];
  owed app_private.coach_item[];
  shown app_private.coach_item[];
  matched app_private.coach_item[];
  rows jsonb; next_key text; ids uuid[]; heads integer; focus jsonb;
  focus_kind text; focus_ref uuid; focus_at integer; page_after text; focus_band text;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  is_done := p_bands = array['done'];
  if p_bands is null or cardinality(p_bands) = 0 or not p_bands <@ array['late', 'today', 'later', 'undated', 'done']
    or ('done' = any(p_bands) and not is_done)
    or p_by is null or p_by not in ('item', 'client')
    or (p_kinds is not null and not p_kinds <@ array['checkin', 'plan', 'food'])
    or p_limit is null or p_limit not between 1 and 30 or length(p_search) > 100
    or (p_day is not null and (p_day < today or p_from is not null))
    or (p_from is null) <> (p_to is null)
    or (p_from is not null and not (p_from < p_to and p_to - p_from <= interval '25 hours'))
    or (p_focus is not null and p_focus !~ '^(checkin|plan|food):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_after is not null then
    begin
      after1 := split_part(p_after, '|', 1)::numeric;
      after2 := split_part(p_after, '|', 2)::numeric;
      after3 := split_part(p_after, '|', 3);
    exception when others then
      raise exception 'invalid_input' using errcode = '22023';
    end;
  end if;
  day_start := app_private.f23_cairo_date_start(today);
  day_end := app_private.f23_cairo_date_start(today + 1);

  if is_done then
    everything := array(select i from app_private.coach_done_items(p_workspace_id, actor, day_start) i);
  else
    everything := array(select i from app_private.coach_work_items(p_workspace_id, actor) i);
  end if;
  if by_client then
    owed := case when is_done then array(select i from app_private.coach_work_items(p_workspace_id, actor) i) else everything end;
  end if;

  shown := array(
    select i from unnest(everything) i
    where (is_done or app_private.coach_band(i.due_at, sampled, day_end) = any(p_bands))
      and (p_kinds is null or i.kind = any(p_kinds))
      and (p_day is null or (i.due_at at time zone 'Africa/Cairo')::date = p_day)
      and (p_from is null or (case when is_done then i.sent_at else i.due_at end >= p_from
        and case when is_done then i.sent_at else i.due_at end < p_to)));

  matched := shown;
  if handle is not null then
    matched := array(
      select i from unnest(shown) i
      join public.clients c on c.workspace_id = p_workspace_id and c.id = i.client_id
      where (needle is not null and position(needle in app_private.normalize_search_text_v2(c.name)) > 0)
        or position(handle in lower(coalesce(c.username_normalized, ''))) > 0
        or position(handle in lower(coalesce(c.telegram_username, ''))) > 0
        or (needle is not null and i.kind = 'food'
          and position(needle in app_private.coach_food_search(p_workspace_id, i.ref)) > 0));
  end if;
  select count(distinct i.client_id) into heads from unnest(matched) i;

  if p_focus is not null then
    focus_kind := split_part(p_focus, ':', 1);
    focus_ref := split_part(p_focus, ':', 2)::uuid;
    if by_client then
      select s.n into focus_at from (
        select r.client_id, row_number() over (order by r.k1, r.k2, r.k3) as n from app_private.coach_by_client(matched, owed, is_done) r) s
      where s.client_id = (select i.client_id from unnest(matched) i where i.kind = focus_kind and i.ref = focus_ref limit 1);
    else
      select s.n into focus_at from (
        select (k.item).kind as kind, (k.item).ref as ref, row_number() over (order by k.k1, k.k2, k.k3) as n
        from app_private.coach_keys(matched, is_done) k) s
      where s.kind = focus_kind and s.ref = focus_ref;
    end if;
    -- The page that holds it: the cursor is the key of the row just before that page.
    if focus_at > p_limit then
      if by_client then
        select s.cursor into page_after from (
          select r.k1 || '|' || r.k2 || '|' || r.k3 as cursor, row_number() over (order by r.k1, r.k2, r.k3) as n
          from app_private.coach_by_client(matched, owed, is_done) r) s
        where s.n = ((focus_at - 1) / p_limit) * p_limit;
      else
        select s.cursor into page_after from (
          select k.k1 || '|' || k.k2 || '|' || k.k3 as cursor, row_number() over (order by k.k1, k.k2, k.k3) as n
          from app_private.coach_keys(matched, is_done) k) s
        where s.n = ((focus_at - 1) / p_limit) * p_limit;
      end if;
      if p_after is null then
        after1 := split_part(page_after, '|', 1)::numeric;
        after2 := split_part(page_after, '|', 2)::numeric;
        after3 := split_part(page_after, '|', 3);
      end if;
    end if;
    focus := jsonb_build_object('index', focus_at, 'page_after', page_after, 'state', case
      when exists (select 1 from unnest(everything) i where i.kind = focus_kind and i.ref = focus_ref)
        then case when is_done then 'done_by_me' else 'open' end
      when exists (select 1 from app_private.coach_done_items(p_workspace_id, actor, '-infinity') i
        where i.kind = focus_kind and i.ref = focus_ref) then 'done_by_me'
      when is_done and exists (select 1 from app_private.coach_work_items(p_workspace_id, actor) i
        where i.kind = focus_kind and i.ref = focus_ref) then 'open'
      when focus_kind = 'checkin' then case
          when exists (select 1 from app_private.coach_checkin_gym(p_workspace_id, actor, false, focus_ref)) then 'not_mine'
          when exists (select 1 from app_private.workforce_checkin_transitions t where t.workspace_id = p_workspace_id
              and t.assignment_id = focus_ref and t.status = 'Followed Up') then 'answered_by_other'
          else 'gone' end
      when focus_kind = 'food' then coalesce((select case q.status when 'open' then 'not_mine' when 'approved' then 'answered_by_other'
            when 'rejected' then 'answered_by_other' else 'gone' end
          from public.food_replacement_requests q where q.workspace_id = p_workspace_id and q.id = focus_ref), 'gone')
      else coalesce((select 'not_mine' from public.form_assignments a
          where a.workspace_id = p_workspace_id and a.id = focus_ref), 'gone') end);
    -- Where an open item is, also when it is outside what was asked: a link must know which list to open.
    select app_private.coach_band(i.due_at, sampled, day_end) into focus_band
    from unnest(case when is_done then array(select w from app_private.coach_work_items(p_workspace_id, actor) w)
      else everything end) i
    where i.kind = focus_kind and i.ref = focus_ref limit 1;
    if focus_band is not null then focus := focus || jsonb_build_object('band', focus_band); end if;
  end if;

  if by_client then
    with page as materialized (
      select r.*, row_number() over (order by r.k1, r.k2, r.k3) as place
      from app_private.coach_by_client(matched, owed, is_done) r
      where after1 is null or (r.k1, r.k2, r.k3) > (after1, after2, after3)
      order by r.k1, r.k2, r.k3 limit p_limit + 1
    )
    select coalesce(jsonb_agg(jsonb_build_object('client', p.client_id,
        'lead', case when is_done then app_private.coach_done_json(p_workspace_id, p.lead)
          else app_private.coach_item_json(p_workspace_id, p.lead, sampled, day_end) end,
        'more', (select coalesce(jsonb_agg(app_private.coach_item_json(p_workspace_id, m, sampled, day_end)), '[]'::jsonb)
          from unnest(p.more) m),
        'others', p.others) order by p.place) filter (where p.place <= p_limit), '[]'::jsonb),
      coalesce(array_agg(p.client_id) filter (where p.place <= p_limit), '{}'),
      case when count(*) > p_limit then max(p.k1 || '|' || p.k2 || '|' || p.k3) filter (where p.place = p_limit) end
    into rows, ids, next_key from page p;
  else
    with page as materialized (
      select k.*, row_number() over (order by k.k1, k.k2, k.k3) as place
      from app_private.coach_keys(matched, is_done) k
      where after1 is null or (k.k1, k.k2, k.k3) > (after1, after2, after3)
      order by k.k1, k.k2, k.k3 limit p_limit + 1
    )
    select coalesce(jsonb_agg(case when is_done then app_private.coach_done_json(p_workspace_id, p.item)
          else app_private.coach_item_json(p_workspace_id, p.item, sampled, day_end) end
        || jsonb_build_object('client', (p.item).client_id) order by p.place) filter (where p.place <= p_limit), '[]'::jsonb),
      coalesce(array_agg((p.item).client_id) filter (where p.place <= p_limit), '{}'),
      case when count(*) > p_limit then max(p.k1 || '|' || p.k2 || '|' || p.k3) filter (where p.place = p_limit) end
    into rows, ids, next_key from page p;
  end if;

  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'as_of', sampled,
      'total', cardinality(shown), 'heads', heads, 'matched', cardinality(matched),
      'clients', app_private.coach_people_json(p_workspace_id, actor, ids), 'rows', rows, 'next', next_key)
    || case when focus is null then '{}'::jsonb else jsonb_build_object('focus', focus) end;
end $$;

-- Up to three answers of one unanswered check-in, on a press only. What is read is written down as viewed, never as opened.
create function public.coach_checkin_preview(p_workspace_id uuid, p_assignment_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' set jit = off as $$
declare
  client uuid; sent timestamptz; snapshot jsonb; answers jsonb; earlier uuid; earlier_answers jsonb;
  chosen jsonb := '[]'; q jsonb; value jsonb; entry jsonb; shown_value jsonb; text_value text;
  first_text integer; delta numeric; delta_sent boolean := false;
begin
  if not app_private.is_coach_of(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select a.client_id, s.submitted_at, a.version_snapshot into client, sent, snapshot
  from public.form_assignments a
  join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  where a.workspace_id = p_workspace_id and a.id = p_assignment_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$';
  if not found then return jsonb_build_object('status', 'gone'); end if;
  -- Waiting here means what it means in every list; set aside by a dispute is "gone".
  if not exists (select 1 from app_private.coach_checkin_gym(p_workspace_id, auth.uid(), false, p_assignment_id)) then
    return jsonb_build_object('status', case when exists (select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id = p_workspace_id and t.assignment_id = p_assignment_id and t.status = 'Followed Up')
      then 'answered' else 'gone' end);
  end if;
  answers := app_private.read_form_answer_internal(p_workspace_id, p_assignment_id, 'current', false);
  if answers is null then return jsonb_build_object('status', 'gone'); end if;

  select a.id into earlier from public.form_assignments a
  join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  where a.workspace_id = p_workspace_id and a.client_id = client and s.submitted_at < sent
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  order by s.submitted_at desc, a.id limit 1;
  -- Looked at without a record first: the earlier check-in counts as viewed only if a change from it is sent.
  select r.answer_values into earlier_answers from public.form_answer_revisions r
  where r.workspace_id = p_workspace_id and r.assignment_id = earlier order by r.revision desc limit 1;

  select min(x.n) into first_text from jsonb_array_elements(snapshot->'questions') with ordinality x(v, n)
  where x.v->>'type' in ('shortText', 'longText') and btrim(coalesce(answers->>(x.v->>'id'), '')) <> '';

  for q in
    select x.v from jsonb_array_elements(snapshot->'questions') with ordinality x(v, n)
    where x.n >= coalesce(first_text, 1) and x.v->>'type' not in ('displayOnly', 'profileText', 'computedAge')
      and answers ? (x.v->>'id') and answers->(x.v->>'id') not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)
    order by x.n limit 3
  loop
    value := answers->(q->>'id');
    entry := jsonb_build_object('q', q->'label', 'type', q->>'type');
    if jsonb_typeof(value) = 'boolean' then
      shown_value := case when value = 'true'::jsonb then '{"ar":"أيوه","en":"Yes"}'::jsonb else '{"ar":"لأ","en":"No"}'::jsonb end;
    elsif q->>'type' in ('singleChoice', 'multiChoice', 'imageChoice', 'derivedChoice') then
      -- Each language takes the option's label; a choice without labels shows as it was stored.
      select jsonb_build_object(
          'ar', string_agg(coalesce(q->'optionLabels'->(c.i)::integer->>'ar', v.s), '، ' order by v.n),
          'en', string_agg(coalesce(q->'optionLabels'->(c.i)::integer->>'en', v.s), ', ' order by v.n))
        into shown_value
      from jsonb_array_elements_text(case when jsonb_typeof(value) = 'array' then value else jsonb_build_array(value) end)
        with ordinality v(s, n)
      left join lateral (select o.n - 1 as i from jsonb_array_elements_text(q->'choices') with ordinality o(s, n)
        where o.s = v.s limit 1) c on true;
    elsif jsonb_typeof(value) = 'number' then
      shown_value := value;
    else
      text_value := btrim(value#>>'{}');
      shown_value := to_jsonb(left(text_value, 140));
      if length(text_value) > 140 then entry := entry || '{"cut":true}'; end if;
    end if;
    entry := entry || jsonb_build_object('a', shown_value);
    if q ? 'unit' then entry := entry || jsonb_build_object('unit', q->'unit'); end if;
    if not delta_sent and jsonb_typeof(value) = 'number' and jsonb_typeof(earlier_answers->(q->>'id')) = 'number' then
      delta := trim_scale((value#>>'{}')::numeric - (earlier_answers->>(q->>'id'))::numeric);
      entry := entry || jsonb_build_object('delta', case when delta > 0 then '+' else '' end || delta::text);
      delta_sent := true;
    end if;
    chosen := chosen || entry;
  end loop;

  if delta_sent then perform app_private.read_form_answer_internal(p_workspace_id, earlier, 'current', false); end if;
  if not app_private.is_coach_of(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'assignment', p_assignment_id, 'answers', chosen);
end $$;

-- What a page needs after a task was finished, from the same sources as the pages themselves.
create function public.coach_after_task(p_workspace_id uuid, p_client_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  day_end timestamptz;
  first jsonb;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  day_end := app_private.f23_cairo_date_start(today + 1);
  first := public.coach_today(p_workspace_id, 1, 1, array['checkin', 'plan', 'food', 'done']);
  return jsonb_build_object('status', 'ok', 'summary', public.coach_work_summary(),
    'totals', first->'totals', 'heads', first->'heads',
    'day', jsonb_build_object('day', today, 'count', first->'totals'->'done'),
    'client', jsonb_build_object('id', p_client_id, 'items', (
      select coalesce(jsonb_agg(app_private.coach_item_json(p_workspace_id, k.item, sampled, day_end) order by k.k1, k.k2, k.k3), '[]'::jsonb)
      from app_private.coach_keys(array(select i from app_private.coach_work_items(p_workspace_id, actor) i
        where i.client_id = p_client_id), false) k)));
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'app_private' and p.proname in ('coach_own_clients', 'coach_checkin_gym', 'coach_checkin_items', 'coach_plan_items',
        'coach_food_items', 'coach_work_items', 'coach_done_items', 'coach_band', 'coach_names', 'coach_food_json', 'coach_food_search',
        'coach_item_json', 'coach_day', 'coach_done_json', 'coach_people_json', 'coach_keys', 'coach_by_client', 'coach_summary_gym'))
      or (n.nspname = 'public' and p.proname in ('coach_work_summary', 'coach_today', 'coach_work_list',
        'coach_checkin_preview', 'coach_after_task'))
  loop
    execute format('alter function %s owner to postgres', f.sig);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
