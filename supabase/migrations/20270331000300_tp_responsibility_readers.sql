-- T02-A-rules Migration 3/4: Responsibility-aware readers (views for T02-B/T02-D,
-- Trainer Portal coach reads, and W01-approved Owner operational/finance/client reads).
-- Enforces COORDINATION #4, W1-W6, strict hasExactKeys compatibility, and zero per-row functions.
-- Untouched by design (W01): mark_all_priorities_read, set_priority_read_state, read_priorities, wo_priorities_feed.
-- Undo: supabase/cleanup/20270331000300_tp_responsibility_readers_down.sql

-- ===========================================================================
-- 1. Authoritative internal views for T02-B & T02-D (COORDINATION #4)
-- ===========================================================================
create or replace view app_private.open_responsibility_windows as
select
  rw.id as window_id,
  rw.workspace_id,
  rw.client_id,
  rw.task_kind,
  rw.task_id,
  rw.source_assignment_id,
  rw.window_no,
  rw.responsible_trainer_id,
  rw.started_at,
  rw.deadline_at,
  rw.start_reason,
  (rw.start_reason in ('transfer', 'no_coach_before')) as is_fresh,
  rw.missed_at,
  cc.trainer_user_id as client_current_coach_id
from app_private.responsibility_windows rw
left join lateral (
  select a.trainer_user_id
  from public.client_trainer_assignments a
  join public.workspace_memberships m
    on m.workspace_id = a.workspace_id
   and m.id = a.workspace_membership_id
   and m.user_id = a.trainer_user_id
   and m.revoked_at is null
  join public.staff_profiles sp
    on sp.user_id = a.trainer_user_id
   and sp.role = 'trainer'::public.staff_role
  where a.workspace_id = rw.workspace_id
    and a.client_id = rw.client_id
    and a.ended_at is null
    and not exists (
      select 1 from app_private.account_deletion_intents i
      where i.target_user_id = a.trainer_user_id
    )
  order by a.assigned_at desc, a.id desc
  limit 1
) cc on true
where rw.ended_at is null;

alter view app_private.open_responsibility_windows owner to postgres;
revoke all on app_private.open_responsibility_windows from public, anon, authenticated;
grant select on app_private.open_responsibility_windows to postgres;

create or replace view app_private.checkin_window_state as
select distinct on (rw.workspace_id, rw.task_id)
  rw.workspace_id,
  rw.task_id as assignment_id,
  rw.id as window_id,
  rw.window_no,
  rw.responsible_trainer_id,
  rw.started_at,
  rw.deadline_at,
  rw.start_reason,
  rw.ended_at,
  rw.end_reason,
  rw.missed_at,
  rw.deduction_entry_id,
  (rw.start_reason in ('transfer', 'no_coach_before')) as is_fresh
from app_private.responsibility_windows rw
where rw.task_kind = 'checkin'
order by rw.workspace_id, rw.task_id, rw.window_no desc;

alter view app_private.checkin_window_state owner to postgres;
revoke all on app_private.checkin_window_state from public, anon, authenticated;
grant select on app_private.checkin_window_state to postgres;

-- ===========================================================================
-- 2. Coach reads (COORDINATION #4: Mine = open window's coach; own_client = client's coach)
-- ===========================================================================
drop function if exists app_private.coach_checkins(uuid, uuid, date, date, text);

create or replace function app_private.coach_checkins(
  p_workspace_id uuid,
  p_actor uuid,
  p_from date,
  p_to date,
  p_search text
) returns table(
  id uuid,
  client_id uuid,
  name text,
  telegram text,
  mine boolean,
  own_client boolean,
  found boolean,
  week date,
  scheduled_at timestamptz,
  submitted_at timestamptz,
  due_at timestamptz,
  reviewed_at timestamptz,
  form_status text,
  rejected text,
  tab text,
  bucket text,
  slot text,
  window_started_at timestamptz,
  window_start_reason text,
  is_fresh boolean,
  is_cover_candidate boolean
)
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
set plan_cache_mode to 'force_custom_plan'
as $fn$
declare
  sampled timestamptz := statement_timestamp();
  needle text := nullif(btrim(app_private.normalize_search_text_v2(ltrim(btrim(coalesce(p_search, '')), '@'))), '');
  handle text := nullif(lower(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  digits text := nullif(regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g'), '');
  own uuid[];
begin
  select array_agg(a.client_id) into own
  from public.client_trainer_assignments a
  join public.workspace_memberships m
    on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
   and m.user_id = a.trainer_user_id and m.revoked_at is null
  where a.workspace_id = p_workspace_id and a.trainer_user_id = p_actor and a.ended_at is null
    and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = p_actor);

  return query
  with disputed as materialized (
    select distinct d.assignment_id from app_private.workforce_checkin_disputes d
    left join app_private.workforce_checkin_dispute_resolutions r
      on r.workspace_id = d.workspace_id and r.dispute_id = d.id
    where d.workspace_id = p_workspace_id and r.id is null
  ), refused as materialized (
    select f.assignment_id, coalesce(f.reason, '') as reason, f.reported_by
    from app_private.checkin_followups f
    where f.workspace_id = p_workspace_id and f.state = 'rejected'
  ), people as materialized (
    select c.id, c.name, c.telegram_username as telegram, c.id = any (coalesce(own, '{}')) as own_client,
      handle is null
        or (needle is not null and position(needle in app_private.normalize_search_text_v2(c.name)) > 0)
        or position(handle in lower(coalesce(c.username_normalized, ''))) > 0
        or position(handle in lower(coalesce(c.telegram_username, ''))) > 0
        or (length(digits) >= 4 and position(ltrim(digits, '0') in regexp_replace(coalesce(c.phone_e164, ''), '[^0-9]', '', 'g')) > 0) as found
    from public.clients c where c.workspace_id = p_workspace_id
  ), latest_win as materialized (
    select distinct on (rw.task_id)
      rw.task_id as assignment_id,
      rw.responsible_trainer_id,
      rw.started_at,
      rw.deadline_at,
      rw.start_reason,
      rw.end_reason
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin'
    order by rw.task_id, rw.window_no desc
  ), weeks as (
    select
      a.id, a.client_id, k.name, k.telegram, k.own_client, k.found,
      substring(a.occurrence_key from 16)::date as week,
      a.created_at as scheduled_at,
      s.assignment_id is not null as sent,
      s.submitted_at,
      case
        when lw.assignment_id is not null then lw.deadline_at
        else s.submitted_at + interval '24 hours'
      end as due_at,
      t.occurred_at as reviewed_at,
      a.client_deadline_at,
      d.assignment_id is not null as disputed,
      (r.assignment_id is not null) as is_rejected,
      case when r.reported_by = p_actor or k.own_client then r.reason end as rejected,
      -- COORDINATION #4: Mine in open work = responsible coach of open window; unsent = client's coach.
      case
        when s.assignment_id is null then k.own_client
        when lw.assignment_id is not null then coalesce(lw.responsible_trainer_id = p_actor, false)
        else k.own_client
      end as mine,
      lw.started_at as window_started_at,
      lw.start_reason as window_start_reason,
      coalesce(lw.start_reason in ('transfer', 'no_coach_before'), false) as is_fresh,
      (
        s.assignment_id is not null
        and t.occurred_at is null
        and d.assignment_id is null
        and lw.responsible_trainer_id is not null
        and lw.responsible_trainer_id <> p_actor
        and not k.own_client
      ) as is_cover_candidate
    from app_private.form_assignment_policies p
    join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
    join people k on k.id = a.client_id
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join latest_win lw on lw.assignment_id = a.id
    left join app_private.workforce_checkin_transitions t
      on t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
    left join disputed d on d.assignment_id = a.id
    left join refused r on r.assignment_id = a.id
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin'
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  )
  select
    w.id, w.client_id, w.name, w.telegram, w.mine, w.own_client, w.found, w.week,
    w.scheduled_at, w.submitted_at, w.due_at, w.reviewed_at,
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
      when w.reviewed_at is not null then
        case when (w.due_at is null or w.reviewed_at <= w.due_at) and not w.is_rejected then 'onTime' else 'late' end
      when w.due_at is not null and sampled > w.due_at then 'overdue'
      else 'awaiting' end,
    case
      when w.disputed or not w.sent or w.reviewed_at is not null or w.due_at is null then null
      when w.due_at <= sampled - interval '72 hours' then 'o72'
      when w.due_at <= sampled - interval '24 hours' then 'o24'
      when w.due_at < sampled then 'o0'
      when w.due_at <= sampled + interval '6 hours' then 'h6'
      when w.due_at <= sampled + interval '12 hours' then 'h12'
      else 'h24' end,
    w.window_started_at,
    w.window_start_reason,
    w.is_fresh,
    w.is_cover_candidate
  from weeks w
  where w.week between p_from and p_to or (w.sent and w.reviewed_at is null);
end
$fn$;

alter function app_private.coach_checkins(uuid, uuid, date, date, text) owner to postgres;
revoke all on function app_private.coach_checkins(uuid, uuid, date, date, text) from public, anon, authenticated;
grant execute on function app_private.coach_checkins(uuid, uuid, date, date, text) to postgres;

create or replace function public.coach_checkin_page(
  p_workspace_id uuid,
  p_mine boolean default false,
  p_view text default 'review'::text,
  p_search text default null::text,
  p_sort text default 'urgent'::text,
  p_limit integer default 8,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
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
        case when p_sort = 'urgent' and c.tab = 'review' then c.due_at end nulls last,
        case when p_sort = 'urgent' then coalesce(c.submitted_at, c.scheduled_at) end desc,
        case when p_sort = 'newest' then c.submitted_at end desc nulls last,
        case when p_sort = 'oldest' then c.submitted_at end nulls last,
        lower(c.name), c.id
      limit p_limit offset p_offset
    ) c
  ), line as (
    select s.*, row_number() over (partition by s.slot order by s.due_at, s.id) as n
    from scope s where s.slot is not null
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
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'client_id', g.client_id, 'name', g.name, 'telegram', g.telegram,
      'mine', g.mine, 'own_client', g.own_client,
      'scheduled_at', g.scheduled_at, 'submitted_at', g.submitted_at, 'due_at', g.due_at, 'reviewed_at', g.reviewed_at,
      'form_status', g.form_status, 'tab', g.tab, 'rejected', g.rejected,
      'window_started_at', g.window_started_at, 'window_start_reason', g.window_start_reason,
      'is_fresh', g.is_fresh, 'is_cover_candidate', g.is_cover_candidate
    ) order by g.n), '[]') from page g)
  ) into answer;
  return answer;
end
$fn$;

alter function public.coach_checkin_page(uuid, boolean, text, text, text, integer, integer) owner to postgres;
revoke all on function public.coach_checkin_page(uuid, boolean, text, text, text, integer, integer) from public, anon;
grant execute on function public.coach_checkin_page(uuid, boolean, text, text, text, integer, integer) to postgres, authenticated;

-- W1 / Safeguard 5: records checkin_answer_opens ONLY for p_assignment_id (NOT previous!).
-- Both still write form.answer_viewed to audit_events via read_form_answer_internal.
create or replace function public.coach_checkin_open(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_mine boolean default false,
  p_search text default null::text
) returns jsonb
language plpgsql
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  actor uuid := auth.uid();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  found_doc jsonb;
  earlier uuid;
  v_cov jsonb;
begin
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_id is null or p_mine is null or length(coalesce(p_search, '')) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  with every as materialized (
    select * from app_private.coach_checkins(p_workspace_id, actor, '-infinity', 'infinity', p_search)
  ), me as (
    select * from every e where e.id = p_assignment_id
  ), queue as (
    select e.id, e.name, e.due_at from every e
    where e.tab = 'review' and e.found and (not p_mine or e.mine) and e.id <> p_assignment_id
  ), next as (
    select q.id, q.name from queue q left join me on true
    order by (me.tab is not distinct from 'review' and (q.due_at, q.id) < (me.due_at, me.id)),
      q.due_at nulls last, q.id limit 1
  )
  select jsonb_build_object('status', 'ok',
      'row', jsonb_build_object(
        'id', m.id, 'client_id', m.client_id, 'name', m.name, 'telegram', m.telegram,
        'mine', m.mine, 'own_client', m.own_client,
        'scheduled_at', m.scheduled_at, 'submitted_at', m.submitted_at, 'due_at', m.due_at,
        'reviewed_at', m.reviewed_at, 'form_status', m.form_status, 'tab', m.tab, 'rejected', m.rejected,
        'window_started_at', m.window_started_at, 'window_start_reason', m.window_start_reason,
        'is_fresh', m.is_fresh, 'is_cover_candidate', m.is_cover_candidate
      ),
      'next', (select jsonb_build_object('id', n.id, 'name', n.name) from next n),
      'history', (select coalesce(jsonb_agg(h.v order by h.week desc), '[]') from (
        select e.week, jsonb_build_object('id', e.id, 'scheduled_at', e.scheduled_at, 'submitted_at', e.submitted_at,
          'due_at', e.due_at, 'reviewed_at', e.reviewed_at, 'form_status', e.form_status, 'tab', e.tab, 'rejected', e.rejected) as v
        from every e where e.client_id = m.client_id and e.id <> m.id and e.week <= today order by e.week desc, e.id limit 6) h)),
    (select e.id from every e where e.client_id = m.client_id and e.week < m.week and e.submitted_at is not null order by e.week desc, e.id limit 1)
  into found_doc, earlier from me m;

  if found_doc is null then return '{"status":"gone"}'::jsonb; end if;

  -- Own coverage claim (if actor covered this check-in; NEVER exposes colleague name)
  select jsonb_build_object(
    'status', cl.status,
    'points', case when cl.status in ('earned', 'confirmed') then 0.50 else 0 end
  ) || case when cl.hold_reason is not null then jsonb_build_object('reason', cl.hold_reason) else '{}'::jsonb end
  into v_cov
  from app_private.checkin_coverage_claims cl
  where cl.workspace_id = p_workspace_id
    and cl.assignment_id = p_assignment_id
    and cl.performer_user_id = actor;

  found_doc := found_doc || jsonb_build_object(
    'answers', app_private.read_form_answer_internal(p_workspace_id, p_assignment_id, 'current', true),
    'previous', case when earlier is not null and (found_doc->'row'->>'submitted_at') is not null
      then jsonb_build_object('id', earlier, 'answers', app_private.read_form_answer_internal(p_workspace_id, earlier, 'current', false)) end
  ) || case when v_cov is not null then jsonb_build_object('coverage', v_cov) else '{}'::jsonb end;

  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return found_doc;
end
$fn$;

alter function public.coach_checkin_open(uuid, uuid, boolean, text) owner to postgres;
revoke all on function public.coach_checkin_open(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.coach_checkin_open(uuid, uuid, boolean, text) to postgres, authenticated;

-- COORDINATION #4: Mine open check-ins & initial plans use open window's responsible coach;
-- food swaps & My clients stay client's current coach.
create or replace function public.coach_my_work(p_workspace_id uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  opens timestamptz;
  closes timestamptz;
  answer jsonb;
begin
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  opens := app_private.f23_cairo_date_start(p_month);
  closes := app_private.f23_cairo_date_start((p_month + interval '1 month')::date);

  with own as materialized (
    select a.client_id from public.client_trainer_assignments a
    join public.workspace_memberships m
      on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
     and m.user_id = a.trainer_user_id and m.revoked_at is null
    where a.workspace_id = p_workspace_id and a.trainer_user_id = actor and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor)
  ), ever_own as materialized (
    select distinct a.client_id
    from public.client_trainer_assignments a
    where a.workspace_id = p_workspace_id and a.trainer_user_id = actor
  ), stands as (
    select case
        when c.approval_state = 'pending-approval' or e.status = 'awaiting_activation' then 'waiting'
        when e.status in ('expired', 'refunded') then 'expired'
        when e.status = 'frozen' then 'frozen'
        when e.status = 'active' and app_private.f23_cairo_date_start(e.end_exclusive) <= sampled + interval '72 hours' then 'expiring'
        else 'active' end as part, count(*) as n
    from own o
    join public.clients c on c.workspace_id = p_workspace_id and c.id = o.client_id
    left join app_private.client_entitlements(array[p_workspace_id], today) e
      on e.workspace_id = c.workspace_id and e.client_id = c.id
    group by 1
  ), open_checkins as (
    select rw.deadline_at as due_at
    from app_private.responsibility_windows rw
    join public.form_assignments a
      on a.workspace_id = rw.workspace_id and a.id = rw.task_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.ended_at is null
      and rw.responsible_trainer_id = actor
      and not exists (
        select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = rw.workspace_id and d.assignment_id = rw.task_id and r.id is null
      )
    union all
    select s.submitted_at + interval '24 hours' as due_at
    from app_private.form_assignment_policies p
    join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where p.workspace_id = p_workspace_id
      and p.trigger_kind = 'weekly_checkin'
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and a.client_id in (select client_id from own)
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id
      )
      and not exists (
        select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = p_workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
      )
      and not exists (
        select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = p_workspace_id and d.assignment_id = a.id and r.id is null
      )
  ), open_plans as (
    select rw.deadline_at as due_at
    from app_private.responsibility_windows rw
    join public.clients c
      on c.workspace_id = rw.workspace_id and c.id = rw.client_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'initial_plan'
      and rw.ended_at is null
      and rw.responsible_trainer_id = actor
    union all
    select w.due_at from (
      select distinct on (a.client_id) sla.deadline_at as due_at
      from app_private.form_submission_slas sla
      join public.form_assignments a on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
      join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
      where sla.workspace_id = p_workspace_id
        and a.client_id in (select client_id from own)
        and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
        and not exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = p_workspace_id and rw.task_kind = 'initial_plan' and rw.source_assignment_id = a.id
        )
        and not (
          exists (select 1 from public.plan_deliveries d
            where d.workspace_id = a.workspace_id and d.client_id = a.client_id
              and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at)
          and exists (select 1 from public.plan_deliveries d
            where d.workspace_id = a.workspace_id and d.client_id = a.client_id
              and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at)
        )
      order by a.client_id, s.submitted_at, a.id
    ) w
  ), work as (
    select 'checkin'::text as kind, c.due_at from open_checkins c
    union all
    select 'plan'::text, p.due_at from open_plans p
    union all
    select 'swap'::text, null::timestamptz from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.status = 'open' and q.client_id in (select client_id from own)
  ), looked as materialized (
    select
      rw.deadline_at,
      rw.ended_at,
      rw.end_reason,
      coalesce(f.reported_at, rw.ended_at) as reported_at,
      f.state as f_state
    from app_private.responsibility_windows rw
    join public.form_assignments a
      on a.workspace_id = rw.workspace_id and a.id = rw.task_id
    left join app_private.checkin_followups f
      on f.workspace_id = rw.workspace_id and f.assignment_id = rw.task_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.responsible_trainer_id = actor
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_month and (p_month + interval '1 month')::date - 1
      and not (rw.ended_at is not null and rw.end_reason <> 'answered' and rw.ended_at <= rw.deadline_at)
    union all
    select
      s.submitted_at + interval '24 hours' as deadline_at,
      t.occurred_at as ended_at,
      case when t.occurred_at is not null then 'answered' else null end as end_reason,
      coalesce(f.reported_at, t.occurred_at) as reported_at,
      f.state as f_state
    from app_private.form_assignment_policies p
    join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.workforce_checkin_transitions t
      on t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
    left join app_private.checkin_followups f
      on f.workspace_id = a.workspace_id and f.assignment_id = a.id
    where p.workspace_id = p_workspace_id
      and p.trigger_kind = 'weekly_checkin'
      and a.client_id in (select client_id from ever_own)
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_month and (p_month + interval '1 month')::date - 1
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id
      )
      and actor = (
        select h.trainer_user_id from public.client_trainer_assignments h
        where h.workspace_id = p_workspace_id and h.client_id = a.client_id
          and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
        order by h.assigned_at desc, h.id desc limit 1
      )
  ), weeks as (
    select
      least(4, greatest(0, floor(extract(epoch from (l.reported_at - opens)) / 604800)))::integer as i,
      count(*) as done,
      count(*) filter (where l.reported_at <= l.deadline_at and coalesce(l.f_state, 'none') <> 'rejected') as on_time
    from looked l
    where l.end_reason = 'answered' and l.reported_at is not null
    group by 1
  )
  select jsonb_build_object('status', 'ok',
    'clients', (select coalesce(jsonb_object_agg(s.part, s.n), '{}') from stands s),
    'open', (select jsonb_build_object(
      'checkin', count(*) filter (where kind = 'checkin'),
      'plan', count(*) filter (where kind = 'plan'),
      'swap', count(*) filter (where kind = 'swap'),
      'overdue', count(*) filter (where due_at < sampled)
    ) from work),
    'month', (select jsonb_build_object(
      'sent', count(*),
      'done', count(*) filter (where end_reason = 'answered'),
      'on_time', count(*) filter (where end_reason = 'answered' and reported_at <= deadline_at and coalesce(f_state, 'none') <> 'rejected')
    ) from looked),
    'opens', opens,
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('i', w.i, 'done', w.done, 'on_time', w.on_time) order by w.i), '[]') from weeks w)
  ) into answer;
  return answer;
