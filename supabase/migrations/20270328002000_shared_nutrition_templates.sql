-- The platform owner sends a nutrition template to other workspaces (owner's decision, 2026-12-27).
--
-- The original stays where it was written, and is changed there with the editor everybody knows. What is sent is a copy of its own:
-- the workspace that gets it changes it as it likes, and neither its changes nor a later change of the original reach anybody else.
-- The master between them was already in the database (nutrition_global_templates), as were the functions that make it and hand it out;
-- nothing called them. New is where a master came from, one answer about who can get it, and one press that does all of it or nothing.

create table app_private.nutrition_template_masters (
  workspace_id uuid not null,
  template_id uuid not null,
  global_template_id uuid not null unique references public.nutrition_global_templates(id) on delete restrict,
  -- What the master was last made from, so the same food is never sent as a new version.
  source_version integer not null check (source_version > 0),
  source_name text not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, template_id),
  foreign key (workspace_id, template_id) references public.nutrition_workspace_templates(workspace_id, id) on delete restrict
);
comment on table app_private.nutrition_template_masters is 'Which workspace template a shared master is made from. Only the platform owner shares.';
alter table app_private.nutrition_template_masters owner to postgres;
revoke all on app_private.nutrition_template_masters from public, anon, authenticated, service_role;
alter table app_private.nutrition_template_masters enable row level security;
alter table app_private.nutrition_template_masters force row level security;

-- The workspaces, and what each can do with this template: it is from here, has a copy, is closed, misses a food, or can get it.
create function app_private.nutrition_template_places(p_workspace_id uuid, p_template_id uuid, p_document jsonb)
returns table (workspace_id uuid, name text, state text, copy_id uuid, copy_name text, changed boolean, archived boolean, sent_at timestamptz, foods integer)
language sql stable security definer set search_path = '' as $$
  with used as materialized (
    -- Read once, not for every workspace. Hidden or gone: nobody can use it. Written by one workspace for itself: only that one can.
    select f.id is null or coalesce(d.trust = 'hidden', false) as lost, case when d.food_id is null then f.origin_workspace_id end as own
    from pg_catalog.jsonb_array_elements((select x.foods from app_private.nutrition_document_facts(p_document) x)) u
    left join public.foods f on f.id = (u.value ->> 0)::uuid
    left join public.food_catalogue_details d on d.food_id = f.id
  )
  select w.id, w.name,
    case when w.id = p_workspace_id then 'source' when c.id is not null then 'has' when w.archived_at is not null or w.suspended_at is not null then 'closed'
      when m.foods > 0 then 'foods' else 'open' end,
    c.id, c.display_name, c.current_version > 1, c.status = 'retired', c.created_at, m.foods
  from public.workspaces w
  left join app_private.nutrition_template_masters g on g.workspace_id = p_workspace_id and g.template_id = p_template_id
  left join public.nutrition_workspace_templates c on c.workspace_id = w.id and c.origin_global_template_id = g.global_template_id
  cross join lateral (select count(*)::integer as foods from used where used.lost or used.own <> w.id) m
$$;

create function public.po_template_sharing(p_workspace_id uuid, p_template_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; places jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select x.display_name, x.current_version, x.status, v.document, g.source_version into t
    from public.nutrition_workspace_templates x
    join public.nutrition_workspace_template_versions v on v.workspace_id = x.workspace_id and v.template_id = x.id and v.version = x.current_version
    left join app_private.nutrition_template_masters g on g.workspace_id = x.workspace_id and g.template_id = x.id
    where x.workspace_id = p_workspace_id and x.id = p_template_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.workspace_id, 'name', p.name, 'state', p.state, 'copy', p.copy_id, 'called', p.copy_name,
      'changed', case when p.copy_id is not null then p.changed end, 'archived', case when p.archived then true end, 'at', p.sent_at,
      'foods', case when p.state = 'foods' then p.foods end)) order by p.name, p.workspace_id), '[]'::jsonb)
    into places from app_private.nutrition_template_places(p_workspace_id, p_template_id, t.document) p;
  return jsonb_build_object('status', 'ok', 'name', t.display_name, 'version', t.current_version, 'archived', t.status <> 'active', 'sent_version', t.source_version, 'places', places);
