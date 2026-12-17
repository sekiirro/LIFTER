-- S93 BE-15: recursively typed applicability groups and definition-owned derived option sets.
-- Existing flat rules and legacy N07 derivedChoice snapshots remain byte-for-byte valid.
create function app_private.f15_nested_condition_tree_valid(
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
  if operator_name='contains' then
    return jsonb_typeof(p_node->'value')='string'
      and source->>'type'='multiChoice' and source->'choices' @> jsonb_build_array(p_node->'value');
  end if;
  if operator_name='isAnswered' then return true; end if;
  return (source->>'type' in ('shortText','longText','singleChoice','imageChoice','mealCount','derivedChoice','date') and jsonb_typeof(p_node->'value')='string')
    or (source->>'type' in ('number','slider') and jsonb_typeof(p_node->'value')='number')
    or (source->>'type'='boolean' and jsonb_typeof(p_node->'value')='boolean');
end
$$;
alter function app_private.f15_nested_condition_tree_valid(jsonb,jsonb,integer) owner to postgres;
revoke all on function app_private.f15_nested_condition_tree_valid(jsonb,jsonb,integer) from public,anon,authenticated,service_role;

alter function app_private.f15_valid_builder_definition(jsonb,boolean)
  rename to f15_valid_builder_definition_flat;

create function app_private.f15_valid_builder_definition(
  p_definition jsonb,p_publishing boolean default false
) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  question jsonb;
  rule_node jsonb;
  derived jsonb;
  option_values jsonb;
  option_key text;
  projected jsonb;
  projected_questions jsonb;
  condition_count integer;
  evaluation_count integer;
  qid text;
begin
  if jsonb_typeof(p_definition) is distinct from 'object'
    or jsonb_typeof(p_definition->'questions') is distinct from 'array' then return false; end if;
  projected_questions := '[]'::jsonb;
  for question in select value from jsonb_array_elements(p_definition->'questions') loop
    qid:=question->>'id';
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
      -- The old validator checks all common question/definition fields; supply its expected static choice projection.
      select coalesce(jsonb_agg(distinct choices.value), '[]'::jsonb) into option_values
      from jsonb_each(derived->'optionSets') sets
      cross join lateral jsonb_array_elements(sets.value) choices(value);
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
    union all
    select n.question_id,c.value from nodes n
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
    ), walk(start_id,node_id,path,cycle) as (
      select e.child,e.parent,array[e.child,e.parent],e.child=e.parent from edges e
      union all select w.start_id,e.parent,w.path||e.parent,e.parent=any(w.path)
        from walk w join edges e on e.child=w.node_id where not w.cycle
    ) select 1 from walk where cycle
  ) then return false; end if;
  return true;
exception when others then return false;
end
$$;
alter function app_private.f15_valid_builder_definition(jsonb,boolean) owner to postgres;
revoke all on function app_private.f15_valid_builder_definition(jsonb,boolean) from public,anon,authenticated,service_role;