end
$fn$;

alter function public.coach_my_work(uuid, date) owner to postgres;
revoke all on function public.coach_my_work(uuid, date) from public, anon;
grant execute on function public.coach_my_work(uuid, date) to postgres, authenticated;

-- W1 / Safeguard 5: staff_checkins reads answers with p_record_open => false (still logs form.answer_viewed!)
-- and reads responsible_trainer_id + followup_due_at from responsibility_windows.
create or replace function app_private.staff_checkins(
  p_workspace_id uuid,
  p_from date,
  p_to date,
  p_limit integer,
  p_offset integer,
  p_trainer_id uuid,
  p_client_id uuid
) returns table(
  client_id uuid,
  assignment_id uuid,
  client_name text,
  phone_e164 text,
  username_normalized text,
  telegram_username text,
  responsible_trainer_id uuid,
  scheduled_at timestamptz,
  submitted_at timestamptz,
  followup_due_at timestamptz,
  form_status text,
  followup_status text,
  followup_actor_id uuid,
  followup_at timestamptz,
  answer_history jsonb,
  followup_history jsonb
)
language plpgsql
security definer
set search_path to ''
set plan_cache_mode to 'force_custom_plan'
set jit to 'off'
as $fn$
begin
  return query
  with latest_win as materialized (
    select distinct on (rw.task_id)
      rw.task_id as assignment_id,
      rw.responsible_trainer_id,
      rw.deadline_at
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin'
    order by rw.task_id, rw.window_no desc
  ), page as materialized (
    select a.id, a.client_id, a.created_at, a.client_deadline_at, c.name, c.phone_e164 as phone,
      c.username_normalized as username, c.telegram_username as telegram,
      substring(a.occurrence_key from 16)::date as week,
      s.assignment_id is not null as sent, s.submitted_at as sent_at,
      case
        when s.submitted_at is null then app_private.current_assigned_trainer(a.workspace_id, a.client_id)
        when lw.assignment_id is not null then lw.responsible_trainer_id
        else (select h.trainer_user_id from public.client_trainer_assignments h
          where h.workspace_id = a.workspace_id and h.client_id = a.client_id
            and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
          order by h.assigned_at desc, h.id desc limit 1)
      end as resp_trainer_id,
      case
        when s.submitted_at is null then null::timestamptz
        when lw.assignment_id is not null then lw.deadline_at
        else s.submitted_at + interval '24 hours'
      end as due_at
    from public.form_assignments a
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join latest_win lw on lw.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and (p_client_id is null or a.client_id = p_client_id)
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_from and p_to
      and (p_trainer_id is null or p_trainer_id = case
        when s.submitted_at is null then app_private.current_assigned_trainer(a.workspace_id, a.client_id)
        when lw.assignment_id is not null then lw.responsible_trainer_id
        else (select h.trainer_user_id from public.client_trainer_assignments h
          where h.workspace_id = a.workspace_id and h.client_id = a.client_id
            and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
          order by h.assigned_at desc, h.id desc limit 1) end)
    order by week, c.name, a.id
    offset p_offset limit p_limit
  )
  select g.client_id, g.id, g.name, g.phone, g.username, g.telegram,
    g.resp_trainer_id, g.created_at, g.sent_at, g.due_at,
    case
      when g.week > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
      when not g.sent and g.client_deadline_at is not null and g.client_deadline_at <= clock_timestamp() then 'Client Overdue'
      when not g.sent then 'Awaiting Client'
      else 'Submitted' end,
    case
      when exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = p_workspace_id and d.assignment_id = g.id and r.id is null) then 'Disputed'
      when done.occurred_at is not null then 'Followed Up'
      when g.due_at is not null and clock_timestamp() > g.due_at then 'Late'
      when g.due_at is null and exists (
        select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = p_workspace_id and t.assignment_id = g.id and t.status = 'Late'
      ) then 'Late'
      else 'Pending' end,
    done.actor_user_id, done.occurred_at,
    case when g.sent_at is null then '[]'::jsonb
      else jsonb_build_array(jsonb_build_object('answers', app_private.read_form_answer_internal(p_workspace_id, g.id, 'current', false))) end,
    coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'actor_user_id', h.actor_user_id, 'occurred_at', h.occurred_at)
      order by h.occurred_at, h.id)
     from (
       select t.status, t.actor_user_id, t.occurred_at, t.id from app_private.workforce_checkin_transitions t
       where t.workspace_id = p_workspace_id and t.assignment_id = g.id
       union all
       select 'Late', null::uuid, g.due_at, gen_random_uuid()
       where g.due_at is not null and clock_timestamp() > g.due_at
         and not exists (select 1 from app_private.workforce_checkin_transitions t
           where t.workspace_id = p_workspace_id and t.assignment_id = g.id
             and (t.status = 'Late' or (t.status = 'Followed Up' and t.occurred_at <= g.due_at)))
       union all
       select 'Resolved: ' || r.outcome, r.actor_user_id, r.resolved_at, r.id
       from app_private.workforce_checkin_disputes d
       join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
       where d.workspace_id = p_workspace_id and d.assignment_id = g.id
     ) h), '[]'::jsonb)
  from page g
  left join lateral (
    select t.actor_user_id, t.occurred_at from app_private.workforce_checkin_transitions t
    where t.workspace_id = p_workspace_id and t.assignment_id = g.id and t.status = 'Followed Up'
    order by t.occurred_at desc, t.id desc limit 1
  ) done on true
  order by g.week, g.name, g.id;
end
$fn$;

alter function app_private.staff_checkins(uuid, date, date, integer, integer, uuid, uuid) owner to postgres;
revoke all on function app_private.staff_checkins(uuid, date, date, integer, integer, uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.staff_checkins(uuid, date, date, integer, integer, uuid, uuid) to postgres;

-- Strict hasExactKeys preserved! Uses read_form_answer_internal(..., false) per W1/Safeguard 5.
create or replace function public.trainer_client_checkin_history(
  p_workspace_id uuid,
  p_client_id uuid,
  p_limit integer default 12
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  items jsonb;
begin
  if actor is null or p_workspace_id is null or p_client_id is null
    or app_private.current_staff_role() is distinct from 'trainer'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
    or app_private.current_assigned_trainer(p_workspace_id, p_client_id) is distinct from actor
    or not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id
      and c.id = p_client_id and c.approval_state = 'approved') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'assignment_id', x.assignment_id,
      'scheduled_on', x.scheduled_on,
      'submitted_at', x.submitted_at,
      'followed_up_at', x.followed_up_at,
      'form_status', case
        when x.scheduled_on > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
        when x.submitted_at is not null then 'Submitted'
        when x.client_deadline_at <= clock_timestamp() then 'Client Overdue'
        else 'Awaiting Client' end,
      'followup_status', case
        when x.disputed then 'Disputed'
        when x.followed_up_at is not null then 'Followed Up'
        when x.due_at is not null and clock_timestamp() > x.due_at then 'Late'
        else 'Pending' end,
      'version_snapshot', x.version_snapshot,
      'answers', case when x.submitted_at is null then null
        else app_private.read_form_answer_internal(p_workspace_id, x.assignment_id, 'current', false) end
    ) order by x.scheduled_on desc, x.assignment_id), '[]'::jsonb)
    into items
  from (
    select a.id as assignment_id, substring(a.occurrence_key from 16)::date as scheduled_on,
      a.client_deadline_at, a.version_snapshot, s.submitted_at,
      coalesce(lw.deadline_at, s.submitted_at + interval '24 hours') as due_at,
      (select max(t.occurred_at) from app_private.workforce_checkin_transitions t
        where t.workspace_id = a.workspace_id and t.assignment_id = a.id
          and t.status = 'Followed Up') as followed_up_at,
      exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = a.workspace_id and d.assignment_id = a.id
          and r.id is null) as disputed
    from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id
      and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    left join app_private.form_submissions s
      on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.checkin_window_state lw
      on lw.workspace_id = a.workspace_id and lw.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    order by substring(a.occurrence_key from 16)::date desc, a.id
    limit p_limit
  ) x;

  if not app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
    or app_private.current_assigned_trainer(p_workspace_id, p_client_id) is distinct from actor then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'ok', 'checkins', items);
end
$fn$;

alter function public.trainer_client_checkin_history(uuid, uuid, integer) owner to postgres;
revoke all on function public.trainer_client_checkin_history(uuid, uuid, integer) from public, anon;
grant execute on function public.trainer_client_checkin_history(uuid, uuid, integer) to postgres, authenticated;

-- Strict hasExactKeys preserved! Coverage clawbacks & restores net under 'earned' (not manual 'poAdjustment').
create or replace function public.trainer_self_performance(p_workspace_id uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  closed_totals jsonb;
  is_closed boolean;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() is distinct from 'trainer'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select s.totals into closed_totals
  from public.p7_month_snapshots s
  where s.workspace_id = p_workspace_id and s.effective_month = p_month;
  is_closed := found;

  with entries as (
    select 'earned'::text as category, e.points
    from public.p7_earned_points e
    where e.workspace_id = p_workspace_id and e.effective_month = p_month
      and e.staff_user_id = actor
    union all
    select case
        when a.reason_code = 'coverage_clawback'
          or (a.reversal_of_entry_id is not null and undone.reason_code = 'coverage_clawback') then 'checkinDelay'
        when a.reason_code in ('refund_reversal', 'sales_acquisition_refund') then 'refundReversal'
        when a.reason_code = 'plan_delay' then 'planDelay'
        when a.reason_code = 'checkin_delay' then 'checkinDelay'
        else 'poAdjustment'
      end, a.points
    from public.p7_adjustment_entries a
    left join public.p7_adjustment_entries undone on undone.id = a.reversal_of_entry_id
    where a.workspace_id = p_workspace_id and a.effective_month = p_month
      and a.staff_user_id = actor
    union all
    select 'transformationFeedback', q.net_points::numeric(10,2)
    from public.p7_monthly_quality_effective q
    where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM')
      and q.trainer_id = actor
  )
  select jsonb_build_object(
    'status', 'ok',
    'month', p_month,
    'closed', is_closed,
    'categories', jsonb_build_object(
      'earned', coalesce(sum(points) filter (where category = 'earned'), 0)::numeric(12,2)::text,
      'transformationFeedback',
        coalesce(sum(points) filter (where category = 'transformationFeedback'), 0)::numeric(12,2)::text,
      'planDelay', coalesce(sum(points) filter (where category = 'planDelay'), 0)::numeric(12,2)::text,
      'checkinDelay', coalesce(sum(points) filter (where category = 'checkinDelay'), 0)::numeric(12,2)::text,
      'refundReversal', coalesce(sum(points) filter (where category = 'refundReversal'), 0)::numeric(12,2)::text,
      'poAdjustment', coalesce(sum(points) filter (where category = 'poAdjustment'), 0)::numeric(12,2)::text
    ),
    'total', coalesce((closed_totals ->> actor::text)::numeric, sum(points), 0)::numeric(12,2)::text
  ) into result
  from entries;
  return result;
end
$fn$;

alter function public.trainer_self_performance(uuid, date) owner to postgres;
revoke all on function public.trainer_self_performance(uuid, date) from public, anon;
grant execute on function public.trainer_self_performance(uuid, date) to postgres, authenticated;

-- Deadline notices follow open responsibility_windows (notifies window's responsible coach with window's deadline!)
create or replace function app_private.tp_deadline_notices_run(
  p_now timestamptz default null,
  p_workspace_id uuid default null,
  p_limit integer default 250
) returns integer
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  scan_now timestamptz := coalesce(p_now, clock_timestamp());
  total integer := 0;
  v_rec record;
  v_summary jsonb;
  v_notice_id uuid;
begin
  if not isfinite(scan_now) or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  for v_rec in
    with due as (
    select
      rw.workspace_id,
      rw.client_id,
      coalesce(rw.source_assignment_id, rw.task_id) as source_key,
      rw.deadline_at as due_at,
      rw.responsible_trainer_id as user_id,
      case when rw.window_no = 1 then 'source' else 'w' || rw.window_no::text end as source_revision,
      case
        when rw.task_kind = 'initial_plan' and rw.deadline_at <= scan_now then 'plan_overdue'
        when rw.task_kind = 'initial_plan' then 'plan_due_soon'
        when rw.deadline_at <= scan_now then 'checkin_overdue'
        else 'checkin_due_soon'
      end as notice_kind,
      case when rw.deadline_at <= scan_now then 'deadline_overdue' else 'deadline_soon' end as source_stage
    from app_private.responsibility_windows rw
    where rw.ended_at is null
      and rw.responsible_trainer_id is not null
      and rw.deadline_at is not null
      and (p_workspace_id is null or rw.workspace_id = p_workspace_id)
      and (
        (rw.task_kind = 'initial_plan'
          and rw.deadline_at <= scan_now + interval '24 hours'
          and rw.deadline_at > scan_now - interval '7 days')
        or (rw.task_kind = 'checkin'
          and rw.deadline_at <= scan_now + interval '6 hours'
          and rw.deadline_at > scan_now - interval '7 days'
          and not exists (
            select 1 from app_private.workforce_checkin_disputes dispute
            left join app_private.workforce_checkin_dispute_resolutions resolution
              on resolution.workspace_id = dispute.workspace_id and resolution.dispute_id = dispute.id
            where dispute.workspace_id = rw.workspace_id and dispute.assignment_id = rw.task_id
              and resolution.id is null
          ))
      )

    union all

    -- Windowless initial plans (today's rule: current assigned coach + stored SLA deadline)
    select
      ip.workspace_id,
      ip.client_id,
      ip.source_key,
      ip.due_at,
      app_private.current_assigned_trainer(ip.workspace_id, ip.client_id) as user_id,
      'source'::text as source_revision,
      case when ip.due_at <= scan_now then 'plan_overdue' else 'plan_due_soon' end as notice_kind,
      case when ip.due_at <= scan_now then 'deadline_overdue' else 'deadline_soon' end as source_stage
    from (
      select distinct on (a.workspace_id, a.client_id)
        a.workspace_id, a.client_id, a.id as source_key, sla.deadline_at as due_at
      from app_private.form_submission_slas sla
      join public.form_assignments a
        on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
      join app_private.form_submissions s
        on s.workspace_id = a.workspace_id and s.assignment_id = a.id
      where (p_workspace_id is null or a.workspace_id = p_workspace_id)
        and sla.deadline_at <= scan_now + interval '24 hours'
        and sla.deadline_at > scan_now - interval '7 days'
        and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
        and not exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = a.workspace_id and rw.task_kind = 'initial_plan' and rw.source_assignment_id = a.id
        )
        and not (
          exists (select 1 from public.plan_deliveries d
            where d.workspace_id = a.workspace_id and d.client_id = a.client_id
              and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at)
          and exists (select 1 from public.plan_deliveries d
            where d.workspace_id = a.workspace_id and d.client_id = a.client_id
              and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at)
        )
      order by a.workspace_id, a.client_id,
        case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end,
        s.submitted_at, a.id
    ) ip

    union all

    -- Windowless weekly check-ins (today's rule: current assigned coach + submitted_at + 24h)
    select
      a.workspace_id,
      a.client_id,
      a.id as source_key,
      s.submitted_at + interval '24 hours' as due_at,
      app_private.current_assigned_trainer(a.workspace_id, a.client_id) as user_id,
      'source'::text as source_revision,
      case when s.submitted_at + interval '24 hours' <= scan_now then 'checkin_overdue' else 'checkin_due_soon' end as notice_kind,
      case when s.submitted_at + interval '24 hours' <= scan_now then 'deadline_overdue' else 'deadline_soon' end as source_stage
    from app_private.form_submissions s
    join public.form_assignments a
      on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where (p_workspace_id is null or a.workspace_id = p_workspace_id)
      and s.submitted_at <= scan_now - interval '18 hours'
      and s.submitted_at > scan_now - interval '8 days'
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = a.workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id
      )
      and not exists (
        select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
      )
      and not exists (
        select 1 from app_private.workforce_checkin_disputes dispute
        left join app_private.workforce_checkin_dispute_resolutions resolution
          on resolution.workspace_id = dispute.workspace_id and resolution.dispute_id = dispute.id
        where dispute.workspace_id = a.workspace_id and dispute.assignment_id = a.id
          and resolution.id is null
      )
  )
  select d.*
  from due d
  join public.clients c
    on c.workspace_id = d.workspace_id and c.id = d.client_id
   and c.approval_state = 'approved' and c.deactivated_at is null
  join public.workspace_memberships wm
    on wm.workspace_id = d.workspace_id and wm.user_id = d.user_id and wm.revoked_at is null
  join public.staff_profiles sp
    on sp.user_id = d.user_id and sp.role = 'trainer'::public.staff_role
  where not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = d.user_id)
    and not exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = d.workspace_id
        and n.recipient_user_id = d.user_id
        and n.source_key = d.source_key
        and n.source_revision = d.source_revision
        and n.source_stage = d.source_stage
    )
  order by d.due_at, d.source_key
  loop
    exit when total >= p_limit;
    v_summary := app_private.f22_subscription_core(v_rec.workspace_id, v_rec.client_id);
    if coalesce(v_summary->>'status' = 'refunded' and v_summary->>'refund_scope' = 'full', false) then
      continue;
    end if;
    v_notice_id := null;
    insert into app_private.staff_inbox_notices(
      workspace_id, recipient_user_id, notice_kind, source_key, source_revision, client_id, source_stage
    ) values (
      v_rec.workspace_id, v_rec.user_id, v_rec.notice_kind, v_rec.source_key,
      v_rec.source_revision, v_rec.client_id, v_rec.source_stage
    )
    on conflict do nothing
    returning id into v_notice_id;
    if v_notice_id is not null then
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (
        auth.uid(), 'staff_notice.enqueued', 'staff_inbox_notices', v_notice_id, v_rec.workspace_id,
        jsonb_build_object('notice_kind', v_rec.notice_kind)
      );
      total := total + 1;
    end if;
  end loop;
  return total;
