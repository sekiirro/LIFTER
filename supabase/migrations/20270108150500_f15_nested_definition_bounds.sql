-- Validate original serialized bytes and the complete option-set union before projection.
create or replace function app_private.f15_valid_builder_definition(
  p_definition jsonb,p_publishing boolean default false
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
