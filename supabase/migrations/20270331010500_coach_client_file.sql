-- T02-B R7/R8: the coach's doors on the one client file (client_file_core). Any client of the gym: no price or payment, no list
-- of staff; colleagues appear only as the authors of notes, readings and corrections. Built from the keys named here.
-- The people these readings and their corrections were written by, and the asker. Name and drawing, never a role.
create function app_private.coach_authors(p_workspace_id uuid, p_actor uuid, p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.user_id, jsonb_build_object('name', p.display_name, 'look', p.look, 'here', p.role = 'trainer'
      and exists (select 1 from public.workspace_memberships m where m.workspace_id = p_workspace_id and m.user_id = p.user_id and m.revoked_at is null))), '{}'::jsonb)
  from public.staff_profiles p where p.user_id = p_actor or p.user_id = any(p_ids)
$$;
alter function app_private.coach_authors(uuid, uuid, uuid[]) owner to postgres;
revoke all on function app_private.coach_authors(uuid, uuid, uuid[]) from public, anon, authenticated, service_role;

create function app_private.reading_authors(p_readings jsonb) returns uuid[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct x.id::uuid), '{}') from (
    select r->>'by' as id from jsonb_array_elements(p_readings) r
    union all
    select w->>'by' from jsonb_array_elements(p_readings) r, jsonb_array_elements(case when jsonb_typeof(r->'was') = 'array' then r->'was' else '[]'::jsonb end) w) x
  where x.id is not null
$$;
alter function app_private.reading_authors(jsonb) owner to postgres;
revoke all on function app_private.reading_authors(jsonb) from public, anon, authenticated, service_role;

create function public.coach_client_file(p_workspace_id uuid, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); core jsonb; coach uuid; mine boolean;
begin
  if p_client_id is null or not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  core := app_private.client_file_core(p_workspace_id, p_client_id, false);
  if core->>'status' is distinct from 'ok' then return jsonb_build_object('status', core->'status'); end if;
  coach := app_private.current_assigned_trainer(p_workspace_id, p_client_id);
  mine := coalesce(coach = actor, false);
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'progress.measurements_read', 'clients', p_client_id, p_workspace_id, '{}'::jsonb);
  return app_private.only_keys(core, array['status', 'now', 'today', 'life', 'from', 'readings', 'kinds', 'asked', 'intake', 'forms', 'twins'])
    || jsonb_build_object('ws', p_workspace_id,
      'client', app_private.only_keys(core->'client', array['id', 'ws', 'ws_name', 'name', 'username', 'telegram', 'code', 'joined', 'approval', 'closed'])
        || jsonb_build_object('phone', (select c.phone_e164 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id),
          'drawing', (select a.preset from app_private.client_avatars a where a.workspace_id = p_workspace_id and a.client_id = p_client_id)),
      'coach', jsonb_build_object('mine', mine, 'assigned', coach is not null),
      'terms', (select coalesce(jsonb_agg(app_private.coach_term(t.v) order by t.n), '[]'::jsonb) from jsonb_array_elements(core->'terms') with ordinality t(v, n)),
      'weeks', app_private.coach_weeks(p_workspace_id, actor, mine, core->'weeks'),
      'past', app_private.only_keys(core->'past', array['terms', 'count', 'since', 'reviews', 'ice', 'readings']),
      'refund', case when jsonb_typeof(core->'refund') = 'object' then jsonb_build_object('on', core->'refund'->'on') end,
      'people', app_private.coach_authors(p_workspace_id, actor, app_private.reading_authors(core->'readings')
        || array(select n.author_user_id from public.client_notes n where n.workspace_id = p_workspace_id and n.client_id = p_client_id)));
end $$;

