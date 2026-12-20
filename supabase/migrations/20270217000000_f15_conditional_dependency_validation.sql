-- Enforce canonical form-order conditional & derived-option dependency validation
-- across all sections at save, publish, and builder validation boundaries without
-- mutating historical published form versions.

create or replace function app_private.f15_nested_condition_tree_valid(
  p_node jsonb, p_definition jsonb, p_depth integer default 0
) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  child jsonb;
  source jsonb;
  operator_name text;
begin
  if p_depth > 4000 or jsonb_typeof(p_node) is distinct from 'object' then return false; end if;
  if p_node ? 'conditions' then
    if exists(select 1 from jsonb_object_keys(p_node) k where k not in ('mode','conditions','groups'))
      or p_node->>'mode' not in ('all','any')
      or jsonb_typeof(p_node->'conditions') is distinct from 'array'
      or (p_node ? 'groups' and jsonb_typeof(p_node->'groups') is distinct from 'array')
      or (jsonb_array_length(p_node->'conditions')=0 and coalesce(jsonb_array_length(p_node->'groups'),0)=0) then return false; end if;
    for child in
      select value from jsonb_array_elements(p_node->'conditions')
      union all select value from jsonb_array_elements(coalesce(p_node->'groups','[]'::jsonb))
    loop
      if not app_private.f15_nested_condition_tree_valid(child,p_definition,p_depth+1) then return false; end if;
    end loop;
    return true;
  end if;
  if exists(select 1 from jsonb_object_keys(p_node) k where k not in ('questionId','operator','value'))
    or jsonb_typeof(p_node->'questionId') is distinct from 'string'
    or (p_node->>'questionId') !~ '^[A-Za-z0-9_.-]{1,64}$' then return false; end if;
  operator_name:=p_node->>'operator';
  if operator_name not in ('equals','notEquals','contains','isAnswered') then return false; end if;
  if operator_name='isAnswered' then
    if (select count(*) from jsonb_object_keys(p_node))<>2 then return false; end if;
  elsif (select count(*) from jsonb_object_keys(p_node))<>3 or not (p_node ? 'value') then return false;
  elsif jsonb_typeof(p_node->'value') not in ('string','number','boolean') then return false;
  elsif jsonb_typeof(p_node->'value')='string' and octet_length(p_node->>'value')>4096 then return false;
  end if;
  select value into source from jsonb_array_elements(p_definition->'questions') q
    where q.value->>'id'=p_node->>'questionId';
  if source is null then return false; end if;
  if source->>'type' in ('displayOnly','profileText','computedAge') then return false; end if;
  if operator_name='contains' then
    return jsonb_typeof(p_node->'value')='string'
      and source->>'type'='multiChoice' and source->'choices' @> jsonb_build_array(p_node->>'value');
  end if;
  if operator_name='isAnswered' then return true; end if;
  return (source->>'type' in ('shortText','longText','singleChoice','imageChoice','mealCount','derivedChoice','date') and jsonb_typeof(p_node->'value')='string')
    or (source->>'type' in ('number','slider') and jsonb_typeof(p_node->'value')='number')
    or (source->>'type'='boolean' and jsonb_typeof(p_node->'value')='boolean');
end
$$;
alter function app_private.f15_nested_condition_tree_valid(jsonb,jsonb,integer) owner to postgres;
revoke all on function app_private.f15_nested_condition_tree_valid(jsonb,jsonb,integer) from public,anon,authenticated,service_role;

