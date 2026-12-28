-- The platform owner sends a workout template to other workspaces (owner's decision, 2026-12-27), as nutrition templates are sent since
-- 20270328002000: the original stays where it was written, every workspace gets a copy of its own, nobody gets it twice and nothing is overwritten.
--
-- The functions that keep global templates and hand them out were in the database (017 FR-010 to FR-012); no page called them, and they copied a
-- template as it was, with its notes, its title and exercises only its own workspace may see. From here on nothing written in a workspace leaves it:
-- not on the way in, and, for global templates saved before, not on the way out either. No stored version is changed.

-- The names of the people of a workspace, as single words. A title or a day named after one of them is not a title for everybody.
create function app_private.workspace_people_words(p_workspace_id uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct w.word), '{}') from (
    select c.name from public.clients c where c.workspace_id = p_workspace_id and c.name is not null
    union all
    select s.display_name from public.workspace_memberships m join public.staff_profiles s on s.user_id = m.user_id where m.workspace_id = p_workspace_id) n,
    pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(n.name), '[^[:alnum:]]+') w(word) where pg_catalog.length(w.word) > 2
$$;

-- The training itself, by the rule that copies a plan to another client, with one thing more: "written in the library" means the library everybody
-- has. A workspace's own notes, names and version of an exercise are its own, so the exercise goes as the library has it.
create function app_private.workout_template_to_share(p_doc jsonb, p_people text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_set(d.doc, '{days}', coalesce((
    select pg_catalog.jsonb_agg(day.value || pg_catalog.jsonb_build_object('items', coalesce((
      select pg_catalog.jsonb_agg(item.value || pg_catalog.jsonb_build_object('exercise', (item.value -> 'exercise') - 'overrideVersion' - 'overrideWorkspaceId',
        'alternatives', coalesce((select pg_catalog.jsonb_agg(a.value - 'overrideVersion' - 'overrideWorkspaceId' order by a.n)
          from pg_catalog.jsonb_array_elements(item.value -> 'alternatives') with ordinality a(value, n)), '[]'::jsonb)) order by item.n)
      from pg_catalog.jsonb_array_elements(day.value -> 'items') with ordinality item(value, n)), '[]'::jsonb)) order by day.n)
    from pg_catalog.jsonb_array_elements(d.doc -> 'days') with ordinality day(value, n)), '[]'::jsonb))
  from (select app_private.workout_for_other_client(p_doc, coalesce(p_people, '{}'), null) as doc) d
$$;

-- Why a template can't be sent at all, or null. An exercise only one workspace has is never swapped or left out for the owner: that is a choice.
create function app_private.workout_template_trouble(p_doc jsonb, p_workspace_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with ref as (
    select i.value ->> 'name' as name, i.value -> 'exercise' as ref from pg_catalog.jsonb_path_query(p_doc, '$.days[*].items[*]') i(value)
    union all
    select null, a.value from pg_catalog.jsonb_path_query(p_doc, '$.days[*].items[*].alternatives[*]') a(value)
  ), said as (
    select r.ref ->> 'source' = 'workspace_private' as own, coalesce(n.names[pg_catalog.cardinality(n.names)], r.name, '?') as name,
      r.ref ->> 'source' = 'global' and not exists (select 1 from public.exercises e join public.exercise_versions v on v.exercise_id = e.id
        where e.id = (r.ref ->> 'identity_id')::uuid and v.version = (r.ref ->> 'version')::integer and e.lifecycle_state = 'active') as gone
    from ref r cross join lateral (select app_private.workout_names_of(r.ref, p_workspace_id) as names) n
  ), found as (
    select (select pg_catalog.jsonb_agg(distinct s.name) from said s where s.own) as own, (select pg_catalog.jsonb_agg(distinct s.name) from said s where s.gone) as gone,
      app_private.workout_publish_stop(p_doc) as stop
  )
  select case when f.own is null and f.gone is null and f.stop is null then null
    else pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('own', f.own, 'gone', f.gone, 'stop', f.stop)) end from found f
$$;

-- A title the owner typed or accepted: no telephone, email or workspace name in it, and nobody of that workspace.
create function app_private.workout_title_may_travel(p_title text, p_workspace_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select pg_catalog.length(pg_catalog.btrim(coalesce(p_title, ''))) between 1 and 200
    and pg_catalog.cardinality(app_private.nutrition_template_private_fields(pg_catalog.jsonb_build_object('t', p_title), '$', p_workspace_id,
      (select w.name from public.workspaces w where w.id = p_workspace_id))) = 0
    and not exists (select 1 from pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(p_title), '[^[:alnum:]]+') s(word)
      where s.word = any (app_private.workspace_people_words(p_workspace_id)) and not app_private.workout_title_is_training(s.word, '{}'))
$$;

-- What stays behind, in the words it was written in, for the one person who may see both sides.
create function app_private.workout_template_left_out(p_doc jsonb, p_safe jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with day as (
    select d.n, d.value as was, p_safe -> 'days' -> (d.n - 1)::integer as now from pg_catalog.jsonb_array_elements(p_doc -> 'days') with ordinality d(value, n)
  ), item as (
    select day.n, i.n as k, i.value as was, day.now -> 'items' -> (i.n - 1)::integer as now from day, pg_catalog.jsonb_array_elements(day.was -> 'items') with ordinality i(value, n)
  ), line as (
    select 0::bigint as n, 0::bigint as k, 1 as o, 'plan' as kind, null::text as at, p_doc ->> 'notes' as said
    union all select n, 0, 2, 'title', null, was ->> 'title' from day where was ->> 'title' is distinct from now ->> 'title'
    union all select n, 0, 3, 'day', null, was ->> 'notes' from day
    union all select n, k, 4, 'note', now ->> 'name', was ->> 'notes' from item where was ->> 'notes' is distinct from now ->> 'notes'
    union all select n, k, 5, 'about', now ->> 'name', was ->> 'description' from item where was ->> 'description' is distinct from now ->> 'description'
    union all select n, k, 6, 'name', now ->> 'name', was ->> 'name' from item where was ->> 'name' is distinct from now ->> 'name'
    union all select n, k, 7, 'version', now ->> 'name', now ->> 'name' from item where pg_catalog.jsonb_typeof(was -> 'exercise' -> 'overrideVersion') = 'number'
  )
  select pg_catalog.jsonb_build_object('count', count(*), 'lines', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('kind', l.kind,
      'day', nullif(l.n, 0), 'at', l.at, 'said', pg_catalog.left(l.said, 300))) order by l.n, l.k, l.o) filter (where l.place <= 80), '[]'::jsonb))
  from (select x.*, row_number() over (order by x.n, x.k, x.o) as place from line x where coalesce(pg_catalog.btrim(x.said), '') <> '') l