end
$fn$;

alter function app_private.tp_deadline_notices_run(timestamptz, uuid, integer) owner to postgres;
revoke all on function app_private.tp_deadline_notices_run(timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function app_private.tp_deadline_notices_run(timestamptz, uuid, integer) to postgres;

create or replace function public.read_staff_notices(
  p_limit integer default 50,
  p_before timestamptz default null
) returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare actor uuid := auth.uid(); notices jsonb;
begin
  if actor is null or not exists (
    select 1 from public.staff_profiles p where p.user_id = actor
  ) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or (p_before is not null and not isfinite(p_before)) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'notice_id', x.id, 'workspace_id', x.workspace_id, 'notice_kind', x.notice_kind,
      'source_key', x.source_key, 'created_at', x.created_at, 'read_at', x.read_at,
      'client_name', case when x.notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead', 'subscription_expired',
        'client_assigned', 'checkin_submitted',
        'plan_due_soon', 'plan_overdue', 'checkin_due_soon', 'checkin_overdue'
      ) then x.client_name else null end,
      'expiry_date', case when x.notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead', 'subscription_expired'
      ) then x.source_revision::date else null end,
      'dismissed_at', x.dismissed_at)
      || case
        when x.notice_kind in ('plan_due_soon', 'plan_overdue') then jsonb_build_object(
          'client_id', x.client_id,
          'due_at', coalesce(
            (select rw.deadline_at from app_private.responsibility_windows rw
             where rw.workspace_id = x.workspace_id and rw.task_kind = 'initial_plan'
               and rw.source_assignment_id = x.source_key
               and rw.responsible_trainer_id = actor
             order by rw.window_no desc limit 1),
            (select sla.deadline_at from app_private.form_submission_slas sla
             where sla.workspace_id = x.workspace_id and sla.assignment_id = x.source_key)
          ),
          'plan_tab', case when exists (
              select 1 from public.plan_deliveries d
              join app_private.form_submissions s
                on s.workspace_id = d.workspace_id and s.assignment_id = x.source_key
              where d.workspace_id = x.workspace_id and d.client_id = x.client_id
                and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at
            ) then 'nutrition' else 'workout' end)
        when x.notice_kind in ('checkin_due_soon', 'checkin_overdue') then jsonb_build_object(
          'client_id', x.client_id,
          'due_at', coalesce(
            (select rw.deadline_at from app_private.responsibility_windows rw
             where rw.workspace_id = x.workspace_id and rw.task_kind = 'checkin'
               and rw.task_id = x.source_key
               and rw.responsible_trainer_id = actor
             order by rw.window_no desc limit 1),
            (select s.submitted_at + interval '24 hours' from app_private.form_submissions s
             where s.workspace_id = x.workspace_id and s.assignment_id = x.source_key)
          ))
        else '{}'::jsonb end
      order by x.created_at desc, x.id desc), '[]'::jsonb) into notices
  from (
    select n.*, c.name as client_name from app_private.staff_inbox_notices n
    left join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    where n.recipient_user_id = actor and n.dismissed_at is null
      and app_private.has_workspace_access(n.workspace_id, 'coaching_work')
      and (n.notice_kind not in ('plan_due_soon', 'plan_overdue', 'checkin_due_soon', 'checkin_overdue')
        or app_private.current_assigned_trainer(n.workspace_id, n.client_id) = actor
        or exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = n.workspace_id
            and rw.source_assignment_id = n.source_key
            and rw.responsible_trainer_id = actor
            and rw.ended_at is null
        ))
      and (p_before is null or n.created_at < p_before)
    order by n.created_at desc, n.id desc limit p_limit
  ) x;
  return jsonb_build_object('status', 'ok', 'notices', notices);
end
$fn$;

alter function public.read_staff_notices(integer, timestamptz) owner to postgres;
revoke all on function public.read_staff_notices(integer, timestamptz) from public, anon;
grant execute on function public.read_staff_notices(integer, timestamptz) to postgres, authenticated;

-- ===========================================================================
-- 3. W01-approved Owner operational reads (W2 one number, W3 fast set-based, W4 parity)
--    Untouched per W01: mark_all_priorities_read, set_priority_read_state,
--                       read_priorities, wo_priorities_feed.
-- ===========================================================================
-- Shared single-source work core (NO per-row SHA-256 hashing — W2 + W3 fast on 10,000 clients!).
-- Queries open responsibility_windows directly (ended_at IS NULL) so it never re-scans
-- all historical form_submissions/transitions!
create or replace function app_private.wo_priorities_work_core(p_workspace_id uuid)
returns table(
  kind text,
  client_id uuid,
  ref uuid,
  at timestamptz,
  revision integer,
  due_at timestamptz,
  win_trainer_id uuid,
  has_win boolean
)
language sql
stable
security definer
set search_path to ''
as $fn$
  -- Waiting-since (`at`) is ALWAYS the client's wait (submitted_at / created_at);
  -- deadline (`due_at`) and responsible coach (`win_trainer_id`) come from the open window when present,
  -- and fall back to today's rule (has_win = false -> current coach + stored SLA / submitted_at + 24h)
  -- so waiting items without a responsibility window never vanish.
  (select distinct on (x.client_id)
    'plan'::text as kind, x.client_id, x.ref, x.at, x.revision, x.due_at, x.win_trainer_id, x.has_win
  from (
    select
      rw.client_id,
      rw.source_assignment_id as ref,
      submission.submitted_at as at,
      submission.revision,
      coalesce(rw.deadline_at, sla.deadline_at) as due_at,
      rw.responsible_trainer_id as win_trainer_id,
      true as has_win
    from app_private.responsibility_windows rw
    join public.form_assignments a
      on a.workspace_id = rw.workspace_id and a.id = rw.source_assignment_id
    join app_private.form_submissions submission
      on submission.workspace_id = rw.workspace_id and submission.assignment_id = rw.source_assignment_id
    left join app_private.form_submission_slas sla
      on sla.workspace_id = rw.workspace_id and sla.assignment_id = rw.source_assignment_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'initial_plan'
      and rw.ended_at is null
      and rw.source_assignment_id is not null
      and not (
        exists (select 1 from public.plan_deliveries d
          where d.workspace_id = rw.workspace_id and d.client_id = rw.client_id
            and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d
          where d.workspace_id = rw.workspace_id and d.client_id = rw.client_id
            and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at)
      )

    union all

    select
      a.client_id,
      a.id as ref,
      submission.submitted_at as at,
      submission.revision,
      sla.deadline_at as due_at,
      null::uuid as win_trainer_id,
      false as has_win
    from app_private.form_submission_slas sla
    join public.form_assignments a
      on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where sla.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id
          and rw.task_kind = 'initial_plan'
          and rw.source_assignment_id = a.id
      )
      and not (
        exists (select 1 from public.plan_deliveries d
          where d.workspace_id = a.workspace_id and d.client_id = a.client_id
            and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d
          where d.workspace_id = a.workspace_id and d.client_id = a.client_id
            and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at)
      )
  ) x
  order by x.client_id, x.at, x.ref)

  union all

  (select distinct on (x.client_id)
    'checkin'::text as kind, x.client_id, x.ref, x.at, x.revision, x.due_at, x.win_trainer_id, x.has_win
  from (
    select
      rw.client_id,
      rw.task_id as ref,
      submission.submitted_at as at,
      submission.revision,
      coalesce(rw.deadline_at, submission.submitted_at + interval '24 hours') as due_at,
      rw.responsible_trainer_id as win_trainer_id,
      true as has_win
    from app_private.responsibility_windows rw
    join public.form_assignments a
      on a.workspace_id = rw.workspace_id and a.id = rw.task_id
    join app_private.form_submissions submission
      on submission.workspace_id = rw.workspace_id and submission.assignment_id = rw.task_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.ended_at is null
      and not exists (
        select 1 from app_private.workforce_checkin_disputes disp
        left join app_private.workforce_checkin_dispute_resolutions res
          on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
        where disp.workspace_id = p_workspace_id and disp.assignment_id = rw.task_id and res.id is null
      )

    union all

    select
      a.client_id,
      a.id as ref,
      submission.submitted_at as at,
      submission.revision,
      submission.submitted_at + interval '24 hours' as due_at,
      null::uuid as win_trainer_id,
      false as has_win
    from app_private.form_assignment_policies policy
    join public.form_assignments a
      on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id
      and policy.trigger_kind = 'weekly_checkin'
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id
          and rw.task_kind = 'checkin'
          and rw.task_id = a.id
      )
      and not exists (
        select 1 from app_private.workforce_checkin_transitions tr
        where tr.workspace_id = p_workspace_id and tr.assignment_id = a.id and tr.status = 'Followed Up'
      )
      and not exists (
        select 1 from app_private.workforce_checkin_disputes disp
        left join app_private.workforce_checkin_dispute_resolutions res
          on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
        where disp.workspace_id = p_workspace_id and disp.assignment_id = a.id and res.id is null
      )
  ) x
  order by x.client_id, x.at, x.ref)

  union all

  (select distinct on (q.client_id)
    'swap'::text, q.client_id, q.id, q.created_at, null::integer, null::timestamptz, null::uuid, false
  from public.food_replacement_requests q
  where q.workspace_id = p_workspace_id and q.status = 'open'
  order by q.client_id, q.created_at, q.id)
$fn$;

alter function app_private.wo_priorities_work_core(uuid) owner to postgres;
revoke all on function app_private.wo_priorities_work_core(uuid) from public, anon, authenticated;
grant execute on function app_private.wo_priorities_work_core(uuid) to postgres;

-- Keeps exact 6-column return signature so untouched wo_priorities_feed keeps working!
create or replace function app_private.wo_priorities_work(p_workspace_id uuid)
returns table(
  kind text,
  client_id uuid,
  ref uuid,
  at timestamptz,
  due_at timestamptz,
  event_key text
)
language sql
stable
security definer
set search_path to ''
as $fn$
  select w.kind, w.client_id, w.ref, w.at, w.due_at,
    case w.kind
      when 'swap' then 'replacement:' || w.ref::text
      else case w.kind when 'plan' then 'plan:' else 'review:' end || w.ref::text || ':'
        || coalesce(app_private.po_submission_revision_identifier(p_workspace_id, w.ref, w.revision)::text, 'none')
    end
  from app_private.wo_priorities_work_core(p_workspace_id) w
$fn$;

alter function app_private.wo_priorities_work(uuid) owner to postgres;
revoke all on function app_private.wo_priorities_work(uuid) from public, anon, authenticated;
grant execute on function app_private.wo_priorities_work(uuid) to postgres;

create or replace function app_private.wo_priorities_rows(
  p_workspace_id uuid,
  p_actor uuid,
  p_search text,
  p_unread_only boolean
) returns table(
  row_key text,
  kind text,
  hands text,
  coach_id uuid,
  client_id uuid,
  name text,
  handle text,
  ref uuid,
  event_key text,
  at timestamptz,
  is_unread boolean,
  minor bigint,
  currency text
)
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  can_approve boolean := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_pay boolean := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');
  needle text := nullif(btrim(app_private.normalize_search_text_v2(btrim(coalesce(p_search, '')))), '');
begin
  return query
  with feed as materialized (
    select f.* from app_private.wo_priorities_feed(p_workspace_id, p_actor, false) f
  ), read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = p_actor and s.workspace_id = p_workspace_id
  ), active_trainers as materialized (
    select m.user_id as trainer_id
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), client_coach as materialized (
    select distinct on (a.client_id) a.client_id, a.trainer_user_id as trainer_id
    from public.client_trainer_assignments a
    join active_trainers t on t.trainer_id = a.trainer_user_id
    where a.workspace_id = p_workspace_id and a.ended_at is null
    order by a.client_id, a.assigned_at desc, a.id desc
  ), work as materialized (
    select w.* from app_private.wo_priorities_work_core(p_workspace_id) w
  ), swap_notices as materialized (
    select n.source_key, max(n.read_at) as read_at
    from app_private.staff_inbox_notices n
    where n.workspace_id = p_workspace_id and n.recipient_user_id = p_actor
      and n.notice_kind = 'food_replacement_open'
    group by n.source_key
  ), work_assigned as (
    select
      k.kind,
      case
        when k.kind = 'swap' then cc.trainer_id
        when k.has_win then at_rw.trainer_id
        else cc.trainer_id
      end as owner_trainer_id,
      k.client_id, k.ref,
      case k.kind
        when 'swap' then 'replacement:' || k.ref::text
        else case k.kind when 'plan' then 'plan:' else 'review:' end || k.ref::text || ':'
          || coalesce(app_private.po_submission_revision_identifier(p_workspace_id, k.ref, k.revision)::text, 'none')
      end as event_key,
      k.at,
      coalesce(sn.read_at, rs.read_at) is null as is_unread
    from work k
    left join active_trainers at_rw on at_rw.trainer_id = k.win_trainer_id
    left join client_coach cc on cc.client_id = k.client_id
    left join swap_notices sn on k.kind = 'swap' and sn.source_key = k.ref
    left join read_states rs on rs.event_key = (
      case k.kind
        when 'swap' then 'replacement:' || k.ref::text
        else case k.kind when 'plan' then 'plan:' else 'review:' end || k.ref::text || ':'
          || coalesce(app_private.po_submission_revision_identifier(p_workspace_id, k.ref, k.revision)::text, 'none')
      end
    )
  ), everything as (
    select
      wa.kind,
      case when wa.owner_trainer_id is null or wa.owner_trainer_id = p_actor then 'you' else 'coach' end as hands,
      case when wa.owner_trainer_id is distinct from p_actor then wa.owner_trainer_id end as coach_id,
      wa.client_id, wa.ref, wa.event_key, wa.at, wa.is_unread,
      null::bigint as minor, null::text as currency
    from work_assigned wa

    union all

    select 'registration', 'you', null, f.client_id, f.client_id, f.event_key, f.created_at,
      f.read_at is null,
      coalesce(rli.amount_minor, rl.price_minor, mci.amount_minor, m.price_minor)::bigint,
      coalesce(rl.currency::text, m.currency::text)
    from feed f
    join public.clients c on c.workspace_id = p_workspace_id and c.id = f.client_id
    left join public.registration_links rl on rl.workspace_id = c.workspace_id and rl.id = c.registration_link_id
    left join public.registration_link_installments rli
      on rli.workspace_id = c.workspace_id and rli.link_id = c.registration_link_id and rli.seq = 1
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join app_private.manual_client_installments mci
      on mci.workspace_id = c.workspace_id and mci.client_id = c.id and mci.seq = 1
    where can_approve and f.vkind = 'approval'

    union all

    select 'overdue', 'you', null, f.client_id, i.id, f.event_key, f.created_at,
      f.read_at is null,
      (i.amount_minor - coalesce(paid.minor, 0))::bigint, i.currency::text
    from feed f
    join public.subscription_installments i on i.workspace_id = p_workspace_id and i.id = f.source_ref::uuid
    left join lateral (
      select case when e.kind = 'collection' then e.amount_minor else 0 end as minor
      from public.payment_events e
      where e.workspace_id = p_workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) paid on true
    where can_pay and f.vkind = 'payment'

    union all

    (select distinct on (f.client_id, f.vkind)
      case f.vkind when 'expired' then 'ended' else 'ending' end, 'client', null, f.client_id,
      split_part(f.event_key, ':', 2)::uuid, f.event_key,
      f.due_at::timestamptz - case f.vkind when 'expired' then interval '0' else interval '1 millisecond' end,
      f.read_at is null, null, null
    from feed f
    where f.vkind in ('exp_soon', 'expired')
    order by f.client_id, f.vkind, f.due_at desc, f.event_key)
  ), named as (
    select e.*, c.name, c.username_normalized,
      count(*) over (partition by lower(btrim(c.name)))
        - count(*) over (partition by lower(btrim(c.name)), e.client_id) > 0 as shared_name
    from everything e
    join public.clients c on c.workspace_id = p_workspace_id and c.id = e.client_id
  )
  select
    n.kind || ':' || coalesce(n.coach_id::text, n.hands),
    n.kind, n.hands, n.coach_id, n.client_id, n.name,
    case when n.shared_name then n.username_normalized end,
    n.ref, n.event_key, n.at, n.is_unread, n.minor, n.currency
  from named n
  where (not coalesce(p_unread_only, false) or n.is_unread)
    and (needle is null
      or position(needle in app_private.normalize_search_text_v2(n.name)) > 0
      or position(needle in app_private.normalize_search_text_v2(coalesce(n.username_normalized, ''))) > 0);
end
$fn$;