create or replace function app_private.f15_builder_dependencies_valid(
  p_definition jsonb
) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_definition) is distinct from 'object'
    or jsonb_typeof(p_definition->'questions') is distinct from 'array'
    or (p_definition ? 'sections' and p_definition->'sections' is not null
        and jsonb_typeof(p_definition->'sections') is distinct from 'array') then
    return false;
  end if;
  if exists(
    with recursive ordered_questions as (
      select
        q.value->>'id' as id,
        q.value->>'type' as qtype,
        q.value as qjson,
        row_number() over (
          order by coalesce(s.ord, 2147483647), q.ord
        ) as pos
      from jsonb_array_elements(p_definition->'questions') with ordinality as q(value, ord)
      left join jsonb_array_elements(coalesce(p_definition->'sections', '[]'::jsonb)) with ordinality as s(value, ord)
        on s.value->>'id' = q.value->>'sectionId'
      where jsonb_typeof(q.value) = 'object'
    ),
    nodes(question_id, node) as (
      select qjson->>'id', qjson->'when'
      from ordered_questions
      where qjson ? 'when'
        and jsonb_typeof(qjson->'when') = 'object'
      union all
      select n.question_id, c.value
      from nodes n
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(n.node->'conditions') = 'array' then n.node->'conditions' else '[]'::jsonb end
        || case when jsonb_typeof(n.node->'groups') = 'array' then n.node->'groups' else '[]'::jsonb end
      ) c
      where jsonb_typeof(n.node) = 'object'
        and n.node ? 'conditions'
        and jsonb_typeof(c.value) = 'object'
    ),
    edges(child, parent, is_derived) as (
      select question_id, node->>'questionId', false
      from nodes
      where jsonb_typeof(node) = 'object'
        and not (node ? 'conditions')
      union all
      select qjson->>'id', qjson->'derivedOptions'->>'sourceQuestionId', true
      from ordered_questions
      where jsonb_typeof(qjson->'derivedOptions') = 'object'
        and jsonb_typeof(qjson->'derivedOptions'->'sourceQuestionId') = 'string'
    )
    select 1
    from edges e
    join ordered_questions child_q on child_q.id = e.child
    left join ordered_questions parent_q on parent_q.id = e.parent
    where parent_q.id is null
       or parent_q.id = child_q.id
       or parent_q.pos >= child_q.pos
       or (not e.is_derived and parent_q.qtype in ('displayOnly', 'profileText', 'computedAge'))
  ) then
    return false;
  end if;
  return true;
end
$$;
alter function app_private.f15_builder_dependencies_valid(jsonb) owner to postgres;
revoke all on function app_private.f15_builder_dependencies_valid(jsonb) from public,anon,authenticated,service_role;

create or replace function app_private.f15_valid_builder_definition(
  p_definition jsonb, p_publishing boolean default false
) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  question jsonb;
  derived jsonb;
  option_values jsonb;
  option_key text;
  projected jsonb;
  projected_questions jsonb;
  condition_count integer;
  evaluation_count integer;