$$;

create table app_private.workout_template_masters (
  workspace_id uuid not null,
  template_id uuid not null,
  global_template_id uuid not null unique references public.workout_global_templates(id) on delete restrict,
  -- What the master was last made from, so the same training is never sent as a new version.
  source_version integer not null check (source_version > 0),
  title text not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, template_id),
  foreign key (workspace_id, template_id) references public.workout_workspace_templates(workspace_id, id) on delete restrict
);
comment on table app_private.workout_template_masters is 'Which workspace template a shared workout master is made from. Only the platform owner shares.';
alter table app_private.workout_template_masters owner to postgres;
revoke all on app_private.workout_template_masters from public, anon, authenticated, service_role;
alter table app_private.workout_template_masters enable row level security;
alter table app_private.workout_template_masters force row level security;

-- `fresh`: never got a shared workout template, so a first distribution would reach it (017 FR-010, FR-011).
create function app_private.workout_template_places(p_workspace_id uuid, p_template_id uuid)
returns table (workspace_id uuid, name text, state text, fresh boolean, copy_id uuid, changed boolean, archived boolean, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select w.id, w.name,
    case when w.id = p_workspace_id then 'source' when c.id is not null then 'has' when w.archived_at is not null or w.suspended_at is not null then 'closed' else 'open' end,
    not coalesce(s.ever_received_global_assignment, false), c.id, c.current_version > 1, c.lifecycle_state = 'retired', c.created_at
  from public.workspaces w
  left join app_private.workout_template_masters g on g.workspace_id = p_workspace_id and g.template_id = p_template_id
  left join public.workout_workspace_templates c on c.workspace_id = w.id and c.origin_global_template_id = g.global_template_id
  left join public.workout_template_distribution_state s on s.workspace_id = w.id
$$;

create function public.po_workout_sharing(p_workspace_id uuid, p_template_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; people text[]; safe jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select x.current_version, x.lifecycle_state, v.title, v.document, g.source_version, g.title as sent_title into t
    from public.workout_workspace_templates x
    join public.workout_workspace_template_versions v on v.workspace_id = x.workspace_id and v.template_id = x.id and v.version = x.current_version
    left join app_private.workout_template_masters g on g.workspace_id = x.workspace_id and g.template_id = x.id
    where x.workspace_id = p_workspace_id and x.id = p_template_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  people := app_private.workspace_people_words(p_workspace_id);
  safe := app_private.workout_template_to_share(t.document, people);
  return jsonb_build_object('status', 'ok', 'name', t.title, 'version', t.current_version, 'archived', t.lifecycle_state <> 'active', 'sent_version', t.source_version,
    -- The title to start from: the one it went under before, or its own when nothing in it is anybody's.
    'title', coalesce(t.sent_title, case when app_private.workout_title_is_training(t.title, people) then t.title end),
    'left', app_private.workout_template_left_out(t.document, safe), 'trouble', app_private.workout_template_trouble(t.document, p_workspace_id),
    'places', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.workspace_id, 'name', p.name, 'state', p.state, 'fresh', p.fresh, 'copy', p.copy_id,
        'changed', case when p.copy_id is not null then p.changed end, 'archived', case when p.archived then true end, 'at', p.sent_at)) order by p.name, p.workspace_id), '[]'::jsonb)
      from app_private.workout_template_places(p_workspace_id, p_template_id) p));
end $$;

-- Everything that was sent, newest first, with every time it was sent.
create function public.po_shared_workout_templates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'templates', coalesce((
    select jsonb_agg(jsonb_build_object('ws', g.workspace_id, 'ws_name', w.name, 'id', g.template_id, 'name', g.title, 'own', v.title, 'archived', t.lifecycle_state <> 'active',
        'version', t.current_version, 'sent_version', g.source_version, 'at', g.updated_at,
        'days', (select count(*) from jsonb_array_elements(v.document -> 'days') d(value) where d.value ->> 'kind' is distinct from 'rest'),
        'copies', coalesce((select jsonb_agg(jsonb_build_object('ws', c.workspace_id, 'ws_name', cw.name, 'id', c.id, 'changed', c.current_version > 1,
              'archived', c.lifecycle_state = 'retired', 'at', c.created_at) order by c.created_at desc, c.workspace_id)
            from public.workout_workspace_templates c join public.workspaces cw on cw.id = c.workspace_id where c.origin_global_template_id = g.global_template_id), '[]'::jsonb),
        'sends', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'by', s.display_name, 'first', r.target_mode = 'all_workspaces',
              'sent', (select count(*) from public.workout_template_assignment_copies k where k.run_id = r.id and k.global_template_id = g.global_template_id),
              'left', r.skipped_already_assigned_count + r.no_copies_workspace_count) order by r.created_at desc, r.id)
            from public.workout_template_assignment_runs r left join public.staff_profiles s on s.user_id = r.actor_id
            where exists (select 1 from public.workout_template_assignment_copies k where k.run_id = r.id and k.global_template_id = g.global_template_id)), '[]'::jsonb))
      order by g.updated_at desc, g.global_template_id)
    from app_private.workout_template_masters g
    join public.workspaces w on w.id = g.workspace_id
    join public.workout_workspace_templates t on t.workspace_id = g.workspace_id and t.id = g.template_id
    join public.workout_workspace_template_versions v on v.workspace_id = t.workspace_id and v.template_id = t.id and v.version = t.current_version), '[]'::jsonb));