-- Older terms with their check-ins, as far as the owners' door goes.
create function public.coach_client_terms(p_workspace_id uuid, p_client_id uuid, p_before uuid, p_at uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; facts jsonb; hi integer; lo integer; at integer; day date; mine boolean;
begin
  if p_client_id is null or not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id and c.deletion_state = 'active') then return jsonb_build_object('status', 'not_found'); end if;
  facts := app_private.client_term_facts(p_workspace_id, p_client_id, today, app_private.f22_subscription_core(p_workspace_id, p_client_id));
  select e.n - 1 into hi from jsonb_array_elements(facts->'terms') with ordinality e(t, n) where e.t->>'id' = p_before::text;
  if hi is null then return jsonb_build_object('status', 'changed'); end if;
  lo := greatest(1, hi - 23);
  if p_at is not null then
    select substring(a.occurrence_key from 16)::date into day from public.form_assignments a where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = p_at and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$';
    select max(e.n) into at from jsonb_array_elements(facts->'terms') with ordinality e(t, n) where e.n <= hi and (e.t->>'id' = p_at::text or (e.t->>'from')::date <= day);
    lo := greatest(1, least(lo, at), hi - 239);
  end if;
  mine := coalesce(app_private.current_assigned_trainer(p_workspace_id, p_client_id) = actor, false);
  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id,
    'terms', case when hi < 1 then '[]'::jsonb else (select coalesce(jsonb_agg(app_private.coach_term(t.v) order by t.n), '[]'::jsonb)
      from jsonb_array_elements(app_private.client_terms_from(p_workspace_id, facts, lo, hi)) with ordinality t(v, n)) end,
    'more', greatest(lo - 1, 0), 'at', facts->'terms'->(at - 1)->'id',
    'weeks', case when hi < 1 then '[]'::jsonb else app_private.coach_weeks(p_workspace_id, actor, mine,
      app_private.client_weeks_for(p_workspace_id, p_client_id, case when lo > 1 then (facts->'terms'->(lo - 1)->>'from')::date end, (facts->'terms'->hi->>'from')::date - 1, false)) end);
end $$;

create function public.coach_client_readings(p_workspace_id uuid, p_client_id uuid, p_before date, p_from date default null) returns jsonb
language plpgsql security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); since date; readings jsonb;
begin
  if p_client_id is null or not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_before is null then return jsonb_build_object('status', 'invalid_input'); end if;
  if not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id and c.deletion_state = 'active') then return jsonb_build_object('status', 'not_found'); end if;
  since := greatest(p_from, app_private.client_readings_start(p_workspace_id, p_client_id, p_before - 1, 4000));
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'progress.measurements_read', 'clients', p_client_id, p_workspace_id, '{}'::jsonb);
  readings := app_private.client_readings(p_workspace_id, p_client_id, coalesce(since, '-infinity'::date), p_before - 1, false);
  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'readings', readings,
    'people', app_private.coach_authors(p_workspace_id, actor, app_private.reading_authors(readings)),
    'from', case when exists (select 1 from public.progress_measurements m where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.recorded_on < since) then since end);
end $$;

-- The answers, each recorded as viewed (read_form_answer_internal, T02-A). This is not opening a check-in: it never counts
-- towards covering a colleague's one (checkin_answer_opens is coach_checkin_open's alone).
create function public.coach_client_answers(p_workspace_id uuid, p_client_id uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_client_id is null or not app_private.is_coach_of(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 60 then return jsonb_build_object('status', 'invalid_input'); end if;
  with theirs as materialized (
    select a.id, a.form_id, a.version_number, a.version_snapshot from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = any(p_ids))
  select jsonb_build_object('status', 'ok', 'ws', p_workspace_id,
    'answers', coalesce((select jsonb_object_agg(m.id, jsonb_build_object('form', m.form_id || ':' || m.version_number, 'said', app_private.read_form_answer_internal(p_workspace_id, m.id, 'current', false))) from theirs m), '{}'::jsonb),
    'forms', coalesce((select jsonb_object_agg(f.k, f.q) from (select distinct on (m.form_id, m.version_number) m.form_id || ':' || m.version_number as k, jsonb_build_object('questions', m.version_snapshot->'questions') as q
      from theirs m order by m.form_id, m.version_number, m.id) f), '{}'::jsonb)) into result;
  -- Access is asked again after the reading.
  if not app_private.is_coach_of(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return result;
end $$;

-- Whether this assignment is this client's, asked before a coach reviews it: a coach has no read of the table itself.
create function public.coach_client_has_checkin(p_workspace_id uuid, p_client_id uuid, p_assignment_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return exists (select 1 from public.form_assignments a
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = p_assignment_id);
end $$;

do $$ declare f text; begin
  foreach f in array array['public.coach_client_has_checkin(uuid, uuid, uuid)', 'public.coach_client_file(uuid, uuid)', 'public.coach_client_terms(uuid, uuid, uuid, uuid)', 'public.coach_client_readings(uuid, uuid, date, date)', 'public.coach_client_answers(uuid, uuid, uuid[])'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