alter function app_private.wo_priorities_rows(uuid, uuid, text, boolean) owner to postgres;
revoke all on function app_private.wo_priorities_rows(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function app_private.wo_priorities_rows(uuid, uuid, text, boolean) to postgres;

-- W2: Shares wo_priorities_work + responsibility_windows with Home, Priorities, and Team!
create or replace function public.read_priorities_summary(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  actor uuid := auth.uid();
  can_approve boolean;
  can_pay boolean;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');

  with feed as materialized (
    select f.vkind as kind, (f.read_at is null) as is_unread
    from app_private.wo_priorities_feed(p_workspace_id, actor, false) f
  ), active_trainers as materialized (
    select m.user_id as trainer_id
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), client_coach as materialized (
    select distinct on (a.client_id) a.client_id, a.trainer_user_id as trainer_id
    from public.client_trainer_assignments a
    join active_trainers t on t.trainer_id = a.trainer_user_id
    where a.workspace_id = p_workspace_id and a.ended_at is null
    order by a.client_id, a.assigned_at desc, a.id desc
  ), work as materialized (
    select w.* from app_private.wo_priorities_work_core(p_workspace_id) w
  ), owner_work as (
    select
      case w.kind when 'checkin' then 'review' when 'swap' then 'replacement' else w.kind end as kind,
      w.client_id
    from work w
    join public.clients c on c.workspace_id = p_workspace_id and c.id = w.client_id
    left join active_trainers at_rw on at_rw.trainer_id = w.win_trainer_id
    left join client_coach cc on cc.client_id = w.client_id
    where (
      case
        when w.kind = 'swap' then cc.trainer_id
        when w.has_win then at_rw.trainer_id
        else cc.trainer_id
      end
    ) is null or (
      case
        when w.kind = 'swap' then cc.trainer_id
        when w.has_win then at_rw.trainer_id
        else cc.trainer_id
      end
    ) = actor
  ), owner_work_counts as (
    select
      count(*) filter (where kind = 'plan')::integer as plan_c,
      count(*) filter (where kind = 'review')::integer as review_c,
      count(*) filter (where kind = 'replacement')::integer as replacement_c
    from owner_work
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', count(*)::integer,
    'unread_count', count(*) filter (where f.is_unread)::integer,
    'kind_counts', jsonb_build_object(
      'approval', count(*) filter (where f.kind = 'approval')::integer,
      'payment', count(*) filter (where f.kind = 'payment')::integer,
      'plan', count(*) filter (where f.kind = 'plan')::integer,
      'review', count(*) filter (where f.kind = 'review')::integer,
      'replacement', count(*) filter (where f.kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where f.kind = 'exp_soon')::integer,
      'expired', count(*) filter (where f.kind = 'expired')::integer,
      'notice', count(*) filter (where f.kind in ('exp_soon', 'expired'))::integer
    ),
    'unread_kind_counts', jsonb_build_object(
      'approval', count(*) filter (where f.is_unread and f.kind = 'approval')::integer,
      'payment', count(*) filter (where f.is_unread and f.kind = 'payment')::integer,
      'plan', count(*) filter (where f.is_unread and f.kind = 'plan')::integer,
      'review', count(*) filter (where f.is_unread and f.kind = 'review')::integer,
      'replacement', count(*) filter (where f.is_unread and f.kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where f.is_unread and f.kind = 'exp_soon')::integer,
      'expired', count(*) filter (where f.is_unread and f.kind = 'expired')::integer,
      'notice', count(*) filter (where f.is_unread and f.kind in ('exp_soon', 'expired'))::integer
    ),
    'your_turn', (
      case when can_approve then count(*) filter (where f.kind = 'approval')::integer else 0 end
      + case when can_pay then count(*) filter (where f.kind = 'payment')::integer else 0 end
      + (select plan_c + review_c + replacement_c from owner_work_counts)
    ),
    'owner_kind_counts', jsonb_strip_nulls(jsonb_build_object(
      'approval', case when can_approve then nullif(count(*) filter (where f.kind = 'approval')::integer, 0) else null end,
      'payment', case when can_pay then nullif(count(*) filter (where f.kind = 'payment')::integer, 0) else null end,
      'plan', nullif((select plan_c from owner_work_counts), 0),
      'review', nullif((select review_c from owner_work_counts), 0),
      'replacement', nullif((select replacement_c from owner_work_counts), 0)
    ))
  ) into result from feed f;

  return result;
exception when others then
  if sqlstate = '42501' then return jsonb_build_object('status', 'not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end
$fn$;

alter function public.read_priorities_summary(uuid) owner to postgres;
revoke all on function public.read_priorities_summary(uuid) from public, anon;
grant execute on function public.read_priorities_summary(uuid) to postgres, authenticated;

-- W2: Shares wo_priorities_work + responsibility_windows with Bell, Priorities, and Team!
create or replace function public.wo_home_turns(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean;
  can_pay boolean;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() not in ('workspace_owner'::public.staff_role, 'platform_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');

  with pending_regs as materialized (
    select
      c.id as client_id, c.name, c.username_normalized, c.created_at,
      (c.created_at at time zone 'Africa/Cairo')::date as signed_up_on,
      coalesce(rli.amount_minor, rl.price_minor, mci.amount_minor, m.price_minor) as amount_minor,
      coalesce(rl.currency::text, m.currency::text) as currency,
      pv.name_en as package_name
    from public.clients c
    left join public.registration_links rl
      on rl.workspace_id = c.workspace_id and rl.id = c.registration_link_id
    left join public.registration_link_installments rli
      on rli.workspace_id = c.workspace_id and rli.link_id = c.registration_link_id and rli.seq = 1
    left join app_private.manual_client_terms m
      on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join app_private.manual_client_installments mci
      on mci.workspace_id = c.workspace_id and mci.client_id = c.id and mci.seq = 1
    left join public.package_versions pv
      on pv.workspace_id = c.workspace_id
     and pv.id = coalesce(rl.package_version_id, m.package_version_id, c.package_version_id)
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id, e.id as tail_event_id, e.kind, e.revision,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where can_pay and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id from public.subscription_obligation_cancellations c
    where can_pay and c.workspace_id = p_workspace_id
  ), ending_refund_subs as materialized (
    select distinct r.subscription_id from app_private.ending_refunds r
    where can_pay and r.workspace_id = p_workspace_id
  ), non_cancelled_inst as materialized (
    select
      i.id as obligation_id, i.subscription_id, i.renewal_id, s.client_id, i.seq,
      i.amount_minor::bigint as amount_minor, i.currency::text as currency,
      case when i.source_kind = 'renewal_schedule' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on,
      coalesce(lp.paid_minor, 0) as paid_minor,
      coalesce(lp.kind = 'collection', false) as is_collected,
      coalesce(lp.revision, 0) as revision,
      lp.tail_event_id,
      row_number() over (partition by i.subscription_id, i.renewal_id order by i.seq) as place,
      count(*) over (partition by i.subscription_id, i.renewal_id)::integer as part_of,
      coalesce(bool_and(coalesce(lp.kind = 'collection', false)) over (
        partition by i.subscription_id, i.renewal_id
        order by i.seq rows between unbounded preceding and 1 preceding
      ), true) as prev_all_collected,
      coalesce(r.package_version_id, s.package_version_id) as pkg_ver_id
    from public.subscriptions s
    join public.subscription_installments i on i.workspace_id = s.workspace_id and i.subscription_id = s.id
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join public.subscription_renewals r on r.workspace_id = i.workspace_id and r.id = i.renewal_id
    left join latest_pay lp on lp.obligation_id = i.id
    left join cancelled_obs co on co.obligation_id = i.id
    where can_pay and s.workspace_id = p_workspace_id and co.obligation_id is null
  ), due_inst as materialized (
    select
      n.*, c.name, c.username_normalized, c.approval_state, c.deletion_state, pv.name_en as package_name,
      (not n.is_collected and c.approval_state = 'approved' and c.deletion_state = 'active'
        and er.subscription_id is null and n.prev_all_collected) as payable_now
    from non_cancelled_inst n
    join public.clients c on c.workspace_id = p_workspace_id and c.id = n.client_id
    left join public.package_versions pv on pv.workspace_id = p_workspace_id and pv.id = n.pkg_ver_id
    left join ending_refund_subs er on er.subscription_id = n.subscription_id
    where n.due_on <= today and greatest(n.amount_minor - n.paid_minor, 0) > 0
  ), active_trainers as materialized (
    select m.user_id as trainer_id, p.display_name as name, p.look
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), client_coach as materialized (
    select distinct on (a.client_id) a.client_id, a.trainer_user_id as trainer_id
    from public.client_trainer_assignments a
    join active_trainers t on t.trainer_id = a.trainer_user_id
    where a.workspace_id = p_workspace_id and a.ended_at is null
    order by a.client_id, a.assigned_at desc, a.id desc
  ), staff_work as materialized (
    select w.client_id, w.kind, w.ref, w.at as since_ts, w.win_trainer_id, w.has_win
    from app_private.wo_priorities_work_core(p_workspace_id) w
  ), work_enriched as materialized (
    select
      w.client_id, c.name, c.username_normalized, w.kind, w.since_ts,
      (w.since_ts at time zone 'Africa/Cairo')::date as since_day,
      greatest(0, today - (w.since_ts at time zone 'Africa/Cairo')::date)::integer as days,
      case
        when w.kind = 'swap' then cc.trainer_id
        when w.has_win then at_rw.trainer_id
        else cc.trainer_id
      end as trainer_id
    from staff_work w
    join public.clients c on c.workspace_id = p_workspace_id and c.id = w.client_id
    left join active_trainers at_rw on at_rw.trainer_id = w.win_trainer_id
    left join client_coach cc on cc.client_id = w.client_id
  ), own_work_all as materialized (
    select * from work_enriched where trainer_id is null or trainer_id = actor
  ), top_regs as materialized (
    select * from pending_regs order by created_at asc, client_id asc limit 5
  ), top_inst as materialized (
    select * from due_inst where payable_now order by due_on asc, obligation_id asc limit 4
  ), top_own_work as materialized (
    select * from own_work_all order by since_ts asc, client_id asc, kind asc limit 3
  ), dup_names as materialized (
    select lower(btrim(name)) as norm_name
    from (
      select client_id, name from pending_regs
      union select client_id, name from top_inst
      union select client_id, name from top_own_work
    ) people
    group by lower(btrim(name)) having count(*) > 1
  ), trainer_client_counts as materialized (
    select cc.trainer_id, count(*)::integer as clients_cnt
    from client_coach cc
    join public.clients c on c.workspace_id = p_workspace_id and c.id = cc.client_id
    where c.approval_state = 'approved' and c.deletion_state = 'active'
    group by cc.trainer_id
  ), trainer_work as materialized (
    select w.trainer_id, w.client_id, w.name, w.kind, w.days, w.since_day, w.since_ts,
      row_number() over (partition by w.trainer_id order by w.since_ts asc, w.client_id asc, w.kind asc) as rn
    from work_enriched w
    where w.trainer_id is not null and w.trainer_id <> actor
  ), trainer_stats as materialized (
    select
      t.trainer_id, t.name, t.look,
      coalesce(tc.clients_cnt, 0)::integer as clients,
      coalesce(ws.waiting_cnt, 0)::integer as waiting_count,
      ws.oldest_days, ws.oldest_ts,
      row_number() over (
        order by (coalesce(ws.waiting_cnt, 0) > 0) desc, ws.oldest_ts asc nulls last,
          coalesce(ws.waiting_cnt, 0) desc, coalesce(tc.clients_cnt, 0) desc, t.name asc, t.trainer_id asc
      ) as rank_pos
    from active_trainers t
    left join trainer_client_counts tc on tc.trainer_id = t.trainer_id
    left join (
      select tw.trainer_id, count(*)::integer as waiting_cnt, max(tw.days)::integer as oldest_days, min(tw.since_ts) as oldest_ts
      from trainer_work tw group by tw.trainer_id
    ) ws on ws.trainer_id = t.trainer_id
    where t.trainer_id <> actor
  ), unassigned_cnt as (
    select count(*)::integer as cnt
    from public.clients c
    left join client_coach cc on cc.client_id = c.id
    where c.workspace_id = p_workspace_id and c.approval_state = 'approved'
      and c.deletion_state = 'active' and cc.client_id is null
  ), counts_you as (
    select
      case when can_approve then (select count(*)::integer from pending_regs) else null::integer end as approvals_c,
      case when can_pay then (select count(*)::integer from due_inst) else null::integer end as payments_c,
      (select count(*)::integer from own_work_all) as works_c
  )
  select jsonb_build_object(
    'status', 'ok', 'as_of', sampled, 'today', today,
    'you', jsonb_build_object(
      'count', coalesce(cy.approvals_c, 0) + coalesce(cy.payments_c, 0) + cy.works_c,
      'approvals', cy.approvals_c, 'payments', cy.payments_c, 'works', cy.works_c,
      'registrations', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.client_id, 'client_id', r.client_id, 'name', r.name,
          'username', case when dn.norm_name is not null then r.username_normalized else null end,
          'days', greatest(0, today - r.signed_up_on)::integer,
          'amount_minor', case when r.amount_minor is not null then r.amount_minor::text else null end,
          'currency', r.currency, 'package_name', r.package_name, 'signed_up_on', r.signed_up_on
        ) order by r.created_at asc, r.client_id asc)
        from top_regs r left join dup_names dn on dn.norm_name = lower(btrim(r.name))
      ), '[]'::jsonb),
      'installments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', i.obligation_id, 'client_id', i.client_id, 'name', i.name,
          'username', case when dn.norm_name is not null then i.username_normalized else null end,
          'days', greatest(0, today - i.due_on)::integer,
          'amount_minor', i.amount_minor::text, 'currency', i.currency, 'package_name', i.package_name,
          'part', jsonb_build_array(i.place, i.part_of), 'due_on', i.due_on,
          'subscription_id', i.subscription_id, 'seq', i.seq, 'revision', i.revision, 'tail_event_id', i.tail_event_id
        ) order by i.due_on asc, i.obligation_id asc)
        from top_inst i left join dup_names dn on dn.norm_name = lower(btrim(i.name))
      ), '[]'::jsonb),
      'own_work', coalesce((
        select jsonb_agg(jsonb_build_object(
          'client_id', w.client_id, 'name', w.name,
          'username', case when dn.norm_name is not null then w.username_normalized else null end,
          'kind', w.kind, 'days', w.days, 'since', w.since_day
        ) order by w.since_ts asc, w.client_id asc, w.kind asc)
        from top_own_work w left join dup_names dn on dn.norm_name = lower(btrim(w.name))
      ), '[]'::jsonb)
    ),
    'coaches', jsonb_build_object(
      'total_coaches', (select count(*)::integer from trainer_stats),
      'unassigned_clients', (select cnt from unassigned_cnt),
      'waiting_total', coalesce((select sum(waiting_count)::integer from trainer_stats), 0),
      'more', jsonb_build_object(
        'coaches', (select count(*)::integer from trainer_stats where rank_pos > 5),
        'waiting', coalesce((select sum(waiting_count)::integer from trainer_stats where rank_pos > 5), 0)
      ),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', ts.trainer_id, 'name', ts.name, 'look', ts.look, 'clients', ts.clients,
          'waiting_count', ts.waiting_count, 'oldest_days', ts.oldest_days,
          'oldest_items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'client_id', tw.client_id, 'name', tw.name, 'kind', tw.kind, 'days', tw.days, 'since', tw.since_day
            ) order by tw.rn asc)
            from trainer_work tw where tw.trainer_id = ts.trainer_id and tw.rn <= 4
          ), '[]'::jsonb)
        ) order by ts.rank_pos asc)
        from trainer_stats ts where ts.rank_pos <= 5
      ), '[]'::jsonb)
    )
  ) into result from counts_you cy;

  return result;
end
$fn$;

alter function public.wo_home_turns(uuid) owner to postgres;
revoke all on function public.wo_home_turns(uuid) from public, anon;
grant execute on function public.wo_home_turns(uuid) to postgres, authenticated;

create or replace function public.wo_team_work(
  p_workspace_id uuid,
  p_kind text default null::text,
  p_search text default null::text,
  p_item uuid default null::uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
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
    select w.*, ow.deadline_at as win_due_at, (ow.id is not null) as has_win
    from app_private.wo_team_waits(p_workspace_id, actor, p_kind, p_search) w
    left join app_private.responsibility_windows ow
      on ow.workspace_id = p_workspace_id
     and ow.task_kind = 'checkin'
     and ow.task_id = w.ref
     and ow.ended_at is null
     and w.kind = 'checkin'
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
      count(*) filter (where w.kind = 'checkin' and coalesce(w.win_due_at, w.at + interval '24 hours') < sampled)::integer as late,
      min(w.at) as oldest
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
    select coalesce(ct_rw.id, cc.trainer_user_id) as id,
      count(*)::integer as n,
      count(*) filter (where f.state = 'rejected')::integer as rejected
    from app_private.checkin_followups f
    join public.form_assignments a on a.workspace_id = f.workspace_id and a.id = f.assignment_id
    left join app_private.checkin_window_state lw
      on lw.workspace_id = f.workspace_id and lw.assignment_id = f.assignment_id
    left join coaches ct_rw on ct_rw.id = lw.responsible_trainer_id
    left join lateral (select x.trainer_user_id from public.client_trainer_assignments x
      join coaches t on t.id = x.trainer_user_id
      where x.workspace_id = a.workspace_id and x.client_id = a.client_id and x.ended_at is null
      order by x.assigned_at desc, x.id desc limit 1) cc on lw.window_id is null
    where p_kind = 'checkin' and f.workspace_id = p_workspace_id and f.reported_at >= since
    group by coalesce(ct_rw.id, cc.trainer_user_id)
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
end
$fn$;

alter function public.wo_team_work(uuid, text, text, uuid) owner to postgres;
revoke all on function public.wo_team_work(uuid, text, text, uuid) from public, anon;
grant execute on function public.wo_team_work(uuid, text, text, uuid) to postgres, authenticated;

create or replace function public.wo_checkins_reviewed(
  p_workspace_id uuid,
  p_coach uuid,
  p_before timestamptz default null,
  p_before_ref uuid default null,
  p_limit integer default 20
) returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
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
      'state', case when x.state = 'rejected' then 'rejected'
        when x.due_at is null or x.reported_at <= x.due_at then 'onTime' else 'late' end,
      'reason', case when x.state = 'rejected' then x.reason end,
      'you', x.reported_by is not distinct from actor,
      'by', x.reviewer, 'lifter', coalesce(x.reviewer_role = 'platform_owner', false))
    order by x.reported_at desc, x.assignment_id desc), '[]'::jsonb) into result
  from (
    select f.*, a.client_id, c.name, s.submitted_at, q.role as reviewer_role,
      case when q.role <> 'platform_owner' then q.display_name end as reviewer,
      coalesce(lw.deadline_at, s.submitted_at + interval '24 hours') as due_at
    from app_private.checkin_followups f
    join public.form_assignments a on a.workspace_id = f.workspace_id and a.id = f.assignment_id
    join app_private.form_submissions s on s.workspace_id = f.workspace_id and s.assignment_id = f.assignment_id
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    left join public.staff_profiles q on q.user_id = f.reported_by
    left join app_private.checkin_window_state lw
      on lw.workspace_id = f.workspace_id and lw.assignment_id = f.assignment_id
    left join lateral (select t.trainer_user_id from public.client_trainer_assignments t
      join public.workspace_memberships m on m.workspace_id = t.workspace_id and m.user_id = t.trainer_user_id and m.revoked_at is null
      join public.staff_profiles p on p.user_id = t.trainer_user_id and p.role = 'trainer'::public.staff_role
      where t.workspace_id = a.workspace_id and t.client_id = a.client_id and t.ended_at is null and t.trainer_user_id <> actor
        and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = t.trainer_user_id)
      order by t.assigned_at desc, t.id desc limit 1) cc on lw.window_id is null
    where f.workspace_id = p_workspace_id and f.reported_at >= since
      and (case when lw.window_id is not null then
        case when lw.responsible_trainer_id <> actor then lw.responsible_trainer_id end
        else cc.trainer_user_id end) is not distinct from p_coach
      and (p_before is null or (f.reported_at, f.assignment_id) < (p_before, p_before_ref))
    order by f.reported_at desc, f.assignment_id desc limit p_limit) x;
  return jsonb_build_object('status', 'ok', 'items', result);
end
$fn$;