end $$;

-- One press: the master is made or brought up to date, and each workspace gets its own copy. All of it or nothing. The same press sent again gives
-- the same answer. `first`: the first distribution, to every open workspace that never got one; p_workspaces are then the ones the owner was
-- shown, and when they are not the same any more nothing is sent.
create function public.po_share_workout_template(p_workspace_id uuid, p_template_id uuid, p_expected_version integer, p_title text, p_first boolean, p_workspaces uuid[], p_operation_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.workout_workspace_templates%rowtype; v public.workout_workspace_template_versions%rowtype;
  g app_private.workout_template_masters%rowtype; ids uuid[]; open_ids uuid[]; hash text; replay jsonb; result jsonb; doc jsonb; made jsonb; given jsonb; outcome jsonb; trouble jsonb;
  said text := btrim(coalesce(p_title, ''));
begin
  if actor is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_workspace_id is null or p_template_id is null or coalesce(p_expected_version, 0) < 1 or p_operation_key is null or p_first is null
    or coalesce(cardinality(p_workspaces), 0) not between 1 and 2000 or pg_catalog.array_position(p_workspaces, null) is not null then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;
  select array_agg(distinct x order by x) into ids from unnest(p_workspaces) x;
  if exists (select 1 from unnest(ids) x left join public.workspaces w on w.id = x where w.id is null) then raise exception 'invalid_selection' using errcode = '22023'; end if;
  hash := 'sha256:' || encode(extensions.digest(convert_to(jsonb_build_object('operation', 'share', 'workspace', p_workspace_id, 'template', p_template_id,
    'version', p_expected_version, 'title', said, 'first', p_first, 'to', to_jsonb(ids))::text, 'UTF8'), 'sha256'), 'hex');
  replay := app_private.f17_workout_template_start_operation(actor, 'template.workout_share', p_operation_key, hash);
  if replay is not null then return replay; end if;

  -- Two owners sending the same template wait for each other here.
  select * into t from public.workout_workspace_templates x where x.workspace_id = p_workspace_id and x.id = p_template_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if t.lifecycle_state <> 'active' then raise exception 'template_archived' using errcode = '55000'; end if;
  if t.current_version <> p_expected_version then raise exception 'stale_version' using errcode = '40001'; end if;
  select * into strict v from public.workout_workspace_template_versions x where x.workspace_id = p_workspace_id and x.template_id = p_template_id and x.version = t.current_version;
  trouble := app_private.workout_template_trouble(v.document, p_workspace_id);
  if trouble is not null then raise exception 'unsafe_workout_template' using errcode = '22023', detail = trouble::text; end if;
  if not app_private.workout_title_may_travel(said, p_workspace_id) then raise exception 'unsafe_workout_template_title' using errcode = '22023'; end if;

  select array_agg(p.workspace_id) filter (where p.state = 'open' and (p.workspace_id = any (ids) or p_first and p.fresh)),
      jsonb_agg(jsonb_build_object('id', p.workspace_id, 'state', p.state) order by p.workspace_id) filter (where p.workspace_id = any (ids))
    into open_ids, outcome from app_private.workout_template_places(p_workspace_id, p_template_id) p;
  if p_first and (exists (select 1 from app_private.workout_template_places(p_workspace_id, p_template_id) p where (p.state = 'open' and p.fresh) <> (p.workspace_id = any (ids)))) then
    raise exception 'stale_places' using errcode = '40001';
  end if;
  if open_ids is null then
    result := jsonb_build_object('status', 'nothing', 'sent', 0, 'places', outcome);
    perform app_private.f17_workout_template_finish_operation(actor, p_operation_key, result);
    return result;
  end if;

  select * into g from app_private.workout_template_masters x where x.workspace_id = p_workspace_id and x.template_id = p_template_id for update;
  if g.global_template_id is null or g.source_version <> t.current_version or g.title <> said then
    doc := app_private.f17_remap_workout_template_ids(app_private.workout_template_to_share(v.document, app_private.workspace_people_words(p_workspace_id)));
    if g.global_template_id is null then
      made := public.create_workout_global_template(said, doc, gen_random_uuid());
      insert into app_private.workout_template_masters(workspace_id, template_id, global_template_id, source_version, title)
        values (p_workspace_id, p_template_id, (made ->> 'template_id')::uuid, t.current_version, said) returning * into g;
    else
      made := public.version_workout_global_template(g.global_template_id,
        (select x.current_version from public.workout_global_templates x where x.id = g.global_template_id), said, doc, gen_random_uuid());
      update app_private.workout_template_masters x set source_version = t.current_version, title = said, updated_at = clock_timestamp() where x.global_template_id = g.global_template_id;
    end if;
  end if;

  given := public.assign_workout_templates('specific', array[g.global_template_id], null, case when p_first then 'all_workspaces' else 'specific_workspaces' end,
    case when not p_first then open_ids end, gen_random_uuid());
  -- Nobody but the ones who were shown, whatever happened in between.
  if p_first and exists (select 1 from jsonb_array_elements(given -> 'items') i where i.value ->> 'outcome' = 'assigned' and not (i.value ->> 'workspace_id')::uuid = any (ids)) then
    raise exception 'stale_places' using errcode = '40001';
  end if;
  result := jsonb_build_object('status', 'ok', 'sent', (given ->> 'created_copies_count')::integer, 'places', (
    select jsonb_agg(case when i.value ->> 'outcome' = 'assigned' then jsonb_build_object('id', o.value -> 'id', 'state', 'sent')
      when i.value is not null then jsonb_build_object('id', o.value -> 'id', 'state', 'has') else o.value end order by o.value ->> 'id')
    from jsonb_array_elements(outcome) o left join jsonb_array_elements(given -> 'items') i on i.value ->> 'workspace_id' = o.value ->> 'id'));
  perform app_private.f17_workout_template_finish_operation(actor, p_operation_key, result);
  return result;
end $$;

CREATE OR REPLACE FUNCTION public.assign_workout_templates(p_template_mode text, p_template_ids uuid[], p_exclude_ids uuid[], p_workspace_mode text, p_workspace_ids uuid[], p_operation_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  run_id uuid;
  request_hash text;
  template_ids uuid[];
  workspace_ids uuid[];
  v_template_id uuid;
  template_row record;
  skipped_count integer := 0;
  no_copies_count integer := 0;
  assigned_count integer := 0;
  copy_count integer := 0;
  item_rows jsonb := '[]'::jsonb;
  copy_rows jsonb := '[]'::jsonb;
  source_rows jsonb := '{}'::jsonb;
  trouble jsonb;
  result jsonb;
  prior_run public.workout_template_assignment_runs%rowtype;
begin
  if actor is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_template_mode is null or p_template_mode not in ('all', 'specific', 'all_except')
    or p_workspace_mode is null or p_workspace_mode not in ('all_workspaces', 'specific_workspaces')
    or p_operation_key is null
    or (p_template_mode = 'specific' and coalesce(pg_catalog.cardinality(p_template_ids), 0) = 0)
    or (p_template_mode = 'all_except' and p_exclude_ids is null)
    or (p_template_mode <> 'specific' and p_template_ids is not null)
    or (p_template_mode <> 'all_except' and p_exclude_ids is not null)
    or (p_workspace_mode = 'specific_workspaces' and coalesce(pg_catalog.cardinality(p_workspace_ids), 0) = 0)
    or (p_workspace_mode = 'all_workspaces' and p_workspace_ids is not null) then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;

  if p_template_mode = 'specific' and
    pg_catalog.cardinality(p_template_ids) <> (select count(distinct x) from pg_catalog.unnest(p_template_ids) x) then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;
  if p_template_mode = 'all_except' and
    pg_catalog.cardinality(p_exclude_ids) <> (select count(distinct x) from pg_catalog.unnest(p_exclude_ids) x) then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;
  if p_workspace_mode = 'specific_workspaces' and
    pg_catalog.cardinality(p_workspace_ids) <> (select count(distinct x) from pg_catalog.unnest(p_workspace_ids) x) then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;

  request_hash := 'sha256:' || pg_catalog.encode(extensions.digest(pg_catalog.convert_to(
    pg_catalog.jsonb_build_object(
      'operation', 'assign_workout_templates',
      'template_mode', p_template_mode,
      'template_ids', case when p_template_ids is null then null else
        pg_catalog.to_jsonb((select pg_catalog.array_agg(x order by x) from pg_catalog.unnest(p_template_ids) x)) end,
      'exclude_ids', case when p_exclude_ids is null then null else
        pg_catalog.to_jsonb((select pg_catalog.array_agg(x order by x) from pg_catalog.unnest(p_exclude_ids) x)) end,
      'workspace_mode', p_workspace_mode,
      'workspace_ids', case when p_workspace_ids is null then null else
        pg_catalog.to_jsonb((select pg_catalog.array_agg(x order by x) from pg_catalog.unnest(p_workspace_ids) x)) end
    )::text, 'UTF8'), 'sha256'), 'hex');

  -- Authorize before this point; then serialize this actor/key pair so same-key
  -- concurrent calls observe the committed receipt rather than racing into writes.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(actor::text || ':' || p_operation_key::text, 0)
  );
  select * into prior_run
  from public.workout_template_assignment_runs r
  where r.actor_id = actor and r.operation_key = p_operation_key;
  if found then
    if prior_run.request_hash <> request_hash then
      raise exception 'operation_key_conflict' using errcode = '22023';
    end if;
    if prior_run.result is null then
      raise exception 'operation_result_unavailable' using errcode = '55000';
    end if;
    return prior_run.result;
  end if;

  if p_template_mode = 'specific' then
    if exists (
      select 1 from pg_catalog.unnest(p_template_ids) x
      left join public.workout_global_templates t on t.id = x
      where t.id is null or t.lifecycle_state <> 'active'
    ) then raise exception 'invalid_selection' using errcode = '22023'; end if;
    select pg_catalog.array_agg(x order by x) into template_ids from pg_catalog.unnest(p_template_ids) x;
  elsif p_template_mode = 'all' then
    select pg_catalog.array_agg(t.id order by t.id) into template_ids
    from public.workout_global_templates t where t.lifecycle_state = 'active';
  else
    if exists (
      select 1 from pg_catalog.unnest(p_exclude_ids) x
      left join public.workout_global_templates t on t.id = x
      where t.id is null or t.lifecycle_state <> 'active'
    ) then raise exception 'invalid_selection' using errcode = '22023'; end if;
    select pg_catalog.array_agg(t.id order by t.id) into template_ids
    from public.workout_global_templates t
    where t.lifecycle_state = 'active' and not (t.id = any(p_exclude_ids));
  end if;
  if coalesce(pg_catalog.cardinality(template_ids), 0) = 0 then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;

  if p_workspace_mode = 'specific_workspaces' then
    if exists (
      select 1 from pg_catalog.unnest(p_workspace_ids) x
      left join public.workspaces w on w.id = x where w.id is null
    ) then raise exception 'invalid_selection' using errcode = '22023'; end if;
    select pg_catalog.array_agg(x order by x) into workspace_ids from pg_catalog.unnest(p_workspace_ids) x;
  else
    select pg_catalog.array_agg(w.id order by w.id) into workspace_ids from public.workspaces w
      where w.archived_at is null and w.suspended_at is null;
  end if;
  if coalesce(pg_catalog.cardinality(workspace_ids), 0) = 0 then
    raise exception 'zero_copies' using errcode = '22023';
  end if;

  -- Snapshot each selected current immutable version before waiting on locks. A version
  -- committed concurrently after this read cannot join this run.
  for v_template_id in select unnest(template_ids) order by 1 loop
    select t.current_version, t.lifecycle_state, t.origin_workspace_id, v.title, v.schema_version, v.document
    into template_row
    from public.workout_global_templates t
    join public.workout_global_template_versions v on v.template_id = t.id and v.version = t.current_version
    where t.id = v_template_id for key share of t;
    if not found or template_row.lifecycle_state <> 'active' then
      raise exception 'invalid_selection' using errcode = '22023';
    end if;
    -- Whatever was once saved as a global template, only what is safe to hand to a stranger leaves it. The saved version stays as it is.
    trouble := nullif(app_private.workout_template_trouble(template_row.document, null) - 'stop', '{}'::jsonb);
    if trouble is not null then
      raise exception 'unsafe_workout_template' using errcode = '22023', detail = trouble::text;
    end if;
    if not (case when template_row.origin_workspace_id is null then app_private.workout_title_may_travel(template_row.title, null)
      else app_private.workout_title_is_training(template_row.title, app_private.workspace_people_words(template_row.origin_workspace_id)) end) then
      raise exception 'unsafe_workout_template_title' using errcode = '22023';
    end if;
    source_rows := source_rows || pg_catalog.jsonb_build_object(v_template_id::text, pg_catalog.jsonb_build_object(
      'version', template_row.current_version, 'title', template_row.title, 'schema_version', template_row.schema_version,
      'document', app_private.workout_template_to_share(template_row.document, app_private.workspace_people_words(template_row.origin_workspace_id))
    ));
  end loop;

  -- Lock selected global roots, then every candidate workspace in stable order.
  -- The workspace row lock serializes the eligibility read and monotonic flag write.
  perform 1 from public.workout_global_templates t where t.id = any(template_ids) order by t.id for update;
  perform 1 from public.workspaces w where w.id = any(workspace_ids) order by w.id for update;
  if exists (
    select 1 from public.workout_global_templates t
    where t.id = any(template_ids) and t.lifecycle_state <> 'active'
  ) then raise exception 'invalid_selection' using errcode = '22023'; end if;

  -- Build the full receipt/copy plan without writes so a total zero-copy request is rejected cleanly. One statement for all of them:
  -- a list that grew by one document for every workspace took longer than anybody waits.
  with ws as materialized (
    select x.id, p_workspace_mode = 'all_workspaces' and coalesce(s.ever_received_global_assignment, false) as served
    from pg_catalog.unnest(workspace_ids) x(id) left join public.workout_template_distribution_state s on s.workspace_id = x.id
  ), pair as materialized (
    -- The workspace a template was written in has it already.
    select ws.id as w, ws.served, t.id as t, c.id is not null as has, c.id is not null or m.workspace_id is not null as held
    from ws cross join pg_catalog.unnest(template_ids) t(id)
    left join public.workout_workspace_templates c on c.workspace_id = ws.id and c.origin_global_template_id = t.id
    left join app_private.workout_template_masters m on m.workspace_id = ws.id and m.global_template_id = t.id
  ), made as materialized (
    select p.w, p.t, pg_catalog.gen_random_uuid() as id from pair p where not p.served and not p.held
  ), item as materialized (
    select p.w, case when p.served then 'skipped_already_assigned' when count(d.id) > 0 then 'assigned' else 'no_copies' end as outcome,
      coalesce(pg_catalog.jsonb_agg(d.id order by p.t) filter (where d.id is not null), '[]'::jsonb) as created,
      coalesce(pg_catalog.jsonb_agg(p.t order by p.t) filter (where p.has), '[]'::jsonb) as skipped
    from pair p left join made d on d.w = p.w and d.t = p.t group by p.w, p.served
  )
  select (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('workspace_id', i.w, 'outcome', i.outcome,
      'created_copy_ids', i.created, 'skipped_template_ids', i.skipped) order by i.w) from item i),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('workspace_id', d.w, 'global_template_id', d.t, 'copy_id', d.id) order by d.w, d.t) from made d), '[]'::jsonb),
    (select count(*) from made), (select count(*) from item i where i.outcome = 'assigned'),
    (select count(*) from item i where i.outcome = 'skipped_already_assigned'), (select count(*) from item i where i.outcome = 'no_copies')
    into item_rows, copy_rows, copy_count, assigned_count, skipped_count, no_copies_count;
  if copy_count = 0 then raise exception 'zero_copies' using errcode = '22023'; end if;

  run_id := pg_catalog.gen_random_uuid();
  result := pg_catalog.jsonb_build_object(
    'run_id', run_id, 'assigned_workspace_count', assigned_count,
    'skipped_already_assigned_count', skipped_count, 'no_copies_workspace_count', no_copies_count,
    'created_copies_count', copy_count, 'items', item_rows
  );
  insert into public.workout_template_assignment_runs (
    id, actor_id, operation_key, request_hash, template_selection_mode, selected_template_ids,
    excluded_template_ids, target_mode, selected_workspace_ids, assigned_workspace_count, result,
    skipped_already_assigned_count, no_copies_workspace_count, created_copies_count
  ) values (
    run_id, actor, p_operation_key, request_hash, p_template_mode, p_template_ids,
    p_exclude_ids, p_workspace_mode, p_workspace_ids, assigned_count, result,
    skipped_count, no_copies_count, copy_count
  );

  insert into public.workout_workspace_templates (
    workspace_id, id, current_version, origin_global_template_id,
    origin_global_template_version, origin_assignment_id, created_by
  )
  select c.workspace_id, c.copy_id, 1, c.global_template_id, (source_rows -> c.global_template_id::text ->> 'version')::integer, run_id, actor
  from pg_catalog.jsonb_to_recordset(copy_rows) c(workspace_id uuid, global_template_id uuid, copy_id uuid);
  insert into public.workout_workspace_template_versions (
    workspace_id, template_id, version, title, schema_version, document, created_by
  )
  select c.workspace_id, c.copy_id, 1, s.value ->> 'title', (s.value ->> 'schema_version')::integer, s.value -> 'document', actor
  from pg_catalog.jsonb_each(source_rows) s
  join pg_catalog.jsonb_to_recordset(copy_rows) c(workspace_id uuid, global_template_id uuid, copy_id uuid) on c.global_template_id = s.key::uuid;

  insert into public.workout_template_assignment_items (run_id, workspace_id, outcome, created_copy_ids)
  select run_id, (entry.value->>'workspace_id')::uuid, entry.value->>'outcome',
    array(select value::uuid from pg_catalog.jsonb_array_elements_text(entry.value->'created_copy_ids'))
  from pg_catalog.jsonb_array_elements(item_rows) entry(value);

  insert into public.workout_template_assignment_copies (
    run_id, workspace_id, global_template_id, global_template_version,
    workspace_template_id, workspace_template_version
  )
  select run_id, (entry.value->>'workspace_id')::uuid, (entry.value->>'global_template_id')::uuid,
    (source_rows -> (entry.value->>'global_template_id') ->> 'version')::integer, (entry.value->>'copy_id')::uuid, 1
  from pg_catalog.jsonb_array_elements(copy_rows) entry(value);

  insert into public.workout_template_distribution_state (
    workspace_id, ever_received_global_assignment, first_assigned_at,
    first_assignment_id, last_assignment_id
  )
  select c.workspace_id, true, pg_catalog.clock_timestamp(), run_id, run_id
  from (select distinct x.workspace_id from pg_catalog.jsonb_to_recordset(copy_rows) x(workspace_id uuid)) c order by c.workspace_id
  on conflict (workspace_id) do update set
    ever_received_global_assignment = true,
    first_assigned_at = coalesce(public.workout_template_distribution_state.first_assigned_at, excluded.first_assigned_at),
    first_assignment_id = coalesce(public.workout_template_distribution_state.first_assignment_id, excluded.first_assignment_id),
    last_assignment_id = excluded.last_assignment_id,
    updated_at = pg_catalog.clock_timestamp();

  perform app_private.f17_workout_template_write_audit(
    actor, 'template.workout_templates_assigned', 'workout_template_assignment_runs', run_id, null, copy_count
  );
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.promote_workout_workspace_template(p_workspace_id uuid, p_template_id uuid, p_expected_version integer, p_operation_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  source_root public.workout_workspace_templates%rowtype;
  source_version public.workout_workspace_template_versions%rowtype;
  promoted_id uuid;
  request_hash text;
  result jsonb;
  replay jsonb;
  people text[];
  trouble jsonb;
begin
  if actor is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_template_id is null or p_expected_version is null
    or p_expected_version < 1 or p_operation_key is null then
    raise exception 'invalid_workout_template' using errcode = '22023';
  end if;

  request_hash := 'sha256:' || encode(extensions.digest(convert_to(jsonb_build_object(
    'operation','promote_workspace_template','workspace_id',p_workspace_id,
    'template_id',p_template_id,'expected_version',p_expected_version
  )::text,'UTF8'),'sha256'),'hex');
  replay := app_private.f17_workout_template_start_operation(
    actor,'template.workout_global_promote',p_operation_key,request_hash
  );
  if replay is not null then
    if not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
    return replay;
  end if;

  select * into source_root
  from public.workout_workspace_templates
  where workspace_id = p_workspace_id and id = p_template_id
  for share;
  if not found or source_root.lifecycle_state <> 'active' then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if source_root.current_version <> p_expected_version then
    raise exception 'stale_version' using errcode = '40001';
  end if;
  select * into source_version
  from public.workout_workspace_template_versions
  where workspace_id = p_workspace_id and template_id = p_template_id and version = p_expected_version;
  if not found or source_version.schema_version <> 1
    or not app_private.f17_workout_document_valid(source_version.document) then
    raise exception 'invalid_workout_template' using errcode = '22023';
  end if;

  -- What leaves a workspace is the training and nothing that was written in it (owner's decision, 2026-12-27).
  trouble := nullif(app_private.workout_template_trouble(source_version.document, p_workspace_id) - 'stop', '{}'::jsonb);
  if trouble is not null then
    raise exception 'unsafe_workout_template' using errcode = '22023', detail = trouble::text;
  end if;
  people := app_private.workspace_people_words(p_workspace_id);
  if not app_private.workout_title_is_training(source_version.title, people) then
    raise exception 'unsafe_workout_template_title' using errcode = '22023';
  end if;
  source_version.document := app_private.f17_remap_workout_template_ids(app_private.workout_template_to_share(source_version.document, people));

  set constraints all deferred;
  insert into public.workout_global_templates(
    created_by,current_version,origin_workspace_id,origin_workspace_template_id,origin_workspace_template_version
  ) values (
    actor,1,p_workspace_id,p_template_id,p_expected_version
  ) returning id into promoted_id;
  insert into public.workout_global_template_versions(
    template_id,version,title,schema_version,document,created_by
  ) values (
    promoted_id,1,source_version.title,1,source_version.document,actor
  );

  result := jsonb_build_object(
    'template_id',promoted_id,
    'version',1,
    'unresolved_references',app_private.f17_workout_template_unresolved_refs(source_version.document,p_workspace_id)
  );
  perform app_private.f17_workout_template_finish_operation(actor,p_operation_key,result);
  perform app_private.f17_workout_template_write_audit(
    actor,'template.workout_global_promoted','workout_global_templates',promoted_id,p_workspace_id,1
  );
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.copy_plan_to_draft(p_workspace_id uuid, p_target_client_id uuid, p_create_mode text, p_source_id uuid, p_operation_key uuid, p_template_version integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  fingerprint bytea;
  prior app_private.plan_operation_keys%rowtype;
  v_plan_kind text;
  v_source_content jsonb;
  v_copied_content jsonb;
  v_new_plan_id uuid;
  v_tpl_current_ver integer;
  v_target_version integer;
  v_doc jsonb;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  if p_target_client_id is null
    or p_source_id is null
    or p_operation_key is null
    or p_create_mode is null
    or p_create_mode not in ('template', 'existing_plan')
    or (p_create_mode = 'existing_plan' and p_template_version is not null)
    or (p_template_version is not null and p_template_version < 1) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  perform 1 from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_target_client_id
    for key share;
  if not found then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  fingerprint := extensions.digest(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_object(
        'operation', 'copy_plan',
        'workspace_id', p_workspace_id,
        'target_client_id', p_target_client_id,
        'create_mode', p_create_mode,
        'source_id', p_source_id,
        'template_version', p_template_version
      )::text,
      'UTF8'
    ),
    'sha256'
  );

  insert into app_private.plan_operation_keys (
    workspace_id, actor_user_id, operation_key, operation_type, request_fingerprint
  ) values (
    p_workspace_id, actor, p_operation_key, 'create_plan', fingerprint
  )
  on conflict (workspace_id, actor_user_id, operation_key) do nothing;

  if not found then
    select * into prior
    from app_private.plan_operation_keys k
    where k.workspace_id = p_workspace_id
      and k.actor_user_id = actor
      and k.operation_key = p_operation_key
    for update;

    if prior.operation_type <> 'create_plan'
      or prior.request_fingerprint <> fingerprint then
      raise exception 'key_conflict' using errcode = '23505';
    end if;
    if prior.plan_id is null then
      raise exception 'unavailable' using errcode = '55000';
    end if;
    return prior.plan_id;
  end if;

  if p_create_mode = 'existing_plan' then
    perform 1 from public.plan_roots r
      where r.workspace_id = p_workspace_id and r.id = p_source_id
      for key share;
    if not found then
      raise exception 'not_permitted' using errcode = '42501';
    end if;

    select rev.plan_kind, rev.content
    into v_plan_kind, v_source_content
    from public.plan_revisions rev
    where rev.workspace_id = p_workspace_id
      and rev.plan_id = p_source_id
    order by rev.revision_number desc
    limit 1;

    if not found then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
  else
    select t.current_version
    into v_tpl_current_ver
    from public.workout_workspace_templates t
    where t.workspace_id = p_workspace_id
      and t.id = p_source_id
      and t.lifecycle_state = 'active'
    for key share;

    if found then
      v_target_version := coalesce(p_template_version, v_tpl_current_ver);
      select v.document
      into v_doc
      from public.workout_workspace_template_versions v
      where v.workspace_id = p_workspace_id
        and v.template_id = p_source_id
        and v.version = v_target_version;

      if not found then
        raise exception 'invalid_input' using errcode = '22023';
      end if;

      v_plan_kind := 'workout';
      v_source_content := v_doc;
    else
      select t.current_version
      into v_tpl_current_ver
      from public.nutrition_workspace_templates t
      where t.workspace_id = p_workspace_id
        and t.id = p_source_id
        and t.status = 'active'
      for key share;

      if found then
        v_target_version := coalesce(p_template_version, v_tpl_current_ver);
        select v.document
        into v_doc
        from public.nutrition_workspace_template_versions v
        where v.workspace_id = p_workspace_id
          and v.template_id = p_source_id
          and v.version = v_target_version;

        if not found then
          raise exception 'invalid_input' using errcode = '22023';
        end if;

        v_plan_kind := 'nutrition';
        v_source_content := app_private.nutrition_template_remap_ids(
          v_doc,
          app_private.nutrition_template_collect_ids(v_doc)
        );
      elsif app_private.is_platform_owner() then
        select t.current_version
        into v_tpl_current_ver
        from public.workout_global_templates t
        where t.id = p_source_id
          and t.lifecycle_state = 'active'
        for key share;

        if found then
          v_target_version := coalesce(p_template_version, v_tpl_current_ver);
          select v.document
          into v_doc
          from public.workout_global_template_versions v
          where v.template_id = p_source_id
            and v.version = v_target_version;

          if not found then
            raise exception 'invalid_input' using errcode = '22023';
          end if;

          v_plan_kind := 'workout';
          v_source_content := app_private.workout_template_to_share(v_doc,
            app_private.workspace_people_words((select g.origin_workspace_id from public.workout_global_templates g where g.id = p_source_id)));
        else
          select t.current_version
          into v_tpl_current_ver
          from public.nutrition_global_templates t
          where t.id = p_source_id
            and t.status = 'active'
          for key share;

          if not found then
            raise exception 'not_permitted' using errcode = '42501';
          end if;

          v_target_version := coalesce(p_template_version, v_tpl_current_ver);
          select v.document
          into v_doc
          from public.nutrition_global_template_versions v
          where v.template_id = p_source_id
            and v.version = v_target_version;

          if not found then
            raise exception 'invalid_input' using errcode = '22023';
          end if;

          v_plan_kind := 'nutrition';
          v_source_content := app_private.nutrition_template_remap_ids(
            v_doc,
            app_private.nutrition_template_collect_ids(v_doc)
          );
        end if;
      else
        raise exception 'not_permitted' using errcode = '42501';
      end if;
    end if;
  end if;

  v_copied_content := app_private.f19_sanitize_copied_content(v_source_content);

  if p_create_mode = 'template' and v_plan_kind = 'nutrition' then
    v_copied_content := app_private.nutrition_named_after_template(v_copied_content, p_workspace_id, p_source_id);
  end if;

  if p_create_mode = 'template' and v_plan_kind = 'nutrition' then
    v_copied_content := app_private.nutrition_without_targets(v_copied_content);
  end if;

  if p_create_mode = 'existing_plan' and v_plan_kind = 'nutrition' then
    v_copied_content := coalesce((
      select app_private.nutrition_for_other_client(
        app_private.nutrition_template_remap_ids(v_copied_content, app_private.nutrition_template_collect_ids(v_copied_content)),
        array(select word from pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(c.name), '[^[:alnum:]]+') as word
          where pg_catalog.length(word) >= 3))
      from public.plan_roots r join public.clients c on c.workspace_id = r.workspace_id and c.id = r.client_id
      where r.workspace_id = p_workspace_id and r.id = p_source_id and r.client_id <> p_target_client_id), v_copied_content);
  end if;

  if p_create_mode = 'existing_plan' and v_plan_kind = 'workout' then
    v_copied_content := coalesce((
      select app_private.workout_for_other_client(v_copied_content, app_private.workout_person(p_workspace_id, r.client_id), p_workspace_id)
      from public.plan_roots r where r.workspace_id = p_workspace_id and r.id = p_source_id and r.client_id <> p_target_client_id), v_copied_content);
  end if;

  insert into public.plan_roots (
    workspace_id, client_id, plan_kind, created_by
  ) values (
    p_workspace_id, p_target_client_id, v_plan_kind, actor
  )
  returning id into v_new_plan_id;

  insert into public.plan_drafts (
    workspace_id, plan_id, content, created_by, updated_by
  ) values (
    p_workspace_id, v_new_plan_id, v_copied_content, actor, actor
  );

  update app_private.plan_operation_keys k
  set plan_id = v_new_plan_id
  where k.workspace_id = p_workspace_id
    and k.actor_user_id = actor
    and k.operation_key = p_operation_key;

  return v_new_plan_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.load_workout_template_version(p_plan_id uuid, p_template_kind text, p_template_id uuid, p_version integer, p_operation_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  root public.plan_roots%rowtype;
  draft public.plan_drafts%rowtype;
  source_status text;
  source_workspace uuid;
  source_document jsonb;
  source_schema_version integer;
  copied_document jsonb;
  unresolved jsonb;
  request_hash text;
  result jsonb;
  replay jsonb;
begin
  if actor is null or p_plan_id is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into root from public.plan_roots where id = p_plan_id;
  if not found or root.plan_kind <> 'workout'
    or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_template_kind is null or p_template_kind not in ('global', 'workspace') or p_template_id is null
    or p_version is null or p_version < 1 or p_operation_key is null then
    raise exception 'invalid_workout_template_load' using errcode = '22023';
  end if;
  if p_template_kind = 'global' and not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  request_hash := 'sha256:' || encode(extensions.digest(convert_to(jsonb_build_object(
    'operation', 'load_workout_template_version', 'plan_id', p_plan_id,
    'template_kind', p_template_kind, 'template_id', p_template_id, 'version', p_version
  )::text, 'UTF8'), 'sha256'), 'hex');
  replay := app_private.f17_workout_template_start_operation(
    actor, 'plan.workout_template_load', p_operation_key, request_hash
  );
  if replay is not null then
    select * into root from public.plan_roots where id = p_plan_id;
    if not found or root.plan_kind <> 'workout'
      or not app_private.has_workspace_access(root.workspace_id, 'coaching_work')
      or (p_template_kind = 'global' and not app_private.is_platform_owner()) then
      raise exception 'not_permitted' using errcode = '42501';
    end if;
    return replay;
  end if;

  select * into root from public.plan_roots where id = p_plan_id for update;
  if not found or root.plan_kind <> 'workout'
    or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into draft from public.plan_drafts
    where workspace_id = root.workspace_id and plan_id = root.id for update;
  if not found or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if draft.content <> jsonb_build_object('schema_version', 1, 'days', '[]'::jsonb) then
    raise exception 'workout_draft_not_empty' using errcode = '22023';
  end if;

  if p_template_kind = 'workspace' then
    select t.lifecycle_state, t.workspace_id, v.document, v.schema_version
    into source_status, source_workspace, source_document, source_schema_version
    from public.workout_workspace_templates t
    join public.workout_workspace_template_versions v
      on v.workspace_id = t.workspace_id and v.template_id = t.id
    where t.workspace_id = root.workspace_id and t.id = p_template_id and v.version = p_version
    for key share of t;
  else
    select t.lifecycle_state, t.origin_workspace_id, v.document, v.schema_version
    into source_status, source_workspace, source_document, source_schema_version
    from public.workout_global_templates t
    join public.workout_global_template_versions v on v.template_id = t.id
    where t.id = p_template_id and v.version = p_version
    for key share of t;
  end if;
  if not found or source_status <> 'active' then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_template_kind = 'global' and not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  unresolved := app_private.f17_workout_template_unresolved_refs(source_document, source_workspace);
  if jsonb_array_length(unresolved) > 0 then
    raise exception 'unresolved_workout_template_references' using errcode = '22023', detail = unresolved::text;
  end if;
  if p_template_kind = 'global' then
    source_document := app_private.workout_template_to_share(source_document, app_private.workspace_people_words(source_workspace));
  end if;
  copied_document := app_private.f17_remap_workout_template_ids(source_document);
  update public.plan_drafts
  set draft_version = draft.draft_version + 1,
      content = copied_document,
      updated_by = actor,
      updated_at = greatest(pg_catalog.clock_timestamp(), draft.updated_at + interval '1 microsecond')
  where workspace_id = root.workspace_id and plan_id = root.id;
  result := jsonb_build_object(
    'loaded', true, 'draft_version', draft.draft_version + 1,
    'template_kind', p_template_kind, 'template_id', p_template_id, 'version', p_version
  );
  perform app_private.f17_workout_template_finish_operation(actor, p_operation_key, result);
  perform app_private.f17_workout_template_write_audit(
    actor, 'plan.workout_template_loaded', 'plan_drafts', p_plan_id, root.workspace_id, p_version
  );
  return result;
end
$function$;

do $$ declare f text; begin
  foreach f in array array['app_private.workspace_people_words(uuid)', 'app_private.workout_template_to_share(jsonb, text[])', 'app_private.workout_template_trouble(jsonb, uuid)',
      'app_private.workout_title_may_travel(text, uuid)', 'app_private.workout_template_left_out(jsonb, jsonb)', 'app_private.workout_template_places(uuid, uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['public.po_workout_sharing(uuid, uuid)', 'public.po_shared_workout_templates()', 'public.po_share_workout_template(uuid, uuid, integer, text, boolean, uuid[], uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