end $$;

-- Everything that was sent, newest first.
create function public.po_shared_templates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'templates', coalesce((
    select jsonb_agg(jsonb_build_object('ws', g.workspace_id, 'ws_name', w.name, 'id', g.template_id, 'name', t.display_name, 'archived', t.status <> 'active',
        'version', t.current_version, 'sent_version', g.source_version, 'at', g.updated_at, 'goal', d.goal,
        'kcal', (select round((x.value #>> '{a,0}')::numeric) from pg_catalog.jsonb_array_elements(f.days) with ordinality x(value, n) order by x.n limit 1),
        'days', pg_catalog.jsonb_array_length(f.days),
        'copies', coalesce((select jsonb_agg(jsonb_build_object('ws', c.workspace_id, 'ws_name', cw.name, 'id', c.id, 'called', c.display_name, 'changed', c.current_version > 1,
              'archived', c.status = 'retired', 'at', c.created_at) order by c.created_at desc, c.workspace_id)
            from public.nutrition_workspace_templates c join public.workspaces cw on cw.id = c.workspace_id where c.origin_global_template_id = g.global_template_id), '[]'::jsonb))
      order by g.updated_at desc, g.global_template_id)
    from app_private.nutrition_template_masters g
    join public.workspaces w on w.id = g.workspace_id
    join public.nutrition_workspace_templates t on t.workspace_id = g.workspace_id and t.id = g.template_id
    left join public.nutrition_template_details d on d.workspace_id = g.workspace_id and d.template_id = g.template_id
    left join public.nutrition_plan_facts f on f.workspace_id = g.workspace_id and f.source = 'template' and f.plan_id = g.template_id and f.version = t.current_version), '[]'::jsonb));
end $$;

-- One press: the master is made or brought up to date, and each chosen workspace gets its own copy. All of it or nothing. A workspace that
-- got one meanwhile is left as it is and said so. The same press sent again gives the same answer.
create function public.po_share_template(p_workspace_id uuid, p_template_id uuid, p_expected_version integer, p_workspaces uuid[], p_operation_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.nutrition_workspace_templates%rowtype; v public.nutrition_workspace_template_versions%rowtype;
  g app_private.nutrition_template_masters%rowtype; ids uuid[]; hash text; replay jsonb; result jsonb; doc jsonb; made jsonb; given jsonb; fields text[];
  open_ids uuid[]; outcome jsonb; goal text;
begin
  if actor is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_workspace_id is null or p_template_id is null or coalesce(p_expected_version, 0) < 1 or p_operation_key is null
    or coalesce(cardinality(p_workspaces), 0) not between 1 and 500 or pg_catalog.array_position(p_workspaces, null) is not null then
    raise exception 'invalid_selection' using errcode = '22023';
  end if;
  select array_agg(distinct x order by x) into ids from unnest(p_workspaces) x;
  if exists (select 1 from unnest(ids) x left join public.workspaces w on w.id = x where w.id is null) then raise exception 'invalid_selection' using errcode = '22023'; end if;
  hash := 'sha256:' || encode(extensions.digest(convert_to(jsonb_build_object('operation', 'share', 'workspace', p_workspace_id, 'template', p_template_id,
    'version', p_expected_version, 'to', to_jsonb(ids))::text, 'UTF8'), 'sha256'), 'hex');
  replay := app_private.nutrition_template_start_operation(actor, 'template.nutrition_share', p_operation_key, hash);
  if replay is not null then return replay; end if;

  -- Two owners sending the same template wait for each other here.
  select * into t from public.nutrition_workspace_templates x where x.workspace_id = p_workspace_id and x.id = p_template_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if t.status <> 'active' then raise exception 'template_archived' using errcode = '55000'; end if;
  if t.current_version <> p_expected_version then raise exception 'stale_version' using errcode = '40001'; end if;
  select * into strict v from public.nutrition_workspace_template_versions x where x.workspace_id = p_workspace_id and x.template_id = p_template_id and x.version = t.current_version;
  -- Under the name people see, which may be newer than the one inside the food.
  doc := app_private.nutrition_named_after_template(v.document, p_workspace_id, p_template_id);
  -- Only what somebody wrote. The ids of meals and foods are left out: their digits look like a telephone number often enough to refuse a good plan.
  fields := app_private.nutrition_template_private_fields(
    pg_catalog.regexp_replace(doc::text, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'id', 'gi')::jsonb,
    '$', p_workspace_id, (select w.name from public.workspaces w where w.id = p_workspace_id));
  if cardinality(fields) > 0 or pg_catalog.strpos(doc::text, p_workspace_id::text) > 0 then raise exception 'private_nutrition_template_fields' using errcode = '22023', detail = array_to_string(fields, ','); end if;

  select array_agg(p.workspace_id) filter (where p.state = 'open'), jsonb_agg(jsonb_build_object('id', p.workspace_id, 'state', p.state) order by p.workspace_id)
    into open_ids, outcome from app_private.nutrition_template_places(p_workspace_id, p_template_id, doc) p where p.workspace_id = any(ids);
  if open_ids is null then
    result := jsonb_build_object('status', 'nothing', 'sent', 0, 'places', outcome);
    perform app_private.nutrition_template_finish_operation(actor, p_operation_key, result);
    return result;
  end if;

  select * into g from app_private.nutrition_template_masters x where x.workspace_id = p_workspace_id and x.template_id = p_template_id for update;
  if g.global_template_id is null then
    doc := app_private.nutrition_template_remap_ids(doc, app_private.nutrition_template_collect_ids(doc));
    made := public.create_nutrition_global_template(doc, v.schema_version, gen_random_uuid());
    insert into app_private.nutrition_template_masters(workspace_id, template_id, global_template_id, source_version, source_name)
      values (p_workspace_id, p_template_id, (made ->> 'template_id')::uuid, t.current_version, t.display_name) returning * into g;
  elsif g.source_version <> t.current_version or g.source_name <> t.display_name then
    doc := app_private.nutrition_template_remap_ids(doc, app_private.nutrition_template_collect_ids(doc));
    made := public.version_nutrition_global_template(g.global_template_id,
      (select x.current_version from public.nutrition_global_templates x where x.id = g.global_template_id), doc, v.schema_version, gen_random_uuid());
    update app_private.nutrition_template_masters x set source_version = t.current_version, source_name = t.display_name, updated_at = clock_timestamp()
      where x.global_template_id = g.global_template_id;
  end if;

  given := public.assign_nutrition_templates('specific', array[g.global_template_id], null, 'specific', open_ids, gen_random_uuid());
  -- What it is for goes along. Tags do not: they are one workspace's own words.
  select d.goal into goal from public.nutrition_template_details d where d.workspace_id = p_workspace_id and d.template_id = p_template_id;
  if goal is not null then
    insert into public.nutrition_template_details(workspace_id, template_id, goal, updated_by)
      select (i.value ->> 'workspace_id')::uuid, (i.value ->> 'created_workspace_template_id')::uuid, goal, actor
      from jsonb_array_elements(given -> 'items') i where i.value ->> 'outcome' = 'assigned';
  end if;
  result := jsonb_build_object('status', 'ok', 'sent', (given ->> 'assigned_count')::integer, 'places', (
    select jsonb_agg(case when i.value ->> 'outcome' = 'assigned' then jsonb_build_object('id', o.value -> 'id', 'state', 'sent')
      when i.value ->> 'outcome' = 'skipped_existing' then jsonb_build_object('id', o.value -> 'id', 'state', 'has') else o.value end order by o.value ->> 'id')
    from jsonb_array_elements(outcome) o left join jsonb_array_elements(given -> 'items') i on i.value ->> 'workspace_id' = o.value ->> 'id'));
  perform app_private.nutrition_template_finish_operation(actor, p_operation_key, result);
  return result;
end $$;

do $$ declare f text; begin
  foreach f in array array['app_private.nutrition_template_places(uuid, uuid, jsonb)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['public.po_template_sharing(uuid, uuid)', 'public.po_shared_templates()', 'public.po_share_template(uuid, uuid, integer, uuid[], uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