alter function public.wo_checkins_reviewed(uuid, uuid, timestamptz, uuid, integer) owner to postgres;
revoke all on function public.wo_checkins_reviewed(uuid, uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.wo_checkins_reviewed(uuid, uuid, timestamptz, uuid, integer) to postgres, authenticated;

-- W3: Replaced slow 100-row loop (which called read_form_answer per row!) with set-based SQL over responsibility_windows!
create or replace function public.owner_team_workload_period(
  p_workspace_id uuid,
  p_period_start date,
  p_period_end date
) returns table(
  trainer_user_id uuid,
  period_start date,
  period_end date,
  completed_plans bigint,
  late_plans bigint,
  completed_followups bigint,
  late_followups bigint,
  plan_scope text,
  followup_scope text
)
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  sampled timestamptz := statement_timestamp();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role)
    or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_period_start is null or p_period_end is null or not isfinite(p_period_start) or not isfinite(p_period_end)
    or p_period_end < p_period_start or p_period_end - p_period_start > 400 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
  with checkin_stats as materialized (
    select
      x.user_id,
      sum(x.completed)::bigint as completed,
      sum(x.late)::bigint as late
    from (
      select
        rw.responsible_trainer_id as user_id,
        count(*) filter (where rw.end_reason = 'answered')::bigint as completed,
        count(*) filter (where rw.missed_at is not null
          or (rw.ended_at is null and rw.deadline_at < sampled))::bigint as late
      from app_private.responsibility_windows rw
      join public.form_assignments a
        on a.workspace_id = rw.workspace_id and a.id = rw.task_id
      where rw.workspace_id = p_workspace_id
        and rw.task_kind = 'checkin'
        and rw.responsible_trainer_id is not null
        and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and substring(a.occurrence_key from 16)::date between p_period_start and p_period_end
      group by rw.responsible_trainer_id

      union all

      select
        resp.trainer_user_id as user_id,
        count(*) filter (where done.occurred_at is not null)::bigint as completed,
        count(*) filter (where
          exists (select 1 from app_private.workforce_checkin_transitions lt
            where lt.workspace_id = a.workspace_id and lt.assignment_id = a.id and lt.status = 'Late')
          or (s.submitted_at + interval '24 hours' < sampled
            and (done.occurred_at is null or done.occurred_at > s.submitted_at + interval '24 hours'))
        )::bigint as late
      from public.form_assignments a
      join app_private.form_assignment_policies p
        on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
      join app_private.form_submissions s
        on s.workspace_id = a.workspace_id and s.assignment_id = a.id
      left join lateral (
        select t.occurred_at from app_private.workforce_checkin_transitions t
        where t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
        order by t.occurred_at desc, t.id desc limit 1
      ) done on true
      cross join lateral (
        select (select h.trainer_user_id from public.client_trainer_assignments h
          where h.workspace_id = a.workspace_id and h.client_id = a.client_id
            and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
          order by h.assigned_at desc, h.id desc limit 1) as trainer_user_id
      ) resp
      where a.workspace_id = p_workspace_id
        and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and substring(a.occurrence_key from 16)::date between p_period_start and p_period_end
        and not exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id
        )
        and resp.trainer_user_id is not null
      group by resp.trainer_user_id
    ) x
    group by x.user_id
  ), plan_done as materialized (
    select d.delivered_by as user_id, count(distinct d.plan_id)::bigint as n
    from public.plan_deliveries d
    where d.workspace_id = p_workspace_id
      and (d.delivered_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end
    group by d.delivered_by
  ), plan_late as materialized (
    select e.trainer_user_id as user_id, count(*)::bigint as n
    from public.workforce_plan_delay_events e
    where e.workspace_id = p_workspace_id
      and (e.breach_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end
    group by e.trainer_user_id
  ), trainers as (
    select m.user_id from public.workspace_memberships m
      join public.staff_profiles s on s.user_id = m.user_id and s.role = 'trainer'
      where m.workspace_id = p_workspace_id and m.revoked_at is null
    union select pd.user_id from plan_done pd
    union select pl.user_id from plan_late pl
    union select cs.user_id from checkin_stats cs
  )
  select
    t.user_id,
    p_period_start,
    p_period_end,
    coalesce(pd.n, 0::bigint),
    coalesce(pl.n, 0::bigint),
    coalesce(cs.completed, 0::bigint),
    coalesce(cs.late, 0::bigint),
    'plan_deliveries + workforce_plan_delay_events'::text,
    'weekly_checkin_assignments + followup_history'::text
  from trainers t
  left join plan_done pd on pd.user_id = t.user_id
  left join plan_late pl on pl.user_id = t.user_id
  left join checkin_stats cs on cs.user_id = t.user_id;

  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
end
$fn$;

alter function public.owner_team_workload_period(uuid, date, date) owner to postgres;
revoke all on function public.owner_team_workload_period(uuid, date, date) from public, anon;
grant execute on function public.owner_team_workload_period(uuid, date, date) to postgres, authenticated;

-- ===========================================================================
-- 4. W01-approved Owner performance, finance & client reads (W1, W3, W4, Case 52/59)
-- ===========================================================================
drop function if exists app_private.po_checkin_marks(uuid, date, date);

create or replace function app_private.po_checkin_marks(
  p_workspace_id uuid,
  p_from date,
  p_until date
) returns table(
  workspace_id uuid,
  assignment_id uuid,
  window_id uuid,
  deduction_entry_id uuid,
  client_id uuid,
  planned_on date,
  sent_at timestamptz,
  due_at timestamptz,
  trainer_id uuid,
  done_at timestamptz,
  done_by uuid,
  answer text,
  reason text,
  mark text,
  given_back boolean
)
language sql
stable
security definer
set search_path to ''
as $fn$
  select
    rw.workspace_id,
    rw.task_id as assignment_id,
    rw.id as window_id,
    rw.deduction_entry_id,
    rw.client_id,
    substring(a.occurrence_key from 16)::date as planned_on,
    s.submitted_at as sent_at,
    d.due_at,
    rw.responsible_trainer_id as trainer_id,
    case when rw.end_reason = 'answered' then f.reported_at else null end as done_at,
    case when rw.end_reason = 'answered' then f.reported_by else null end as done_by,
    case when rw.end_reason = 'answered'
      then case f.state when 'reported' then 'waiting' else coalesce(f.state, 'none') end
      else 'none' end as answer,
    case when rw.end_reason = 'answered' then f.reason else null end as reason,
    case
      when rw.end_reason = 'answered' then
        case when f.reported_at <= d.due_at and coalesce(f.state, 'none') <> 'rejected'
          then 'in' else 'late' end
      when rw.ended_at is not null then
        case when rw.missed_at is not null or d.due_at < rw.ended_at then 'late' else 'on' end
      else
        case when statement_timestamp() > d.due_at then 'open' else 'on' end
    end as mark,
    exists (
      select 1
      from app_private.workforce_checkin_disputes x
      join app_private.workforce_checkin_dispute_resolutions r
        on r.workspace_id = x.workspace_id and r.dispute_id = x.id
      where x.workspace_id = rw.workspace_id
        and r.outcome = 'valid'
        and (
          (rw.deduction_entry_id is not null and x.penalty_entry_id = rw.deduction_entry_id)
          or (x.window_id = rw.id)
          or (x.window_id is null and x.penalty_entry_id is null and x.assignment_id = rw.task_id)
        )
    ) as given_back
  from app_private.responsibility_windows rw
  join app_private.form_submissions s
    on s.workspace_id = rw.workspace_id and s.assignment_id = rw.task_id
  join public.form_assignments a
    on a.workspace_id = rw.workspace_id and a.id = rw.task_id
  cross join lateral (
    select coalesce(rw.deadline_at, s.submitted_at + interval '24 hours') as due_at
  ) d
  left join app_private.checkin_followups f
    on f.workspace_id = rw.workspace_id and f.assignment_id = rw.task_id
  where rw.task_kind = 'checkin'
    and (p_workspace_id is null or rw.workspace_id = p_workspace_id)
    and d.due_at >= p_from::timestamp at time zone 'Africa/Cairo'
    and d.due_at < p_until::timestamp at time zone 'Africa/Cairo'
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and not (rw.ended_at is not null and rw.end_reason <> 'answered' and rw.missed_at is null and (rw.deadline_at is null or rw.deadline_at >= rw.ended_at))

  union all

  -- Windowless fallback: any submitted weekly_checkin without a window follows today's rule
  select
    s.workspace_id,
    s.assignment_id,
    null::uuid as window_id,
    null::uuid as deduction_entry_id,
    a.client_id,
    substring(a.occurrence_key from 16)::date as planned_on,
    s.submitted_at as sent_at,
    d.due_at,
    t.trainer_user_id as trainer_id,
    f.reported_at as done_at,
    f.reported_by as done_by,
    case f.state when 'reported' then 'waiting' else coalesce(f.state, 'none') end as answer,
    f.reason,
    case
      when f.reported_at is null then case when statement_timestamp() > d.due_at then 'open' else 'on' end
      when f.reported_at <= d.due_at and f.state <> 'rejected' then 'in' else 'late'
    end as mark,
    exists (
      select 1
      from app_private.workforce_checkin_disputes x
      join app_private.workforce_checkin_dispute_resolutions r
        on r.workspace_id = x.workspace_id and r.dispute_id = x.id
      where x.workspace_id = s.workspace_id and x.assignment_id = s.assignment_id and r.outcome = 'valid'
    ) as given_back
  from app_private.form_submissions s
  join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
  join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  cross join lateral (select s.submitted_at + interval '24 hours' as due_at) d
  left join lateral (
    select h.trainer_user_id from public.client_trainer_assignments h
    where h.workspace_id = a.workspace_id and h.client_id = a.client_id
      and h.assigned_at <= d.due_at and (h.ended_at is null or h.ended_at > d.due_at)
    order by h.assigned_at desc, h.id desc limit 1
  ) t on true
  left join app_private.checkin_followups f
    on f.workspace_id = s.workspace_id and f.assignment_id = s.assignment_id
  where (p_workspace_id is null or s.workspace_id = p_workspace_id)
    and s.submitted_at >= p_from::timestamp at time zone 'Africa/Cairo' - interval '24 hours'
    and s.submitted_at < p_until::timestamp at time zone 'Africa/Cairo' - interval '24 hours'
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and not exists (
      select 1 from app_private.responsibility_windows rw
      where rw.workspace_id = s.workspace_id
        and rw.task_kind = 'checkin'
        and rw.task_id = s.assignment_id
    )
$fn$;

alter function app_private.po_checkin_marks(uuid, date, date) owner to postgres;
revoke all on function app_private.po_checkin_marks(uuid, date, date) from public, anon, authenticated;
grant execute on function app_private.po_checkin_marks(uuid, date, date) to postgres;

create or replace function public.po_performance_read(p_workspace_id uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  this_month constant date := app_private.p7_month_for_trigger(statement_timestamp());
  first_month date;
  trend_from date;
  trend_until date;
  marks jsonb; trend jsonb; elsewhere jsonb; strikes jsonb; results jsonb; weights jsonb;
  nets jsonb; parts jsonb; funnel jsonb; closed jsonb; refunds jsonb;
  held_covers jsonb; coverage_pairs jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false)
    or not coalesce(app_private.has_workspace_access(p_workspace_id, null), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select app_private.p7_month_for_trigger(w.created_at) into first_month from public.workspaces w where w.id = p_workspace_id;
  if first_month is null then return '{"status":"not_found"}'::jsonb; end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 or p_month > this_month or p_month < date '2020-01-01' then
    return '{"status":"invalid_period"}'::jsonb;
  end if;
  trend_until := case when p_month > this_month - interval '6 months' then this_month else p_month end;
  trend_from := greatest(first_month, (trend_until - interval '5 months')::date);

  with rows as (
    select m.* from app_private.po_checkin_marks(p_workspace_id, p_month, (p_month + interval '1 month')::date) m
    union
    select m.* from (
      select f.assignment_id from app_private.checkin_followups f where f.workspace_id = p_workspace_id and f.state = 'reported'
      union
      select x.assignment_id from app_private.workforce_checkin_disputes x
        where x.workspace_id = p_workspace_id and not exists (select 1 from app_private.workforce_checkin_dispute_resolutions r
          where r.workspace_id = x.workspace_id and r.dispute_id = x.id)
    ) w join app_private.po_checkin_marks(p_workspace_id, first_month, (this_month + interval '2 months')::date) m using (assignment_id)
  ), unsent as (
    select a.id as assignment_id, a.client_id, substring(a.occurrence_key from 16)::date as planned_on,
      app_private.current_assigned_trainer(a.workspace_id, a.client_id) as trainer_id
    from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where a.workspace_id = p_workspace_id and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date >= p_month and substring(a.occurrence_key from 16)::date < (p_month + interval '1 month')::date
      and a.client_deadline_at <= statement_timestamp()
      and not exists (select 1 from app_private.form_submissions s where s.workspace_id = a.workspace_id and s.assignment_id = a.id)
  )
  select coalesce(jsonb_agg(x.row order by x.at, x.id), '[]'::jsonb) into marks from (
    select r.due_at as at, r.assignment_id as id, jsonb_strip_nulls(jsonb_build_object(
      'id', r.assignment_id, 'client_id', r.client_id, 'client', c.name, 'coach', r.trainer_id, 'planned', r.planned_on,
      'sent', r.sent_at, 'done', r.done_at, 'by', r.done_by, 'answer', r.answer, 'reason', r.reason,
      'cost', (select to_char(e.effective_month, 'YYYY-MM') from public.p7_adjustment_entries e
        where e.workspace_id = r.workspace_id and e.reason_code = 'checkin_delay'
          and (e.id = r.deduction_entry_id or (r.deduction_entry_id is null and e.source_key = r.assignment_id))
        limit 1),
      'dispute', (select jsonb_strip_nulls(jsonb_build_object('id', x.id, 'why', x.reason_code, 'at', x.opened_at,
          'state', coalesce(z.outcome, 'open'), 'more', case when z.outcome = 'additionalPenalty' then abs(e.points)::text end))
        from app_private.workforce_checkin_disputes x
        left join app_private.workforce_checkin_dispute_resolutions z on z.workspace_id = x.workspace_id and z.dispute_id = x.id
        left join public.p7_adjustment_entries e on e.workspace_id = z.workspace_id and e.id = z.ledger_entry_id
        where x.workspace_id = r.workspace_id
          and (
            (r.deduction_entry_id is not null and x.penalty_entry_id = r.deduction_entry_id)
            or (r.window_id is not null and x.window_id = r.window_id)
            or (r.window_id is null and x.assignment_id = r.assignment_id)
            or (x.window_id is null and x.penalty_entry_id is null and x.assignment_id = r.assignment_id)
          )
        order by x.opened_at desc, x.id desc limit 1)
    )) as row
    from rows r join public.clients c on c.workspace_id = r.workspace_id and c.id = r.client_id
    union all
    select u.planned_on::timestamp at time zone 'Africa/Cairo', u.assignment_id, jsonb_strip_nulls(jsonb_build_object(
      'id', u.assignment_id, 'client_id', u.client_id, 'client', c.name, 'coach', u.trainer_id, 'planned', u.planned_on, 'answer', 'none'))
    from unsent u join public.clients c on c.workspace_id = p_workspace_id and c.id = u.client_id
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('coach', g.trainer_id, 'month', to_char(g.month, 'YYYY-MM'),
      'in', g.n_in, 'late', g.n_late, 'open', g.n_open, 'back', g.n_back, 'replies', g.replies, 'middle', g.middle, 'average', g.average)
      order by g.month, g.trainer_id), '[]'::jsonb) into trend
  from (
    select m.trainer_id, app_private.p7_month_for_trigger(m.due_at) as month,
      count(*) filter (where m.mark = 'in') as n_in, count(*) filter (where m.mark = 'late') as n_late,
      count(*) filter (where m.mark = 'open') as n_open, count(*) filter (where m.given_back and m.mark in ('late', 'open')) as n_back,
      count(*) filter (where k.minutes is not null) as replies,
      round((percentile_cont(0.5) within group (order by k.minutes))::numeric) as middle, round(avg(k.minutes)) as average
    from app_private.po_checkin_marks(p_workspace_id, trend_from, (trend_until + interval '1 month')::date) m
    cross join lateral (select case when m.done_at is not null and m.answer <> 'rejected'
      then greatest(0, extract(epoch from m.done_at - m.sent_at) / 60)::numeric end as minutes) k
    group by 1, 2
  ) g;

  select coalesce(jsonb_object_agg(w.id, jsonb_build_object('first', to_char(app_private.p7_month_for_trigger(w.created_at), 'YYYY-MM'),
      'open', coalesce(o.n, 0))), '{}'::jsonb) into elsewhere
  from public.workspaces w
  left join (select m.workspace_id, count(*) as n from app_private.po_checkin_marks(null, p_month, (p_month + interval '1 month')::date) m
    where m.mark = 'open' group by 1) o on o.workspace_id = w.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'at', e.breach_at,
      'coach', coalesce((select c.target_trainer_user_id from public.workforce_strike_corrections c
        where c.workspace_id = e.workspace_id and c.strike_id = e.id and c.correction_kind = 'reattribute'
        order by c.correction_no desc limit 1), e.trainer_user_id),
      'void', coalesce((select c.correction_kind = 'void' from public.workforce_strike_corrections c
        where c.workspace_id = e.workspace_id and c.strike_id = e.id and c.correction_kind in ('void', 'reinstate')
        order by c.correction_no desc limit 1), false),
      'log', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('did', c.correction_kind, 'why', c.reason_code,
          'at', c.recorded_at, 'to', c.target_trainer_user_id)) order by c.correction_no)
        from public.workforce_strike_corrections c where c.workspace_id = e.workspace_id and c.strike_id = e.id), '[]'::jsonb))
      order by e.breach_at desc, e.id), '[]'::jsonb) into strikes
  from public.workforce_strike_events e
  where e.workspace_id = p_workspace_id and e.breach_at > now() - interval '90 days' and e.breach_at <= now();

  select coalesce(jsonb_agg(jsonb_build_object('coach', q.trainer_id, 'of', q.category, 'n', q.revision, 'good', q.positive_count,
      'bad', q.negative_count, 'plus', (q.positive_weight * 100)::bigint, 'minus', (q.negative_weight * 100)::bigint, 'at', q.created_at)
      order by q.trainer_id, q.category, q.revision), '[]'::jsonb) into results
  from public.p7_monthly_quality_revisions q where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM');

  select coalesce(jsonb_agg(jsonb_build_object('coach', s.trainer_id, 'of', s.category, 'plus', (s.positive_weight * 100)::bigint,
      'minus', (s.negative_weight * 100)::bigint)), '[]'::jsonb) into weights
  from (select distinct on (x.trainer_id, x.category) x.* from public.p7_trainer_quality_settings x
    where x.workspace_id = p_workspace_id order by x.trainer_id, x.category, x.revision desc) s;

  select coalesce(jsonb_agg(jsonb_build_object('person', n.staff_user_id, 'month', to_char(n.effective_month, 'YYYY-MM'),
      'c', (n.points * 100)::bigint)), '[]'::jsonb) into nets
  from (select l.staff_user_id, l.effective_month, sum(l.points) as points from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month between least(trend_from, p_month) and trend_until group by 1, 2) n;
  select coalesce(jsonb_agg(jsonb_build_object('person', n.staff_user_id, 'kind', n.kind, 'n', n.n, 'c', (n.points * 100)::bigint)
      order by n.staff_user_id, n.kind), '[]'::jsonb) into parts
  from (select l.staff_user_id, l.kind, count(*) as n, sum(l.points) as points from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month = p_month group by 1, 2) n;

  select coalesce(jsonb_agg(to_jsonb(f) - 'month'), '[]'::jsonb) into funnel from public.get_sales_funnel(p_workspace_id, p_month) f;
  select coalesce(jsonb_object_agg(to_char(s.effective_month, 'YYYY-MM'), jsonb_build_object('at', s.finalized_at, 'by', s.finalized_by)), '{}'::jsonb)
    into closed from public.p7_month_snapshots s where s.workspace_id = p_workspace_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'purchase', r.purchase_id, 'at', r.opened_at,
      'client_id', r.client_id, 'client', (select c.name from public.clients c where c.workspace_id = r.workspace_id and c.id = r.client_id)) order by r.opened_at, r.id), '[]'::jsonb) into refunds
  from public.p7_refund_fault_reviews r where r.workspace_id = p_workspace_id and r.state = 'open';

  -- PO-only coverage oversight: held mutual covers + covers per pair of coaches (POINTS-MATRIX, Case 59)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', cl.id, 'assignment_id', cl.assignment_id, 'performer', cl.performer_user_id,
      'covered', cl.covered_trainer_user_id, 'month', to_char(cl.claim_month, 'YYYY-MM'),
      'reason', cl.hold_reason, 'at', cl.created_at
    ) order by cl.created_at desc, cl.id), '[]'::jsonb) into held_covers
  from app_private.checkin_coverage_claims cl
  where cl.workspace_id = p_workspace_id and cl.status = 'held';

  select coalesce(jsonb_agg(jsonb_build_object(
      'performer', g.performer_user_id, 'covered', g.covered_trainer_user_id,
      'earned', g.n_earned, 'held', g.n_held, 'confirmed', g.n_confirmed, 'revoked', g.n_revoked
    ) order by (g.n_earned + g.n_held + g.n_confirmed) desc, g.performer_user_id, g.covered_trainer_user_id), '[]'::jsonb) into coverage_pairs
  from (
    select cl.performer_user_id, cl.covered_trainer_user_id,
      count(*) filter (where cl.status = 'earned')::integer as n_earned,
      count(*) filter (where cl.status = 'held')::integer as n_held,
      count(*) filter (where cl.status = 'confirmed')::integer as n_confirmed,
      count(*) filter (where cl.status = 'revoked')::integer as n_revoked
    from app_private.checkin_coverage_claims cl
    where cl.workspace_id = p_workspace_id and cl.claim_month = p_month
    group by cl.performer_user_id, cl.covered_trainer_user_id
  ) g;

  if not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'now', statement_timestamp(),
    'ws', p_workspace_id, 'month', to_char(p_month, 'YYYY-MM'), 'this_month', to_char(this_month, 'YYYY-MM'),
    'trend_from', to_char(trend_from, 'YYYY-MM'), 'trend_until', to_char(trend_until, 'YYYY-MM'),
    'workspaces', elsewhere, 'checkins', marks, 'trend', trend, 'strikes', strikes, 'results', results, 'weights', weights,
    'points', nets, 'parts', parts, 'funnel', funnel, 'closed', closed, 'refunds', refunds,
    'held_covers', held_covers, 'coverage_pairs', coverage_pairs);