begin
  if jsonb_typeof(p_definition) is distinct from 'object'
    or octet_length(p_definition::text)>131072
    or jsonb_typeof(p_definition->'questions') is distinct from 'array' then return false; end if;
  projected_questions := '[]'::jsonb;
  for question in select value from jsonb_array_elements(p_definition->'questions') loop
    if question ? 'when' and not app_private.f15_nested_condition_tree_valid(question->'when',p_definition) then return false; end if;
    derived:=question->'derivedOptions';
    if derived is not null and derived ? 'optionSets' then
      if jsonb_typeof(derived) is distinct from 'object'
        or exists(select 1 from jsonb_object_keys(derived) k where k not in ('sourceQuestionId','fixedChoices','optionSets'))
        or jsonb_typeof(derived->'sourceQuestionId') is distinct from 'string'
        or jsonb_typeof(derived->'optionSets') is distinct from 'object'
        or (select count(*) from jsonb_object_keys(derived->'optionSets')) not between 1 and 50
        or question->>'type'<>'multiChoice'
        or not exists(select 1 from jsonb_array_elements(p_definition->'questions') parent
          where parent.value->>'id'=derived->>'sourceQuestionId'
            and parent.value->>'type' in ('singleChoice','mealCount','derivedChoice')) then return false; end if;
      for option_key in select key from jsonb_each(derived->'optionSets') loop
        option_values:=derived->'optionSets'->option_key;
        if jsonb_typeof(option_values) is distinct from 'array'
          or jsonb_array_length(option_values)=0 or jsonb_array_length(option_values)>50
          or exists(select 1 from jsonb_array_elements(option_values) c
            where jsonb_typeof(c.value) is distinct from 'string' or c.value#>>'{}'='' or octet_length(c.value#>>'{}')>4096)
          or (select count(distinct c.value#>>'{}') from jsonb_array_elements(option_values) c)<>jsonb_array_length(option_values)
          or not exists(select 1 from jsonb_array_elements(p_definition->'questions') parent
            where parent.value->>'id'=derived->>'sourceQuestionId'
              and parent.value->'choices' @> jsonb_build_array(option_key)) then return false; end if;
      end loop;
      if derived ? 'fixedChoices' and (jsonb_typeof(derived->'fixedChoices') is distinct from 'array'
        or jsonb_array_length(derived->'fixedChoices')>50) then return false; end if;
      select coalesce(jsonb_agg(distinct choices.value), '[]'::jsonb) into option_values
      from jsonb_each(derived->'optionSets') sets
      cross join lateral jsonb_array_elements(sets.value) choices(value);
      if jsonb_array_length(option_values)>50
        or jsonb_typeof(question->'choices') is distinct from 'array'
        or jsonb_array_length(question->'choices')<>jsonb_array_length(option_values)
        or exists(select 1 from jsonb_array_elements(option_values) c where not (question->'choices' @> jsonb_build_array(c.value)))
        or exists(select 1 from jsonb_array_elements(question->'choices') c where not (option_values @> jsonb_build_array(c.value))) then return false; end if;
      question := (question - 'when') || jsonb_build_object(
        'choices',option_values,
        'derivedOptions',jsonb_build_object('sourceQuestionId',derived->>'sourceQuestionId','fixedChoices','[]'::jsonb));
    else
      question:=question-'when';
    end if;
    projected_questions:=projected_questions||jsonb_build_array(question);
  end loop;
  projected:=jsonb_set(p_definition,'{questions}',projected_questions,false);
  if not app_private.f15_valid_builder_definition_flat(projected,p_publishing) then return false; end if;
  with recursive nodes(question_id,node) as (
    select q.value->>'id',q.value->'when' from jsonb_array_elements(p_definition->'questions') q where q.value ? 'when'
    union all select n.question_id,c.value from nodes n
      cross join lateral jsonb_array_elements(coalesce(n.node->'conditions','[]'::jsonb)||coalesce(n.node->'groups','[]'::jsonb)) c
      where n.node ? 'conditions'
  ) select count(*) filter (where not (node ? 'conditions'))::integer,
           count(*)::integer into condition_count,evaluation_count from nodes;
  if coalesce(condition_count,0)>400 or coalesce(evaluation_count,0)+jsonb_array_length(p_definition->'questions')>4000 then return false; end if;
  if exists(
    with recursive nodes(question_id,node) as (
      select q.value->>'id',q.value->'when' from jsonb_array_elements(p_definition->'questions') q where q.value ? 'when'
      union all select n.question_id,c.value from nodes n
        cross join lateral jsonb_array_elements(coalesce(n.node->'conditions','[]'::jsonb)||coalesce(n.node->'groups','[]'::jsonb)) c where n.node ? 'conditions'
    ) select question_id from nodes where not (node ? 'conditions') group by question_id having count(*)>16
  ) then return false; end if;
  if exists(
    with recursive nodes(question_id,node) as (
      select q.value->>'id',q.value->'when' from jsonb_array_elements(p_definition->'questions') q where q.value ? 'when'
      union all select n.question_id,c.value from nodes n
        cross join lateral jsonb_array_elements(coalesce(n.node->'conditions','[]'::jsonb)||coalesce(n.node->'groups','[]'::jsonb)) c where n.node ? 'conditions'
    ), edges(child,parent) as (
      select question_id,node->>'questionId' from nodes where not (node ? 'conditions')
      union all
      select q.value->>'id',q.value->'derivedOptions'->>'sourceQuestionId'
      from jsonb_array_elements(p_definition->'questions') q
      where q.value ? 'derivedOptions'
        and jsonb_typeof(q.value->'derivedOptions'->'sourceQuestionId')='string'
    ), walk(start_id,node_id,path,cycle) as (
      select e.child,e.parent,array[e.child,e.parent],e.child=e.parent from edges e
      union all select w.start_id,e.parent,w.path||e.parent,e.parent=any(w.path)
        from walk w join edges e on e.child=w.node_id where not w.cycle
    ) select 1 from walk where cycle
  ) then return false; end if;
  if p_publishing and not app_private.f15_builder_dependencies_valid(p_definition) then
    return false;
  end if;
  return true;
exception when others then return false;
end
$$;
alter function app_private.f15_valid_builder_definition(jsonb,boolean) owner to postgres;
revoke all on function app_private.f15_valid_builder_definition(jsonb,boolean) from public,anon,authenticated,service_role;

create or replace function app_private.save_workspace_form_draft(
  p_workspace_id uuid, p_form_id uuid, p_expected_revision integer,
  p_definition jsonb, p_request_id uuid, p_actor_user_id uuid, p_name text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  current_version public.form_versions%rowtype;
  next_revision integer;
  hash text;
  cached jsonb;
  result jsonb;
  policy_version text;
  is_new boolean := false;
begin
  if p_workspace_id is null or p_form_id is null or p_expected_revision is null or p_request_id is null
    or p_actor_user_id is null or p_name is null or btrim(p_name)='' or char_length(p_name)>160
    or not app_private.f15_valid_builder_definition(p_definition,false)
    or not app_private.f15_builder_dependencies_valid(p_definition) then
    return jsonb_build_object('status','invalid');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-builder-request:'||p_workspace_id::text||':'||p_actor_user_id::text||':'||p_request_id::text,0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(),'author_forms')
    or not app_private.has_workspace_access(p_workspace_id,'author_forms')
  ) then return null; end if;
  hash:=pg_catalog.md5(p_expected_revision::text||':'||p_name||':'||p_definition::text);
  cached:=app_private.f15_builder_cached_result(p_workspace_id,p_actor_user_id,p_request_id,'save',hash);
  if cached is not null then return cached; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-form:'||p_workspace_id::text||':'||p_form_id::text,0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(),'author_forms')
    or not app_private.has_workspace_access(p_workspace_id,'author_forms')
  ) then return null; end if;
  select v.* into current_version from public.form_versions v
    where v.workspace_id=p_workspace_id and v.form_id=p_form_id
    order by v.version_number desc limit 1 for update;
  if not found then
    if p_expected_revision<>0 then return jsonb_build_object('status','missing'); end if;
    select p.version into policy_version from app_private.terms_policy_versions p
      where p.policy_kind='terms' and p.status='published'
      order by p.created_at desc,p.version desc limit 1;
    if policy_version is null then return jsonb_build_object('status','policy_required'); end if;
    insert into public.forms(workspace_id,id,name) values(p_workspace_id,p_form_id,p_name);
    insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
      values(p_workspace_id,p_form_id,1,policy_version,p_definition,'draft');
    select v.* into current_version from public.form_versions v
      where v.workspace_id=p_workspace_id and v.form_id=p_form_id and v.version_number=1 for update;
    is_new:=true;
  end if;
  if not is_new and current_version.version_number<>p_expected_revision then return jsonb_build_object('status','conflict'); end if;
  if current_version.status='retired' then return jsonb_build_object('status','forbidden'); end if;
  if is_new then
    next_revision:=1;
  else
    next_revision:=current_version.version_number+1;
    if current_version.status='draft' then
      update public.form_versions set version_number=next_revision,definition=p_definition
        where workspace_id=p_workspace_id and form_id=p_form_id and version_number=current_version.version_number;
    else
      insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
        values(p_workspace_id,p_form_id,next_revision,current_version.terms_policy_version,p_definition,'draft');
    end if;
  end if;
  update public.forms set name=p_name where workspace_id=p_workspace_id and id=p_form_id;
  result:=jsonb_build_object('status','ok','formId',p_form_id,'revision',next_revision,
    'definition',p_definition,'name',p_name,'formStatus','draft');
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(p_actor_user_id,'form.draft_saved','forms',p_form_id,p_workspace_id,
      jsonb_build_object('form_id',p_form_id,'revision',next_revision));
  perform app_private.f15_builder_store_result(p_workspace_id,p_actor_user_id,p_request_id,'save',hash,result);
  return result;
end
$$;
alter function app_private.save_workspace_form_draft(uuid,uuid,integer,jsonb,uuid,uuid,text) owner to postgres;
revoke all on function app_private.save_workspace_form_draft(uuid,uuid,integer,jsonb,uuid,uuid,text) from public,anon,authenticated,service_role;

create or replace function app_private.publish_workspace_form(
  p_workspace_id uuid,
  p_form_id uuid,
  p_request_id uuid,
  p_actor_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version public.form_versions%rowtype;
  draft_rule app_private.form_draft_sending_rules%rowtype;
  applied_policy_id uuid;
  policy_version text;
  next_revision integer;
  hash text;
  cached jsonb;
  result jsonb;
begin
  if p_workspace_id is null or p_form_id is null or p_request_id is null or p_actor_user_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-builder-request:' || p_workspace_id::text || ':' || p_actor_user_id::text || ':' || p_request_id::text, 0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(), 'author_forms')
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
  ) then return null; end if;
  hash := pg_catalog.md5(p_form_id::text);
  cached := app_private.f15_builder_cached_result(p_workspace_id, p_actor_user_id, p_request_id, 'publish', hash);
  if cached is not null then return cached; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-form:' || p_workspace_id::text || ':' || p_form_id::text, 0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(), 'author_forms')
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
  ) then return null; end if;
  select v.* into current_version
  from public.form_versions v
  where v.workspace_id = p_workspace_id and v.form_id = p_form_id
  order by v.version_number desc
  limit 1
  for update;
  if not found then return jsonb_build_object('status', 'missing'); end if;
  if current_version.status <> 'draft' then return jsonb_build_object('status', 'invalid'); end if;
  if not app_private.f15_valid_builder_definition(current_version.definition, true)
    or not app_private.f15_builder_dependencies_valid(current_version.definition) then
    return jsonb_build_object('status', 'invalid');
  end if;
  select p.version into policy_version
  from app_private.terms_policy_versions p
  where p.policy_kind = 'terms' and p.status = 'published'
  order by p.created_at desc, p.version desc
  limit 1;
  if policy_version is null then return jsonb_build_object('status', 'policy_required'); end if;

  select coalesce(max(v.version_number), 0) + 1
  into next_revision
  from public.form_versions v
  where v.workspace_id = p_workspace_id and v.form_id = p_form_id;

  insert into public.form_versions (
    workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at
  ) values (
    p_workspace_id, p_form_id, next_revision, policy_version, current_version.definition, 'published', clock_timestamp()
  );

  select * into draft_rule
  from app_private.form_draft_sending_rules d
  where d.workspace_id = p_workspace_id and d.form_id = p_form_id
  for update;

  if found then
    insert into app_private.form_assignment_policies (
      workspace_id, form_id, version_number, audience_kind, specific_client_ids,
      trigger_kind, timing, stop_conditions, configured_by, active
    ) values (
      p_workspace_id, p_form_id, next_revision, draft_rule.audience_kind, draft_rule.specific_client_ids,
      draft_rule.trigger_kind, draft_rule.timing, draft_rule.stop_conditions, p_actor_user_id, true
    )
    on conflict (workspace_id, form_id) do update set
      version_number = excluded.version_number,
      audience_kind = excluded.audience_kind,
      specific_client_ids = excluded.specific_client_ids,
      trigger_kind = excluded.trigger_kind,
      timing = excluded.timing,
      stop_conditions = excluded.stop_conditions,
      configured_by = excluded.configured_by,
      configured_at = case
        when app_private.form_assignment_policies.audience_kind is distinct from excluded.audience_kind
          then transaction_timestamp()
        else app_private.form_assignment_policies.configured_at
      end,
      updated_at = transaction_timestamp(),
      active = true
    returning id into applied_policy_id;

    delete from app_private.form_draft_sending_rules where id = draft_rule.id;

    insert into public.audit_events (
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      p_actor_user_id,
      'form.assignment_policy_applied_on_publish',
      'form_assignment_policies',
      applied_policy_id,
      p_workspace_id,
      jsonb_build_object(
        'form_id', p_form_id,
        'version_number', next_revision,
        'audience_kind', draft_rule.audience_kind,
        'trigger_kind', draft_rule.trigger_kind
      )
    );
  end if;

  result := jsonb_build_object(
    'status', 'ok',
    'formId', p_form_id,
    'revision', next_revision,
    'definition', current_version.definition,
    'formStatus', 'published'
  );
  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    p_actor_user_id,
    'form.published',
    'forms',
    p_form_id,
    p_workspace_id,
    jsonb_build_object('form_id', p_form_id, 'version_number', next_revision)
  );
  perform app_private.f15_builder_store_result(p_workspace_id, p_actor_user_id, p_request_id, 'publish', hash, result);
  return result;
end
$$;
alter function app_private.publish_workspace_form(uuid, uuid, uuid, uuid) owner to postgres;
revoke all on function app_private.publish_workspace_form(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;
