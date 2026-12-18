-- W7: validate localized per-option descriptions, preserve exact untouched drafts, and provision approved N01 cards.
create or replace function app_private.f15_valid_builder_definition_flat(
  p_definition jsonb,p_publishing boolean default false
) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  section jsonb;
  question jsonb;
  condition jsonb;
  band jsonb;
  previous_band jsonb;
  section_id text;
  question_id text;
  conditions_count integer := 0;
  band_min numeric;
  band_max numeric;
  band_step numeric;
  question_count integer;
  section_count integer;
  answer_type text;
  localized jsonb;
begin
  if jsonb_typeof(p_definition)<>'object'
    or octet_length(p_definition::text)>131072
    or jsonb_typeof(p_definition->'title') is distinct from 'object'
    or jsonb_typeof(p_definition->'sections') is distinct from 'array'
    or jsonb_typeof(p_definition->'questions') is distinct from 'array' then return false; end if;
  if jsonb_typeof(p_definition->'title'->'en') is distinct from 'string'
    or jsonb_typeof(p_definition->'title'->'ar') is distinct from 'string'
    or (select count(*) from jsonb_object_keys(p_definition->'title'))<>2
    or octet_length(p_definition->'title'->>'en')>4096
    or octet_length(p_definition->'title'->>'ar')>4096 then return false; end if;
  if exists(select 1 from jsonb_object_keys(p_definition) k
      where k not in ('title','sections','questions','deadlineDays','copyStatus')) then return false; end if;
  if p_definition ? 'copyStatus' and p_definition->>'copyStatus' is distinct from 'draft' then
    return false;
  end if;
  if p_definition ? 'deadlineDays' and (
    jsonb_typeof(p_definition->'deadlineDays') is distinct from 'number'
    or (p_definition->>'deadlineDays')::numeric not between 1 and 14
    or trunc((p_definition->>'deadlineDays')::numeric)<>(p_definition->>'deadlineDays')::numeric
  ) then return false; end if;
  section_count:=jsonb_array_length(p_definition->'sections');
  question_count:=jsonb_array_length(p_definition->'questions');
  if question_count>60
    or (p_publishing and (section_count=0 or question_count=0)) then return false; end if;
  if (select count(distinct s.value->>'id') from jsonb_array_elements(p_definition->'sections') s)
       <> section_count then return false; end if;
  if (select count(distinct q.value->>'id') from jsonb_array_elements(p_definition->'questions') q)
       <> question_count then return false; end if;
  for section in select value from jsonb_array_elements(p_definition->'sections') loop
    section_id:=section->>'id';
    if exists(select 1 from jsonb_object_keys(section) k where k not in ('id','title'))
      or section_id is null or section_id !~ '^[A-Za-z0-9_.-]{1,64}$'
      or jsonb_typeof(section->'title') is distinct from 'object'
      or jsonb_typeof(section->'title'->'en') is distinct from 'string'
      or jsonb_typeof(section->'title'->'ar') is distinct from 'string'
      or (select count(*) from jsonb_object_keys(section->'title'))<>2
      or octet_length(section->'title'->>'en')>4096
      or octet_length(section->'title'->>'ar')>4096
      or (p_publishing and (btrim(section->'title'->>'en')='' or btrim(section->'title'->>'ar')='')) then
      return false;
    end if;
    if (select count(*) from jsonb_array_elements(p_definition->'questions') q
        where q.value->>'sectionId'=section_id)>20 then return false; end if;
  end loop;
  for question in select value from jsonb_array_elements(p_definition->'questions') loop
    question_id:=question->>'id'; answer_type:=question->>'type'; localized:=question->'label';
    if exists(select 1 from jsonb_object_keys(question) k where k not in (
      'id','sectionId','type','required','charLimit','choices','validation','when','privacy',
      'purpose','unit','labels','feedbackBands','assetReferences','displayText','profileField',
      'dateOfBirthField','derivedOptions','label','optionLabels','optionDescriptions'))
      or question_id is null or question_id !~ '^[A-Za-z0-9_.-]{1,64}$'
      or not exists(select 1 from jsonb_array_elements(p_definition->'sections') s
          where s.value->>'id'=question->>'sectionId')
      or answer_type is null or answer_type not in ('shortText','longText','number','singleChoice','multiChoice','boolean',
        'date','slider','imageChoice','mealCount','derivedChoice','displayOnly','profileText','computedAge')
      or jsonb_typeof(question->'required') is distinct from 'boolean'
      or jsonb_typeof(localized) is distinct from 'object'
      or jsonb_typeof(localized->'en') is distinct from 'string'
      or jsonb_typeof(localized->'ar') is distinct from 'string'
      or (select count(*) from jsonb_object_keys(localized))<>2
      or octet_length(localized->>'en')>4096
      or octet_length(localized->>'ar')>4096
      or (p_publishing and (btrim(localized->>'en')='' or btrim(localized->>'ar')='')) then
      return false;
    end if;
    if question ? 'charLimit' then
      if jsonb_typeof(question->'charLimit') is distinct from 'number' then return false; end if;
      if answer_type='shortText' and ((question->>'charLimit')::numeric not between 1 and 150
        or trunc((question->>'charLimit')::numeric)<>(question->>'charLimit')::numeric) then return false; end if;
      if answer_type='longText' and ((question->>'charLimit')::numeric not between 1 and 1000
        or trunc((question->>'charLimit')::numeric)<>(question->>'charLimit')::numeric) then return false; end if;
      if answer_type not in ('shortText','longText') then return false; end if;
    end if;
    if question ? 'validation' and (
      jsonb_typeof(question->'validation') is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(question->'validation') k
        where k not in ('minLength','maxLength','min','max','step'))
      or exists(select 1 from jsonb_each(question->'validation') v
        where jsonb_typeof(v.value)<>'number')
      or (question->'validation' ? 'minLength' and (
        (question->'validation'->>'minLength')::numeric<0
        or trunc((question->'validation'->>'minLength')::numeric)<>(question->'validation'->>'minLength')::numeric))
      or (question->'validation' ? 'maxLength' and (
        (question->'validation'->>'maxLength')::numeric<0
        or trunc((question->'validation'->>'maxLength')::numeric)<>(question->'validation'->>'maxLength')::numeric))
      or (question->'validation' ? 'minLength' and question->'validation' ? 'maxLength'
        and (question->'validation'->>'minLength')::numeric>(question->'validation'->>'maxLength')::numeric)
      or (question->'validation' ? 'min' and question->'validation' ? 'max'
        and (question->'validation'->>'min')::numeric>(question->'validation'->>'max')::numeric)
      or (question->'validation' ? 'step' and (question->'validation'->>'step')::numeric<=0)
      or (answer_type not in ('shortText','longText') and (
        question->'validation' ? 'minLength' or question->'validation' ? 'maxLength'))
      or (answer_type not in ('number','slider') and (
        question->'validation' ? 'min' or question->'validation' ? 'max'))
    ) then return false; end if;
    if question ? 'privacy' and (question->>'privacy' is null
      or question->>'privacy' not in ('personal','health')) then return false; end if;
    if question ? 'purpose' and question->>'purpose' is distinct from 'n12-series' then return false; end if;
    if question ? 'choices' then
      if jsonb_typeof(question->'choices') is distinct from 'array'
        or jsonb_array_length(question->'choices')=0 or jsonb_array_length(question->'choices')>50 then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'choices') c
        where jsonb_typeof(c.value)<>'string' or c.value#>>'{}'=''
          or octet_length(c.value#>>'{}')>4096) then return false; end if;
      if (select count(distinct c.value#>>'{}') from jsonb_array_elements(question->'choices') c)
          <>jsonb_array_length(question->'choices') then return false; end if;
    end if;
    if answer_type in ('singleChoice','multiChoice','imageChoice','mealCount','derivedChoice')
      and not question ? 'choices' then return false; end if;
    if question ? 'choices' and answer_type not in ('singleChoice','multiChoice','imageChoice','mealCount','derivedChoice') then return false; end if;
    if question ? 'derivedOptions' and (
      jsonb_typeof(question->'derivedOptions') is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(question->'derivedOptions') k
        where k not in ('sourceQuestionId','fixedChoices'))
      or not exists(select 1 from jsonb_array_elements(p_definition->'questions') parent
        where parent.value->>'id'=question->'derivedOptions'->>'sourceQuestionId')
      or jsonb_typeof(question->'derivedOptions'->'fixedChoices') is distinct from 'array'
      or jsonb_array_length(question->'derivedOptions'->'fixedChoices')>50
      or exists(select 1 from jsonb_array_elements(question->'derivedOptions'->'fixedChoices') choice
        where jsonb_typeof(choice.value) is distinct from 'string' or choice.value#>>'{}'=''
          or octet_length(choice.value#>>'{}')>4096)
    ) then return false; end if;
    if question ? 'unit' and (
      jsonb_typeof(question->'unit') is distinct from 'object'
      or (select count(*) from jsonb_object_keys(question->'unit'))<>2
      or jsonb_typeof(question->'unit'->'en') is distinct from 'string'
      or jsonb_typeof(question->'unit'->'ar') is distinct from 'string'
      or octet_length(question->'unit'->>'en')>4096
      or octet_length(question->'unit'->>'ar')>4096) then return false; end if;
    if question ? 'displayText' and (
      jsonb_typeof(question->'displayText') is distinct from 'object'
      or (select count(*) from jsonb_object_keys(question->'displayText'))<>2
      or jsonb_typeof(question->'displayText'->'en') is distinct from 'string'
      or jsonb_typeof(question->'displayText'->'ar') is distinct from 'string'
      or octet_length(question->'displayText'->>'en')>4096
      or octet_length(question->'displayText'->>'ar')>4096) then return false; end if;
    if answer_type='displayOnly' and ((question->>'required')::boolean or not question ? 'displayText') then return false; end if;
    if answer_type='profileText' and ((question->>'required')::boolean
      or question->>'profileField' is distinct from 'fullName') then return false; end if;
    if answer_type='computedAge' and ((question->>'required')::boolean
      or question->>'dateOfBirthField' is distinct from 'dateOfBirth') then return false; end if;
    if question ? 'assetReferences' and (
      jsonb_typeof(question->'assetReferences') is distinct from 'array'
      or exists(select 1 from jsonb_array_elements(question->'assetReferences') a
        where jsonb_typeof(a.value) is distinct from 'string'
          or octet_length(a.value#>>'{}')>4096)) then return false; end if;
    if answer_type='imageChoice' and (
      not question ? 'assetReferences'
      or jsonb_array_length(question->'assetReferences')<>jsonb_array_length(question->'choices')
      or exists(select 1 from jsonb_array_elements(question->'assetReferences') a
        where a.value#>>'{}' not like '/images/body-fat/%'
          or position('..' in a.value#>>'{}')>0)) then return false; end if;
    if question ? 'labels' and (
      jsonb_typeof(question->'labels') is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(question->'labels') k
        where k not in ('minimum','middle','maximum'))
      or not app_private.f15_valid_slider_label(question->'labels'->'minimum')
      or not app_private.f15_valid_slider_label(question->'labels'->'middle')
      or not app_private.f15_valid_slider_label(question->'labels'->'maximum')) then return false; end if;
    if question ? 'feedbackBands' and (
      jsonb_typeof(question->'feedbackBands') is distinct from 'array'
      or jsonb_array_length(question->'feedbackBands')=0
      or exists(select 1 from jsonb_array_elements(question->'feedbackBands') b
        where jsonb_typeof(b.value) is distinct from 'object'
          or jsonb_typeof(b.value->'min') is distinct from 'number'
          or jsonb_typeof(b.value->'max') is distinct from 'number'
          or jsonb_typeof(b.value->'text') is distinct from 'string'
          or (b.value->>'min')::numeric>(b.value->>'max')::numeric
          or octet_length(b.value->>'text')=0 or octet_length(b.value->>'text')>4096)) then return false; end if;
    if answer_type='slider' then
      if not (question ? 'labels' and question ? 'feedbackBands'
          and question ? 'validation' and question->'validation' ? 'min' and question->'validation' ? 'max' and question->'validation' ? 'step')
        or btrim(coalesce(question->'labels'->'minimum'->>'en',question->'labels'->'minimum'->>'ar',question->'labels'->>'minimum',''))=''
        or btrim(coalesce(question->'labels'->'middle'->>'en',question->'labels'->'middle'->>'ar',question->'labels'->>'middle',''))=''
        or btrim(coalesce(question->'labels'->'maximum'->>'en',question->'labels'->'maximum'->>'ar',question->'labels'->>'maximum',''))='' then return false; end if;
      band_min:=(question->'validation'->>'min')::numeric;
      band_max:=(question->'validation'->>'max')::numeric;
      band_step:=(question->'validation'->>'step')::numeric;
      if (question->'feedbackBands'->0->>'min')::numeric<>band_min
        or (question->'feedbackBands'->(jsonb_array_length(question->'feedbackBands')-1)->>'max')::numeric<>band_max then return false; end if;
      previous_band:=null;
      for band in select value from jsonb_array_elements(question->'feedbackBands') loop
        if (band->>'min')::numeric<band_min or (band->>'max')::numeric>band_max then return false; end if;
        if previous_band is not null and abs((band->>'min')::numeric-((previous_band->>'max')::numeric+band_step))>0.000000001 then return false; end if;
        previous_band:=band;
      end loop;
    end if;
    if question->>'purpose'='n12-series' and (
      question_id not in ('sex','B06') or answer_type is distinct from 'singleChoice' or (question->>'required')::boolean is not true
      or question->>'privacy' is distinct from 'personal' or question->'choices' is distinct from '["male","female"]'::jsonb) then return false; end if;
    if answer_type='mealCount' and (
      question_id<>'N07.meal_count' or question->'choices'<>'["2","3","4","5"]'::jsonb) then return false; end if;
    if answer_type='derivedChoice' and (
      question_id is distinct from 'N07.training_timing'
      or jsonb_typeof(question->'derivedOptions') is distinct from 'object'
      or question->'derivedOptions'->>'sourceQuestionId' is distinct from 'N07.meal_count'
      or jsonb_typeof(question->'derivedOptions'->'fixedChoices') is distinct from 'array'
      or jsonb_array_length(question->'derivedOptions'->'fixedChoices') is distinct from 2) then return false; end if;
    if question ? 'optionLabels' then
      if jsonb_typeof(question->'optionLabels') is distinct from 'array'
        or jsonb_array_length(question->'optionLabels')>50
        or (question ? 'choices' and jsonb_array_length(question->'optionLabels')<>jsonb_array_length(question->'choices')) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'optionLabels') o
        where jsonb_typeof(o.value) is distinct from 'object'
          or (select count(*) from jsonb_object_keys(o.value))<>2
          or jsonb_typeof(o.value->'en') is distinct from 'string'
          or jsonb_typeof(o.value->'ar') is distinct from 'string'
          or octet_length(o.value->>'en')>4096 or octet_length(o.value->>'ar')>4096) then return false; end if;
    end if;

    if question ? 'optionDescriptions' then
      if jsonb_typeof(question->'optionDescriptions') is distinct from 'array'
        or jsonb_array_length(question->'optionDescriptions')>50
        or (question ? 'choices' and jsonb_array_length(question->'optionDescriptions')<>jsonb_array_length(question->'choices')) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'optionDescriptions') o
        where jsonb_typeof(o.value) is distinct from 'object'
          or (select count(*) from jsonb_object_keys(o.value))<>2
          or jsonb_typeof(o.value->'en') is distinct from 'string'
          or jsonb_typeof(o.value->'ar') is distinct from 'string'
          or octet_length(o.value->>'en')>4096 or octet_length(o.value->>'ar')>4096) then return false; end if;
    end if;
    if question ? 'when' then
      if jsonb_typeof(question->'when') is distinct from 'object'
        or question->'when'->>'mode' is null
        or question->'when'->>'mode' not in ('all','any')
        or exists(select 1 from jsonb_object_keys(question->'when') k where k not in ('mode','conditions'))
        or jsonb_typeof(question->'when'->'conditions') is distinct from 'array'
        or jsonb_array_length(question->'when'->'conditions')=0
        or jsonb_array_length(question->'when'->'conditions')>16 then return false; end if;
      conditions_count:=conditions_count+jsonb_array_length(question->'when'->'conditions');
      if exists(select 1 from jsonb_array_elements(question->'when'->'conditions') c
        cross join lateral jsonb_object_keys(c.value) k
        where k not in ('questionId','operator','value')) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'when'->'conditions') c
        where c.value->>'operator' is null
          or c.value->>'operator' not in ('equals','notEquals','contains','isAnswered')
          or not exists(select 1 from jsonb_array_elements(p_definition->'questions') parent
            where parent.value->>'id'=c.value->>'questionId')) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'when'->'conditions') c
        where (c.value->>'operator'='isAnswered' and c.value ? 'value')
          or (c.value->>'operator'<>'isAnswered' and not (c.value ? 'value'))
          or (c.value->>'operator'='contains' and jsonb_typeof(c.value->'value') is distinct from 'string')
          or (jsonb_typeof(c.value->'value')='string' and octet_length(c.value->>'value')>4096)) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'when'->'conditions') c
        join jsonb_array_elements(p_definition->'questions') parent
          on parent.value->>'id'=c.value->>'questionId'
        where c.value->>'operator'='contains' and (parent.value->>'type'<>'multiChoice'
          or not (parent.value->'choices' @> jsonb_build_array(c.value->'value')))) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'when'->'conditions') c
        join jsonb_array_elements(p_definition->'questions') parent
          on parent.value->>'id'=c.value->>'questionId'
        where c.value->>'operator'<>'isAnswered' and not (
          (parent.value->>'type' in ('shortText','longText','singleChoice','imageChoice','mealCount','derivedChoice','date')
            and jsonb_typeof(c.value->'value')='string')
          or (parent.value->>'type' in ('number','slider') and jsonb_typeof(c.value->'value')='number')
          or (parent.value->>'type'='boolean' and jsonb_typeof(c.value->'value')='boolean')
          or (c.value->>'operator'='contains' and parent.value->>'type'='multiChoice'
            and parent.value->'choices' @> jsonb_build_array(c.value->'value'))
        )) then return false; end if;
    end if;
  end loop;
  if conditions_count>400 or question_count+conditions_count>4000 then return false; end if;
  if exists(
    with recursive edges(child,parent) as (
      select q.value->>'id',c.value->>'questionId'
      from jsonb_array_elements(p_definition->'questions') q
      cross join lateral jsonb_array_elements(coalesce(q.value->'when'->'conditions','[]'::jsonb)) c
    ), walk(start_id,node_id,path,cycle) as (
      select e.child,e.parent,array[e.child,e.parent],e.child=e.parent from edges e
      union all
      select w.start_id,e.parent,w.path||e.parent,e.parent=any(w.path)
      from walk w join edges e on e.child=w.node_id where not w.cycle
    ) select 1 from walk where cycle
  ) then return false; end if;
  return true;