end
$fn$;

alter function public.po_performance_read(uuid, date) owner to postgres;
revoke all on function public.po_performance_read(uuid, date) from public, anon;
grant execute on function public.po_performance_read(uuid, date) to postgres, authenticated;

-- Case 52: counts clients ONCE via COUNT(DISTINCT COALESCE(client_group_key, source_key))!
-- Per-deduction disputes + held_covers additive key.
create or replace function public.po_person_points(p_person uuid, p_months integer default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  this_month date := app_private.p7_month_for_trigger(statement_timestamp());
  first_month date;
  person public.staff_profiles%rowtype;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into person from public.staff_profiles s where s.user_id = p_person and s.role in ('trainer', 'sales');
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  first_month := (this_month - make_interval(months => least(greatest(coalesce(p_months, 6), 1), 24) - 1))::date;

  with lines as (
    select l.* from app_private.p7_point_lines l
    where l.staff_user_id = p_person and l.effective_month between first_month and this_month
  ), events as (
    select l.recorded_at, l.id, jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'source', l.source, 'ws', l.workspace_id, 'kind', l.kind,
      'c', (l.points * 100)::bigint, 'at', coalesce(e.trigger_at, l.recorded_at),
      'month', to_char(l.effective_month, 'YYYY-MM'),
      'original', case when l.original_month <> l.effective_month then to_char(l.original_month, 'YYYY-MM') end,
      'op', a.operation, 'reason', case when a.reversal_of_entry_id is null then a.reason end,
      'by', w.who,
      'by_name', (select s.display_name from public.staff_profiles s where s.user_id = w.who),
      'of', coalesce(a.reversal_of_entry_id, a.original_entry_id),
      'other', case when a.operation = 'reattribute' then (select o.staff_user_id from public.p7_adjustment_entries o
        where o.workspace_id = a.workspace_id and o.source_hash = a.source_hash and o.id <> a.id and o.operation = 'reattribute' limit 1) end,
      'away', case when a.operation = 'reattribute' and a.idempotency_key is not null then true end,
      'moved', case when exists (select 1 from public.p7_adjustment_entries o where o.workspace_id = l.workspace_id
        and o.operation = 'reattribute' and o.idempotency_key is not null and o.original_entry_id = l.id and o.staff_user_id = p_person) then true end,
      'dispute', case when d.id is not null then jsonb_strip_nulls(jsonb_build_object('id', d.id, 'why', d.reason_code,
        'state', coalesce(r.outcome, 'open'),
        'back', (select to_char(b.effective_month, 'YYYY-MM') from public.p7_adjustment_entries b
          where b.workspace_id = l.workspace_id and b.reversal_of_entry_id = l.id))) end,
      'assignment', case when l.kind = 'checkin_delay' then coalesce(rw_e.task_id, cl_e.assignment_id, a.source_key) end,
      'results', case when q.id is not null then jsonb_build_object('of', q.category, 'good', q.positive_count, 'bad', q.negative_count,
        'plus', (q.positive_weight * 100)::bigint, 'minus', (q.negative_weight * 100)::bigint, 'revision', q.revision) end
    )) as row
    from lines l
    left join public.p7_earned_points e on l.source = 'earned' and e.id = l.id
    left join public.p7_adjustment_entries a on l.source = 'adjustment' and a.id = l.id
    left join public.p7_monthly_quality_revisions q on l.source = 'quality' and q.id = l.id
    left join app_private.responsibility_windows rw_e
      on l.kind = 'checkin_delay' and rw_e.workspace_id = l.workspace_id and rw_e.deduction_entry_id = l.id
    left join app_private.checkin_coverage_claims cl_e
      on l.kind = 'checkin_delay' and cl_e.workspace_id = l.workspace_id and cl_e.rejection_penalty_id = l.id
    left join lateral (select coalesce(a.actor_user_id, q.created_by, (select z.actor_user_id from app_private.workforce_checkin_dispute_resolutions z
      where z.workspace_id = l.workspace_id and z.ledger_entry_id = l.id)) as who) w on true
    left join lateral (select x.* from app_private.workforce_checkin_disputes x
      where l.kind = 'checkin_delay' and x.workspace_id = l.workspace_id
        and (x.penalty_entry_id = l.id or (x.penalty_entry_id is null and x.assignment_id = a.source_key))
      order by x.opened_at desc limit 1) d on true
    left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
  ), months as (
    select g::date as month from generate_series(first_month::timestamp, this_month::timestamp, interval '1 month') g
  ), answered as (
    select x.month, sum(x.n)::bigint as n
    from (
      select app_private.p7_month_for_trigger(rw.deadline_at) as month, count(*) as n
      from app_private.responsibility_windows rw
      where rw.task_kind = 'checkin'
        and rw.responsible_trainer_id = p_person
        and rw.deadline_at is not null
        and rw.deadline_at >= (first_month::timestamp at time zone 'Africa/Cairo')
        and rw.deadline_at <= statement_timestamp()
        and not (rw.ended_at is not null and rw.end_reason <> 'answered' and rw.missed_at is null and rw.deadline_at >= rw.ended_at)
      group by 1

      union all

      select app_private.p7_month_for_trigger(s.submitted_at + interval '24 hours') as month, count(*) as n
      from public.client_trainer_assignments ct
      join public.form_assignments fa on fa.workspace_id = ct.workspace_id and fa.client_id = ct.client_id
      join app_private.form_assignment_policies p on p.workspace_id = fa.workspace_id and p.id = fa.policy_id and p.trigger_kind = 'weekly_checkin'
      join app_private.form_submissions s on s.workspace_id = fa.workspace_id and s.assignment_id = fa.id
      where ct.trainer_user_id = p_person
        and s.submitted_at >= (first_month::timestamp at time zone 'Africa/Cairo') - interval '24 hours'
        and s.submitted_at <= statement_timestamp() - interval '24 hours'
        and ct.assigned_at <= s.submitted_at + interval '24 hours'
        and (ct.ended_at is null or ct.ended_at > s.submitted_at + interval '24 hours')
        and not exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = fa.workspace_id
            and rw.task_kind = 'checkin'
            and rw.task_id = fa.id
        )
      group by 1
    ) x
    group by 1
  )
  select jsonb_build_object('status', 'ok', 'now', to_char(this_month, 'YYYY-MM'),
    'events', coalesce((select jsonb_agg(e.row order by e.recorded_at, e.id) from events e), '[]'::jsonb),
    'months', (select jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'), 'net', (pay.net * 100)::bigint, 'waits', to_jsonb(pay.waits),
        'closed', m.month < this_month and cardinality(pay.waits) = 0 and jsonb_array_length(pay.closings) > 0,
        'closed_at', (select max(s.finalized_at) from public.p7_month_snapshots s
          where s.effective_month = m.month and s.workspace_id in (select (c ->> 'workspace_id')::uuid from jsonb_array_elements(pay.closings) c)),
        'closed_in', (select coalesce(jsonb_agg(c ->> 'workspace_id'), '[]'::jsonb) from jsonb_array_elements(pay.closings) c),
        'pay', (select r.state -> 'points' from app_private.p7_payroll_rows(array[p_person], (m.month + interval '1 month')::date) r),
        'checkins', coalesce(w.n, 0),
        'plans', (
          select count(distinct coalesce(e.client_group_key, e.source_key))
          from public.p7_earned_points e
          where e.staff_user_id = p_person
            and e.rule_version in ('p7-activation-v1', 'p7-plan-nutrition-v1', 'p7-plan-workout-v1')
            and e.original_month = m.month
        )
      ) order by m.month)
      from months m cross join lateral app_private.p7_points_pay(array[p_person], m.month) pay left join answered w on w.month = m.month),
    'values', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(v.effective_month, 'YYYY-MM'), 'revision', v.revision,
        'amount_minor', v.amount_minor::text, 'currency', v.currency, 'set_at', v.created_at) order by v.effective_month)
      from (select distinct on (x.effective_month) x.* from public.p7_point_values x where x.employee_id = p_person
        order by x.effective_month, x.revision desc) v), '[]'::jsonb),
    'weights', coalesce((select jsonb_agg(jsonb_build_object('ws', w.workspace_id, 'of', w.category,
        'plus', (w.positive_weight * 100)::bigint, 'minus', (w.negative_weight * 100)::bigint))
      from (select distinct on (x.workspace_id, x.category) x.* from public.p7_trainer_quality_settings x where x.trainer_id = p_person
        order by x.workspace_id, x.category, x.revision desc) w), '[]'::jsonb),
    'value_from', (select to_char(max(p.effective_month), 'YYYY-MM') from public.p7_payroll_approvals p where p.employee_id = p_person),
    'currency', (select s.currency from public.p7_salary_revisions s where s.employee_id = p_person order by s.effective_month desc, s.revision desc limit 1),
    'held_covers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', cl.id, 'ws', cl.workspace_id, 'assignment_id', cl.assignment_id,
        'month', to_char(cl.claim_month, 'YYYY-MM'), 'reason', cl.hold_reason, 'at', cl.created_at
      ) order by cl.created_at desc, cl.id)
      from app_private.checkin_coverage_claims cl
      where cl.performer_user_id = p_person and cl.status = 'held'
    ), '[]'::jsonb)
  ) into result;
  return result;
end
$fn$;

alter function public.po_person_points(uuid, integer) owner to postgres;
revoke all on function public.po_person_points(uuid, integer) from public, anon;
grant execute on function public.po_person_points(uuid, integer) to postgres, authenticated;

create or replace function public.po_finance_people(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare points_month date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  points_month := (p_month - interval '1 month')::date;
  return jsonb_build_object('status', 'ok',
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'name', s.display_name, 'role', s.role, 'look', s.look,
          'gone', app_private.staff_is_leaving(s.user_id),
          'joined', to_char(coalesce(m.since, s.created_at) at time zone 'Africa/Cairo', 'YYYY-MM'),
          'ws', coalesce(m.now, '[]'::jsonb)) order by s.created_at desc, s.user_id)
      from public.staff_profiles s
      left join lateral (select min(x.since) as since, jsonb_agg(x.workspace_id order by x.since, x.workspace_id) filter (where x.here) as now
        from (select w.workspace_id, min(w.granted_at) as since, bool_or(w.revoked_at is null) as here
          from public.workspace_memberships w where w.user_id = s.user_id group by w.workspace_id) x) m on true
      where s.role in ('trainer', 'sales')
        and (not app_private.staff_is_leaving(s.user_id) or exists (select 1 from public.p7_salary_revisions r where r.employee_id = s.user_id))), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(jsonb_build_object('person', p.staff_user_id, 'kind', p.kind,
          'from', to_char(p.original_month, 'YYYY-MM'), 'c', p.c, 'n', p.n) order by p.staff_user_id, p.c desc)
      from (select l.staff_user_id, l.kind, l.original_month, (sum(l.points) * 100)::bigint as c, count(*)::integer as n
        from app_private.p7_point_lines l where l.effective_month = points_month group by 1, 2, 3) p), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('ws', d.workspace_id, 'n', d.n)) from (
        select x.workspace_id, count(*)::integer as n from app_private.workforce_checkin_disputes x
        where not exists (select 1 from app_private.workforce_checkin_dispute_resolutions r where r.workspace_id = x.workspace_id and r.dispute_id = x.id)
          and exists (select 1 from public.p7_adjustment_entries a
            where a.workspace_id = x.workspace_id
              and a.reason_code = 'checkin_delay' and a.reversal_of_entry_id is null
              and a.effective_month = points_month
              and (a.id = x.penalty_entry_id or (x.penalty_entry_id is null and a.source_key = x.assignment_id)))
        group by x.workspace_id) d), '[]'::jsonb),
    'held_covers', coalesce((select jsonb_agg(jsonb_build_object('ws', h.workspace_id, 'n', h.n)) from (
        select cl.workspace_id, count(*)::integer as n
        from app_private.checkin_coverage_claims cl
        where cl.status = 'held' and cl.claim_month <= points_month
        group by cl.workspace_id) h), '[]'::jsonb),
    'values', coalesce((select jsonb_agg(jsonb_build_object('person', v.employee_id, 'from', to_char(v.effective_month, 'YYYY-MM'),
          'rev', v.revision, 'minor', v.amount_minor, 'cur', v.currency) order by v.employee_id, v.effective_month)
      from (select distinct on (x.employee_id, x.effective_month) x.* from public.p7_point_values x
        order by x.employee_id, x.effective_month, x.revision desc) v), '[]'::jsonb),
    'paid', coalesce((select jsonb_object_agg(a.employee_id, to_char(a.month, 'YYYY-MM')) from (
      select x.employee_id, max(x.effective_month) as month from public.p7_payroll_approvals x group by x.employee_id) a), '{}'::jsonb));
end
$fn$;

alter function public.po_finance_people(date) owner to postgres;
revoke all on function public.po_finance_people(date) from public, anon;
grant execute on function public.po_finance_people(date) to postgres, authenticated;

create or replace function public.p7_workforce_report(p_workspace_id uuid, p_month date)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  current_actor uuid := auth.uid();
  snapshot_row record;
  is_closed boolean := false;
  month_status text := 'current';
  result_totals jsonb;
  result_trainers jsonb;
  result_sales jsonb;
  result_ledger jsonb;
