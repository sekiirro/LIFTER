-- Validate answers against the option set selected by their source answer.
create or replace function app_private.f15_answer_values_valid(
  p_snapshot jsonb,
  p_answers jsonb
) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  entry record;
  question jsonb;
  answer jsonb;
  validation jsonb;
  answer_type text;
  answer_text text;
  value_number numeric;
  minimum numeric;
  maximum numeric;
  step_value numeric;
  min_length integer;
  meal_count integer;
  source_id text;
  selected_options jsonb;
  parsed_date date;
begin
  if jsonb_typeof(p_snapshot->'questions') is distinct from 'array'
    or jsonb_typeof(p_answers) is distinct from 'object' then return false; end if;
  for entry in select key,value from jsonb_each(p_answers) loop
    select q.value into question from jsonb_array_elements(p_snapshot->'questions') q(value)
      where q.value->>'id'=entry.key;
    if not found then return false; end if;
    answer:=entry.value;
    answer_type:=question->>'type';
    validation:=question->'validation';
    answer_text:=case when jsonb_typeof(answer)='string' then answer #>> '{}' else null end;
    if answer_type is null or answer_type not in (
      'shortText','longText','number','singleChoice','multiChoice','boolean','date',
      'slider','imageChoice','mealCount','derivedChoice','displayOnly','profileText','computedAge'
    ) or answer_type in ('displayOnly','profileText','computedAge') then return false; end if;
    if answer_type in ('shortText','longText','singleChoice','imageChoice','mealCount','derivedChoice','date')
      and jsonb_typeof(answer) is distinct from 'string' then return false; end if;
    if answer_type in ('singleChoice','imageChoice','mealCount') then
      if jsonb_typeof(question->'choices') is distinct from 'array'
        or not ((question->'choices') ? answer_text) then return false; end if;
    elsif answer_type='derivedChoice' then
      if jsonb_typeof(question->'choices') is distinct from 'array'
        or not ((question->'choices') ? answer_text) then return false; end if;
      source_id:=question->'derivedOptions'->>'sourceQuestionId';
      if source_id is null or jsonb_typeof(p_answers->source_id) is distinct from 'string' then return false; end if;
      if (p_answers->>source_id) !~ '^[0-9]+$' then return false; end if;
      meal_count:=(p_answers->>source_id)::integer;
      if meal_count<2 or meal_count>5 then return false; end if;
      if not exists(select 1 from generate_series(1,meal_count) n where answer_text='meal-'||n)
        and not (coalesce(question->'derivedOptions'->'fixedChoices','[]'::jsonb) ? answer_text) then return false; end if;
    elsif answer_type='multiChoice' then
      if jsonb_typeof(answer) is distinct from 'array' or jsonb_array_length(answer)>50 then return false; end if;
      if jsonb_typeof(question->'derivedOptions'->'optionSets')='object' then
        source_id:=question->'derivedOptions'->>'sourceQuestionId';
        if source_id is null or jsonb_typeof(p_answers->source_id) is distinct from 'string' then return false; end if;
        selected_options:=question->'derivedOptions'->'optionSets'->(p_answers->>source_id);
        if jsonb_typeof(selected_options) is distinct from 'array' then return false; end if;
      else
        selected_options:=question->'choices';
        if jsonb_typeof(selected_options) is distinct from 'array' then return false; end if;
      end if;
      if exists(select 1 from jsonb_array_elements(answer) x(value)
        where jsonb_typeof(x.value) is distinct from 'string'
          or not (selected_options ? (x.value #>> '{}')))
        or (select count(*) from jsonb_array_elements(answer)) <>
          (select count(distinct x.value) from jsonb_array_elements(answer) x(value)) then return false; end if;
    elsif answer_type='shortText' or answer_type='longText' then
      if jsonb_typeof(validation)='object' and validation ? 'minLength' then
        min_length:=(validation->>'minLength')::integer;
        if char_length(answer_text)<min_length then return false; end if;
      end if;
    elsif answer_type in ('number','slider') then
      if jsonb_typeof(answer) is distinct from 'number' then return false; end if;
      value_number:=(answer #>> '{}')::numeric;
      if jsonb_typeof(validation)='object' then
        if validation ? 'min' then minimum:=(validation->>'min')::numeric;
          if value_number<minimum then return false; end if;
        else minimum:=null; end if;
        if validation ? 'max' then maximum:=(validation->>'max')::numeric;
          if value_number>maximum then return false; end if;
        else maximum:=null; end if;
        if answer_type='slider' then
          if minimum is null or maximum is null or not (validation ? 'step') then return false; end if;
          step_value:=(validation->>'step')::numeric;
          if step_value<=0 or abs((value_number-minimum)/step_value-round((value_number-minimum)/step_value))>0.000000001 then return false; end if;
        end if;
      elsif answer_type='slider' then return false;
      end if;
    elsif answer_type='boolean' then
      if jsonb_typeof(answer) is distinct from 'boolean' then return false; end if;
    elsif answer_type='date' then
      if btrim(answer_text)<>'' then
        if answer_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
        parsed_date:=answer_text::date;
        if parsed_date::text<>answer_text then return false; end if;
      end if;
    end if;
  end loop;
  return true;
exception when others then return false;
end
$$;
alter function app_private.f15_answer_values_valid(jsonb,jsonb) owner to postgres;
revoke all on function app_private.f15_answer_values_valid(jsonb,jsonb) from public,anon,authenticated,service_role;
