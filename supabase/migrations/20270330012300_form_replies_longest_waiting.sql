-- W02-G-content, the owner's decision B1 (2026-12-29): the first screen of Forms names who waits, not what they wrote.
-- Asked without a form and without answers, the read also names the eight clients who have waited longest. The list of
-- unread replies it had held only the newest forty. With answers nothing changes. Rights stay as they are.

create or replace function public.read_form_replies(p_workspace_id uuid, p_form_id uuid default null, p_client_id uuid default null, p_offset integer default 0, p_answers boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  -- Nothing said means with answers, as before.
  told_answers boolean := coalesce(p_answers, true);
  from_client integer := greatest(coalesce(p_offset, 0), 0);
  picked jsonb;
  versions jsonb;
  people jsonb;
  fresh jsonb;
  tally jsonb;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    return '{"status":"not_found"}'::jsonb;
  end if;
  with sent as materialized (
    select a.id, a.form_id, a.client_id, a.version_number, a.created_at, a.client_deadline_at, s.submitted_at,
      case when s.submitted_at is null then case when a.client_deadline_at <= clock_timestamp() then 'missed' else 'waiting' end
        when r.assignment_id is not null or s.submitted_at < clock_timestamp() - interval '30 days' then 'seen' else 'new' end as state
    from public.form_assignments a
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id and c.approval_state = 'approved'
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.form_reply_reads r on r.workspace_id = a.workspace_id and r.assignment_id = a.id and r.user_id = actor
    where a.workspace_id = p_workspace_id and (p_form_id is null or a.form_id = p_form_id)
      and (p_form_id is null or p_client_id is null or a.client_id = p_client_id)
      and not exists (select 1 from app_private.superseded_form_assignments u where u.workspace_id = a.workspace_id and u.assignment_id = a.id)
  ), newest as (
    select n.*, row_number() over (order by n.submitted_at desc, n.id) as nth,
      row_number() over (partition by n.form_id order by n.submitted_at desc, n.id) as in_form
    from sent n where p_form_id is null and n.state = 'new'
  ), longest as (
    -- The clients who wait longest for somebody to read them, one reply each: what the first screen starts with. Chosen by
    -- the day they replied and nothing else, so being on the list says nothing of what was written.
    select w.* from (select distinct on (n.client_id) n.* from newest n where not told_answers
      order by n.client_id, n.submitted_at, n.id) w order by w.submitted_at, w.id limit 8
  ), standing as (
    -- One line for each client of this form. A reply nobody read yet comes first, also when the next form is already out.
    select o.client_id, max(o.submitted_at) as answered_at,
      case when bool_or(o.state = 'new') then 'new' else (pg_catalog.array_agg(o.state order by o.created_at desc, o.id desc))[1] end as state
    from sent o where p_form_id is not null group by o.client_id
  ), ranked as (
    select t.*, row_number() over (order by pg_catalog.array_position(array['new', 'missed', 'waiting', 'seen'], t.state),
      t.answered_at desc nulls last, t.client_id) as nth from standing t
  ), told as (
    select o.*, row_number() over (partition by o.client_id order by o.created_at desc, o.id desc) as nth,
      row_number() over (partition by o.client_id, o.submitted_at is not null order by o.created_at desc, o.id desc) as of_kind
    from sent o join ranked k on k.client_id = o.client_id
    where p_client_id is not null or (k.nth > from_client and k.nth <= from_client + 100)
  ), chosen as (
    -- The last one and the last two answered in full. Older unread ones are named without their answers: reading a client
    -- reads them all, and the count goes down by all of them.
    select t.id, t.form_id, t.client_id, t.version_number, t.created_at, t.client_deadline_at, t.submitted_at, t.state,
        not (t.nth <= case when p_client_id is null then 1 else 12 end or t.submitted_at is not null and t.of_kind <= 2) as brief
      from told t where t.nth <= case when p_client_id is null then 1 else 12 end
        or t.submitted_at is not null and t.of_kind <= 2 or t.state = 'new'
    union
    select n.id, n.form_id, n.client_id, n.version_number, n.created_at, n.client_deadline_at, n.submitted_at, n.state, false
      from newest n where n.nth <= 40 or n.in_form <= 4
    union
    select g.id, g.form_id, g.client_id, g.version_number, g.created_at, g.client_deadline_at, g.submitted_at, g.state, false from longest g
    union
    select b.id, b.form_id, b.client_id, b.version_number, b.created_at, b.client_deadline_at, b.submitted_at, b.state, false
      from newest n cross join lateral (select x.* from sent x where x.form_id = n.form_id and x.client_id = n.client_id
        and x.submitted_at is not null and x.created_at < n.created_at order by x.created_at desc limit 1) b where n.nth <= 40
  ), answered as (
    select l.id, v.revision, v.answer_values from chosen l
    join lateral (select x.revision, x.answer_values from public.form_answer_revisions x
      where x.workspace_id = p_workspace_id and x.assignment_id = l.id order by x.revision desc limit 1) v on true
    where told_answers and l.submitted_at is not null and not l.brief
  ), seen as (
    -- Reading an answer leaves the same trace here as everywhere else.
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    select actor, 'form.answer_viewed', 'form_answer_current', y.id, p_workspace_id,
      pg_catalog.jsonb_build_object('view', 'current', 'revision', y.revision) from answered y
  )
  select
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'id', l.id, 'formId', l.form_id, 'clientId', l.client_id, 'version', l.version_number, 'state', l.state, 'brief', case when l.brief or not told_answers and l.submitted_at is not null then true end,
        'sentOn', (l.created_at at time zone 'Africa/Cairo')::date,
        'dueOn', (coalesce(l.client_deadline_at, l.created_at + interval '3 days') at time zone 'Africa/Cairo')::date,
        'answeredOn', (l.submitted_at at time zone 'Africa/Cairo')::date,
        'age', case when told_answers and l.submitted_at is not null and exists (select 1 from public.form_versions v
          where v.workspace_id = p_workspace_id and v.form_id = l.form_id and v.version_number = l.version_number
            and v.definition @> '{"questions":[{"type":"computedAge","dateOfBirthField":"dateOfBirth"}]}'::jsonb)
          and w.date_of_birth <= (l.submitted_at at time zone 'Africa/Cairo')::date
          then extract(year from pg_catalog.age((l.submitted_at at time zone 'Africa/Cairo')::date::timestamp, w.date_of_birth::timestamp))::integer end)) || pg_catalog.jsonb_build_object('answers', coalesce(y.answer_values, '{}'::jsonb))
      order by l.created_at, l.id), '[]'::jsonb) from chosen l join public.clients w on w.workspace_id = p_workspace_id and w.id = l.client_id left join answered y on y.id = l.id),
    (select coalesce(pg_catalog.jsonb_object_agg(w.id, coalesce(nullif(pg_catalog.btrim(w.name), ''), w.username_normalized, w.client_code)), '{}'::jsonb)
      from public.clients w where w.workspace_id = p_workspace_id and w.id in (select l.client_id from chosen l)),
    (select coalesce(pg_catalog.jsonb_object_agg(f.form_id, f.n), '{}'::jsonb)
      from (select o.form_id, count(*) as n from sent o where o.state = 'new' and p_client_id is null group by o.form_id) f),
    (select pg_catalog.jsonb_build_object('total', count(*), 'new', count(*) filter (where t.state = 'new'),
      'missed', count(*) filter (where t.state = 'missed'), 'waiting', count(*) filter (where t.state = 'waiting'),
      'seen', count(*) filter (where t.state = 'seen')) from standing t)
    into picked, people, fresh, tally;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('formId', v.form_id, 'version', v.version_number,
      'sections', v.definition -> 'sections', 'questions', v.definition -> 'questions')), '[]'::jsonb) into versions
  from (select distinct (x ->> 'formId')::uuid as form_id, (x ->> 'version')::integer as version_number
    from pg_catalog.jsonb_array_elements(picked) x where told_answers) used
  join public.form_versions v on v.workspace_id = p_workspace_id and v.form_id = used.form_id and v.version_number = used.version_number;

  return pg_catalog.jsonb_build_object('status', 'ok', 'replies', picked, 'versions', versions, 'people', people, 'fresh', fresh)
    || case when p_form_id is not null and p_client_id is null then pg_catalog.jsonb_build_object('tally', tally, 'next', case
      when (tally ->> 'total')::integer > from_client + 100 then from_client + 100 end) else '{}'::jsonb end;
end $$;
notify pgrst, 'reload schema';