begin
  if current_actor is null
    or not coalesce(app_private.is_platform_owner(), false)
    or not coalesce(app_private.has_workspace_access(p_workspace_id, null), false)
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'invalid_period' using errcode = '22023';
  end if;

  select s.id, s.snapshot_version, s.formula_version, s.source_watermark, s.totals, s.finalized_by, s.finalized_at
  into snapshot_row
  from public.p7_month_snapshots s
  where s.workspace_id = p_workspace_id and s.effective_month = p_month;

  if snapshot_row.id is not null then
    is_closed := true;
    month_status := 'closed';
  end if;

  with relevant_staff as (
    select m.user_id as staff_user_id, sp.role, sp.display_name
    from public.workspace_memberships m
    join public.staff_profiles sp on sp.user_id = m.user_id
    where m.workspace_id = p_workspace_id and m.revoked_at is null and sp.role in ('trainer', 'sales')
    union
    select e.staff_user_id, sp.role, sp.display_name
    from public.p7_earned_points e join public.staff_profiles sp on sp.user_id = e.staff_user_id
    where e.workspace_id = p_workspace_id and e.effective_month = p_month
    union
    select a.staff_user_id, sp.role, sp.display_name
    from public.p7_adjustment_entries a join public.staff_profiles sp on sp.user_id = a.staff_user_id
    where a.workspace_id = p_workspace_id and a.effective_month = p_month
    union
    select q.trainer_id, sp.role, sp.display_name
    from public.p7_monthly_quality_effective q join public.staff_profiles sp on sp.user_id = q.trainer_id
    where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM')
    union
    select t.key::uuid as staff_user_id, sp.role, sp.display_name
    from pg_catalog.jsonb_each_text(coalesce(snapshot_row.totals, '{}'::jsonb)) as t(key, value)
    join public.staff_profiles sp on sp.user_id = t.key::uuid
  ), entries as (
    select e.staff_user_id, e.points from public.p7_earned_points e where e.workspace_id = p_workspace_id and e.effective_month = p_month
    union all
    select a.staff_user_id, a.points from public.p7_adjustment_entries a where a.workspace_id = p_workspace_id and a.effective_month = p_month
    union all
    select q.trainer_id as staff_user_id, q.net_points::numeric(10,2) as points
    from public.p7_monthly_quality_effective q where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM')
  ), computed_totals as (
    select staff_user_id, coalesce(sum(points), 0)::numeric(10,2) as net_points from entries group by staff_user_id
  ), staff_summary as (
    select s.staff_user_id, s.role::text as role, s.display_name,
      case when is_closed and snapshot_row.totals ? s.staff_user_id::text
        then (snapshot_row.totals->>s.staff_user_id::text)::numeric(10,2)
        else coalesce(c.net_points, 0.00)::numeric(10,2) end as points
    from relevant_staff s left join computed_totals c on c.staff_user_id = s.staff_user_id
    order by s.role, s.display_name nulls last, s.staff_user_id
  ), ledger_items as (
    select e.id, e.staff_user_id, sp.role::text as staff_role, sp.display_name as staff_name,
      'earned'::text as category, e.points::numeric(10,2)::text as points,
      e.effective_month::text as effective_month, e.original_month::text as original_month,
      null::text as actor, to_char(e.recorded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as recorded_at,
      e.rule_version as reason_code, null::text as reason, null::uuid as actor_user_id,
      null::text as operation, null::uuid as original_entry_id, null::text as original_entry_kind
    from public.p7_earned_points e
    left join public.staff_profiles sp on sp.user_id = e.staff_user_id
    where e.workspace_id = p_workspace_id and e.effective_month = p_month
    union all
    select a.id, a.staff_user_id, sp.role::text as staff_role, sp.display_name as staff_name,
      case
        when a.reason_code = 'coverage_clawback' then 'coverageClawback'
        when a.reversal_of_entry_id is not null and undone.reason_code = 'coverage_clawback' then 'coverageRestore'
        when a.reason_code in ('refund_reversal', 'sales_acquisition_refund') then 'refundReversal'
        when a.reason_code = 'plan_delay' then 'planDelay'
        when a.reason_code = 'checkin_delay' then 'checkinDelay'
        else 'poAdjustment'
      end as category,
      a.points::numeric(10,2)::text as points,
      a.effective_month::text as effective_month, a.original_month::text as original_month,
      actor_sp.display_name as actor, to_char(a.recorded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as recorded_at,
      a.reason_code, a.reason, a.actor_user_id, a.operation, a.original_entry_id, a.original_entry_kind
    from public.p7_adjustment_entries a
    left join public.p7_adjustment_entries undone on undone.id = a.reversal_of_entry_id
    left join public.staff_profiles sp on sp.user_id = a.staff_user_id
    left join public.staff_profiles actor_sp on actor_sp.user_id = a.actor_user_id
    where a.workspace_id = p_workspace_id and a.effective_month = p_month
    union all
    select q.id, q.trainer_id as staff_user_id, sp.role::text as staff_role, sp.display_name as staff_name,
      'transformationFeedback'::text as category, q.net_points::numeric(10,2)::text as points,
      (q.month || '-01')::date::text as effective_month, null::text as original_month,
      actor_sp.display_name as actor, to_char(q.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as recorded_at,
      q.category::text as reason_code, null::text as reason, q.created_by as actor_user_id,
      null::text as operation, null::uuid as original_entry_id, null::text as original_entry_kind
    from public.p7_monthly_quality_effective q
    left join public.staff_profiles sp on sp.user_id = q.trainer_id
    left join public.staff_profiles actor_sp on actor_sp.user_id = q.created_by
    where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM')
    order by recorded_at desc, id desc
  ), ledger_with_disputes as (
    select li.*,
      case when e.id is not null then coalesce(rw_e.task_id, cl_e.assignment_id, e.source_key) else null end as dispute_assignment_id,
      (e.id is not null and exists (
        select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = e.workspace_id and r.id is null
          and (d.penalty_entry_id = e.id or (d.penalty_entry_id is null and d.assignment_id = e.source_key))
      )) as is_disputed
    from ledger_items li
    left join public.p7_adjustment_entries e
      on e.workspace_id = p_workspace_id and e.id = li.id
     and li.category = 'checkinDelay' and li.reason_code = 'checkin_delay'
     and li.points = '-0.50' and e.reason_code = 'checkin_delay' and e.points = -0.50
    left join app_private.responsibility_windows rw_e
      on e.id is not null and rw_e.workspace_id = p_workspace_id and rw_e.deduction_entry_id = e.id
    left join app_private.checkin_coverage_claims cl_e
      on e.id is not null and cl_e.workspace_id = p_workspace_id and cl_e.rejection_penalty_id = e.id
  ), aggregated_totals as (
    select
      coalesce(jsonb_agg(jsonb_build_object('staff_user_id', ss.staff_user_id, 'role', ss.role,
        'display_name', ss.display_name, 'points', ss.points::numeric(10,2)::text, 'is_negative', ss.points < 0)
        order by ss.role, ss.display_name nulls last, ss.staff_user_id
      ), '[]'::jsonb) as all_totals,
      coalesce(jsonb_agg(jsonb_build_object('staff_user_id', ss.staff_user_id, 'role', ss.role,
        'display_name', ss.display_name, 'points', ss.points::numeric(10,2)::text, 'is_negative', ss.points < 0)
        order by ss.role, ss.display_name nulls last, ss.staff_user_id
      ) filter (where ss.role = 'trainer'), '[]'::jsonb) as trainer_totals,
      coalesce(jsonb_agg(jsonb_build_object('staff_user_id', ss.staff_user_id, 'role', ss.role,
        'display_name', ss.display_name, 'points', ss.points::numeric(10,2)::text, 'is_negative', ss.points < 0)
        order by ss.role, ss.display_name nulls last, ss.staff_user_id
      ) filter (where ss.role = 'sales'), '[]'::jsonb) as sales_totals
    from staff_summary ss
  ), aggregated_ledger as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', li.id, 'staff_user_id', li.staff_user_id, 'staff_role', li.staff_role, 'staff_name', li.staff_name,
      'category', li.category, 'points', li.points, 'effective_month', li.effective_month, 'original_month', li.original_month,
      'actor', li.actor, 'recorded_at', li.recorded_at, 'reason_code', li.reason_code,
      'dispute_assignment_id', li.dispute_assignment_id, 'is_disputed', li.is_disputed,
      'reason', li.reason, 'actor_user_id', li.actor_user_id, 'operation', li.operation,
      'original_entry_id', li.original_entry_id, 'original_entry_kind', li.original_entry_kind
    ) order by li.recorded_at desc, li.id desc), '[]'::jsonb) as ledger
    from ledger_with_disputes li
  )
  select a.all_totals, a.trainer_totals, a.sales_totals, l.ledger
    into result_totals, result_trainers, result_sales, result_ledger
  from aggregated_totals a cross join aggregated_ledger l;

  return jsonb_build_object(
    'workspace_id', p_workspace_id, 'month', p_month::text, 'status', month_status, 'is_closed', is_closed,
    'snapshot', case when is_closed then jsonb_build_object(
      'id', snapshot_row.id, 'snapshot_version', snapshot_row.snapshot_version,
      'formula_version', snapshot_row.formula_version, 'source_watermark', snapshot_row.source_watermark,
      'totals', snapshot_row.totals, 'finalized_by', snapshot_row.finalized_by, 'finalized_at', snapshot_row.finalized_at
    ) else null end,
    'totals', result_totals, 'trainers', result_trainers, 'sales', result_sales, 'ledger', result_ledger
  );
end
$fn$;

alter function public.p7_workforce_report(uuid, date) owner to postgres;
revoke all on function public.p7_workforce_report(uuid, date) from public, anon;
grant execute on function public.p7_workforce_report(uuid, date) to postgres, authenticated;

create or replace function public.p7_list_followup_disputes(
  p_workspace_id uuid,
  p_limit integer default 50,
  p_after_opened_at timestamptz default null,
  p_after_dispute_id uuid default null
) returns table(
  dispute_id uuid,
  assignment_id uuid,
  workspace_id uuid,
  responsible_trainer_id uuid,
  reason_code text,
  state text,
  outcome text,
  additional_amount text,
  opened_at timestamptz,
  resolved_at timestamptz,
  opened_by_user_id uuid,
  resolved_by_user_id uuid
)
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare actor uuid := auth.uid();
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_limit is null or p_limit < 1 or p_limit > 100
    or ((p_after_opened_at is null) <> (p_after_dispute_id is null)) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
  select
    d.id, d.assignment_id, d.workspace_id,
    coalesce(
      pe.staff_user_id,
      rw.responsible_trainer_id,
      (select h.trainer_user_id
        from public.client_trainer_assignments h
        join public.form_assignments a on a.workspace_id = h.workspace_id and a.client_id = h.client_id
        join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
        where a.workspace_id = d.workspace_id and a.id = d.assignment_id
          and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
        order by h.assigned_at desc, h.id desc limit 1),
      (select app_private.current_assigned_trainer(d.workspace_id, a.client_id)
        from public.form_assignments a where a.workspace_id = d.workspace_id and a.id = d.assignment_id)
    ),
    d.reason_code,
    case when r.dispute_id is null then 'open' else 'resolved' end,
    r.outcome,
    case when r.outcome = 'additionalPenalty' then abs(e.points)::text else null end,
    d.opened_at, r.resolved_at, d.actor_user_id, r.actor_user_id
  from app_private.workforce_checkin_disputes d
  left join public.p7_adjustment_entries pe
    on pe.workspace_id = d.workspace_id and pe.id = d.penalty_entry_id
  left join app_private.responsibility_windows rw
    on rw.workspace_id = d.workspace_id and rw.id = d.window_id
  left join app_private.workforce_checkin_dispute_resolutions r
    on r.workspace_id = d.workspace_id and r.dispute_id = d.id
  left join public.p7_adjustment_entries e
    on e.workspace_id = r.workspace_id and e.id = r.ledger_entry_id
  where d.workspace_id = p_workspace_id
    and (p_after_opened_at is null or (d.opened_at, d.id) < (p_after_opened_at, p_after_dispute_id))
  order by d.opened_at desc, d.id desc
  limit p_limit;

  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
end
$fn$;

alter function public.p7_list_followup_disputes(uuid, integer, timestamptz, uuid) owner to postgres;
revoke all on function public.p7_list_followup_disputes(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.p7_list_followup_disputes(uuid, integer, timestamptz, uuid) to postgres, authenticated;

-- W3: Set-based window deadlines in po_client_list (zero per-row functions!)
create or replace function app_private.po_client_list(p_query jsonb)
returns table(
  id uuid, workspace_id uuid, workspace_name text, name text, first_name text, last_name text,
  approval_state text, created_at timestamptz, username_normalized text, telegram_username text,
  lifecycle_state text, end_exclusive date, expiry_seconds bigint, elapsed_seconds bigint,
  resumption_date date, version_id uuid, package_name text, tier_rank smallint, purchased_duration integer,
  trainer_user_id uuid, trainer_name text, initial_workout_delivered_at timestamptz,
  initial_nutrition_delivered_at timestamptz, urgency text, pending_activation boolean,
  urgency_kind text, urgency_due_at timestamptz, urgency_remaining_seconds bigint,
  urgency_source_assignment_id uuid, urgency_revision integer, sort_key text
)
language plpgsql
stable
security definer
set search_path to ''
as $fn$
#variable_conflict use_column
declare
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  query_filters jsonb := p_query->'filters';
  words text[] := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(p_query->'search_tokens'));
  sort_field text := p_query->'sort'->>'field';
  include_unassigned boolean := coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false);
  expiring_hours integer := coalesce((p_query->'filters'->>'expiringHours')::integer, 72);
  requested_workspaces uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'workspaceIds', '[]'))::uuid);
  requested_status text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'status', '[]')));
  requested_packages uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'packageVersionIds', '[]'))::uuid);
  requested_trainers uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'trainerIds', '[]'))::uuid);
  requested_expiry text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'expiryBuckets', '[]')));
  requested_urgency text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'urgency', '[]')));
begin
  return query
  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.deletion_state = 'active' and (cardinality(requested_workspaces) = 0 or c.workspace_id = any(requested_workspaces))
      and not exists (select 1 from unnest(words) word where position(word in lower(normalize(concat_ws(chr(1), c.name, c.username_normalized, c.telegram_username), NFKC))) = 0)
  ), stands as materialized (
    select * from app_private.client_entitlements(requested_workspaces, today)
  ), written as materialized (
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id, case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid, r.package_version_id, r.recorded_at, r.id, coalesce((
          select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
            and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) as start_on
        from public.subscription_renewals r left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
        where cardinality(requested_workspaces) = 0 or r.workspace_id = any(requested_workspaces)
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id), u.package_version_id, u.recorded_at, u.id, u.service_start_date
        from public.subscription_upgrades u where cardinality(requested_workspaces) = 0 or u.workspace_id = any(requested_workspaces)
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id), g.package_version_id, g.recorded_at, g.id, g.effective_on
        from public.subscription_package_changes g where cardinality(requested_workspaces) = 0 or g.workspace_id = any(requested_workspaces)) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), open_win as materialized (
    select rw.workspace_id, rw.task_kind, rw.source_assignment_id, rw.deadline_at
    from app_private.responsibility_windows rw
    where rw.ended_at is null and rw.source_assignment_id is not null
      and (cardinality(requested_workspaces) = 0 or rw.workspace_id = any(requested_workspaces))
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, coalesce(ow.deadline_at, sla.deadline_at) as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    left join open_win ow on ow.workspace_id = a.workspace_id and ow.task_kind = 'initial_plan' and ow.source_assignment_id = a.id
    where a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'workout' and delivery.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'nutrition' and delivery.delivered_at >= submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, a.occurrence_key, submission.revision, submission.submitted_at,
      row_number() over (partition by a.workspace_id, a.client_id order by a.occurrence_key desc) as back
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.trigger_kind = 'weekly_checkin' and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.* from (
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.back = 1 and w.submitted_at is null and w.client_deadline_at > sampled
        and w.client_id = any (array(select s.client_id from stands s where s.status = 'active'))
      union all
      select w.workspace_id, w.client_id, coalesce(ow.deadline_at, w.submitted_at + interval '24 hours'), w.id, w.revision
      from weekly w
      left join open_win ow on ow.workspace_id = w.workspace_id and ow.task_kind = 'checkin' and ow.source_assignment_id = w.id
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions transition
          where transition.workspace_id = w.workspace_id and transition.assignment_id = w.id and transition.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions resolution
            on resolution.workspace_id = dispute.workspace_id and resolution.dispute_id = dispute.id
          where dispute.workspace_id = w.workspace_id and dispute.assignment_id = w.id and resolution.id is null)
    ) d order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.ended_at is null and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id, min(d.delivered_at) filter (where d.plan_kind = 'workout') as workout_at, min(d.delivered_at) filter (where d.plan_kind = 'nutrition') as nutrition_at
    from public.plan_deliveries d where cardinality(requested_workspaces) = 0 or d.workspace_id = any(requested_workspaces) group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, w.name as workspace_name, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state = 'pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive, coalesce(s.status, '') = 'awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name, version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date, v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    join public.workspaces w on w.id = c.workspace_id
    left join stands s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.subscriptions sub on sub.workspace_id = c.workspace_id and sub.id = s.subscription_id
    left join written y on y.workspace_id = c.workspace_id and y.sid = s.subscription_id
    left join public.package_versions version on version.workspace_id = c.workspace_id and version.id = coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id = version.workspace_id and offer.id = version.offer_id
    left join coached t on t.workspace_id = c.workspace_id and t.client_id = c.id
    left join plan_due p on p.workspace_id = c.workspace_id and p.client_id = c.id
    left join checkin k on k.workspace_id = c.workspace_id and k.client_id = c.id
    left join delivered v on v.workspace_id = c.workspace_id and v.client_id = c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status = 'frozen' and f.workspace_id = c.workspace_id and f.subscription_id = any(app_private.subscription_family(c.workspace_id, s.subscription_id))
        and app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) > 0 and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id)
      order by f.applied_on desc, f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state = 'pending-approval' then 'pending_approval'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status = 'active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state = 'pending-approval' then 'other'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status in ('active', 'future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active', 'future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null and source.source_status in ('active', 'future', 'expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive) - sampled)))::bigint else null end as expiry_seconds,
      case when source.source_status = 'expired' and source.end_exclusive is not null
        then greatest(0, (extract(epoch from (sampled - app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status = 'frozen' and source.freeze_started_at is not null
        then greatest(0, (extract(epoch from (sampled - source.freeze_started_at)))::bigint) else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) = 'infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) - sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state = 'pending-approval' then '0' else '1' end) || ':' || lifecycle_state
        when 'package' then lpad((4 - coalesce(tier_rank, 0))::text, 2, '0') || ':' || coalesce(package_name, '')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:' || to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC', 'YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end) || ':' ||
          coalesce(lpad((extract(epoch from urgency_due_at) * 1000000)::numeric(20,0)::text, 20, '0'), repeat('9', 20))
      end as sort_key,
      case when name ~ '\s' then split_part(name, ' ', 1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name, '^\S+\s*', '') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status) = 0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value = 'pending-approval' and lifecycle_state = 'pending_approval')
          or (wanted.value = 'active' and lifecycle_state in ('active', 'future'))
          or (wanted.value in ('expiring', 'expired', 'frozen', 'awaiting_activation', 'refunded') and wanted.value = lifecycle_state)
          or (wanted.value = 'other' and lifecycle_state not in ('pending_approval', 'active', 'future', 'expiring', 'expired', 'frozen', 'awaiting_activation', 'refunded'))))
      and (cardinality(requested_packages) = 0 or version_id = any(requested_packages))
      and ((cardinality(requested_trainers) = 0 and not include_unassigned) or trainer_user_id = any(requested_trainers) or (include_unassigned and trainer_user_id is null and approval_state = 'approved'))
      and (cardinality(requested_expiry) = 0 or expiry_bucket = any(requested_expiry))
      and (cardinality(requested_urgency) = 0 or urgency = any(requested_urgency))
  )
  select f.id, f.workspace_id, f.workspace_name, f.name, f.first_name, f.last_name, f.approval_state, f.created_at, f.username_normalized, f.telegram_username,
    f.lifecycle_state, f.end_exclusive, f.expiry_seconds, f.elapsed_seconds, f.resumption_date, f.version_id, f.package_name, f.tier_rank, f.purchased_duration,
    f.trainer_user_id, f.trainer_name, f.initial_workout_delivered_at, f.initial_nutrition_delivered_at, f.urgency, f.pending_activation, f.urgency_kind,
    f.urgency_due_at, f.urgency_remaining_seconds, f.urgency_source_assignment_id, f.urgency_revision, f.sort_key
  from filtered f;
end
$fn$;

alter function app_private.po_client_list(jsonb) owner to postgres;
revoke all on function app_private.po_client_list(jsonb) from public, anon, authenticated;
grant execute on function app_private.po_client_list(jsonb) to postgres;