exception when others then return false;
end
$$;;
alter function app_private.f15_valid_builder_definition_flat(jsonb,boolean) owner to postgres;
revoke all on function app_private.f15_valid_builder_definition_flat(jsonb,boolean) from public,anon,authenticated,service_role;

do $migration$
declare
 previous_starter jsonb:=pg_catalog.convert_from(pg_catalog.decode('eyJ0aXRsZSI6eyJlbiI6IllvdXIgRmlyc3QgU3RlcCIsImFyIjoi2K7Yt9mI2KrZgyDYp9mE2KPZiNmE2YkifSwic2VjdGlvbnMiOlt7ImlkIjoiYmFzaWMiLCJ0aXRsZSI6eyJlbiI6IkJhc2ljIEluZm9ybWF0aW9uIiwiYXIiOiLYp9mE2KjZitin2YbYp9iqINin2YTYo9iz2KfYs9mK2KkifX0seyJpZCI6InRyYWluaW5nIiwidGl0bGUiOnsiZW4iOiJUcmFpbmluZyIsImFyIjoi2KfZhNiq2YXYsdmK2YYifX0seyJpZCI6Im51dHJpdGlvbiIsInRpdGxlIjp7ImVuIjoiTnV0cml0aW9uIiwiYXIiOiLYp9mE2KrYutiw2YrYqSJ9fV0sInF1ZXN0aW9ucyI6W3siaWQiOiJCMDEiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJwcm9maWxlVGV4dCIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJGdWxsIG5hbWUgKHRocmVlIHBhcnRzKSIsImFyIjoi2KfZhNin2LPZhSDYp9mE2KvZhNin2KvZiiJ9LCJwcm9maWxlRmllbGQiOiJmdWxsTmFtZSJ9LHsiaWQiOiJCMDIiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJjb21wdXRlZEFnZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBZ2UiLCJhciI6Itin2YTYudmF2LEifSwiZGF0ZU9mQmlydGhGaWVsZCI6ImRhdGVPZkJpcnRoIn0seyJpZCI6IkIwMyIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IGhhdmUgYW55IGNocm9uaWMgY29uZGl0aW9ucz8iLCJhciI6Iti52YbYr9mDINij2Yog2KPZhdix2KfYtiDZhdiy2YXZhtip2J8ifX0seyJpZCI6IkIwNCIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6Im51bWJlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgY3VycmVudCB3ZWlnaHQ/IiwiYXIiOiLZiNiy2YbZgyDYp9mE2K3Yp9mE2Yog2YPYp9mF2J8ifSwidW5pdCI6eyJlbiI6ImtnIiwiYXIiOiJrZyJ9LCJ2YWxpZGF0aW9uIjp7Im1pbiI6MSwibWF4IjozMDAsInN0ZXAiOjAuMX19LHsiaWQiOiJCMDUiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoYXQgaXMgeW91ciBvY2N1cGF0aW9uPyIsImFyIjoi2KXZitmHINmI2LjZitmB2KrZg9ifIn19LHsiaWQiOiJCMDYiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6dHJ1ZSwibGFiZWwiOnsiZW4iOiJHZW5kZXIiLCJhciI6Itin2YTZhtmI2LkifSwicHJpdmFjeSI6InBlcnNvbmFsIiwiY2hvaWNlcyI6WyJtYWxlIiwiZmVtYWxlIl0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiJNYWxlIiwiYXIiOiLYsNmD2LEifSx7ImVuIjoiRmVtYWxlIiwiYXIiOiLYo9mG2KvZiSJ9XSwicHVycG9zZSI6Im4xMi1zZXJpZXMifSx7ImlkIjoiVDAxIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgbmVhci10ZXJtIGdvYWw/IiwiYXIiOiLYpdmK2Ycg2YfYr9mB2YMg2LnZhNmJINin2YTZhdiz2KrZiNmJINin2YTZgtix2YrYqNifIn19LHsiaWQiOiJUMDIiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJib29sZWFuIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkRvIHlvdSBoYXZlIGFueSBpbmp1cmllcz8iLCJhciI6Iti52YbYr9mDINij2Yog2KXYtdin2KjYqdifIn19LHsiaWQiOiJUMDMiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiSG93IG1hbnkgZGF5cyBhIHdlZWsgd291bGQgeW91IGxpa2UgdG8gdHJhaW4/IiwiYXIiOiLYrdin2KjYqCDYqtiq2YXYsdmGINmD2KfZhSDZitmI2YUg2YHZiiDYp9mE2KPYs9io2YjYudifIn0sImNob2ljZXMiOlsiMiIsIjMiLCI0IiwiNSIsIjYiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IjIgZGF5cyIsImFyIjoiMiJ9LHsiZW4iOiIzIGRheXMiLCJhciI6IjMifSx7ImVuIjoiNCBkYXlzIiwiYXIiOiI0In0seyJlbiI6IjUgZGF5cyIsImFyIjoiNSJ9LHsiZW4iOiI2IGRheXMiLCJhciI6IjYifV19LHsiaWQiOiJUMDQiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IkhvdyBtdWNoIHRpbWUgY2FuIHlvdSBzZXQgYXNpZGUgZm9yIGEgd29ya291dD8iLCJhciI6Itiq2YLYr9ixINiq2K7Ytdi1INmI2YLYqiDZgtivINil2YrZhyDZhNmE2KrZhdix2YrZhtip2J8ifX0seyJpZCI6IlQwNSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IHBsYXkgYSBzcG9ydCBpbiBhZGRpdGlvbiB0byBnb2luZyB0byB0aGUgZ3ltPyIsImFyIjoi2KjYqtmE2LnYqCDYo9mKINix2YrYp9i22Kkg2KjYrNin2YbYqCDYp9mE2KzZitmF2J8ifX0seyJpZCI6IlQwNiIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXQgZG8geW91IGNvbnNpZGVyIHlvdXIgd2VhayBwb2ludHM/IiwiYXIiOiLYtNin2YrZgSDYpdmK2Ycg2YbZgtin2Lcg2LbYudmB2YPYnyJ9fSx7ImlkIjoiVDA3Iiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGljaCBleGVyY2lzZXMgZG8geW91IGxpa2UgbW9zdCBhbmQgZGlzbGlrZSBtb3N0PyIsImFyIjoi2KXZitmHINij2YPYqtixINiq2YXYp9ix2YrZhiDYqNiq2K3YqNmH2Kcg2YjYpdmK2Ycg2KPZg9iq2LEg2KrZhdin2LHZitmGINio2KrZg9ix2YfZh9in2J8ifX0seyJpZCI6IlQwOCIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiVHJhaW5pbmcgc3BsaXQiLCJhciI6Iti52KfZitiyINmG2LjYp9mFINiq2YXYsdmK2YYg2YXYudmK2YbYnyJ9fSx7ImlkIjoiVDA4LnN5c3RlbSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiV2hhdCB0cmFpbmluZyBzcGxpdCB3b3VsZCB5b3UgbGlrZSB0byBmb2xsb3c/IiwiYXIiOiLYpdmK2Ycg2YbYuNin2YUg2KfZhNiq2YXYsdmK2YYg2KfZhNmE2Yog2K3Yp9io2Kgg2KrZhdi02Yog2LnZhNmK2YfYnyJ9LCJ3aGVuIjp7Im1vZGUiOiJhbGwiLCJjb25kaXRpb25zIjpbeyJxdWVzdGlvbklkIjoiVDA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6dHJ1ZX1dfX0seyJpZCI6Ik4wMSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoYXQgaXMgeW91ciBnb2FsIGZvciB5b3VyIG51dHJpdGlvbiBwbGFuPyIsImFyIjoi2KXZitmHINmH2K/ZgdmDINmF2YYg2KfZhNmG2LjYp9mFINin2YTYutiw2KfYptmK2J8ifX0seyJpZCI6Ik4wMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJudW1iZXIiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdCBpcyB5b3VyIGhlaWdodCBpbiBjZW50aW1ldGVycz8iLCJhciI6Iti32YjZhNmDINmD2KfZhSDYqNin2YTYs9mG2KrZitmF2KrYsdifIn0sInVuaXQiOnsiZW4iOiJjbSIsImFyIjoiY20ifSwidmFsaWRhdGlvbiI6eyJtaW4iOjEsIm1heCI6MzAwLCJzdGVwIjowLjF9fSx7ImlkIjoiTjAzIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiSG93IGFjdGl2ZSBhcmUgeW91IGFuZCBob3cgbXVjaCBkbyB5b3UgbW92ZSBkdXJpbmcgdGhlIGRheT8iLCJhciI6ItmF2LPYqtmI2Ykg2YbYtNin2LfZgyDZiNit2LHZg9iq2YMg2K7ZhNin2YQg2KfZhNmK2YjZhSDYudin2YXZhCDYpdiy2KfZitifIn19LHsiaWQiOiJOMDQiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBcmUgeW91IGFsbGVyZ2ljIHRvIGFueSBmb29kcz8iLCJhciI6Iti52YbYr9mDINit2LPYp9iz2YrYqSDZhdmGINij2YPZhCDZhdi52YrZhtifIn19LHsiaWQiOiJOMDUiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBcmUgeW91IGN1cnJlbnRseSB0YWtpbmcgYW55IG1lZGljYXRpb25zIG9yIHN1cHBsZW1lbnRzPyIsImFyIjoi2KjYqtiz2KrYrtiv2YUg2KPYr9mI2YrYqSDYo9mIINmF2YPZhdmE2KfYqiDYrdin2YTZitmL2KfYnyJ9fSx7ImlkIjoiTjA2Iiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IlRlbGwgdXMgd2hhdCBhIHR5cGljYWwgZGF5IG9mIGVhdGluZyBsb29rcyBsaWtlIGZvciB5b3UuIiwiYXIiOiLYp9it2YPZitmE2Yog2YrZiNmFINij2YPZhNmDINin2YTZhdi52KrYp9ivINi52KjYp9ix2Kkg2LnZhiDYpdmK2YfYnyJ9fSx7ImlkIjoiTjA3Lm1lYWxfY291bnQiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibWVhbENvdW50IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkhvdyBtYW55IG1lYWxzIHdvdWxkIHlvdSBsaWtlIHRvIGVhdCBwZXIgZGF5PyIsImFyIjoi2K3Yp9io2Kgg2KrYp9mD2YQg2YPYp9mFINmI2KzYqNipINmB2Yog2KfZhNmK2YjZhdifIn0sImNob2ljZXMiOlsiMiIsIjMiLCI0IiwiNSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMiBtZWFscyIsImFyIjoi2YjYrNio2KrZitmGIn0seyJlbiI6IjMgbWVhbHMiLCJhciI6IjMg2YjYrNio2KfYqiJ9LHsiZW4iOiI0IG1lYWxzIiwiYXIiOiI0INmI2KzYqNin2KoifSx7ImVuIjoiNSBtZWFscyIsImFyIjoiNSDZiNis2KjYp9iqIn1dfSx7ImlkIjoiTjA3LnRyYWluaW5nX3RpbWluZyIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJkZXJpdmVkQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkFmdGVyIHdoaWNoIG1lYWwgd291bGQgeW91IGxpa2UgdG8gdHJhaW4/IiwiYXIiOiLYqtit2Kgg2KrZhdix2YrZhtmDINmK2YPZiNmGINio2LnYryDYp9mE2YjYrNio2Kkg2KfZhNmD2KfZhdifIn0sImNob2ljZXMiOlsibWVhbC0xIiwibWVhbC0yIiwibWVhbC0zIiwibWVhbC00IiwibWVhbC01IiwiYmVmb3JlLWZpcnN0Iiwibm8tZml4ZWQtdGltZSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkFmdGVyIG1lYWwge251bWJlcn0iLCJhciI6Itin2YTZiNis2KjYqSDYsdmC2YUge251bWJlcn0ifSx7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkJlZm9yZSB0aGUgZmlyc3QgbWVhbCIsImFyIjoi2YLYqNmEINij2YjZhCDZiNis2KjYqSJ9LHsiZW4iOiJJIGRvbid0IGhhdmUgYSBmaXhlZCB0aW1lIiwiYXIiOiLZhdi52YbYr9mK2LQg2YXZiti52KfYryDYq9in2KjYqiJ9XSwiZGVyaXZlZE9wdGlvbnMiOnsic291cmNlUXVlc3Rpb25JZCI6Ik4wNy5tZWFsX2NvdW50IiwiZml4ZWRDaG9pY2VzIjpbImJlZm9yZS1maXJzdCIsIm5vLWZpeGVkLXRpbWUiXX19LHsiaWQiOiJOMDgiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXTigJlzIHlvdXIgZm9vZCBidWRnZXQ/IiwiYXIiOiLZhdmK2LLYp9mG2YrYqtmDINmE2YTYo9mD2YQg2LnYp9mF2YTYqSDYpdiy2KfZitifIn0sImNob2ljZXMiOlsibG93IiwibWVkaXVtIiwiaGlnaCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiTG93IGJ1ZGdldCIsImFyIjoi2YXZitiy2KfZhtmK2Kkg2YLZhNmK2YTYqSJ9LHsiZW4iOiJNZWRpdW0gYnVkZ2V0IiwiYXIiOiLZhdmK2LLYp9mG2YrYqSDZhdiq2YjYs9i32KkifSx7ImVuIjoiSGlnaCBidWRnZXQiLCJhciI6ItmF2YrYstin2YbZitipINi52KfZhNmK2KkifV19LHsiaWQiOiJOMDguZm9vZHMiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibXVsdGlDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdOKAmXMgeW91ciBmb29kIGJ1ZGdldD8iLCJhciI6ItmF2YrYstin2YbZitiq2YMg2YTZhNij2YPZhCDYudin2YXZhNipINil2LLYp9mK2J8ifSwiY2hvaWNlcyI6WyJsb3c6Y290dGFnZS1jaGVlc2UiLCJsb3c6cGxhbnQtcHJvdGVpbiIsImxvdzplZ2dzIiwibG93OmJhbGFkaS1icmVhZCIsIm1lZGl1bTplZ2dzIiwibWVkaXVtOmNoaWNrZW4iLCJtZWRpdW06bWVhdCIsIm1lZGl1bTp0b2FzdCIsIm1lZGl1bTpmaXNoIiwiaGlnaDpzYWxtb24iLCJoaWdoOnNtb2tlZC10dXJrZXkiLCJoaWdoOnN0ZWFrIiwiaGlnaDpyaWJleWUiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IkNvdHRhZ2UgY2hlZXNlIiwiYXIiOiLYrNio2YbYqSDZgtix2YrYtCJ9LHsiZW4iOiJQbGFudCBwcm90ZWluIiwiYXIiOiLYqNix2YjYqtmK2YYg2YbYqNin2KrZiiJ9LHsiZW4iOiJFZ2dzIiwiYXIiOiLYqNmK2LYifSx7ImVuIjoiQmFsYWRpIGJyZWFkIiwiYXIiOiLYudmK2LQg2KjZhNiv2YoifSx7ImVuIjoiRWdncyIsImFyIjoi2KjZiti2In0seyJlbiI6IkNoaWNrZW4iLCJhciI6ItmB2LHYp9iuIn0seyJlbiI6Ik1lYXQiLCJhciI6ItmE2K3ZhdipIn0seyJlbiI6IlRvYXN0IiwiYXIiOiLYqtmI2LPYqiJ9LHsiZW4iOiJGaXNoIiwiYXIiOiLYs9mF2YMifSx7ImVuIjoiU2FsbW9uIiwiYXIiOiLYs9in2YTZhdmI2YYifSx7ImVuIjoiU21va2VkIHR1cmtleSIsImFyIjoi2KrYsdmD2Yog2YXYr9iu2YYifSx7ImVuIjoiU3RlYWsiLCJhciI6Itiz2KrZitmDIn0seyJlbiI6IlJpYmV5ZSIsImFyIjoi2LHZitioINii2YoifV0sIndoZW4iOnsibW9kZSI6ImFueSIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJOMDgiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjoibG93In0seyJxdWVzdGlvbklkIjoiTjA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6Im1lZGl1bSJ9LHsicXVlc3Rpb25JZCI6Ik4wOCIsIm9wZXJhdG9yIjoiZXF1YWxzIiwidmFsdWUiOiJoaWdoIn1dfX0seyJpZCI6Ik4wOSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoaWNoIGZvb2RzIGRvIHlvdSBsaWtlIG1vc3QgYW5kIGRpc2xpa2UgbW9zdD8iLCJhciI6Itil2YrZhyDYo9mD2KrYsSDYo9mD2YQg2KjYqtit2KjZhyDZiNil2YrZhyDYo9mD2KrYsSDYo9mD2YQg2KjYqtmD2LHZh9mH2J8ifX0seyJpZCI6Ik4xMCIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldvdWxkIHlvdSByYXRoZXIgd2VpZ2ggZm9vZCBiZWZvcmUgb3IgYWZ0ZXIgY29va2luZz8iLCJhciI6Itiq2K3YqCDYqtmI2LLZhiDYo9mD2YTZgyDZgtio2YQg2KfZhNi32KjYriDZiNmE2Kcg2KjYudiv2YfYnyJ9fSx7ImlkIjoiTjExIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNsaWRlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJIb3cgaHVuZ3J5IGRvIHlvdSBmZWVsLCBmcm9tIDAgdG8gMTA/IiwiYXIiOiLYqNiq2YLZitmR2YUg2KXYrdiz2KfYs9mDINio2KfZhNis2YjYuSDZg9in2YUg2YXZhiAxMNifIn0sInZhbGlkYXRpb24iOnsibWluIjowLCJtYXgiOjEwLCJzdGVwIjoxfSwibGFiZWxzIjp7Im1pbmltdW0iOnsiZW4iOiJJIGJhcmVseSBmZWVsIGh1bmdyeSIsImFyIjoi2YXYtCDYqNis2YjYuSDYqtmC2LHZitio2YvYpyJ9LCJtaWRkbGUiOnsiZW4iOiJNb2RlcmF0ZSBodW5nZXIiLCJhciI6Itis2YjYuSDZhdiq2YjYs9i3In0sIm1heGltdW0iOnsiZW4iOiJWZXJ5IHN0cm9uZyBodW5nZXIiLCJhciI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9fSwiZmVlZGJhY2tCYW5kcyI6W3sibWluIjowLCJtYXgiOjIsInRleHQiOiLYpdit2LPYp9izINmC2YTZitmEINis2K/Zi9inINio2KfZhNis2YjYuSJ9LHsibWluIjozLCJtYXgiOjQsInRleHQiOiLYrNmI2Lkg2K7ZgdmK2YEifSx7Im1pbiI6NSwibWF4Ijo2LCJ0ZXh0Ijoi2KzZiNi5INmF2KrZiNiz2LcifSx7Im1pbiI6NywibWF4Ijo4LCJ0ZXh0Ijoi2KzZiNi5INmF2LHYqtmB2LkifSx7Im1pbiI6OSwibWF4IjoxMCwidGV4dCI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9XX0seyJpZCI6Ik4xMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJpbWFnZUNob2ljZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJDaG9vc2UgdGhlIGJvZHktZmF0IHJlZmVyZW5jZSB0aGF0IG1vc3QgY2xvc2VseSByZXNlbWJsZXMgeW91ciBib2R5IHNoYXBlLiIsImFyIjoi2KfYrtiq2KfYsSDYo9mC2LHYqCDZhtiz2KjYqSDYr9mH2YjZhiDZhNi02YPZhCDYrNiz2YXZgyJ9LCJjaG9pY2VzIjpbIm1hbGUtMTAiLCJtYWxlLTEyIiwibWFsZS0xNSIsIm1hbGUtMTgiLCJtYWxlLTIwIiwibWFsZS0yMiIsIm1hbGUtMjUiLCJtYWxlLTI4IiwibWFsZS0zMCIsIm1hbGUtMzIiLCJtYWxlLTM1IiwibWFsZS00MCIsImZlbWFsZS0xOCIsImZlbWFsZS0yMCIsImZlbWFsZS0yMiIsImZlbWFsZS0yNSIsImZlbWFsZS0yOCIsImZlbWFsZS0zMCIsImZlbWFsZS0zMiIsImZlbWFsZS0zNSIsImZlbWFsZS0zOCIsImZlbWFsZS00MCIsImZlbWFsZS00MiIsImZlbWFsZS00NSIsImZlbWFsZS01MCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMTAlIiwiYXIiOiIxMCUifSx7ImVuIjoiMTIlIiwiYXIiOiIxMiUifSx7ImVuIjoiMTUlIiwiYXIiOiIxNSUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiMzglIiwiYXIiOiIzOCUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiNDIlIiwiYXIiOiI0MiUifSx7ImVuIjoiNDUlIiwiYXIiOiI0NSUifSx7ImVuIjoiNTAlIiwiYXIiOiI1MCUifV0sImFzc2V0UmVmZXJlbmNlcyI6WyIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0xMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTE1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yMC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMjUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMzIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0zNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTQwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0xOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0yNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0zMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMzUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTM4LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS00MC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtNDIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTQ1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS01MC53ZWJwIl19XSwiZGVhZGxpbmVEYXlzIjozLCJjb3B5U3RhdHVzIjoiZHJhZnQifQ==','base64'),'UTF8')::jsonb;
 updated_starter jsonb:=pg_catalog.convert_from(pg_catalog.decode('eyJ0aXRsZSI6eyJlbiI6IllvdXIgRmlyc3QgU3RlcCIsImFyIjoi2K7Yt9mI2KrZgyDYp9mE2KPZiNmE2YkifSwic2VjdGlvbnMiOlt7ImlkIjoiYmFzaWMiLCJ0aXRsZSI6eyJlbiI6IkJhc2ljIEluZm9ybWF0aW9uIiwiYXIiOiLYp9mE2KjZitin2YbYp9iqINin2YTYo9iz2KfYs9mK2KkifX0seyJpZCI6InRyYWluaW5nIiwidGl0bGUiOnsiZW4iOiJUcmFpbmluZyIsImFyIjoi2KfZhNiq2YXYsdmK2YYifX0seyJpZCI6Im51dHJpdGlvbiIsInRpdGxlIjp7ImVuIjoiTnV0cml0aW9uIiwiYXIiOiLYp9mE2KrYutiw2YrYqSJ9fV0sInF1ZXN0aW9ucyI6W3siaWQiOiJCMDEiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJwcm9maWxlVGV4dCIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJGdWxsIG5hbWUgKHRocmVlIHBhcnRzKSIsImFyIjoi2KfZhNin2LPZhSDYp9mE2KvZhNin2KvZiiJ9LCJwcm9maWxlRmllbGQiOiJmdWxsTmFtZSJ9LHsiaWQiOiJCMDIiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJjb21wdXRlZEFnZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBZ2UiLCJhciI6Itin2YTYudmF2LEifSwiZGF0ZU9mQmlydGhGaWVsZCI6ImRhdGVPZkJpcnRoIn0seyJpZCI6IkIwMyIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IGhhdmUgYW55IGNocm9uaWMgY29uZGl0aW9ucz8iLCJhciI6Iti52YbYr9mDINij2Yog2KPZhdix2KfYtiDZhdiy2YXZhtip2J8ifX0seyJpZCI6IkIwNCIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6Im51bWJlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgY3VycmVudCB3ZWlnaHQ/IiwiYXIiOiLZiNiy2YbZgyDYp9mE2K3Yp9mE2Yog2YPYp9mF2J8ifSwidW5pdCI6eyJlbiI6ImtnIiwiYXIiOiJrZyJ9LCJ2YWxpZGF0aW9uIjp7Im1pbiI6MSwibWF4IjozMDAsInN0ZXAiOjAuMX19LHsiaWQiOiJCMDUiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoYXQgaXMgeW91ciBvY2N1cGF0aW9uPyIsImFyIjoi2KXZitmHINmI2LjZitmB2KrZg9ifIn19LHsiaWQiOiJCMDYiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6dHJ1ZSwibGFiZWwiOnsiZW4iOiJHZW5kZXIiLCJhciI6Itin2YTZhtmI2LkifSwicHJpdmFjeSI6InBlcnNvbmFsIiwiY2hvaWNlcyI6WyJtYWxlIiwiZmVtYWxlIl0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiJNYWxlIiwiYXIiOiLYsNmD2LEifSx7ImVuIjoiRmVtYWxlIiwiYXIiOiLYo9mG2KvZiSJ9XSwicHVycG9zZSI6Im4xMi1zZXJpZXMifSx7ImlkIjoiVDAxIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgbmVhci10ZXJtIGdvYWw/IiwiYXIiOiLYpdmK2Ycg2YfYr9mB2YMg2LnZhNmJINin2YTZhdiz2KrZiNmJINin2YTZgtix2YrYqNifIn19LHsiaWQiOiJUMDIiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJib29sZWFuIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkRvIHlvdSBoYXZlIGFueSBpbmp1cmllcz8iLCJhciI6Iti52YbYr9mDINij2Yog2KXYtdin2KjYqdifIn19LHsiaWQiOiJUMDMiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiSG93IG1hbnkgZGF5cyBhIHdlZWsgd291bGQgeW91IGxpa2UgdG8gdHJhaW4/IiwiYXIiOiLYrdin2KjYqCDYqtiq2YXYsdmGINmD2KfZhSDZitmI2YUg2YHZiiDYp9mE2KPYs9io2YjYudifIn0sImNob2ljZXMiOlsiMiIsIjMiLCI0IiwiNSIsIjYiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IjIgZGF5cyIsImFyIjoiMiJ9LHsiZW4iOiIzIGRheXMiLCJhciI6IjMifSx7ImVuIjoiNCBkYXlzIiwiYXIiOiI0In0seyJlbiI6IjUgZGF5cyIsImFyIjoiNSJ9LHsiZW4iOiI2IGRheXMiLCJhciI6IjYifV19LHsiaWQiOiJUMDQiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IkhvdyBtdWNoIHRpbWUgY2FuIHlvdSBzZXQgYXNpZGUgZm9yIGEgd29ya291dD8iLCJhciI6Itiq2YLYr9ixINiq2K7Ytdi1INmI2YLYqiDZgtivINil2YrZhyDZhNmE2KrZhdix2YrZhtip2J8ifX0seyJpZCI6IlQwNSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IHBsYXkgYSBzcG9ydCBpbiBhZGRpdGlvbiB0byBnb2luZyB0byB0aGUgZ3ltPyIsImFyIjoi2KjYqtmE2LnYqCDYo9mKINix2YrYp9i22Kkg2KjYrNin2YbYqCDYp9mE2KzZitmF2J8ifX0seyJpZCI6IlQwNiIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXQgZG8geW91IGNvbnNpZGVyIHlvdXIgd2VhayBwb2ludHM/IiwiYXIiOiLYtNin2YrZgSDYpdmK2Ycg2YbZgtin2Lcg2LbYudmB2YPYnyJ9fSx7ImlkIjoiVDA3Iiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGljaCBleGVyY2lzZXMgZG8geW91IGxpa2UgbW9zdCBhbmQgZGlzbGlrZSBtb3N0PyIsImFyIjoi2KXZitmHINij2YPYqtixINiq2YXYp9ix2YrZhiDYqNiq2K3YqNmH2Kcg2YjYpdmK2Ycg2KPZg9iq2LEg2KrZhdin2LHZitmGINio2KrZg9ix2YfZh9in2J8ifX0seyJpZCI6IlQwOCIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiVHJhaW5pbmcgc3BsaXQiLCJhciI6Iti52KfZitiyINmG2LjYp9mFINiq2YXYsdmK2YYg2YXYudmK2YbYnyJ9fSx7ImlkIjoiVDA4LnN5c3RlbSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiV2hhdCB0cmFpbmluZyBzcGxpdCB3b3VsZCB5b3UgbGlrZSB0byBmb2xsb3c/IiwiYXIiOiLYpdmK2Ycg2YbYuNin2YUg2KfZhNiq2YXYsdmK2YYg2KfZhNmE2Yog2K3Yp9io2Kgg2KrZhdi02Yog2LnZhNmK2YfYnyJ9LCJ3aGVuIjp7Im1vZGUiOiJhbGwiLCJjb25kaXRpb25zIjpbeyJxdWVzdGlvbklkIjoiVDA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6dHJ1ZX1dfX0seyJpZCI6Ik4wMSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdCBpcyB5b3VyIGdvYWwgZm9yIHlvdXIgbnV0cml0aW9uIHBsYW4/IiwiYXIiOiLYpdmK2Ycg2YfYr9mB2YMg2YXZhiDYp9mE2YbYuNin2YUg2KfZhNi62LDYp9im2YrYnyJ9LCJjaG9pY2VzIjpbImN1dCIsImN1dF9mYXN0IiwiYnVsayIsImJ1bGtfZmFzdCIsInJlY29tcG9zaXRpb24iXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IkZhdCBsb3NzIiwiYXIiOiLYqtmG2LTZitmBIn0seyJlbiI6IkZhc3QgZmF0IGxvc3MiLCJhciI6Itiq2YbYtNmK2YEg2LPYsdmK2LkifSx7ImVuIjoiTXVzY2xlIGdhaW4iLCJhciI6Itiq2LbYrtmK2YUifSx7ImVuIjoiRmFzdCBtdXNjbGUgZ2FpbiIsImFyIjoi2KrYttiu2YrZhSDYs9ix2YrYuSJ9LHsiZW4iOiJCb2R5IHJlY29tcG9zaXRpb24iLCJhciI6Itil2LnYp9iv2Kkg2KrYtNmD2YrZhCDYp9mE2KzYs9mFIn1dLCJvcHRpb25EZXNjcmlwdGlvbnMiOlt7ImVuIjoiRmF0IGxvc3MgYXQgYSBtb2RlcmF0ZSByYXRlIHdoaWxlIHByZXNlcnZpbmcgYXMgbXVjaCBtdXNjbGUgbWFzcyBhcyBwb3NzaWJsZS4iLCJhciI6Itiu2LPYp9ix2Kkg2K/Zh9mI2YYg2KjZhdi52K/ZhCDZhdiq2YjYs9i3INmF2Lkg2KfZhNit2YHYp9i4INi52YTZiSDYo9mD2KjYsSDZgtiv2LEg2YXZhdmD2YYg2YXZhiDYp9mE2YPYqtmE2Kkg2KfZhNi52LbZhNmK2KkifSx7ImVuIjoiRmFzdGVyIGZhdCBsb3NzLCB3aXRoIGEgaGlnaGVyIGNoYW5jZSBvZiBtdXNjbGUgbG9zcyBvciByZWR1Y2VkIHBlcmZvcm1hbmNlLiIsImFyIjoi2K7Ys9in2LHYqSDYr9mH2YjZhiDYqNmF2LnYr9mEINij2LPYsdi52Iwg2YXYuSDYp9it2KrZhdin2YTZitipINij2LnZhNmJINmE2YHZgtiv2KfZhiDYudi22YTYp9iqINij2Ygg2KfZhNiq2KPYq9mK2LEg2LnZhNmJINin2YTYo9iv2KfYoSJ9LHsiZW4iOiJJbmNyZWFzZSBtdXNjbGUgbWFzcyB3aGlsZSBsaW1pdGluZyBmYXQgZ2FpbiBhcyBtdWNoIGFzIHBvc3NpYmxlLiIsImFyIjoi2LLZitin2K/YqSDYp9mE2YPYqtmE2Kkg2KfZhNi52LbZhNmK2Kkg2YXYuSDYqtmC2YTZitmEINin2YPYqtiz2KfYqCDYp9mE2K/Zh9mI2YYg2YLYr9ixINin2YTYpdmF2YPYp9mGIn0seyJlbiI6IkluY3JlYXNlIGJvZHkgd2VpZ2h0IGFuZCBtdXNjbGUgbWFzcyBmYXN0ZXIsIHdpdGggYSBoaWdoZXIgY2hhbmNlIG9mIGdhaW5pbmcgZmF0LiIsImFyIjoi2LLZitin2K/YqSDYp9mE2YjYstmGINmI2KfZhNmD2KrZhNipINin2YTYudi22YTZitipINio2YXYudiv2YQg2KPYs9ix2LnYjCDZhdi5INin2K3YqtmF2KfZhNmK2Kkg2KfZg9iq2LPYp9ioINiv2YfZiNmGINij2YPYqtixIn0seyJlbiI6IkluY3JlYXNlIG11c2NsZSBtYXNzIHdoaWxlIHJlZHVjaW5nIGJvZHktZmF0IHBlcmNlbnRhZ2UgYXQgdGhlIHNhbWUgdGltZS4iLCJhciI6Itiy2YrYp9iv2Kkg2KfZhNmD2KrZhNipINin2YTYudi22YTZitipINmF2Lkg2KrZgtmE2YrZhCDZhtiz2KjYqSDYp9mE2K/Zh9mI2YYg2YHZiiDZhtmB2LMg2KfZhNmI2YLYqiJ9XX0seyJpZCI6Ik4wMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJudW1iZXIiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdCBpcyB5b3VyIGhlaWdodCBpbiBjZW50aW1ldGVycz8iLCJhciI6Iti32YjZhNmDINmD2KfZhSDYqNin2YTYs9mG2KrZitmF2KrYsdifIn0sInVuaXQiOnsiZW4iOiJjbSIsImFyIjoiY20ifSwidmFsaWRhdGlvbiI6eyJtaW4iOjEsIm1heCI6MzAwLCJzdGVwIjowLjF9fSx7ImlkIjoiTjAzIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiSG93IGFjdGl2ZSBhcmUgeW91IGFuZCBob3cgbXVjaCBkbyB5b3UgbW92ZSBkdXJpbmcgdGhlIGRheT8iLCJhciI6ItmF2LPYqtmI2Ykg2YbYtNin2LfZgyDZiNit2LHZg9iq2YMg2K7ZhNin2YQg2KfZhNmK2YjZhSDYudin2YXZhCDYpdiy2KfZitifIn19LHsiaWQiOiJOMDQiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBcmUgeW91IGFsbGVyZ2ljIHRvIGFueSBmb29kcz8iLCJhciI6Iti52YbYr9mDINit2LPYp9iz2YrYqSDZhdmGINij2YPZhCDZhdi52YrZhtifIn19LHsiaWQiOiJOMDUiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBcmUgeW91IGN1cnJlbnRseSB0YWtpbmcgYW55IG1lZGljYXRpb25zIG9yIHN1cHBsZW1lbnRzPyIsImFyIjoi2KjYqtiz2KrYrtiv2YUg2KPYr9mI2YrYqSDYo9mIINmF2YPZhdmE2KfYqiDYrdin2YTZitmL2KfYnyJ9fSx7ImlkIjoiTjA2Iiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IlRlbGwgdXMgd2hhdCBhIHR5cGljYWwgZGF5IG9mIGVhdGluZyBsb29rcyBsaWtlIGZvciB5b3UuIiwiYXIiOiLYp9it2YPZitmE2Yog2YrZiNmFINij2YPZhNmDINin2YTZhdi52KrYp9ivINi52KjYp9ix2Kkg2LnZhiDYpdmK2YfYnyJ9fSx7ImlkIjoiTjA3Lm1lYWxfY291bnQiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibWVhbENvdW50IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkhvdyBtYW55IG1lYWxzIHdvdWxkIHlvdSBsaWtlIHRvIGVhdCBwZXIgZGF5PyIsImFyIjoi2K3Yp9io2Kgg2KrYp9mD2YQg2YPYp9mFINmI2KzYqNipINmB2Yog2KfZhNmK2YjZhdifIn0sImNob2ljZXMiOlsiMiIsIjMiLCI0IiwiNSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMiBtZWFscyIsImFyIjoi2YjYrNio2KrZitmGIn0seyJlbiI6IjMgbWVhbHMiLCJhciI6IjMg2YjYrNio2KfYqiJ9LHsiZW4iOiI0IG1lYWxzIiwiYXIiOiI0INmI2KzYqNin2KoifSx7ImVuIjoiNSBtZWFscyIsImFyIjoiNSDZiNis2KjYp9iqIn1dfSx7ImlkIjoiTjA3LnRyYWluaW5nX3RpbWluZyIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJkZXJpdmVkQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkFmdGVyIHdoaWNoIG1lYWwgd291bGQgeW91IGxpa2UgdG8gdHJhaW4/IiwiYXIiOiLYqtit2Kgg2KrZhdix2YrZhtmDINmK2YPZiNmGINio2LnYryDYp9mE2YjYrNio2Kkg2KfZhNmD2KfZhdifIn0sImNob2ljZXMiOlsibWVhbC0xIiwibWVhbC0yIiwibWVhbC0zIiwibWVhbC00IiwibWVhbC01IiwiYmVmb3JlLWZpcnN0Iiwibm8tZml4ZWQtdGltZSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkFmdGVyIG1lYWwge251bWJlcn0iLCJhciI6Itin2YTZiNis2KjYqSDYsdmC2YUge251bWJlcn0ifSx7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkJlZm9yZSB0aGUgZmlyc3QgbWVhbCIsImFyIjoi2YLYqNmEINij2YjZhCDZiNis2KjYqSJ9LHsiZW4iOiJJIGRvbid0IGhhdmUgYSBmaXhlZCB0aW1lIiwiYXIiOiLZhdi52YbYr9mK2LQg2YXZiti52KfYryDYq9in2KjYqiJ9XSwiZGVyaXZlZE9wdGlvbnMiOnsic291cmNlUXVlc3Rpb25JZCI6Ik4wNy5tZWFsX2NvdW50IiwiZml4ZWRDaG9pY2VzIjpbImJlZm9yZS1maXJzdCIsIm5vLWZpeGVkLXRpbWUiXX19LHsiaWQiOiJOMDgiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXTigJlzIHlvdXIgZm9vZCBidWRnZXQ/IiwiYXIiOiLZhdmK2LLYp9mG2YrYqtmDINmE2YTYo9mD2YQg2LnYp9mF2YTYqSDYpdiy2KfZitifIn0sImNob2ljZXMiOlsibG93IiwibWVkaXVtIiwiaGlnaCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiTG93IGJ1ZGdldCIsImFyIjoi2YXZitiy2KfZhtmK2Kkg2YLZhNmK2YTYqSJ9LHsiZW4iOiJNZWRpdW0gYnVkZ2V0IiwiYXIiOiLZhdmK2LLYp9mG2YrYqSDZhdiq2YjYs9i32KkifSx7ImVuIjoiSGlnaCBidWRnZXQiLCJhciI6ItmF2YrYstin2YbZitipINi52KfZhNmK2KkifV19LHsiaWQiOiJOMDguZm9vZHMiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibXVsdGlDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdOKAmXMgeW91ciBmb29kIGJ1ZGdldD8iLCJhciI6ItmF2YrYstin2YbZitiq2YMg2YTZhNij2YPZhCDYudin2YXZhNipINil2LLYp9mK2J8ifSwiY2hvaWNlcyI6WyJsb3c6Y290dGFnZS1jaGVlc2UiLCJsb3c6cGxhbnQtcHJvdGVpbiIsImxvdzplZ2dzIiwibG93OmJhbGFkaS1icmVhZCIsIm1lZGl1bTplZ2dzIiwibWVkaXVtOmNoaWNrZW4iLCJtZWRpdW06bWVhdCIsIm1lZGl1bTp0b2FzdCIsIm1lZGl1bTpmaXNoIiwiaGlnaDpzYWxtb24iLCJoaWdoOnNtb2tlZC10dXJrZXkiLCJoaWdoOnN0ZWFrIiwiaGlnaDpyaWJleWUiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IkNvdHRhZ2UgY2hlZXNlIiwiYXIiOiLYrNio2YbYqSDZgtix2YrYtCJ9LHsiZW4iOiJQbGFudCBwcm90ZWluIiwiYXIiOiLYqNix2YjYqtmK2YYg2YbYqNin2KrZiiJ9LHsiZW4iOiJFZ2dzIiwiYXIiOiLYqNmK2LYifSx7ImVuIjoiQmFsYWRpIGJyZWFkIiwiYXIiOiLYudmK2LQg2KjZhNiv2YoifSx7ImVuIjoiRWdncyIsImFyIjoi2KjZiti2In0seyJlbiI6IkNoaWNrZW4iLCJhciI6ItmB2LHYp9iuIn0seyJlbiI6Ik1lYXQiLCJhciI6ItmE2K3ZhdipIn0seyJlbiI6IlRvYXN0IiwiYXIiOiLYqtmI2LPYqiJ9LHsiZW4iOiJGaXNoIiwiYXIiOiLYs9mF2YMifSx7ImVuIjoiU2FsbW9uIiwiYXIiOiLYs9in2YTZhdmI2YYifSx7ImVuIjoiU21va2VkIHR1cmtleSIsImFyIjoi2KrYsdmD2Yog2YXYr9iu2YYifSx7ImVuIjoiU3RlYWsiLCJhciI6Itiz2KrZitmDIn0seyJlbiI6IlJpYmV5ZSIsImFyIjoi2LHZitioINii2YoifV0sIndoZW4iOnsibW9kZSI6ImFueSIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJOMDgiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjoibG93In0seyJxdWVzdGlvbklkIjoiTjA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6Im1lZGl1bSJ9LHsicXVlc3Rpb25JZCI6Ik4wOCIsIm9wZXJhdG9yIjoiZXF1YWxzIiwidmFsdWUiOiJoaWdoIn1dfX0seyJpZCI6Ik4wOSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoaWNoIGZvb2RzIGRvIHlvdSBsaWtlIG1vc3QgYW5kIGRpc2xpa2UgbW9zdD8iLCJhciI6Itil2YrZhyDYo9mD2KrYsSDYo9mD2YQg2KjYqtit2KjZhyDZiNil2YrZhyDYo9mD2KrYsSDYo9mD2YQg2KjYqtmD2LHZh9mH2J8ifX0seyJpZCI6Ik4xMCIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldvdWxkIHlvdSByYXRoZXIgd2VpZ2ggZm9vZCBiZWZvcmUgb3IgYWZ0ZXIgY29va2luZz8iLCJhciI6Itiq2K3YqCDYqtmI2LLZhiDYo9mD2YTZgyDZgtio2YQg2KfZhNi32KjYriDZiNmE2Kcg2KjYudiv2YfYnyJ9fSx7ImlkIjoiTjExIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNsaWRlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJIb3cgaHVuZ3J5IGRvIHlvdSBmZWVsLCBmcm9tIDAgdG8gMTA/IiwiYXIiOiLYqNiq2YLZitmR2YUg2KXYrdiz2KfYs9mDINio2KfZhNis2YjYuSDZg9in2YUg2YXZhiAxMNifIn0sInZhbGlkYXRpb24iOnsibWluIjowLCJtYXgiOjEwLCJzdGVwIjoxfSwibGFiZWxzIjp7Im1pbmltdW0iOnsiZW4iOiJJIGJhcmVseSBmZWVsIGh1bmdyeSIsImFyIjoi2YXYtCDYqNis2YjYuSDYqtmC2LHZitio2YvYpyJ9LCJtaWRkbGUiOnsiZW4iOiJNb2RlcmF0ZSBodW5nZXIiLCJhciI6Itis2YjYuSDZhdiq2YjYs9i3In0sIm1heGltdW0iOnsiZW4iOiJWZXJ5IHN0cm9uZyBodW5nZXIiLCJhciI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9fSwiZmVlZGJhY2tCYW5kcyI6W3sibWluIjowLCJtYXgiOjIsInRleHQiOiLYpdit2LPYp9izINmC2YTZitmEINis2K/Zi9inINio2KfZhNis2YjYuSJ9LHsibWluIjozLCJtYXgiOjQsInRleHQiOiLYrNmI2Lkg2K7ZgdmK2YEifSx7Im1pbiI6NSwibWF4Ijo2LCJ0ZXh0Ijoi2KzZiNi5INmF2KrZiNiz2LcifSx7Im1pbiI6NywibWF4Ijo4LCJ0ZXh0Ijoi2KzZiNi5INmF2LHYqtmB2LkifSx7Im1pbiI6OSwibWF4IjoxMCwidGV4dCI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9XX0seyJpZCI6Ik4xMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJpbWFnZUNob2ljZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJDaG9vc2UgdGhlIGJvZHktZmF0IHJlZmVyZW5jZSB0aGF0IG1vc3QgY2xvc2VseSByZXNlbWJsZXMgeW91ciBib2R5IHNoYXBlLiIsImFyIjoi2KfYrtiq2KfYsSDYo9mC2LHYqCDZhtiz2KjYqSDYr9mH2YjZhiDZhNi02YPZhCDYrNiz2YXZgyJ9LCJjaG9pY2VzIjpbIm1hbGUtMTAiLCJtYWxlLTEyIiwibWFsZS0xNSIsIm1hbGUtMTgiLCJtYWxlLTIwIiwibWFsZS0yMiIsIm1hbGUtMjUiLCJtYWxlLTI4IiwibWFsZS0zMCIsIm1hbGUtMzIiLCJtYWxlLTM1IiwibWFsZS00MCIsImZlbWFsZS0xOCIsImZlbWFsZS0yMCIsImZlbWFsZS0yMiIsImZlbWFsZS0yNSIsImZlbWFsZS0yOCIsImZlbWFsZS0zMCIsImZlbWFsZS0zMiIsImZlbWFsZS0zNSIsImZlbWFsZS0zOCIsImZlbWFsZS00MCIsImZlbWFsZS00MiIsImZlbWFsZS00NSIsImZlbWFsZS01MCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMTAlIiwiYXIiOiIxMCUifSx7ImVuIjoiMTIlIiwiYXIiOiIxMiUifSx7ImVuIjoiMTUlIiwiYXIiOiIxNSUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiMzglIiwiYXIiOiIzOCUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiNDIlIiwiYXIiOiI0MiUifSx7ImVuIjoiNDUlIiwiYXIiOiI0NSUifSx7ImVuIjoiNTAlIiwiYXIiOiI1MCUifV0sImFzc2V0UmVmZXJlbmNlcyI6WyIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0xMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTE1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yMC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMjUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMzIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0zNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTQwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0xOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0yNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0zMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMzUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTM4LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS00MC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtNDIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTQ1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS01MC53ZWJwIl19XSwiZGVhZGxpbmVEYXlzIjozLCJjb3B5U3RhdHVzIjoiZHJhZnQifQ==','base64'),'UTF8')::jsonb;
