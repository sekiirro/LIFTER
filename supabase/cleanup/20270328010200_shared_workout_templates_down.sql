-- Takes 20270328010200 out. Copies that were sent stay with their workspaces, and the global templates they came from stay too. Which original they
-- were made from would be lost, so this refuses once something was sent.
do $$ begin
  if exists (select 1 from app_private.workout_template_masters) then raise exception 'workout_templates_were_sent' using errcode = '55000'; end if;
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
  v_workspace_id uuid;
  template_row record;
  workspace_assigned boolean;
  copy_id uuid;
  copy_ids uuid[];
  held_template_ids uuid[];
  skipped_count integer := 0;
  no_copies_count integer := 0;
  assigned_count integer := 0;
  copy_count integer := 0;
  item_rows jsonb := '[]'::jsonb;
  copy_rows jsonb := '[]'::jsonb;
  source_rows jsonb := '[]'::jsonb;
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
    select pg_catalog.array_agg(w.id order by w.id) into workspace_ids from public.workspaces w;
  end if;
  if coalesce(pg_catalog.cardinality(workspace_ids), 0) = 0 then
    raise exception 'zero_copies' using errcode = '22023';
  end if;

  -- Snapshot each selected current immutable version before waiting on locks. A version
  -- committed concurrently after this read cannot join this run.
  for v_template_id in select unnest(template_ids) order by 1 loop
    select t.current_version, t.lifecycle_state, v.title, v.schema_version, v.document
    into template_row
    from public.workout_global_templates t
    join public.workout_global_template_versions v on v.template_id = t.id and v.version = t.current_version
    where t.id = v_template_id for key share of t;
    if not found or template_row.lifecycle_state <> 'active' then
      raise exception 'invalid_selection' using errcode = '22023';
    end if;
    source_rows := source_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'template_id', v_template_id, 'version', template_row.current_version,
      'title', template_row.title, 'schema_version', template_row.schema_version,
      'document', template_row.document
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

  -- Build the full receipt/copy plan without writes so a total zero-copy request is rejected cleanly.
  for v_workspace_id in select unnest(workspace_ids) order by 1 loop
    select coalesce(s.ever_received_global_assignment, false) into workspace_assigned
    from public.workspaces w
    left join public.workout_template_distribution_state s on s.workspace_id = w.id
    where w.id = v_workspace_id;
    copy_ids := '{}';
    held_template_ids := '{}';
    if p_workspace_mode = 'all_workspaces' and workspace_assigned then
      select coalesce(pg_catalog.array_agg(c.origin_global_template_id order by c.origin_global_template_id), '{}')
      into held_template_ids
      from public.workout_workspace_templates c
      where c.workspace_id = v_workspace_id
        and c.origin_global_template_id = any(template_ids);
      skipped_count := skipped_count + 1;
      item_rows := item_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'workspace_id', v_workspace_id, 'outcome', 'skipped_already_assigned',
        'created_copy_ids', '[]'::jsonb, 'skipped_template_ids', pg_catalog.to_jsonb(held_template_ids)
      ));
    else
      for v_template_id in select unnest(template_ids) order by 1 loop
        select (entry.value->>'version')::integer as current_version,
          entry.value->>'title' as title, (entry.value->>'schema_version')::integer as schema_version,
          entry.value->'document' as document
        into template_row
        from pg_catalog.jsonb_array_elements(source_rows) entry(value)
        where entry.value->>'template_id' = v_template_id::text;
        if exists (
          select 1 from public.workout_workspace_templates c
          where c.workspace_id = v_workspace_id and c.origin_global_template_id = v_template_id
        ) then
          held_template_ids := pg_catalog.array_append(held_template_ids, v_template_id);
        else
          copy_id := pg_catalog.gen_random_uuid();
          copy_ids := pg_catalog.array_append(copy_ids, copy_id);
          copy_count := copy_count + 1;
          copy_rows := copy_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
            'workspace_id', v_workspace_id, 'copy_id', copy_id, 'global_template_id', v_template_id,
            'global_template_version', template_row.current_version, 'title', template_row.title,
            'schema_version', template_row.schema_version, 'document', template_row.document
          ));
        end if;
      end loop;
      if pg_catalog.cardinality(copy_ids) > 0 then
        assigned_count := assigned_count + 1;
        item_rows := item_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'workspace_id', v_workspace_id, 'outcome', 'assigned', 'created_copy_ids', pg_catalog.to_jsonb(copy_ids),
          'skipped_template_ids', pg_catalog.to_jsonb(held_template_ids)
        ));
      else
        no_copies_count := no_copies_count + 1;
        item_rows := item_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'workspace_id', v_workspace_id, 'outcome', 'no_copies', 'created_copy_ids', '[]'::jsonb,
          'skipped_template_ids', pg_catalog.to_jsonb(held_template_ids)
        ));
      end if;
    end if;
  end loop;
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

  for template_row in select value from pg_catalog.jsonb_array_elements(copy_rows) loop
    insert into public.workout_workspace_templates (
      workspace_id, id, current_version, origin_global_template_id,
      origin_global_template_version, origin_assignment_id, created_by
    ) values (
      (template_row.value->>'workspace_id')::uuid, (template_row.value->>'copy_id')::uuid, 1,
      (template_row.value->>'global_template_id')::uuid, (template_row.value->>'global_template_version')::integer,
      run_id, actor
    );
    insert into public.workout_workspace_template_versions (
      workspace_id, template_id, version, title, schema_version, document, created_by
    ) values (
      (template_row.value->>'workspace_id')::uuid, (template_row.value->>'copy_id')::uuid, 1,
      template_row.value->>'title', (template_row.value->>'schema_version')::integer,
      template_row.value->'document', actor
    );
  end loop;

  insert into public.workout_template_assignment_items (run_id, workspace_id, outcome, created_copy_ids)
  select run_id, (entry.value->>'workspace_id')::uuid, entry.value->>'outcome',
    array(select value::uuid from pg_catalog.jsonb_array_elements_text(entry.value->'created_copy_ids'))
  from pg_catalog.jsonb_array_elements(item_rows) entry(value);

  insert into public.workout_template_assignment_copies (
    run_id, workspace_id, global_template_id, global_template_version,
    workspace_template_id, workspace_template_version
  )
  select run_id, (entry.value->>'workspace_id')::uuid, (entry.value->>'global_template_id')::uuid,
    (entry.value->>'global_template_version')::integer, (entry.value->>'copy_id')::uuid, 1
  from pg_catalog.jsonb_array_elements(copy_rows) entry(value);

  for v_workspace_id in
    select distinct (entry.value->>'workspace_id')::uuid
    from pg_catalog.jsonb_array_elements(copy_rows) entry(value)
    order by 1
  loop
    insert into public.workout_template_distribution_state (
      workspace_id, ever_received_global_assignment, first_assigned_at,
      first_assignment_id, last_assignment_id
    ) values (v_workspace_id, true, pg_catalog.clock_timestamp(), run_id, run_id)
    on conflict (workspace_id) do update set
      ever_received_global_assignment = true,
      first_assigned_at = coalesce(public.workout_template_distribution_state.first_assigned_at, excluded.first_assigned_at),
      first_assignment_id = coalesce(public.workout_template_distribution_state.first_assignment_id, excluded.first_assignment_id),
      last_assignment_id = excluded.last_assignment_id,
      updated_at = pg_catalog.clock_timestamp();
  end loop;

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
          v_source_content := v_doc;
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

drop function public.po_share_workout_template(uuid, uuid, integer, text, boolean, uuid[], uuid);
drop function public.po_shared_workout_templates();
drop function public.po_workout_sharing(uuid, uuid);
drop function app_private.workout_template_places(uuid, uuid);
drop table app_private.workout_template_masters;
drop function app_private.workout_template_left_out(jsonb, jsonb);
drop function app_private.workout_title_may_travel(text, uuid);
drop function app_private.workout_template_trouble(jsonb, uuid);
drop function app_private.workout_template_to_share(jsonb, text[]);
drop function app_private.workspace_people_words(uuid);
notify pgrst, 'reload schema';