-- W3: Set-based window deadlines in staff_client_directory_v2 (zero per-row functions!)
create or replace function public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  actor uuid := auth.uid();
  hide_trainers boolean := true;
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  words text[];
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  expiring_hours integer := 72;
  requested_expiry text[];
  requested_urgency text[];
  sort_field text;
  sort_direction text;
  page_limit integer;
  cursor_value jsonb;
  cursor_key text;
  cursor_id uuid;
  next_cursor text;
  result_clients jsonb;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  hide_trainers := coalesce(app_private.current_staff_role() not in
    ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role), true);
  if jsonb_typeof(p_query) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_query)) <> 4
    or not p_query ?& array['search_tokens','filters','sort','page']
    or jsonb_typeof(p_query->'search_tokens') is distinct from 'array'
    or jsonb_typeof(p_query->'filters') is distinct from 'object'
    or jsonb_typeof(p_query->'sort') is distinct from 'object'
    or jsonb_typeof(p_query->'page') is distinct from 'object' then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  query_filters := p_query->'filters';
  query_sort := p_query->'sort';
  query_page := p_query->'page';
  search_tokens := p_query->'search_tokens';
  if (select count(*) from jsonb_object_keys(query_filters)) > 7
    or (query_filters - array['status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned','expiringHours']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (query_filters ? 'expiringHours' and (
      jsonb_typeof(query_filters->'expiringHours') is distinct from 'number'
      or query_filters->>'expiringHours' !~ '^[1-9][0-9]{0,3}$'
      or (query_filters->>'expiringHours')::integer > 8760
    ))
    or (select count(*) from jsonb_object_keys(query_sort)) <> 2
    or not query_sort ?& array['field','direction']
    or (select count(*) from jsonb_object_keys(query_page)) <> 2
    or not query_page ?& array['limit','cursor']
    or jsonb_array_length(search_tokens) > 10 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  if exists (select 1 from jsonb_array_elements(search_tokens) t(value)
    where jsonb_typeof(t.value) is distinct from 'string'
      or char_length(btrim(t.value#>>'{}')) not between 1 and 100)
    or exists (select 1 from jsonb_object_keys(query_filters) k
      where k not in ('includeUnassigned', 'expiringHours') and jsonb_typeof(query_filters->k) is distinct from 'array')
    or exists (select 1 from jsonb_each(query_sort) x where jsonb_typeof(x.value) is distinct from 'string')
    or jsonb_typeof(query_page->'limit') is distinct from 'number'
    or query_page->>'limit' !~ '^[0-9]{1,4}$'
    or jsonb_typeof(query_page->'cursor') not in ('null', 'string') then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  page_limit := (query_page->>'limit')::integer;
  sort_field := query_sort->>'field';
  sort_direction := query_sort->>'direction';
  if page_limit not between 1 and 1000
    or (page_limit > 100 and current_setting('app.wo_priority_internal', true) is distinct from 'on')
    or sort_field not in ('status', 'package', 'expiry', 'urgency')
    or sort_direction not in ('asc', 'desc') then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  if jsonb_typeof(query_filters->'status') = 'array' then
    if jsonb_array_length(query_filters->'status') > 20 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'status') x
      where x not in ('pending-approval','active','future','expiring','expired','frozen','awaiting_activation','refunded','other')) then
      return jsonb_build_object('status', 'invalid_input');
    end if;
    select coalesce(array_agg(distinct value), '{}') into requested_status
      from jsonb_array_elements_text(query_filters->'status') x(value);
  else requested_status := '{}'; end if;

  if jsonb_typeof(query_filters->'packageVersionIds') = 'array' then
    if jsonb_array_length(query_filters->'packageVersionIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'packageVersionIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status', 'invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid), '{}') into requested_packages
      from jsonb_array_elements_text(query_filters->'packageVersionIds') x(value);
  else requested_packages := '{}'; end if;

  if jsonb_typeof(query_filters->'trainerIds') = 'array' then
    if jsonb_array_length(query_filters->'trainerIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'trainerIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status', 'invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid), '{}') into requested_trainers
      from jsonb_array_elements_text(query_filters->'trainerIds') x(value);
  else requested_trainers := '{}'; end if;

  if jsonb_typeof(query_filters->'expiryBuckets') = 'array' then
    if jsonb_array_length(query_filters->'expiryBuckets') > 10 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'expiryBuckets') x
      where x not in ('awaiting_activation','active_over_72h','expiring_72h','expired','frozen','other')) then
      return jsonb_build_object('status', 'invalid_input');
    end if;
    select coalesce(array_agg(distinct value), '{}') into requested_expiry
      from jsonb_array_elements_text(query_filters->'expiryBuckets') x(value);
  else requested_expiry := '{}'; end if;

  if jsonb_typeof(query_filters->'urgency') = 'array' then
    if jsonb_array_length(query_filters->'urgency') > 3 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'urgency') x
      where x not in ('HIGH','MID','LOW')) then
      return jsonb_build_object('status', 'invalid_input');
    end if;
    select coalesce(array_agg(distinct value), '{}') into requested_urgency
      from jsonb_array_elements_text(query_filters->'urgency') x(value);
  else requested_urgency := '{}'; end if;

  include_unassigned := coalesce((query_filters->>'includeUnassigned')::boolean, false);
  if not hide_trainers and query_filters ? 'expiringHours' then
    expiring_hours := (query_filters->>'expiringHours')::integer;
  end if;
  words := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(search_tokens));

  if query_page->>'cursor' is not null then
    begin
      cursor_value := convert_from(decode(
        replace(replace(query_page->>'cursor', '-', '+'), '_', '/') ||
          repeat('=', (4 - length(query_page->>'cursor') % 4) % 4), 'base64'), 'UTF8')::jsonb;
      if jsonb_typeof(cursor_value) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(cursor_value)) <> 2
        or not cursor_value ?& array['id','key']
        or jsonb_typeof(cursor_value->'id') is distinct from 'string'
        or jsonb_typeof(cursor_value->'key') is distinct from 'string'
        or cursor_value->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or char_length(cursor_value->>'key') > 256 then
        return jsonb_build_object('status', 'invalid_input');
      end if;
      cursor_id := (cursor_value->>'id')::uuid;
      cursor_key := cursor_value->>'key';
    exception when others then
      return jsonb_build_object('status', 'invalid_input');
    end;
  end if;

  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.workspace_id = p_workspace_id
      and (cardinality(words) = 0 or not exists (
        select 1 from unnest(words) word
        where position(word in lower(normalize(c.name, NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.username_normalized, ''), NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.telegram_username, ''), NFKC))) = 0))
  ), stands as materialized (
    select * from app_private.client_entitlements(array[p_workspace_id], today)
  ), written as materialized (
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id,
        case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid,
        r.package_version_id, r.recorded_at, r.id,
        coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d
          where d.workspace_id = r.workspace_id and d.subscription_id = r.subscription_id and d.renewal_id = r.id
          order by d.revision desc limit 1), r.service_start_date) as start_on
      from public.subscription_renewals r
      left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
      where r.workspace_id = p_workspace_id
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id),
        u.package_version_id, u.recorded_at, u.id, u.service_start_date
      from public.subscription_upgrades u where u.workspace_id = p_workspace_id
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id),
        g.package_version_id, g.recorded_at, g.id, g.effective_on
      from public.subscription_package_changes g where g.workspace_id = p_workspace_id
    ) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), open_win as materialized (
    select rw.task_kind, rw.source_assignment_id, rw.deadline_at
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id and rw.ended_at is null and rw.source_assignment_id is not null
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, coalesce(ow.deadline_at, sla.deadline_at) as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    left join open_win ow on ow.task_kind = 'initial_plan' and ow.source_assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'workout' and delivery.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'nutrition' and delivery.delivered_at >= submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.workspace_id, d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select p_workspace_id as workspace_id, u.client_id, u.due_at, u.assignment_id, null::integer as revision
      from app_private.wo_priorities_unsent(p_workspace_id, sampled) u
      union all
      select w.workspace_id, w.client_id, coalesce(ow.deadline_at, w.submitted_at + interval '24 hours') as due_at, w.id as assignment_id, w.revision
      from weekly w
      left join open_win ow on ow.task_kind = 'checkin' and ow.source_assignment_id = w.id
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = w.workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = dispute.workspace_id and res.dispute_id = dispute.id
          where dispute.workspace_id = w.workspace_id and dispute.assignment_id = w.id and res.id is null)
    ) d
    order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id,
      min(d.delivered_at) filter (where d.plan_kind = 'workout') as workout_at,
      min(d.delivered_at) filter (where d.plan_kind = 'nutrition') as nutrition_at
    from public.plan_deliveries d where d.workspace_id = p_workspace_id group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state = 'pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive, coalesce(s.status, '') = 'awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name, version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date,
      v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    left join stands s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.subscriptions sub on sub.workspace_id = c.workspace_id and sub.id = s.subscription_id
    left join written y on y.workspace_id = c.workspace_id and y.sid = s.subscription_id
    left join public.package_versions version on version.workspace_id = c.workspace_id
      and version.id = coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id = version.workspace_id and offer.id = version.offer_id
    left join coached t on t.workspace_id = c.workspace_id and t.client_id = c.id
    left join plan_due p on p.workspace_id = c.workspace_id and p.client_id = c.id
    left join checkin k on k.workspace_id = c.workspace_id and k.client_id = c.id
    left join delivered v on v.workspace_id = c.workspace_id and v.client_id = c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status = 'frozen' and f.workspace_id = c.workspace_id and f.subscription_id = s.subscription_id
        and app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) > 0
        and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id)
      order by f.applied_on desc, f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state = 'pending-approval' then 'pending_approval'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status = 'active' and source.end_exclusive is not null
          and (
            (expiring_hours = 168 and sampled >= app_private.f23_cairo_date_start(source.end_exclusive - 7)
              and sampled < app_private.f23_cairo_date_start(source.end_exclusive))
            or (expiring_hours <> 168 and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours))
          ) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state = 'pending-approval' then 'other'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status in ('active', 'future') and source.end_exclusive is not null
          and (
            (expiring_hours = 168 and sampled >= app_private.f23_cairo_date_start(source.end_exclusive - 7)
              and sampled < app_private.f23_cairo_date_start(source.end_exclusive))
            or (expiring_hours <> 168 and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + make_interval(hours => expiring_hours))
          ) then 'expiring_72h'
        when source.source_status in ('active', 'future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null and source.source_status in ('active', 'future', 'expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive) - sampled)))::bigint else null end as expiry_seconds,
      case when source.source_status = 'expired' and source.end_exclusive is not null
        then greatest(0, (extract(epoch from (sampled - app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status = 'frozen' and source.freeze_started_at is not null
        then greatest(0, (extract(epoch from (sampled - source.freeze_started_at)))::bigint) else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) = 'infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) - sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state = 'pending-approval' then '0' else '1' end) || ':' || lifecycle_state
        when 'package' then lpad((4 - coalesce(tier_rank, 0))::text, 2, '0') || ':' || coalesce(package_name, '')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:' || to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC', 'YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end) || ':' ||
          coalesce(lpad((extract(epoch from urgency_due_at) * 1000000)::numeric(20,0)::text, 20, '0'), repeat('9', 20))
      end as sort_key,
      case when name ~ '\s' then split_part(name, ' ', 1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name, '^\S+\s*', '') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status) = 0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value = 'pending-approval' and lifecycle_state = 'pending_approval')
          or (wanted.value = 'active' and lifecycle_state in ('active', 'future'))
          or (wanted.value in ('expiring', 'expired', 'frozen', 'awaiting_activation', 'refunded') and wanted.value = lifecycle_state)
          or (wanted.value = 'other' and lifecycle_state not in ('pending_approval', 'active', 'future', 'expiring', 'expired', 'frozen', 'awaiting_activation', 'refunded'))))
      and (cardinality(requested_packages) = 0 or version_id = any(requested_packages))
      and ((cardinality(requested_trainers) = 0 and not include_unassigned)
        or (trainer_user_id = any(requested_trainers) and (not hide_trainers or trainer_user_id = actor))
        or (include_unassigned and trainer_user_id is null and approval_state = 'approved' and deletion_state = 'active'))
      and (cardinality(requested_expiry) = 0 or expiry_bucket = any(requested_expiry))
      and (cardinality(requested_urgency) = 0 or urgency = any(requested_urgency))
      and (cursor_id is null or
        (sort_direction = 'asc' and (sort_key > cursor_key or (sort_key = cursor_key and id > cursor_id))) or
        (sort_direction = 'desc' and (sort_key < cursor_key or (sort_key = cursor_key and id > cursor_id))))
  ), ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction = 'asc' then sort_key end asc,
        case when sort_direction = 'desc' then sort_key end desc, id asc
    ) as row_number
    from filtered
    order by case when sort_direction = 'asc' then sort_key end asc,
      case when sort_direction = 'desc' then sort_key end desc, id asc
    limit page_limit + 1
  ), visible as (
    select * from ordered where row_number <= page_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'clientId', id, 'platformUsername', username_normalized, 'telegramUsername', telegram_username,
      'firstName', first_name, 'lastName', last_name, 'lifecycleState', lifecycle_state,
      'effectiveExpiry', case when end_exclusive is null then null else app_private.f23_cairo_date_start(end_exclusive) end,
      'remainingSeconds', case when urgency is not null and lifecycle_state not in ('expired', 'frozen', 'awaiting_activation', 'pending_approval') then expiry_seconds else null end,
      'elapsedSeconds', elapsed_seconds, 'resumptionDate', resumption_date, 'packageVersionId', version_id,
      'packageName', package_name, 'packageTierRank', tier_rank, 'purchasedDuration', purchased_duration,
      'responsibleTrainerName', case when hide_trainers and trainer_user_id is distinct from actor then null else trainer_name end,
      'isAssignedToMe', coalesce(trainer_user_id = actor, false),
      'hasResponsibleTrainer', trainer_user_id is not null,
      'initialWorkoutDeliveredAt', initial_workout_delivered_at,
      'initialNutritionDeliveredAt', initial_nutrition_delivered_at,
      'joinedAt', created_at, 'urgency', urgency, 'pendingActivation', pending_activation,
      'urgencyKind', urgency_kind, 'urgencyDueAt', urgency_due_at,
      'urgencyRemainingSeconds', urgency_remaining_seconds,
      'urgencySourceAssignmentId', urgency_source_assignment_id,
      'urgencySourceSubmissionId', case when urgency_source_assignment_id is not null and urgency_revision is not null
        then app_private.po_submission_revision_identifier(workspace_id, urgency_source_assignment_id, urgency_revision)
        else null end
    ) order by row_number), '[]'::jsonb),
    case when (select count(*) from ordered) > page_limit then
      rtrim(translate(replace(encode(convert_to(jsonb_build_object(
        'id', (select id from visible order by row_number desc limit 1),
        'key', (select sort_key from visible order by row_number desc limit 1)
      )::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') else null end
  from visible
  into result_clients, next_cursor;

  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'ok', 'clients', result_clients, 'next_cursor', next_cursor);
end
$fn$;

alter function public.staff_client_directory_v2(uuid, jsonb) owner to postgres;
revoke all on function public.staff_client_directory_v2(uuid, jsonb) from public, anon;
grant execute on function public.staff_client_directory_v2(uuid, jsonb) to postgres, authenticated;

-- Adds intentional additive keys 'due' and 'fresh' from responsibility_windows (listed in W4 diff)
create or replace function app_private.client_weeks(ws uuid, cid uuid, p_from date, p_until date)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'on', d.day, 'until', a.client_deadline_at, 'sent', s.submitted_at,
    'due', case when s.submitted_at is not null then coalesce(lw.deadline_at, s.submitted_at + interval '24 hours') end,
    'fresh', coalesce(lw.is_fresh, false),
    'seen', t.occurred_at, 'by', t.actor_user_id, 'mark', f.state, 'why', f.reason,
    'open', exists (select 1 from app_private.workforce_checkin_disputes q
      left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = q.workspace_id and r.dispute_id = q.id
      where q.workspace_id = a.workspace_id and q.assignment_id = a.id and r.id is null)
  ) order by d.day, a.id), '[]'::jsonb)
  from public.form_assignments a
  join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  cross join lateral (select substring(a.occurrence_key from 16)::date as day) d
  left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  left join app_private.checkin_window_state lw on lw.workspace_id = a.workspace_id and lw.assignment_id = a.id
  left join app_private.workforce_checkin_transitions t on t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
  left join app_private.checkin_followups f on f.workspace_id = a.workspace_id and f.assignment_id = a.id
  where a.workspace_id = ws and a.client_id = cid and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and (p_from is null or d.day >= p_from) and (p_until is null or d.day <= p_until)
$fn$;

alter function app_private.client_weeks(uuid, uuid, date, date) owner to postgres;
revoke all on function app_private.client_weeks(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function app_private.client_weeks(uuid, uuid, date, date) to postgres;

-- W1 / Safeguard 5: uses responsibility_windows + read_form_answer_internal(..., false)
create or replace function public.get_client_checkins(
  p_workspace_id uuid,
  p_client_id uuid,
  p_from date,
  p_to date
) returns table(
  client_id uuid, assignment_id uuid, client_name text, phone_e164 text,
  username_normalized text, telegram_username text, responsible_trainer_id uuid,
  scheduled_at timestamptz, submitted_at timestamptz, followup_due_at timestamptz,
  form_status text, followup_status text, followup_actor_id uuid, followup_at timestamptz,
  answer_history jsonb, followup_history jsonb
)
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  role public.staff_role;
begin
  role := app_private.current_staff_role();
  if actor is null or role is null
    or role not in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role)
    or p_workspace_id is null or p_client_id is null
    or not app_private.has_workspace_access(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to - p_from > 400 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
  select a.client_id, a.id, c.name, c.phone_e164, c.username_normalized, c.telegram_username,
    case
      when s.submitted_at is null then app_private.current_assigned_trainer(a.workspace_id, a.client_id)
      when lw.window_id is not null then lw.responsible_trainer_id
      else (select h.trainer_user_id from public.client_trainer_assignments h
        where h.workspace_id = a.workspace_id and h.client_id = a.client_id
          and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
        order by h.assigned_at desc, h.id desc limit 1)
    end,
    a.created_at, s.submitted_at,
    case when s.submitted_at is null then null::timestamptz
      when lw.window_id is not null then lw.deadline_at
      else s.submitted_at + interval '24 hours' end,
    case when substring(a.occurrence_key from 16)::date > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
      when s.assignment_id is null and a.client_deadline_at is not null and a.client_deadline_at <= clock_timestamp() then 'Client Overdue'
      when s.assignment_id is null then 'Awaiting Client' else 'Submitted' end,
    case
      when exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = a.workspace_id and d.assignment_id = a.id and r.id is null) then 'Disputed'
      when exists (select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up') then 'Followed Up'
      when s.submitted_at is not null and coalesce(lw.deadline_at, s.submitted_at + interval '24 hours') < clock_timestamp() then 'Late'
      else 'Pending' end,
    (select t.actor_user_id from app_private.workforce_checkin_transitions t
      where t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
      order by t.occurred_at desc, t.id desc limit 1),
    (select t.occurred_at from app_private.workforce_checkin_transitions t
      where t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
      order by t.occurred_at desc, t.id desc limit 1),
    case when s.submitted_at is null then '[]'::jsonb
      else jsonb_build_array(jsonb_build_object('answers', app_private.read_form_answer_internal(a.workspace_id, a.id, 'current', false))) end,
    coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'actor_user_id', h.actor_user_id, 'occurred_at', h.occurred_at)
      order by h.occurred_at, h.id) from (
        select t.status, t.actor_user_id, t.occurred_at, t.id from app_private.workforce_checkin_transitions t
          where t.workspace_id = a.workspace_id and t.assignment_id = a.id
        union all
        select 'Resolved: ' || r.outcome, r.actor_user_id, r.resolved_at, r.id
          from app_private.workforce_checkin_disputes d join app_private.workforce_checkin_dispute_resolutions r
            on r.workspace_id = d.workspace_id and r.dispute_id = d.id
          where d.workspace_id = a.workspace_id and d.assignment_id = a.id
      ) h), '[]'::jsonb)
  from public.form_assignments a
  join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
  left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  left join app_private.checkin_window_state lw on lw.workspace_id = a.workspace_id and lw.assignment_id = a.id
  where a.workspace_id = p_workspace_id and a.client_id = p_client_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and substring(a.occurrence_key from 16)::date between p_from and p_to
  order by substring(a.occurrence_key from 16)::date, a.id;

  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id)
    or not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
end
$fn$;

alter function public.get_client_checkins(uuid, uuid, date, date) owner to postgres;
revoke all on function public.get_client_checkins(uuid, uuid, date, date) from public, anon;
grant execute on function public.get_client_checkins(uuid, uuid, date, date) to postgres, authenticated;

-- W1 / Safeguard 5: uses read_form_answer_internal(..., false) — still writes form.answer_viewed!
create or replace function public.owner_client_answers(
  p_workspace_id uuid,
  p_client_id uuid,
  p_ids uuid[]
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare result jsonb;
begin
  if p_client_id is null or not app_private.owns_client_list(p_workspace_id)
    or not coalesce(app_private.has_workspace_access(p_workspace_id, 'read_form_answers'), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 60 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  with mine as materialized (
    select a.id, a.form_id, a.version_number, a.version_snapshot from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = any(p_ids))
  select jsonb_build_object('status', 'ok',
    'answers', coalesce((select jsonb_object_agg(m.id, jsonb_build_object('form', m.form_id || ':' || m.version_number,
      'said', app_private.read_form_answer_internal(p_workspace_id, m.id, 'current', false))) from mine m), '{}'::jsonb),
    'forms', coalesce((select jsonb_object_agg(f.k, f.q) from (select distinct on (m.form_id, m.version_number)
      m.form_id || ':' || m.version_number as k, jsonb_build_object('questions', m.version_snapshot->'questions') as q
      from mine m order by m.form_id, m.version_number, m.id) f), '{}'::jsonb)) into result;
  return result;
end
$fn$;

alter function public.owner_client_answers(uuid, uuid, uuid[]) owner to postgres;
revoke all on function public.owner_client_answers(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.owner_client_answers(uuid, uuid, uuid[]) to postgres, authenticated;

notify pgrst, 'reload schema';