begin
 update public.form_versions v set definition=updated_starter from app_private.workspace_onboarding_provisioning marker
 where marker.workspace_id=v.workspace_id and marker.first_form_id=v.form_id and v.version_number=1 and v.status='draft' and v.definition=previous_starter
;
end
$migration$;

create or replace function app_private.ensure_default_onboarding_form(
  p_workspace_id uuid, p_actor_user_id uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  selected_form uuid;
  new_form uuid;
  marker_exists boolean;
  designation_exists boolean;
  starter_definition jsonb := pg_catalog.convert_from(
    pg_catalog.decode('eyJ0aXRsZSI6eyJlbiI6IllvdXIgRmlyc3QgU3RlcCIsImFyIjoi2K7Yt9mI2KrZgyDYp9mE2KPZiNmE2YkifSwic2VjdGlvbnMiOlt7ImlkIjoiYmFzaWMiLCJ0aXRsZSI6eyJlbiI6IkJhc2ljIEluZm9ybWF0aW9uIiwiYXIiOiLYp9mE2KjZitin2YbYp9iqINin2YTYo9iz2KfYs9mK2KkifX0seyJpZCI6InRyYWluaW5nIiwidGl0bGUiOnsiZW4iOiJUcmFpbmluZyIsImFyIjoi2KfZhNiq2YXYsdmK2YYifX0seyJpZCI6Im51dHJpdGlvbiIsInRpdGxlIjp7ImVuIjoiTnV0cml0aW9uIiwiYXIiOiLYp9mE2KrYutiw2YrYqSJ9fV0sInF1ZXN0aW9ucyI6W3siaWQiOiJCMDEiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJwcm9maWxlVGV4dCIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJGdWxsIG5hbWUgKHRocmVlIHBhcnRzKSIsImFyIjoi2KfZhNin2LPZhSDYp9mE2KvZhNin2KvZiiJ9LCJwcm9maWxlRmllbGQiOiJmdWxsTmFtZSJ9LHsiaWQiOiJCMDIiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJjb21wdXRlZEFnZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBZ2UiLCJhciI6Itin2YTYudmF2LEifSwiZGF0ZU9mQmlydGhGaWVsZCI6ImRhdGVPZkJpcnRoIn0seyJpZCI6IkIwMyIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IGhhdmUgYW55IGNocm9uaWMgY29uZGl0aW9ucz8iLCJhciI6Iti52YbYr9mDINij2Yog2KPZhdix2KfYtiDZhdiy2YXZhtip2J8ifX0seyJpZCI6IkIwNCIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6Im51bWJlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgY3VycmVudCB3ZWlnaHQ/IiwiYXIiOiLZiNiy2YbZgyDYp9mE2K3Yp9mE2Yog2YPYp9mF2J8ifSwidW5pdCI6eyJlbiI6ImtnIiwiYXIiOiJrZyJ9LCJ2YWxpZGF0aW9uIjp7Im1pbiI6MSwibWF4IjozMDAsInN0ZXAiOjAuMX19LHsiaWQiOiJCMDUiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoYXQgaXMgeW91ciBvY2N1cGF0aW9uPyIsImFyIjoi2KXZitmHINmI2LjZitmB2KrZg9ifIn19LHsiaWQiOiJCMDYiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6dHJ1ZSwibGFiZWwiOnsiZW4iOiJHZW5kZXIiLCJhciI6Itin2YTZhtmI2LkifSwicHJpdmFjeSI6InBlcnNvbmFsIiwiY2hvaWNlcyI6WyJtYWxlIiwiZmVtYWxlIl0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiJNYWxlIiwiYXIiOiLYsNmD2LEifSx7ImVuIjoiRmVtYWxlIiwiYXIiOiLYo9mG2KvZiSJ9XSwicHVycG9zZSI6Im4xMi1zZXJpZXMifSx7ImlkIjoiVDAxIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgbmVhci10ZXJtIGdvYWw/IiwiYXIiOiLYpdmK2Ycg2YfYr9mB2YMg2LnZhNmJINin2YTZhdiz2KrZiNmJINin2YTZgtix2YrYqNifIn19LHsiaWQiOiJUMDIiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJib29sZWFuIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkRvIHlvdSBoYXZlIGFueSBpbmp1cmllcz8iLCJhciI6Iti52YbYr9mDINij2Yog2KXYtdin2KjYqdifIn19LHsiaWQiOiJUMDMiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiSG93IG1hbnkgZGF5cyBhIHdlZWsgd291bGQgeW91IGxpa2UgdG8gdHJhaW4/IiwiYXIiOiLYrdin2KjYqCDYqtiq2YXYsdmGINmD2KfZhSDZitmI2YUg2YHZiiDYp9mE2KPYs9io2YjYudifIn0sImNob2ljZXMiOlsiMiIsIjMiLCI0IiwiNSIsIjYiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IjIgZGF5cyIsImFyIjoiMiJ9LHsiZW4iOiIzIGRheXMiLCJhciI6IjMifSx7ImVuIjoiNCBkYXlzIiwiYXIiOiI0In0seyJlbiI6IjUgZGF5cyIsImFyIjoiNSJ9LHsiZW4iOiI2IGRheXMiLCJhciI6IjYifV19LHsiaWQiOiJUMDQiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IkhvdyBtdWNoIHRpbWUgY2FuIHlvdSBzZXQgYXNpZGUgZm9yIGEgd29ya291dD8iLCJhciI6Itiq2YLYr9ixINiq2K7Ytdi1INmI2YLYqiDZgtivINil2YrZhyDZhNmE2KrZhdix2YrZhtip2J8ifX0seyJpZCI6IlQwNSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IHBsYXkgYSBzcG9ydCBpbiBhZGRpdGlvbiB0byBnb2luZyB0byB0aGUgZ3ltPyIsImFyIjoi2KjYqtmE2LnYqCDYo9mKINix2YrYp9i22Kkg2KjYrNin2YbYqCDYp9mE2KzZitmF2J8ifX0seyJpZCI6IlQwNiIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXQgZG8geW91IGNvbnNpZGVyIHlvdXIgd2VhayBwb2ludHM/IiwiYXIiOiLYtNin2YrZgSDYpdmK2Ycg2YbZgtin2Lcg2LbYudmB2YPYnyJ9fSx7ImlkIjoiVDA3Iiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGljaCBleGVyY2lzZXMgZG8geW91IGxpa2UgbW9zdCBhbmQgZGlzbGlrZSBtb3N0PyIsImFyIjoi2KXZitmHINij2YPYqtixINiq2YXYp9ix2YrZhiDYqNiq2K3YqNmH2Kcg2YjYpdmK2Ycg2KPZg9iq2LEg2KrZhdin2LHZitmGINio2KrZg9ix2YfZh9in2J8ifX0seyJpZCI6IlQwOCIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiVHJhaW5pbmcgc3BsaXQiLCJhciI6Iti52KfZitiyINmG2LjYp9mFINiq2YXYsdmK2YYg2YXYudmK2YbYnyJ9fSx7ImlkIjoiVDA4LnN5c3RlbSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiV2hhdCB0cmFpbmluZyBzcGxpdCB3b3VsZCB5b3UgbGlrZSB0byBmb2xsb3c/IiwiYXIiOiLYpdmK2Ycg2YbYuNin2YUg2KfZhNiq2YXYsdmK2YYg2KfZhNmE2Yog2K3Yp9io2Kgg2KrZhdi02Yog2LnZhNmK2YfYnyJ9LCJ3aGVuIjp7Im1vZGUiOiJhbGwiLCJjb25kaXRpb25zIjpbeyJxdWVzdGlvbklkIjoiVDA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6dHJ1ZX1dfX0seyJpZCI6Ik4wMSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdCBpcyB5b3VyIGdvYWwgZm9yIHlvdXIgbnV0cml0aW9uIHBsYW4/IiwiYXIiOiLYpdmK2Ycg2YfYr9mB2YMg2YXZhiDYp9mE2YbYuNin2YUg2KfZhNi62LDYp9im2YrYnyJ9LCJjaG9pY2VzIjpbImN1dCIsImN1dF9mYXN0IiwiYnVsayIsImJ1bGtfZmFzdCIsInJlY29tcG9zaXRpb24iXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IkZhdCBsb3NzIiwiYXIiOiLYqtmG2LTZitmBIn0seyJlbiI6IkZhc3QgZmF0IGxvc3MiLCJhciI6Itiq2YbYtNmK2YEg2LPYsdmK2LkifSx7ImVuIjoiTXVzY2xlIGdhaW4iLCJhciI6Itiq2LbYrtmK2YUifSx7ImVuIjoiRmFzdCBtdXNjbGUgZ2FpbiIsImFyIjoi2KrYttiu2YrZhSDYs9ix2YrYuSJ9LHsiZW4iOiJCb2R5IHJlY29tcG9zaXRpb24iLCJhciI6Itil2LnYp9iv2Kkg2KrYtNmD2YrZhCDYp9mE2KzYs9mFIn1dLCJvcHRpb25EZXNjcmlwdGlvbnMiOlt7ImVuIjoiRmF0IGxvc3MgYXQgYSBtb2RlcmF0ZSByYXRlIHdoaWxlIHByZXNlcnZpbmcgYXMgbXVjaCBtdXNjbGUgbWFzcyBhcyBwb3NzaWJsZS4iLCJhciI6Itiu2LPYp9ix2Kkg2K/Zh9mI2YYg2KjZhdi52K/ZhCDZhdiq2YjYs9i3INmF2Lkg2KfZhNit2YHYp9i4INi52YTZiSDYo9mD2KjYsSDZgtiv2LEg2YXZhdmD2YYg2YXZhiDYp9mE2YPYqtmE2Kkg2KfZhNi52LbZhNmK2KkifSx7ImVuIjoiRmFzdGVyIGZhdCBsb3NzLCB3aXRoIGEgaGlnaGVyIGNoYW5jZSBvZiBtdXNjbGUgbG9zcyBvciByZWR1Y2VkIHBlcmZvcm1hbmNlLiIsImFyIjoi2K7Ys9in2LHYqSDYr9mH2YjZhiDYqNmF2LnYr9mEINij2LPYsdi52Iwg2YXYuSDYp9it2KrZhdin2YTZitipINij2LnZhNmJINmE2YHZgtiv2KfZhiDYudi22YTYp9iqINij2Ygg2KfZhNiq2KPYq9mK2LEg2LnZhNmJINin2YTYo9iv2KfYoSJ9LHsiZW4iOiJJbmNyZWFzZSBtdXNjbGUgbWFzcyB3aGlsZSBsaW1pdGluZyBmYXQgZ2FpbiBhcyBtdWNoIGFzIHBvc3NpYmxlLiIsImFyIjoi2LLZitin2K/YqSDYp9mE2YPYqtmE2Kkg2KfZhNi52LbZhNmK2Kkg2YXYuSDYqtmC2YTZitmEINin2YPYqtiz2KfYqCDYp9mE2K/Zh9mI2YYg2YLYr9ixINin2YTYpdmF2YPYp9mGIn0seyJlbiI6IkluY3JlYXNlIGJvZHkgd2VpZ2h0IGFuZCBtdXNjbGUgbWFzcyBmYXN0ZXIsIHdpdGggYSBoaWdoZXIgY2hhbmNlIG9mIGdhaW5pbmcgZmF0LiIsImFyIjoi2LLZitin2K/YqSDYp9mE2YjYstmGINmI2KfZhNmD2KrZhNipINin2YTYudi22YTZitipINio2YXYudiv2YQg2KPYs9ix2LnYjCDZhdi5INin2K3YqtmF2KfZhNmK2Kkg2KfZg9iq2LPYp9ioINiv2YfZiNmGINij2YPYqtixIn0seyJlbiI6IkluY3JlYXNlIG11c2NsZSBtYXNzIHdoaWxlIHJlZHVjaW5nIGJvZHktZmF0IHBlcmNlbnRhZ2UgYXQgdGhlIHNhbWUgdGltZS4iLCJhciI6Itiy2YrYp9iv2Kkg2KfZhNmD2KrZhNipINin2YTYudi22YTZitipINmF2Lkg2KrZgtmE2YrZhCDZhtiz2KjYqSDYp9mE2K/Zh9mI2YYg2YHZiiDZhtmB2LMg2KfZhNmI2YLYqiJ9XX0seyJpZCI6Ik4wMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJudW1iZXIiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdCBpcyB5b3VyIGhlaWdodCBpbiBjZW50aW1ldGVycz8iLCJhciI6Iti32YjZhNmDINmD2KfZhSDYqNin2YTYs9mG2KrZitmF2KrYsdifIn0sInVuaXQiOnsiZW4iOiJjbSIsImFyIjoiY20ifSwidmFsaWRhdGlvbiI6eyJtaW4iOjEsIm1heCI6MzAwLCJzdGVwIjowLjF9fSx7ImlkIjoiTjAzIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiSG93IGFjdGl2ZSBhcmUgeW91IGFuZCBob3cgbXVjaCBkbyB5b3UgbW92ZSBkdXJpbmcgdGhlIGRheT8iLCJhciI6ItmF2LPYqtmI2Ykg2YbYtNin2LfZgyDZiNit2LHZg9iq2YMg2K7ZhNin2YQg2KfZhNmK2YjZhSDYudin2YXZhCDYpdiy2KfZitifIn19LHsiaWQiOiJOMDQiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBcmUgeW91IGFsbGVyZ2ljIHRvIGFueSBmb29kcz8iLCJhciI6Iti52YbYr9mDINit2LPYp9iz2YrYqSDZhdmGINij2YPZhCDZhdi52YrZhtifIn19LHsiaWQiOiJOMDUiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBcmUgeW91IGN1cnJlbnRseSB0YWtpbmcgYW55IG1lZGljYXRpb25zIG9yIHN1cHBsZW1lbnRzPyIsImFyIjoi2KjYqtiz2KrYrtiv2YUg2KPYr9mI2YrYqSDYo9mIINmF2YPZhdmE2KfYqiDYrdin2YTZitmL2KfYnyJ9fSx7ImlkIjoiTjA2Iiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IlRlbGwgdXMgd2hhdCBhIHR5cGljYWwgZGF5IG9mIGVhdGluZyBsb29rcyBsaWtlIGZvciB5b3UuIiwiYXIiOiLYp9it2YPZitmE2Yog2YrZiNmFINij2YPZhNmDINin2YTZhdi52KrYp9ivINi52KjYp9ix2Kkg2LnZhiDYpdmK2YfYnyJ9fSx7ImlkIjoiTjA3Lm1lYWxfY291bnQiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibWVhbENvdW50IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkhvdyBtYW55IG1lYWxzIHdvdWxkIHlvdSBsaWtlIHRvIGVhdCBwZXIgZGF5PyIsImFyIjoi2K3Yp9io2Kgg2KrYp9mD2YQg2YPYp9mFINmI2KzYqNipINmB2Yog2KfZhNmK2YjZhdifIn0sImNob2ljZXMiOlsiMiIsIjMiLCI0IiwiNSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMiBtZWFscyIsImFyIjoi2YjYrNio2KrZitmGIn0seyJlbiI6IjMgbWVhbHMiLCJhciI6IjMg2YjYrNio2KfYqiJ9LHsiZW4iOiI0IG1lYWxzIiwiYXIiOiI0INmI2KzYqNin2KoifSx7ImVuIjoiNSBtZWFscyIsImFyIjoiNSDZiNis2KjYp9iqIn1dfSx7ImlkIjoiTjA3LnRyYWluaW5nX3RpbWluZyIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJkZXJpdmVkQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkFmdGVyIHdoaWNoIG1lYWwgd291bGQgeW91IGxpa2UgdG8gdHJhaW4/IiwiYXIiOiLYqtit2Kgg2KrZhdix2YrZhtmDINmK2YPZiNmGINio2LnYryDYp9mE2YjYrNio2Kkg2KfZhNmD2KfZhdifIn0sImNob2ljZXMiOlsibWVhbC0xIiwibWVhbC0yIiwibWVhbC0zIiwibWVhbC00IiwibWVhbC01IiwiYmVmb3JlLWZpcnN0Iiwibm8tZml4ZWQtdGltZSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkFmdGVyIG1lYWwge251bWJlcn0iLCJhciI6Itin2YTZiNis2KjYqSDYsdmC2YUge251bWJlcn0ifSx7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkJlZm9yZSB0aGUgZmlyc3QgbWVhbCIsImFyIjoi2YLYqNmEINij2YjZhCDZiNis2KjYqSJ9LHsiZW4iOiJJIGRvbid0IGhhdmUgYSBmaXhlZCB0aW1lIiwiYXIiOiLZhdi52YbYr9mK2LQg2YXZiti52KfYryDYq9in2KjYqiJ9XSwiZGVyaXZlZE9wdGlvbnMiOnsic291cmNlUXVlc3Rpb25JZCI6Ik4wNy5tZWFsX2NvdW50IiwiZml4ZWRDaG9pY2VzIjpbImJlZm9yZS1maXJzdCIsIm5vLWZpeGVkLXRpbWUiXX19LHsiaWQiOiJOMDgiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXTigJlzIHlvdXIgZm9vZCBidWRnZXQ/IiwiYXIiOiLZhdmK2LLYp9mG2YrYqtmDINmE2YTYo9mD2YQg2LnYp9mF2YTYqSDYpdiy2KfZitifIn0sImNob2ljZXMiOlsibG93IiwibWVkaXVtIiwiaGlnaCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiTG93IGJ1ZGdldCIsImFyIjoi2YXZitiy2KfZhtmK2Kkg2YLZhNmK2YTYqSJ9LHsiZW4iOiJNZWRpdW0gYnVkZ2V0IiwiYXIiOiLZhdmK2LLYp9mG2YrYqSDZhdiq2YjYs9i32KkifSx7ImVuIjoiSGlnaCBidWRnZXQiLCJhciI6ItmF2YrYstin2YbZitipINi52KfZhNmK2KkifV19LHsiaWQiOiJOMDguZm9vZHMiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibXVsdGlDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdOKAmXMgeW91ciBmb29kIGJ1ZGdldD8iLCJhciI6ItmF2YrYstin2YbZitiq2YMg2YTZhNij2YPZhCDYudin2YXZhNipINil2LLYp9mK2J8ifSwiY2hvaWNlcyI6WyJsb3c6Y290dGFnZS1jaGVlc2UiLCJsb3c6cGxhbnQtcHJvdGVpbiIsImxvdzplZ2dzIiwibG93OmJhbGFkaS1icmVhZCIsIm1lZGl1bTplZ2dzIiwibWVkaXVtOmNoaWNrZW4iLCJtZWRpdW06bWVhdCIsIm1lZGl1bTp0b2FzdCIsIm1lZGl1bTpmaXNoIiwiaGlnaDpzYWxtb24iLCJoaWdoOnNtb2tlZC10dXJrZXkiLCJoaWdoOnN0ZWFrIiwiaGlnaDpyaWJleWUiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6IkNvdHRhZ2UgY2hlZXNlIiwiYXIiOiLYrNio2YbYqSDZgtix2YrYtCJ9LHsiZW4iOiJQbGFudCBwcm90ZWluIiwiYXIiOiLYqNix2YjYqtmK2YYg2YbYqNin2KrZiiJ9LHsiZW4iOiJFZ2dzIiwiYXIiOiLYqNmK2LYifSx7ImVuIjoiQmFsYWRpIGJyZWFkIiwiYXIiOiLYudmK2LQg2KjZhNiv2YoifSx7ImVuIjoiRWdncyIsImFyIjoi2KjZiti2In0seyJlbiI6IkNoaWNrZW4iLCJhciI6ItmB2LHYp9iuIn0seyJlbiI6Ik1lYXQiLCJhciI6ItmE2K3ZhdipIn0seyJlbiI6IlRvYXN0IiwiYXIiOiLYqtmI2LPYqiJ9LHsiZW4iOiJGaXNoIiwiYXIiOiLYs9mF2YMifSx7ImVuIjoiU2FsbW9uIiwiYXIiOiLYs9in2YTZhdmI2YYifSx7ImVuIjoiU21va2VkIHR1cmtleSIsImFyIjoi2KrYsdmD2Yog2YXYr9iu2YYifSx7ImVuIjoiU3RlYWsiLCJhciI6Itiz2KrZitmDIn0seyJlbiI6IlJpYmV5ZSIsImFyIjoi2LHZitioINii2YoifV0sIndoZW4iOnsibW9kZSI6ImFueSIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJOMDgiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjoibG93In0seyJxdWVzdGlvbklkIjoiTjA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6Im1lZGl1bSJ9LHsicXVlc3Rpb25JZCI6Ik4wOCIsIm9wZXJhdG9yIjoiZXF1YWxzIiwidmFsdWUiOiJoaWdoIn1dfX0seyJpZCI6Ik4wOSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoaWNoIGZvb2RzIGRvIHlvdSBsaWtlIG1vc3QgYW5kIGRpc2xpa2UgbW9zdD8iLCJhciI6Itil2YrZhyDYo9mD2KrYsSDYo9mD2YQg2KjYqtit2KjZhyDZiNil2YrZhyDYo9mD2KrYsSDYo9mD2YQg2KjYqtmD2LHZh9mH2J8ifX0seyJpZCI6Ik4xMCIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldvdWxkIHlvdSByYXRoZXIgd2VpZ2ggZm9vZCBiZWZvcmUgb3IgYWZ0ZXIgY29va2luZz8iLCJhciI6Itiq2K3YqCDYqtmI2LLZhiDYo9mD2YTZgyDZgtio2YQg2KfZhNi32KjYriDZiNmE2Kcg2KjYudiv2YfYnyJ9fSx7ImlkIjoiTjExIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNsaWRlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJIb3cgaHVuZ3J5IGRvIHlvdSBmZWVsLCBmcm9tIDAgdG8gMTA/IiwiYXIiOiLYqNiq2YLZitmR2YUg2KXYrdiz2KfYs9mDINio2KfZhNis2YjYuSDZg9in2YUg2YXZhiAxMNifIn0sInZhbGlkYXRpb24iOnsibWluIjowLCJtYXgiOjEwLCJzdGVwIjoxfSwibGFiZWxzIjp7Im1pbmltdW0iOnsiZW4iOiJJIGJhcmVseSBmZWVsIGh1bmdyeSIsImFyIjoi2YXYtCDYqNis2YjYuSDYqtmC2LHZitio2YvYpyJ9LCJtaWRkbGUiOnsiZW4iOiJNb2RlcmF0ZSBodW5nZXIiLCJhciI6Itis2YjYuSDZhdiq2YjYs9i3In0sIm1heGltdW0iOnsiZW4iOiJWZXJ5IHN0cm9uZyBodW5nZXIiLCJhciI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9fSwiZmVlZGJhY2tCYW5kcyI6W3sibWluIjowLCJtYXgiOjIsInRleHQiOiLYpdit2LPYp9izINmC2YTZitmEINis2K/Zi9inINio2KfZhNis2YjYuSJ9LHsibWluIjozLCJtYXgiOjQsInRleHQiOiLYrNmI2Lkg2K7ZgdmK2YEifSx7Im1pbiI6NSwibWF4Ijo2LCJ0ZXh0Ijoi2KzZiNi5INmF2KrZiNiz2LcifSx7Im1pbiI6NywibWF4Ijo4LCJ0ZXh0Ijoi2KzZiNi5INmF2LHYqtmB2LkifSx7Im1pbiI6OSwibWF4IjoxMCwidGV4dCI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9XX0seyJpZCI6Ik4xMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJpbWFnZUNob2ljZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJDaG9vc2UgdGhlIGJvZHktZmF0IHJlZmVyZW5jZSB0aGF0IG1vc3QgY2xvc2VseSByZXNlbWJsZXMgeW91ciBib2R5IHNoYXBlLiIsImFyIjoi2KfYrtiq2KfYsSDYo9mC2LHYqCDZhtiz2KjYqSDYr9mH2YjZhiDZhNi02YPZhCDYrNiz2YXZgyJ9LCJjaG9pY2VzIjpbIm1hbGUtMTAiLCJtYWxlLTEyIiwibWFsZS0xNSIsIm1hbGUtMTgiLCJtYWxlLTIwIiwibWFsZS0yMiIsIm1hbGUtMjUiLCJtYWxlLTI4IiwibWFsZS0zMCIsIm1hbGUtMzIiLCJtYWxlLTM1IiwibWFsZS00MCIsImZlbWFsZS0xOCIsImZlbWFsZS0yMCIsImZlbWFsZS0yMiIsImZlbWFsZS0yNSIsImZlbWFsZS0yOCIsImZlbWFsZS0zMCIsImZlbWFsZS0zMiIsImZlbWFsZS0zNSIsImZlbWFsZS0zOCIsImZlbWFsZS00MCIsImZlbWFsZS00MiIsImZlbWFsZS00NSIsImZlbWFsZS01MCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMTAlIiwiYXIiOiIxMCUifSx7ImVuIjoiMTIlIiwiYXIiOiIxMiUifSx7ImVuIjoiMTUlIiwiYXIiOiIxNSUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiMzglIiwiYXIiOiIzOCUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiNDIlIiwiYXIiOiI0MiUifSx7ImVuIjoiNDUlIiwiYXIiOiI0NSUifSx7ImVuIjoiNTAlIiwiYXIiOiI1MCUifV0sImFzc2V0UmVmZXJlbmNlcyI6WyIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0xMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTE1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yMC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMjUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMzIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0zNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTQwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0xOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0yNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0zMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMzUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTM4LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS00MC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtNDIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTQ1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS01MC53ZWJwIl19XSwiZGVhZGxpbmVEYXlzIjozLCJjb3B5U3RhdHVzIjoiZHJhZnQifQ==', 'base64'), 'UTF8'
  )::jsonb;
begin
  if p_workspace_id is null or p_actor_user_id is null
    or not exists (select 1 from public.workspaces w where w.id=p_workspace_id) then
    raise exception 'workspace required' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f15-default-onboarding:' || p_workspace_id::text,0)
  );

  select exists(select 1 from app_private.workspace_onboarding_provisioning m
    where m.workspace_id=p_workspace_id) into marker_exists;
  select d.form_id into selected_form from public.workspace_default_onboarding_forms d
    where d.workspace_id=p_workspace_id;
  designation_exists:=found;

  if not marker_exists and designation_exists then
    insert into app_private.workspace_onboarding_provisioning(workspace_id,first_form_id)
      values(p_workspace_id,selected_form) on conflict (workspace_id) do nothing;
    marker_exists:=true;
  end if;

  if marker_exists then
    if not designation_exists then return null; end if;
    if exists(
      select 1 from public.forms f
      join lateral (
        select v.status from public.form_versions v
        where v.workspace_id=f.workspace_id and v.form_id=f.id
        order by v.version_number desc limit 1
      ) current_version on true
      where f.workspace_id=p_workspace_id and f.id=selected_form
        and current_version.status in ('draft','published')
    ) then return selected_form; end if;
    return null;
  end if;

  new_form := pg_catalog.gen_random_uuid();
  insert into public.forms(id,workspace_id,name)
    values(new_form,p_workspace_id,'Your First Step');
  insert into public.form_versions(
    workspace_id,form_id,version_number,terms_policy_version,definition,status
  ) values(
    p_workspace_id,new_form,1,'f15-terms-s14-draft-2026-10-30',starter_definition,'draft'
  );
  insert into app_private.workspace_onboarding_provisioning(workspace_id,first_form_id)
    values(p_workspace_id,new_form);
  insert into public.workspace_default_onboarding_forms(workspace_id,form_id,selected_by)
    values(p_workspace_id,new_form,p_actor_user_id);
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(p_actor_user_id,'form.default_onboarding_provisioned',
      'workspace_default_onboarding_forms',new_form,p_workspace_id,
      jsonb_build_object('form_id',new_form,'version_number',1));
  return new_form;
end
$$;;
alter function app_private.ensure_default_onboarding_form(uuid,uuid) owner to postgres;
revoke all on function app_private.ensure_default_onboarding_form(uuid,uuid) from public,anon,authenticated,service_role;
