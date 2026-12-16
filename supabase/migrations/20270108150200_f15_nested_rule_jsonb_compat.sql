-- Repair the nested rule helper's object-key count for PostgreSQL's JSONB API.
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
