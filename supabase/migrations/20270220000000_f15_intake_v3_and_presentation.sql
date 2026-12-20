-- Forward migration: Intake v3, validated question presentation metadata,
-- custom tagInput multiChoice answers, transparent body-fat derivatives, and
-- client-safe catalog autocomplete RPC (exercises/foods name-only).
-- Never mutates published versions v1/v2/v3/v4 or existing assignment snapshots.

create or replace function app_private.f15_valid_presentation(p_pres jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  preset jsonb;
  txt jsonb;
  txt_key text;
begin
  if jsonb_typeof(p_pres) is distinct from 'object' then
    return false;
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_pres) k
    where k not in (
      'renderer','autocompleteSource','tone','pairRole','pairKey','allowCustom',
      'deselectable','presets','showInfoPopover','showImages','anatomyGenderSource',
      'seriesSource','budgetStyle','disclaimer','placeholder','helperText'
    )
  ) then
    return false;
  end if;
  if p_pres ? 'renderer' and (
    jsonb_typeof(p_pres->'renderer') is distinct from 'string'
    or (p_pres->>'renderer') not in (
      'statusPicker','dynamicGrow','numberUnit','memberSelector','radio3d',
      'timeRuler','anatomy','tagInput','chips','infoCards','heightScrubber',
      'budgetCards','segmented','amountSlider','elasticGallery','date'
    )
  ) then return false; end if;
  if p_pres ? 'autocompleteSource' and (
    jsonb_typeof(p_pres->'autocompleteSource') is distinct from 'string'
    or (p_pres->>'autocompleteSource') not in ('exercises','foods')
  ) then return false; end if;
  if p_pres ? 'tone' and (
    jsonb_typeof(p_pres->'tone') is distinct from 'string'
    or (p_pres->>'tone') not in ('neutral','positive','negative')
  ) then return false; end if;
  if p_pres ? 'pairRole' and (
    jsonb_typeof(p_pres->'pairRole') is distinct from 'string'
    or (p_pres->>'pairRole') not in ('liked','disliked')
  ) then return false; end if;
  if p_pres ? 'pairKey' and (
    jsonb_typeof(p_pres->'pairKey') is distinct from 'string'
    or (p_pres->>'pairKey') !~ '^[A-Za-z0-9_.-]{1,64}$'
  ) then return false; end if;
  if p_pres ? 'anatomyGenderSource' and (
    jsonb_typeof(p_pres->'anatomyGenderSource') is distinct from 'string'
    or (p_pres->>'anatomyGenderSource') !~ '^[A-Za-z0-9_.-]{1,64}$'
  ) then return false; end if;
  if p_pres ? 'seriesSource' and (
    jsonb_typeof(p_pres->'seriesSource') is distinct from 'string'
    or (p_pres->>'seriesSource') !~ '^[A-Za-z0-9_.-]{1,64}$'
  ) then return false; end if;
  if p_pres ? 'allowCustom' and jsonb_typeof(p_pres->'allowCustom') is distinct from 'boolean' then return false; end if;
  if p_pres ? 'deselectable' and jsonb_typeof(p_pres->'deselectable') is distinct from 'boolean' then return false; end if;
  if p_pres ? 'showInfoPopover' and jsonb_typeof(p_pres->'showInfoPopover') is distinct from 'boolean' then return false; end if;
  if p_pres ? 'showImages' and jsonb_typeof(p_pres->'showImages') is distinct from 'boolean' then return false; end if;
  if p_pres ? 'budgetStyle' and jsonb_typeof(p_pres->'budgetStyle') is distinct from 'boolean' then return false; end if;
  if p_pres ? 'presets' then
    if jsonb_typeof(p_pres->'presets') is distinct from 'array'
      or jsonb_array_length(p_pres->'presets') not between 1 and 8 then
      return false;
    end if;
    for preset in select value from jsonb_array_elements(p_pres->'presets') loop
      if jsonb_typeof(preset) is distinct from 'number' then return false; end if;
    end loop;
  end if;
  foreach txt_key in array array['disclaimer','placeholder','helperText'] loop
    if p_pres ? txt_key then
      txt := p_pres->txt_key;
      if jsonb_typeof(txt) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(txt)) <> 2
        or jsonb_typeof(txt->'en') is distinct from 'string'
        or jsonb_typeof(txt->'ar') is distinct from 'string'
        or octet_length(txt->>'en') > 4096
        or octet_length(txt->>'ar') > 4096 then
        return false;
      end if;
    end if;
  end loop;
  return true;
end
$fn$;
alter function app_private.f15_valid_presentation(jsonb) owner to postgres;
revoke all on function app_private.f15_valid_presentation(jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.f15_valid_builder_definition_flat(p_definition jsonb, p_publishing boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
      'dateOfBirthField','presentation','derivedOptions','label','optionLabels','optionDescriptions'))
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
    if question ? 'presentation' and not app_private.f15_valid_presentation(question->'presentation') then return false; end if;
    if answer_type in ('singleChoice','multiChoice','imageChoice','mealCount','derivedChoice')
      and not question ? 'choices'
      and not (answer_type='multiChoice' and coalesce((question->'presentation'->>'allowCustom')='true', false)) then return false; end if;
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
        where (a.value#>>'{}' not like '/images/body-fat/%' and a.value#>>'{}' not like '/images/body-fat-transparent/%')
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
          or octet_length(o.value->>'en')>4096 or octet_length(o.value->>'ar')>4096
          or (p_publishing and (btrim(o.value->>'en')='' or btrim(o.value->>'ar')=''))) then return false; end if;
    end if;

    if question ? 'optionDescriptions' then
      if answer_type not in ('singleChoice','multiChoice','imageChoice','derivedChoice','mealCount') then return false; end if;
      if jsonb_typeof(question->'optionDescriptions') is distinct from 'array'
        or jsonb_array_length(question->'optionDescriptions')>50
        or (question ? 'choices' and jsonb_array_length(question->'optionDescriptions')<>jsonb_array_length(question->'choices')) then return false; end if;
      if exists(select 1 from jsonb_array_elements(question->'optionDescriptions') o
        where jsonb_typeof(o.value) is distinct from 'object'
          or (select count(*) from jsonb_object_keys(o.value))<>2
          or jsonb_typeof(o.value->'en') is distinct from 'string'
          or jsonb_typeof(o.value->'ar') is distinct from 'string'
          or octet_length(o.value->>'en')>4096 or octet_length(o.value->>'ar')>4096
          or (p_publishing and (btrim(o.value->>'en')='' or btrim(o.value->>'ar')=''))) then return false; end if;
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
$function$;
alter function app_private.f15_valid_builder_definition_flat(jsonb, boolean) owner to postgres;
revoke all on function app_private.f15_valid_builder_definition_flat(jsonb, boolean) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.f15_answer_values_valid(p_snapshot jsonb, p_answers jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
      if jsonb_typeof(question->'presentation')='object' and (question->'presentation'->>'allowCustom')='true' then
        if exists(select 1 from jsonb_array_elements(answer) x(value)
          where jsonb_typeof(x.value) is distinct from 'string'
            or btrim(x.value #>> '{}')=''
            or octet_length(x.value #>> '{}')>256)
          or (select count(*) from jsonb_array_elements(answer)) <>
            (select count(distinct x.value) from jsonb_array_elements(answer) x(value)) then return false; end if;
      else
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
      end if;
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
$function$;
alter function app_private.f15_answer_values_valid(jsonb, jsonb) owner to postgres;
revoke all on function app_private.f15_answer_values_valid(jsonb, jsonb) from public, anon, authenticated, service_role;

-- Narrow client-safe catalog autocomplete RPC (id + bilingual name only).
-- Never exposes macros, staff notes, videos, or internal columns.
create or replace function public.search_client_intake_suggestions(
  p_kind text,
  p_query text default '',
  p_limit integer default 12
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  actor uuid := auth.uid();
  clean_q text := btrim(coalesce(p_query, ''));
  cap integer := least(greatest(coalesce(p_limit, 12), 1), 25);
  rows_json jsonb := '[]'::jsonb;
  allowed boolean := false;
begin
  if actor is null then
    return '[]'::jsonb;
  end if;
  if exists (
    select 1 from public.clients c
    where c.auth_user_id = actor
      and c.deactivated_at is null
      and c.deletion_state = 'active'
  ) or app_private.current_staff_role() is not null then
    allowed := true;
  end if;
  if not allowed then
    return '[]'::jsonb;
  end if;

  if p_kind = 'exercises' then
    select coalesce(jsonb_agg(item), '[]'::jsonb) into rows_json
    from (
      select jsonb_build_object(
        'id', e.id,
        'name_en', coalesce(ev.payload->>'name_en', ''),
        'name_ar', coalesce(ev.payload->>'name_ar', '')
      ) as item
      from public.exercises e
      join public.exercise_versions ev
        on ev.exercise_id = e.id and ev.version = e.current_version
      where e.lifecycle_state = 'active'
        and (
          clean_q = ''
          or coalesce(ev.payload->>'name_en', '') ilike '%' || clean_q || '%'
          or coalesce(ev.payload->>'name_ar', '') ilike '%' || clean_q || '%'
        )
        and btrim(coalesce(ev.payload->>'name_en', '')) <> ''
        and coalesce(ev.payload->>'name_en', '') !~* '^T[0-9]{3}|[0-9a-f]{8}-[0-9a-f]{4}-'
      order by coalesce(ev.payload->>'name_en', '') asc
      limit cap
    ) sub;
  elsif p_kind = 'foods' then
    select coalesce(jsonb_agg(item), '[]'::jsonb) into rows_json
    from (
      select jsonb_build_object(
        'id', f.id,
        'name_en', coalesce(fv.name_en, ''),
        'name_ar', coalesce(fv.name_ar, '')
      ) as item
      from public.foods f
      join public.food_versions fv
        on fv.food_id = f.id and fv.version = f.current_version
      where f.lifecycle_state = 'active'
        and (
          clean_q = ''
          or coalesce(fv.name_en, '') ilike '%' || clean_q || '%'
          or coalesce(fv.name_ar, '') ilike '%' || clean_q || '%'
        )
        and btrim(coalesce(fv.name_en, '')) <> ''
        and coalesce(fv.name_en, '') !~* 'PO food|[0-9a-f]{8}-[0-9a-f]{4}-'
      order by coalesce(fv.name_en, '') asc
      limit cap
    ) sub;
  end if;
  return rows_json;
end
$fn$;
alter function public.search_client_intake_suggestions(text, text, integer) owner to postgres;
revoke all on function public.search_client_intake_suggestions(text, text, integer) from public, anon, service_role;
grant execute on function public.search_client_intake_suggestions(text, text, integer) to authenticated;

-- Seed published Master Intake v3 (preserving v1 & v2 untouched)
-- and publish a new version on Cairo & Alexandria default onboarding forms.
do $do$
declare
  current_terms text := app_private.f15_latest_published_terms_version();
  master_def jsonb := pg_catalog.convert_from(
    pg_catalog.decode('ewogICJ0aXRsZSI6IHsKICAgICJlbiI6ICJZb3VyIEZpcnN0IFN0ZXAiLAogICAgImFyIjogItiu2LfZiNiq2YMg2KfZhNij2YjZhNmJIgogIH0sCiAgInNlY3Rpb25zIjogWwogICAgewogICAgICAiaWQiOiAiYmFzaWMiLAogICAgICAidGl0bGUiOiB7CiAgICAgICAgImVuIjogIkJhc2ljIEluZm9ybWF0aW9uIiwKICAgICAgICAiYXIiOiAi2KfZhNio2YrYp9mG2KfYqiDYp9mE2KPYs9in2LPZitipIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAidHJhaW5pbmciLAogICAgICAidGl0bGUiOiB7CiAgICAgICAgImVuIjogIlRyYWluaW5nIiwKICAgICAgICAiYXIiOiAi2KfZhNiq2YXYsdmK2YYiCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJudXRyaXRpb24iLAogICAgICAidGl0bGUiOiB7CiAgICAgICAgImVuIjogIk51dHJpdGlvbiIsCiAgICAgICAgImFyIjogItin2YTYqti62LDZitipIgogICAgICB9CiAgICB9CiAgXSwKICAicXVlc3Rpb25zIjogWwogICAgewogICAgICAiaWQiOiAiQjAxIiwKICAgICAgInNlY3Rpb25JZCI6ICJiYXNpYyIsCiAgICAgICJ0eXBlIjogInByb2ZpbGVUZXh0IiwKICAgICAgInJlcXVpcmVkIjogZmFsc2UsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiRnVsbCBuYW1lIiwKICAgICAgICAiYXIiOiAi2KfZhNin2LPZhSDYp9mE2KvZhNin2KvZiiIKICAgICAgfSwKICAgICAgInByb2ZpbGVGaWVsZCI6ICJmdWxsTmFtZSIKICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJCMDIiLAogICAgICAic2VjdGlvbklkIjogImJhc2ljIiwKICAgICAgInR5cGUiOiAiY29tcHV0ZWRBZ2UiLAogICAgICAicmVxdWlyZWQiOiBmYWxzZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJBZ2UiLAogICAgICAgICJhciI6ICLYp9mE2LnZhdixIgogICAgICB9LAogICAgICAiZGF0ZU9mQmlydGhGaWVsZCI6ICJkYXRlT2ZCaXJ0aCIKICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJCMDMiLAogICAgICAic2VjdGlvbklkIjogImJhc2ljIiwKICAgICAgInR5cGUiOiAiYm9vbGVhbiIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiRG8geW91IGhhdmUgYW55IGNocm9uaWMgY29uZGl0aW9ucz8iLAogICAgICAgICJhciI6ICLYudmG2K/ZgyDYo9mKINij2YXYsdin2LYg2YXYstmF2YbYqdifIgogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJzdGF0dXNQaWNrZXIiCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJCMDMuZGV0YWlscyIsCiAgICAgICJzZWN0aW9uSWQiOiAiYmFzaWMiLAogICAgICAidHlwZSI6ICJsb25nVGV4dCIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJjaGFyTGltaXQiOiAxMDAwLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIlBsZWFzZSBkZXNjcmliZSB5b3VyIGNocm9uaWMgY29uZGl0aW9ucy4iLAogICAgICAgICJhciI6ICLYp9mD2KrYqCDYqtmB2KfYtdmK2YQg2KfZhNij2YXYsdin2LYg2KfZhNmF2LLZhdmG2Kkg2KfZhNmE2Yog2LnZhtiv2YMiCiAgICAgIH0sCiAgICAgICJwcml2YWN5IjogImhlYWx0aCIsCiAgICAgICJ3aGVuIjogewogICAgICAgICJtb2RlIjogImFsbCIsCiAgICAgICAgImNvbmRpdGlvbnMiOiBbCiAgICAgICAgICB7CiAgICAgICAgICAgICJxdWVzdGlvbklkIjogIkIwMyIsCiAgICAgICAgICAgICJvcGVyYXRvciI6ICJlcXVhbHMiLAogICAgICAgICAgICAidmFsdWUiOiB0cnVlCiAgICAgICAgICB9CiAgICAgICAgXQogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJkeW5hbWljR3JvdyIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIkIwNCIsCiAgICAgICJzZWN0aW9uSWQiOiAiYmFzaWMiLAogICAgICAidHlwZSI6ICJudW1iZXIiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIldoYXQgaXMgeW91ciBjdXJyZW50IHdlaWdodD8iLAogICAgICAgICJhciI6ICLZiNiy2YbZgyDYp9mE2K3Yp9mE2Yog2YPYp9mF2J8iCiAgICAgIH0sCiAgICAgICJ1bml0IjogewogICAgICAgICJlbiI6ICJrZyIsCiAgICAgICAgImFyIjogImtnIgogICAgICB9LAogICAgICAidmFsaWRhdGlvbiI6IHsKICAgICAgICAibWluIjogMSwKICAgICAgICAibWF4IjogMzAwLAogICAgICAgICJzdGVwIjogMC4xCiAgICAgIH0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogIm51bWJlclVuaXQiCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJCMDUiLAogICAgICAic2VjdGlvbklkIjogImJhc2ljIiwKICAgICAgInR5cGUiOiAic2hvcnRUZXh0IiwKICAgICAgInJlcXVpcmVkIjogZmFsc2UsCiAgICAgICJjaGFyTGltaXQiOiAxNTAsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiV2hhdCBpcyB5b3VyIG9jY3VwYXRpb24/IiwKICAgICAgICAiYXIiOiAi2KXZitmHINmI2LjZitmB2KrZg9ifIgogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJkeW5hbWljR3JvdyIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIkIwNiIsCiAgICAgICJzZWN0aW9uSWQiOiAiYmFzaWMiLAogICAgICAidHlwZSI6ICJzaW5nbGVDaG9pY2UiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkdlbmRlciIsCiAgICAgICAgImFyIjogItin2YTZhtmI2LkiCiAgICAgIH0sCiAgICAgICJwcml2YWN5IjogInBlcnNvbmFsIiwKICAgICAgImNob2ljZXMiOiBbCiAgICAgICAgIm1hbGUiLAogICAgICAgICJmZW1hbGUiCiAgICAgIF0sCiAgICAgICJvcHRpb25MYWJlbHMiOiBbCiAgICAgICAgewogICAgICAgICAgImVuIjogIk1hbGUiLAogICAgICAgICAgImFyIjogItiw2YPYsSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJGZW1hbGUiLAogICAgICAgICAgImFyIjogItij2YbYq9mJIgogICAgICAgIH0KICAgICAgXSwKICAgICAgInB1cnBvc2UiOiAibjEyLXNlcmllcyIsCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogIm1lbWJlclNlbGVjdG9yIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiVDAyIiwKICAgICAgInNlY3Rpb25JZCI6ICJ0cmFpbmluZyIsCiAgICAgICJ0eXBlIjogImJvb2xlYW4iLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkRvIHlvdSBoYXZlIGFueSBpbmp1cmllcz8iLAogICAgICAgICJhciI6ICLYudmG2K/ZgyDYo9mKINil2LXYp9io2KnYnyIKICAgICAgfSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAic3RhdHVzUGlja2VyIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiVDAyLmRldGFpbHMiLAogICAgICAic2VjdGlvbklkIjogInRyYWluaW5nIiwKICAgICAgInR5cGUiOiAibG9uZ1RleHQiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAiY2hhckxpbWl0IjogMTAwMCwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJUZWxsIHVzIGFib3V0IHRoZSBpbmp1cnkuIiwKICAgICAgICAiYXIiOiAi2KfYrdmD2YrZhNmG2Kcg2KrZgdin2LXZitmEINin2YTYpdi12KfYqNipIgogICAgICB9LAogICAgICAicHJpdmFjeSI6ICJoZWFsdGgiLAogICAgICAid2hlbiI6IHsKICAgICAgICAibW9kZSI6ICJhbGwiLAogICAgICAgICJjb25kaXRpb25zIjogWwogICAgICAgICAgewogICAgICAgICAgICAicXVlc3Rpb25JZCI6ICJUMDIiLAogICAgICAgICAgICAib3BlcmF0b3IiOiAiZXF1YWxzIiwKICAgICAgICAgICAgInZhbHVlIjogdHJ1ZQogICAgICAgICAgfQogICAgICAgIF0KICAgICAgfSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAiZHluYW1pY0dyb3ciCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJUMDMiLAogICAgICAic2VjdGlvbklkIjogInRyYWluaW5nIiwKICAgICAgInR5cGUiOiAic2luZ2xlQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJIb3cgbWFueSBkYXlzIGEgd2VlayB3b3VsZCB5b3UgbGlrZSB0byB0cmFpbj8iLAogICAgICAgICJhciI6ICLYrdin2KjYqCDYqtiq2YXYsdmGINmD2KfZhSDZitmI2YUg2YHZiiDYp9mE2KPYs9io2YjYudifIgogICAgICB9LAogICAgICAiY2hvaWNlcyI6IFsKICAgICAgICAiMSIsCiAgICAgICAgIjIiLAogICAgICAgICIzIiwKICAgICAgICAiNCIsCiAgICAgICAgIjUiLAogICAgICAgICI2IgogICAgICBdLAogICAgICAib3B0aW9uTGFiZWxzIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIxIGRheSIsCiAgICAgICAgICAiYXIiOiAi2YrZiNmFINmI2KfYrdivIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIjIgZGF5cyIsCiAgICAgICAgICAiYXIiOiAi2YrZiNmF2YrZhiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzIGRheXMiLAogICAgICAgICAgImFyIjogIjMg2KPZitin2YUiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNCBkYXlzIiwKICAgICAgICAgICJhciI6ICI0INij2YrYp9mFIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIjUgZGF5cyIsCiAgICAgICAgICAiYXIiOiAiNSDYo9mK2KfZhSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI2IGRheXMiLAogICAgICAgICAgImFyIjogIjYg2KPZitin2YUiCiAgICAgICAgfQogICAgICBdLAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJyYWRpbzNkIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiVDA0IiwKICAgICAgInNlY3Rpb25JZCI6ICJ0cmFpbmluZyIsCiAgICAgICJ0eXBlIjogIm51bWJlciIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiSG93IG11Y2ggdGltZSBjYW4geW91IHNldCBhc2lkZSBmb3IgYSB3b3Jrb3V0PyIsCiAgICAgICAgImFyIjogItiq2YLYr9ixINiq2K7Ytdi1INmI2YLYqiDZgtivINil2YrZhyDZhNmE2KrZhdix2YrZhtip2J8iCiAgICAgIH0sCiAgICAgICJ1bml0IjogewogICAgICAgICJlbiI6ICJtaW4iLAogICAgICAgICJhciI6ICLYr9mC2YrZgtipIgogICAgICB9LAogICAgICAidmFsaWRhdGlvbiI6IHsKICAgICAgICAibWluIjogMTUsCiAgICAgICAgIm1heCI6IDE4MCwKICAgICAgICAic3RlcCI6IDUKICAgICAgfSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAidGltZVJ1bGVyIiwKICAgICAgICAicHJlc2V0cyI6IFsKICAgICAgICAgIDQ1LAogICAgICAgICAgNjAsCiAgICAgICAgICA5MCwKICAgICAgICAgIDEyMAogICAgICAgIF0KICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIlQwNSIsCiAgICAgICJzZWN0aW9uSWQiOiAidHJhaW5pbmciLAogICAgICAidHlwZSI6ICJib29sZWFuIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJEbyB5b3UgcGxheSBhIHNwb3J0IGluIGFkZGl0aW9uIHRvIGdvaW5nIHRvIHRoZSBneW0/IiwKICAgICAgICAiYXIiOiAi2KjYqtmE2LnYqCDYo9mKINix2YrYp9i22Kkg2KjYrNin2YbYqCDYp9mE2KzZitmF2J8iCiAgICAgIH0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogInN0YXR1c1BpY2tlciIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIlQwNS5zcG9ydCIsCiAgICAgICJzZWN0aW9uSWQiOiAidHJhaW5pbmciLAogICAgICAidHlwZSI6ICJzaG9ydFRleHQiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAiY2hhckxpbWl0IjogMTUwLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIldoaWNoIHNwb3J0IGRvIHlvdSBwbGF5PyIsCiAgICAgICAgImFyIjogItil2YrZhyDYp9mE2LHZitin2LbYqSDYp9mE2YTZiiDYqNiq2YTYudio2YfYp9ifIgogICAgICB9LAogICAgICAid2hlbiI6IHsKICAgICAgICAibW9kZSI6ICJhbGwiLAogICAgICAgICJjb25kaXRpb25zIjogWwogICAgICAgICAgewogICAgICAgICAgICAicXVlc3Rpb25JZCI6ICJUMDUiLAogICAgICAgICAgICAib3BlcmF0b3IiOiAiZXF1YWxzIiwKICAgICAgICAgICAgInZhbHVlIjogdHJ1ZQogICAgICAgICAgfQogICAgICAgIF0KICAgICAgfSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAiZHluYW1pY0dyb3ciCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJUMDYiLAogICAgICAic2VjdGlvbklkIjogInRyYWluaW5nIiwKICAgICAgInR5cGUiOiAibXVsdGlDaG9pY2UiLAogICAgICAicmVxdWlyZWQiOiBmYWxzZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXaGF0IGRvIHlvdSBjb25zaWRlciB5b3VyIHdlYWsgcG9pbnRzPyIsCiAgICAgICAgImFyIjogIti02KfZitmBINil2YrZhyDZhtmC2KfYtyDYtti52YHZg9ifIgogICAgICB9LAogICAgICAiY2hvaWNlcyI6IFsKICAgICAgICAiY2hlc3QiLAogICAgICAgICJmcm9udF9kZWx0cyIsCiAgICAgICAgInNpZGVfZGVsdHMiLAogICAgICAgICJyZWFyX2RlbHRzIiwKICAgICAgICAiYmljZXBzIiwKICAgICAgICAidHJpY2VwcyIsCiAgICAgICAgImZvcmVhcm1zIiwKICAgICAgICAiYWJzIiwKICAgICAgICAidHJhcHMiLAogICAgICAgICJ1cHBlcl9iYWNrIiwKICAgICAgICAibGF0cyIsCiAgICAgICAgInNwaW5hbF9lcmVjdG9ycyIsCiAgICAgICAgImdsdXRlcyIsCiAgICAgICAgImFiZHVjdG9ycyIsCiAgICAgICAgInF1YWRzIiwKICAgICAgICAiaGFtc3RyaW5ncyIsCiAgICAgICAgImFkZHVjdG9ycyIsCiAgICAgICAgImNhbHZlcyIKICAgICAgXSwKICAgICAgIm9wdGlvbkxhYmVscyI6IFsKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiQ2hlc3QiLAogICAgICAgICAgImFyIjogItin2YTYtdiv2LEiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiRnJvbnQgRGVsdHMiLAogICAgICAgICAgImFyIjogItin2YTZg9iq2YEg2KfZhNij2YXYp9mF2YoiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiU2lkZSBEZWx0cyIsCiAgICAgICAgICAiYXIiOiAi2KfZhNmD2KrZgSDYp9mE2KzYp9mG2KjZiiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJSZWFyIERlbHRzIiwKICAgICAgICAgICJhciI6ICLYp9mE2YPYqtmBINin2YTYrtmE2YHZiiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJCaWNlcHMiLAogICAgICAgICAgImFyIjogItin2YTYqNin2YrYs9mK2KjYsyIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJUcmljZXBzIiwKICAgICAgICAgICJhciI6ICLYp9mE2KrYsdin2YrYs9mK2KjYsyIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJGb3JlYXJtcyIsCiAgICAgICAgICAiYXIiOiAi2KfZhNiz2KfYudivIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkFicyAvIENvcmUiLAogICAgICAgICAgImFyIjogItin2YTYqNi32YYiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiVHJhcHMiLAogICAgICAgICAgImFyIjogItin2YTYqtix2KfYqNmK2LMiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiVXBwZXIgQmFjayIsCiAgICAgICAgICAiYXIiOiAi2KfZhNi42YfYsSDYp9mE2LnZhNmI2YoiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiTGF0cyIsCiAgICAgICAgICAiYXIiOiAi2KfZhNmF2KzZhti1ICjYp9mE2YTYp9iq2LMpIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkxvd2VyIEJhY2siLAogICAgICAgICAgImFyIjogItij2LPZgdmEINin2YTYuNmH2LEiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiR2x1dGVzIiwKICAgICAgICAgICJhciI6ICLYp9mE2KPYsdiv2KfZgSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBYmR1Y3RvcnMgLyBPdXRlciBHbHV0ZXMiLAogICAgICAgICAgImFyIjogItin2YTYrNmI2KfZhtioIC8g2KPYudmE2Ykg2KfZhNij2LHYr9in2YEiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiUXVhZHMiLAogICAgICAgICAgImFyIjogItin2YTYo9mF2KfZhdmK2KkgKNin2YTZgdiu2LApIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkhhbXN0cmluZ3MiLAogICAgICAgICAgImFyIjogItin2YTYrtmE2YHZitipICjYp9mE2YHYrtiwKSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBZGR1Y3RvcnMgLyBJbm5lciBUaGlnaCIsCiAgICAgICAgICAiYXIiOiAi2KfZhNi22KfZhdipIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkNhbHZlcyIsCiAgICAgICAgICAiYXIiOiAi2KfZhNiz2YXYp9mG2KkiCiAgICAgICAgfQogICAgICBdLAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJhbmF0b215IiwKICAgICAgICAiYW5hdG9teUdlbmRlclNvdXJjZSI6ICJCMDYiCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJUMDcubGlrZWQiLAogICAgICAic2VjdGlvbklkIjogInRyYWluaW5nIiwKICAgICAgInR5cGUiOiAibXVsdGlDaG9pY2UiLAogICAgICAicmVxdWlyZWQiOiBmYWxzZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXaGljaCBleGVyY2lzZXMgZG8geW91IGxpa2UgbW9zdD8iLAogICAgICAgICJhciI6ICLYpdmK2Ycg2KPZg9iq2LEg2KrZhdin2LHZitmGINio2KrYrdio2YfYp9ifIgogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJ0YWdJbnB1dCIsCiAgICAgICAgImF1dG9jb21wbGV0ZVNvdXJjZSI6ICJleGVyY2lzZXMiLAogICAgICAgICJ0b25lIjogInBvc2l0aXZlIiwKICAgICAgICAicGFpclJvbGUiOiAibGlrZWQiLAogICAgICAgICJwYWlyS2V5IjogIlQwNyIsCiAgICAgICAgImFsbG93Q3VzdG9tIjogdHJ1ZQogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiVDA3LmRpc2xpa2VkIiwKICAgICAgInNlY3Rpb25JZCI6ICJ0cmFpbmluZyIsCiAgICAgICJ0eXBlIjogIm11bHRpQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogZmFsc2UsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiV2hpY2ggZXhlcmNpc2VzIGRvIHlvdSBkaXNsaWtlPyIsCiAgICAgICAgImFyIjogItil2YrZhyDYp9mE2KrZhdin2LHZitmGINin2YTZhNmKINmF2LQg2KjYqtit2KjZh9in2J8iCiAgICAgIH0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogInRhZ0lucHV0IiwKICAgICAgICAiYXV0b2NvbXBsZXRlU291cmNlIjogImV4ZXJjaXNlcyIsCiAgICAgICAgInRvbmUiOiAibmVnYXRpdmUiLAogICAgICAgICJwYWlyUm9sZSI6ICJkaXNsaWtlZCIsCiAgICAgICAgInBhaXJLZXkiOiAiVDA3IiwKICAgICAgICAiYWxsb3dDdXN0b20iOiB0cnVlCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJUMDgiLAogICAgICAic2VjdGlvbklkIjogInRyYWluaW5nIiwKICAgICAgInR5cGUiOiAic2luZ2xlQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogZmFsc2UsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiRG8geW91IGhhdmUgYSBwcmVmZXJyZWQgdHJhaW5pbmcgc3BsaXQ/IiwKICAgICAgICAiYXIiOiAi2YHZiiDZhti42KfZhSDYqtmF2LHZitmGINmF2LnZitmGINit2KfYqNioINiq2YXYtNmKINi52YTZitmH2J8iCiAgICAgIH0sCiAgICAgICJjaG9pY2VzIjogWwogICAgICAgICJmdWxsX2JvZHkiLAogICAgICAgICJwcGwiLAogICAgICAgICJ1cHBlcl9sb3dlciIsCiAgICAgICAgImFudGVyaW9yX3Bvc3RlcmlvciIsCiAgICAgICAgInVwcGVyX2xvd2VyX3VwcGVyIiwKICAgICAgICAiYXJub2xkIiwKICAgICAgICAidG9yc29fbGltYnMiLAogICAgICAgICJwcGxfdWwiLAogICAgICAgICJwcGxfYXAiLAogICAgICAgICJwcGxfYXJub2xkIiwKICAgICAgICAicHBsX3RvcnNvX2xpbWJzIiwKICAgICAgICAiYXJub2xkX3VsIiwKICAgICAgICAiYXJub2xkX2FwIiwKICAgICAgICAiYXJub2xkX3RvcnNvX2xpbWJzIiwKICAgICAgICAiaG9tZV93b3Jrb3V0cyIKICAgICAgXSwKICAgICAgIm9wdGlvbkxhYmVscyI6IFsKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiRnVsbCBCb2R5IiwKICAgICAgICAgICJhciI6ICJGdWxsIEJvZHkiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiUHVzaCBQdWxsIExlZ3MgKFBQTCkiLAogICAgICAgICAgImFyIjogIlB1c2ggUHVsbCBMZWdzIChQUEwpIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIlVwcGVyIC8gTG93ZXIiLAogICAgICAgICAgImFyIjogIlVwcGVyIC8gTG93ZXIiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiQW50ZXJpb3IgLyBQb3N0ZXJpb3IiLAogICAgICAgICAgImFyIjogIkFudGVyaW9yIC8gUG9zdGVyaW9yIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIlVwcGVyIC8gTG93ZXIgLyBVcHBlciIsCiAgICAgICAgICAiYXIiOiAiVXBwZXIgLyBMb3dlciAvIFVwcGVyIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkFybm9sZCBTcGxpdCIsCiAgICAgICAgICAiYXIiOiAiQXJub2xkIFNwbGl0IgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIlRvcnNvIC8gTGltYnMiLAogICAgICAgICAgImFyIjogIlRvcnNvIC8gTGltYnMiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiUFBMIC8gVUwiLAogICAgICAgICAgImFyIjogIlBQTCAvIFVMIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIlBQTCAvIEFQIiwKICAgICAgICAgICJhciI6ICJQUEwgLyBBUCIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJQUEwgLyBBcm5vbGQiLAogICAgICAgICAgImFyIjogIlBQTCAvIEFybm9sZCIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJQUEwgLyBUb3JzbyBMaW1icyIsCiAgICAgICAgICAiYXIiOiAiUFBMIC8gVG9yc28gTGltYnMiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiQXJub2xkIC8gVUwiLAogICAgICAgICAgImFyIjogIkFybm9sZCAvIFVMIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkFybm9sZCAvIEFQIiwKICAgICAgICAgICJhciI6ICJBcm5vbGQgLyBBUCIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBcm5vbGQgLyBUb3JzbyBMaW1icyIsCiAgICAgICAgICAiYXIiOiAiQXJub2xkIC8gVG9yc28gTGltYnMiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiSG9tZSBXb3Jrb3V0cyIsCiAgICAgICAgICAiYXIiOiAiSG9tZSBXb3Jrb3V0cyIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJvcHRpb25EZXNjcmlwdGlvbnMiOiBbCiAgICAgICAgewogICAgICAgICAgImVuIjogIjMgZGF5cyBhIHdlZWs7IGVhY2ggd29ya291dCB0cmFpbnMgdGhlIGZ1bGwgYm9keSwgc28gc2Vzc2lvbnMgbWF5IHJ1biBhIGJpdCBsb25nZXIuIiwKICAgICAgICAgICJhciI6ICIzINij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDZg9mEINiq2YXYsdmK2YbYqSDZh9mG2YXYsdmR2YYg2YHZitmH2Kcg2KfZhNis2LPZhSDZg9mE2YfYjCDZgdmF2YXZg9mGINmF2K/YqSDYp9mE2KrZhdix2YrZhtipINiq2YPZiNmGINi32YjZitmE2Kkg2LTZiNmK2KkuIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIjYgZGF5cyBhIHdlZWs6IERheSAxIGNoZXN0LCBmcm9udC9zaWRlIGRlbHRzICYgdHJpY2VwczsgRGF5IDIgYmFjaywgYmljZXBzICYgcmVhciBkZWx0czsgRGF5IDMgbGVnczsgdGhlbiByZXBlYXQuIiwKICAgICAgICAgICJhciI6ICI2INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDYp9mE2YrZiNmFINin2YTYo9mI2YQg2KjZhtmF2LHZkdmGINi02YrYs9iqINmI2YPYqtmBINij2YXYp9mF2Yog2YjYrNin2YbYqNmKINmI2KrYsdin2YrYs9mK2KjYs9iMINin2YTZitmI2YUg2KfZhNiq2KfZhtmKINi22YfYsSDZiNio2KfZitiz2YrYqNizINmI2YPYqtmBINiu2YTZgdmK2Iwg2YjYp9mE2YrZiNmFINin2YTYqtin2YTYqiDYsdis2YTYjCDZiNio2YbZg9ix2LEg2KfZhNiq2YLYs9mK2YXYqS4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNCBkYXlzIGEgd2VlazogdHdvIGZ1bGwgdXBwZXItYm9keSBkYXlzIGFuZCB0d28gZnVsbCBsb3dlci1ib2R5IGRheXMuIiwKICAgICAgICAgICJhciI6ICI0INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDZitmI2YXZitmGINio2YbZhdix2ZHZhiDZgdmK2YfZhSDYp9mE2KzYstihINin2YTYudmE2YjZiiDZg9mE2Ycg2YjZitmI2YXZitmGINmE2YTYrNiy2KEg2KfZhNiz2YHZhNmKINmD2YTZhy4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNCBkYXlzIGEgd2VlazogdHdvIGRheXMgZm9jdXNlZCBvbiBhbnRlcmlvciAoZnJvbnQtY2hhaW4pIG11c2NsZXMgYW5kIHR3byBvbiBwb3N0ZXJpb3IgKGJhY2stY2hhaW4pIG11c2NsZXMuIiwKICAgICAgICAgICJhciI6ICI0INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDZitmI2YXZitmGINio2YbYsdmD2LIg2YHZitmH2YUg2LnZhNmJINin2YTYudi22YTYp9iqINin2YTYo9mF2KfZhdmK2Kkg2YXZhiDYp9mE2KzYs9mFINmI2YrZiNmF2YrZhiDYqNmG2LHZg9iyINmB2YrZh9mFINi52YTZiSDYp9mE2LnYttmE2KfYqiDYp9mE2K7ZhNmB2YrYqS4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiMyBkYXlzIGEgd2VlazogdHdvIHVwcGVyLWJvZHkgZGF5cyBhbmQgb25lIGxvd2VyLWJvZHkgZGF5LCBpZGVhbCBmb3IgZXh0cmEgdXBwZXItYm9keSBlbXBoYXNpcy4iLAogICAgICAgICAgImFyIjogIjMg2KPZitin2YUg2YHZiiDYp9mE2KPYs9io2YjYudiMINmK2YjZhdmK2YYg2YTZhNis2LLYoSDYp9mE2LnZhNmI2Yog2YjZitmI2YUg2YTZhNis2LLYoSDYp9mE2LPZgdmE2YrYjCDZiNiv2Yog2YXZhtin2LPYqNipINmE2Ygg2K3Yp9io2Kgg2KrYr9mKINiq2LHZg9mK2LIg2KPZg9io2LEg2YTYudi22YTYp9iqINin2YTYrNiy2KEg2KfZhNi52YTZiNmKLiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI2IGRheXMgYSB3ZWVrOiBEYXkgMSBjaGVzdCAmIGJhY2s7IERheSAyIHNob3VsZGVycywgYmljZXBzICYgdHJpY2VwczsgRGF5IDMgbGVnczsgdGhlbiByZXBlYXQuIiwKICAgICAgICAgICJhciI6ICI2INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDYp9mE2YrZiNmFINin2YTYo9mI2YQg2LTZitiz2Kog2YjYttmH2LHYjCDYp9mE2YrZiNmFINin2YTYqtin2YbZiiDZg9iq2YEg2YjYqNin2YrYs9mK2KjYsyDZiNiq2LHYp9mK2LPZitio2LPYjCDZiNin2YTZitmI2YUg2KfZhNiq2KfZhNiqINix2KzZhNiMINmI2KjZhtmD2LHYsSDYp9mE2KrZgtiz2YrZhdipLiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI0IGRheXMgYSB3ZWVrOiB0d28gdG9yc28gZGF5cyAoY2hlc3QsIGJhY2sgJiBzaG91bGRlcnMpIGFuZCB0d28gbGltYiBkYXlzIChsZWdzLCBiaWNlcHMgJiB0cmljZXBzKS4iLAogICAgICAgICAgImFyIjogIjQg2KPZitin2YUg2YHZiiDYp9mE2KPYs9io2YjYudiMINmK2YjZhdmK2YYg2KjZhtmF2LHZkdmGINmB2YrZh9mFINin2YTYtNmK2LPYqiDZiNin2YTYttmH2LEg2YjYp9mE2YPYqtmB2Iwg2YjZitmI2YXZitmGINio2YbZhdix2ZHZhiDZgdmK2YfZhSDYp9mE2LHYrNmEINmI2KfZhNio2KfZitiz2YrYqNizINmI2KfZhNiq2LHYp9mK2LPZitio2LMuIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIjUgZGF5cyBhIHdlZWs6IDMgUHVzaC9QdWxsL0xlZ3MgZGF5cyBmb2xsb3dlZCBieSBvbmUgZnVsbCB1cHBlci1ib2R5IGRheSBhbmQgb25lIGZ1bGwgbG93ZXItYm9keSBkYXkuIiwKICAgICAgICAgICJhciI6ICI1INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDYo9mI2YQgMyDYo9mK2KfZhSBQdXNoINmIUHVsbCDZiExlZ3PYjCDZiNio2LnYr9mH2YUg2YrZiNmFINio2YbZhdix2ZHZhiDZgdmK2Ycg2KfZhNis2LLYoSDYp9mE2LnZhNmI2Yog2YPZhNmHINmI2YrZiNmFINmE2YTYrNiy2KEg2KfZhNiz2YHZhNmKINmD2YTZhy4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNSBkYXlzIGEgd2VlazogMyBQdXNoL1B1bGwvTGVncyBkYXlzIGZvbGxvd2VkIGJ5IG9uZSBhbnRlcmlvciBkYXkgYW5kIG9uZSBwb3N0ZXJpb3IgZGF5LiIsCiAgICAgICAgICAiYXIiOiAiNSDYo9mK2KfZhSDZgdmKINin2YTYo9iz2KjZiNi52Iwg2KPZiNmEIDMg2KPZitin2YUgUHVzaCDZiFB1bGwg2YhMZWdz2Iwg2YjYqNi52K/Zh9mFINmK2YjZhSDZhNmE2LnYttmE2KfYqiDYp9mE2KPZhdin2YXZitipINmF2YYg2KfZhNis2LPZhSDZiNmK2YjZhSDZhNmE2LnYttmE2KfYqiDYp9mE2K7ZhNmB2YrYqS4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNiBkYXlzIGEgd2VlazogMyBQdXNoL1B1bGwvTGVncyBkYXlzIGZvbGxvd2VkIGJ5IGNoZXN0ICYgYmFjaywgc2hvdWxkZXJzICYgYXJtcywgYW5kIGxlZ3MuIiwKICAgICAgICAgICJhciI6ICI2INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDYo9mI2YQgMyDYo9mK2KfZhSBQdXNoINmIUHVsbCDZiExlZ3PYjCDZiNio2LnYr9mH2YUg2YrZiNmFINi02YrYs9iqINmI2LbZh9ix2Iwg2YjZitmI2YUg2YPYqtmBINmI2K/Ysdin2LnYp9iq2Iwg2YjZitmI2YUg2LHYrNmELiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI1IGRheXMgYSB3ZWVrOiAzIFB1c2gvUHVsbC9MZWdzIGRheXMsIERheSA0IGNoZXN0L2JhY2svc2hvdWxkZXJzLCBhbmQgRGF5IDUgbGVncyAmIGFybXMuIiwKICAgICAgICAgICJhciI6ICI1INij2YrYp9mFINmB2Yog2KfZhNij2LPYqNmI2LnYjCDYo9mI2YQgMyDYo9mK2KfZhSBQdXNoINmIUHVsbCDZiExlZ3PYjCDZiNin2YTZitmI2YUg2KfZhNix2KfYqNi5INi02YrYs9iqINmI2LbZh9ixINmI2YPYqtmB2Iwg2YjYp9mE2YrZiNmFINin2YTYrtin2YXYsyDYsdis2YQg2YjYr9ix2KfYudin2KouIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIjUgZGF5cyBhIHdlZWs6IGNoZXN0ICYgYmFjaywgc2hvdWxkZXJzICYgYXJtcywgbGVncywgdGhlbiBvbmUgdXBwZXItYm9keSBkYXkgYW5kIG9uZSBsb3dlci1ib2R5IGRheS4iLAogICAgICAgICAgImFyIjogIjUg2KPZitin2YUg2YHZiiDYp9mE2KPYs9io2YjYudiMINij2YjZhCAzINij2YrYp9mFINi02YrYs9iqINmI2LbZh9ix2Iwg2YjZg9iq2YEg2YjYr9ix2KfYudin2KrYjCDZiNix2KzZhNiMINmI2KjYudiv2YfZhSDZitmI2YUg2YTZhNis2LLYoSDYp9mE2LnZhNmI2Yog2YPZhNmHINmI2YrZiNmFINmE2YTYrNiy2KEg2KfZhNiz2YHZhNmKINmD2YTZhy4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNSBkYXlzIGEgd2VlazogMyBBcm5vbGQgc3BsaXQgZGF5cyBmb2xsb3dlZCBieSBvbmUgYW50ZXJpb3IgZGF5IGFuZCBvbmUgcG9zdGVyaW9yIGRheS4iLAogICAgICAgICAgImFyIjogIjUg2KPZitin2YUg2YHZiiDYp9mE2KPYs9io2YjYudiMINij2YjZhCAzINij2YrYp9mFINio2YbZhdi02Yog2KjYqtmC2LPZitmF2Kkg2KPYsdmG2YjZhNiv2Iwg2YjYqNi52K/Zh9mFINmK2YjZhSDZhNmE2LnYttmE2KfYqiDYp9mE2KPZhdin2YXZitipINmF2YYg2KfZhNis2LPZhSDZiNmK2YjZhSDZhNmE2LnYttmE2KfYqiDYp9mE2K7ZhNmB2YrYqS4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNSBkYXlzIGEgd2VlazogMyBBcm5vbGQgc3BsaXQgZGF5cywgRGF5IDQgY2hlc3QvYmFjay9zaG91bGRlcnMsIGFuZCBEYXkgNSBsZWdzICYgYXJtcy4iLAogICAgICAgICAgImFyIjogIjUg2KPZitin2YUg2YHZiiDYp9mE2KPYs9io2YjYudiMINij2YjZhCAzINij2YrYp9mFINio2YbZhdi02Yog2KjYqtmC2LPZitmF2Kkg2KPYsdmG2YjZhNiv2Iwg2YjYp9mE2YrZiNmFINin2YTYsdin2KjYuSDYtNmK2LPYqiDZiNi22YfYsSDZiNmD2KrZgdiMINmI2KfZhNmK2YjZhSDYp9mE2K7Yp9mF2LMg2LHYrNmEINmI2K/Ysdin2LnYp9iqLiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJJZiB5b3UgdHJhaW4gYXQgaG9tZSB3aXRob3V0IGd5bSBhY2Nlc3MsIHdlIHdpbGwgYnVpbGQgeW91ciBwbGFuIGFyb3VuZCB0aGUgZXF1aXBtZW50IHlvdSBoYXZlIGF2YWlsYWJsZS4iLAogICAgICAgICAgImFyIjogItmE2Ygg2KjYqtiq2YXYsdmGINmB2Yog2KfZhNio2YrYqiDZiNmF2LQg2YXYqtin2K0g2YTZitmDINiq2LHZiNitINin2YTYrNmK2YXYjCDZh9mG2LjYqNi3INmG2LjYp9mFINiq2YXYsdmK2YYg2LnZhNmJINit2LPYqCDYp9mE2KPYr9mI2KfYqiDZiNin2YTYpdmF2YPYp9mG2YrYp9iqINin2YTZhdiq2KfYrdipINi52YbYr9mDLiIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogImNoaXBzIiwKICAgICAgICAiZGVzZWxlY3RhYmxlIjogdHJ1ZSwKICAgICAgICAiaGVscGVyVGV4dCI6IHsKICAgICAgICAgICJlbiI6ICJJZiB5b3UgaGF2ZSBubyBwcmVmZXJlbmNlLCBsZWF2ZSB0aGlzIGJsYW5rLiIsCiAgICAgICAgICAiYXIiOiAi2YTZiCDZhdi0INmB2KfYsdmCINmF2LnYp9mDINmG2LjYp9mFINin2YTYqtmF2LHZitmG2Iwg2LPZitioINin2YTYs9ik2KfZhCDZhdmGINi62YrYsSDYp9iu2KrZitin2LEuIgogICAgICAgIH0KICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIlQwMSIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAic2luZ2xlQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXaGF04oCZcyB5b3VyIG5lYXItdGVybSBnb2FsPyIsCiAgICAgICAgImFyIjogItil2YrZhyDZh9iv2YHZgyDYudmE2Ykg2KfZhNmF2LPYqtmI2Ykg2KfZhNmC2LHZitio2J8iCiAgICAgIH0sCiAgICAgICJjaG9pY2VzIjogWwogICAgICAgICJjdXR0aW5nIiwKICAgICAgICAiZXh0cmVtZV9jdXR0aW5nIiwKICAgICAgICAibXVzY2xlX2dhaW4iLAogICAgICAgICJyZWNvbXBvc2l0aW9uIgogICAgICBdLAogICAgICAib3B0aW9uTGFiZWxzIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJDdXR0aW5nIiwKICAgICAgICAgICJhciI6ICLYqtmG2LTZitmBIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkV4dHJlbWUgQ3V0dGluZyIsCiAgICAgICAgICAiYXIiOiAi2KrZhti02YrZgSDYs9ix2YrYuSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJNdXNjbGUgR2FpbiIsCiAgICAgICAgICAiYXIiOiAi2KrYttiu2YrZhSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJCb2R5IFJlY29tcG9zaXRpb24iLAogICAgICAgICAgImFyIjogItiy2YrYp9iv2Kkg2LnYttmE2KfYqiDZiNiu2LPYp9ix2Kkg2K/Zh9mI2YYiCiAgICAgICAgfQogICAgICBdLAogICAgICAib3B0aW9uRGVzY3JpcHRpb25zIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJJZiB5b3XigJlkIGxpa2UgdG8gbG9zZSBmYXQgYXQgYSBtb2RlcmF0ZSBwYWNlIHdoaWxlIGtlZXBpbmcgYXMgbXVjaCBtdXNjbGUgYXMgcG9zc2libGUgYW5kIGdpdmluZyB5b3Vyc2VsZiBhIGNoYW5jZSB0byBidWlsZCBtb3JlLiIsCiAgICAgICAgICAiYXIiOiAi2YTZiCDYrdin2KjYqCDYqtiu2LPYsSDYr9mH2YjZhiDYqNmF2LnYr9mEINmF2LnYqtiv2YTYjCDZiNmB2Yog2YbZgdizINin2YTZiNmC2Kog2KrYrdin2YHYuCDYudmE2Ykg2YPYqtmE2KrZgyDYp9mE2LnYttmE2YrYqSDZhNij2YLYtdmJINiv2LHYrNipINmF2YXZg9mG2KnYjCDZiNiq2K/ZiiDZhNmG2YHYs9mDINmB2LHYtdipINil2YbZgyDYqtiy2YjYryDYudi22YTYp9iq2YMiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiSWYgeW91IGhhdmUgYSBzaWduaWZpY2FudCBhbW91bnQgb2Ygd2VpZ2h0IHRvIGxvc2UgYW5kIGZhdCBsb3NzIGlzIHlvdXIgY3VycmVudCBwcmlvcml0eSwgdGhpcyBvcHRpb24gZm9jdXNlcyBtb3JlIG9uIHdlaWdodCBsb3NzLiBZb3UgbWF5IGhhdmUgbGVzcyBvcHBvcnR1bml0eSB0byBnYWluIG11c2NsZSB0aGFuIHdpdGggYSBtb3JlIGdyYWR1YWwgYXBwcm9hY2guIiwKICAgICAgICAgICJhciI6ICLZhNmIINmI2LLZhtmDINiy2KfZitivINio2LTZg9mEINmD2KjZitixINmI2K7Ys9in2LHYqSDYp9mE2K/Zh9mI2YYg2YfZiiDYo9mI2YTZiNmK2KrZgyDYr9mE2YjZgtiq2YrYjCDYp9mE2KfYrtiq2YrYp9ixINiv2Ycg2KjZitix2YPYsiDYo9mD2KrYsSDYudmE2Ykg2YbYstmI2YQg2KfZhNmI2LLZhi4g2KjYsyDYrtmE2YrZgyDYudin2LHZgSDYpdmGINmB2LHYtSDYstmK2KfYr9ipINmD2KrZhNiq2YMg2KfZhNi52LbZhNmK2Kkg2YXZhdmD2YYg2KrZg9mI2YYg2KPZgtmEINmF2YLYp9ix2YbYqSDYqNin2YTYqtmG2LTZitmBINio2LTZg9mEINij2YfYr9mJIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIklmIHlvdXIgd2VpZ2h0IGlzIGxvdyBhbmQgeW914oCZZCBsaWtlIHRvIGJ1aWxkIG11c2NsZSB3aGlsZSBrZWVwaW5nIGZhdCBnYWluIHRvIGEgbWluaW11bS4iLAogICAgICAgICAgImFyIjogItmE2Ygg2YjYstmG2YMg2YLZhNmK2YQg2YjYrdin2KjYqCDYqtiy2YrYryDZgdmKINin2YTZg9iq2YTYqSDYp9mE2LnYttmE2YrYqdiMINmF2Lkg2KPZgtmEINiy2YrYp9iv2Kkg2YXZhdmD2YbYqSDZgdmKINmG2LPYqNipINin2YTYr9mH2YjZhi4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiSWYgeW914oCZcmUgbmV3IHRvIHRyYWluaW5nLCBoYXZlIGEgc2xpbSBidWlsZCB3aXRoIHJlbGF0aXZlbHkgbGl0dGxlIG11c2NsZSwgb3IgaGF2ZSBhIGhpZ2hlciBib2R5IGZhdCBwZXJjZW50YWdlLCBhbmQgd2FudCB0byBsb3NlIGZhdCB3aGlsZSBidWlsZGluZyBtdXNjbGUsIHRoaXMgbWF5IHN1aXQgeW91LiBZb3VyIHdlaWdodCBtYXkgY2hhbmdlIHNsb3dseSBldmVuIHdoZW4geW91IHNlZSBhIG5vdGljZWFibGUgZGlmZmVyZW5jZSBpbiB5b3VyIHBoeXNpcXVlLiIsCiAgICAgICAgICAiYXIiOiAi2YTZiCDZhNiz2Ycg2YXYqNiq2K/YptiMINij2YggU2tpbm55IEZhdNiMINij2Ygg2YbYs9io2Kkg2K/Zh9mI2YbZgyDYudin2YTZitip2Iwg2YjYrdin2KjYqCDYqtmC2YTZhCDYr9mH2YjZhtmDINmI2KrYstmI2K8g2YPYqtmE2KrZgyDYp9mE2LnYttmE2YrYqSDZgdmKINmG2YHYsyDYp9mE2YjZgtiq2Iwg2YHYp9mE2KfYrtiq2YrYp9ixINiv2Ycg2YXZhdmD2YYg2YrZg9mI2YYg2YXZhtin2LPYqCDZhNmK2YMuINio2LMg2K7ZhNmK2YMg2LnYp9ix2YEg2KXZhiDZhtiy2YjZhCDYp9mE2YjYstmGINmF2YXZg9mGINmK2YPZiNmGINio2LfZitih2Iwg2K3YqtmJINmE2Ygg2LTZg9mEINis2LPZhdmDINio2YrYqtit2LPZhiDYqNi02YPZhCDZhdmE2K3ZiNi4LiIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogImluZm9DYXJkcyIsCiAgICAgICAgInNob3dJbmZvUG9wb3ZlciI6IHRydWUKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wMiIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAibnVtYmVyIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXaGF0IGlzIHlvdXIgaGVpZ2h0IGluIGNlbnRpbWV0ZXJzPyIsCiAgICAgICAgImFyIjogIti32YjZhNmDINmD2KfZhSDYqNin2YTYs9mG2KrZitmF2KrYsdifIgogICAgICB9LAogICAgICAidW5pdCI6IHsKICAgICAgICAiZW4iOiAiY20iLAogICAgICAgICJhciI6ICJjbSIKICAgICAgfSwKICAgICAgInZhbGlkYXRpb24iOiB7CiAgICAgICAgIm1pbiI6IDEyMCwKICAgICAgICAibWF4IjogMjMwLAogICAgICAgICJzdGVwIjogMQogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJoZWlnaHRTY3J1YmJlciIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wMyIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAic2luZ2xlQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJIb3cgYWN0aXZlIGFyZSB5b3UgZHVyaW5nIHRoZSBkYXksIG91dHNpZGUgeW91ciB3b3Jrb3V0cz8iLAogICAgICAgICJhciI6ICLZhdiz2KrZiNmJINmG2LTYp9i32YMg2YjYrdix2YPYqtmDINiu2YTYp9mEINin2YTZitmI2YUg2KjYudmK2K8g2LnZhiDYp9mE2KrZhdix2YrZhiDYudin2YXZhCDYpdiy2KfZitifIgogICAgICB9LAogICAgICAiY2hvaWNlcyI6IFsKICAgICAgICAic2VkZW50YXJ5IiwKICAgICAgICAibGlnaHQiLAogICAgICAgICJtb2RlcmF0ZSIsCiAgICAgICAgImhpZ2giCiAgICAgIF0sCiAgICAgICJvcHRpb25MYWJlbHMiOiBbCiAgICAgICAgewogICAgICAgICAgImVuIjogIlNlZGVudGFyeSIsCiAgICAgICAgICAiYXIiOiAi2YbYtNin2Lcg2YLZhNmK2YQg2KzYr9mL2KciCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiTGlnaHRseSBBY3RpdmUiLAogICAgICAgICAgImFyIjogItmG2LTYp9i3INiu2YHZitmBIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIk1vZGVyYXRlbHkgQWN0aXZlIiwKICAgICAgICAgICJhciI6ICLZhti02KfYtyDZhdiq2YjYs9i3IgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkhpZ2hseSBBY3RpdmUiLAogICAgICAgICAgImFyIjogItmG2LTYp9i3INi52KfZhNmKIgogICAgICAgIH0KICAgICAgXSwKICAgICAgIm9wdGlvbkRlc2NyaXB0aW9ucyI6IFsKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiWW91IHNwZW5kIG1vc3Qgb2YgdGhlIGRheSBzaXR0aW5nIGF0IHdvcmsgb3Igc3R1ZHlpbmcsIHdpdGggbGl0dGxlIG1vdmVtZW50LiIsCiAgICAgICAgICAiYXIiOiAi2KPYutmE2Kgg2YrZiNmF2YMg2YLYp9i52K/YjCDYs9mI2KfYoSDYtNi62YQg2YXZg9iq2KjZiiDYo9mIINiv2LHYp9iz2KnYjCDZiNit2LHZg9iq2YMg2YLZhNmK2YTYqS4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiWW91IGRvIGEgbGl0dGxlIHdhbGtpbmcgYW5kIG1vdmUgYXJvdW5kIG9jY2FzaW9uYWxseSBkdXJpbmcgdGhlIGRheS4iLAogICAgICAgICAgImFyIjogItio2KrYqtit2LHZgyDZiNiq2YXYtNmKINi02YjZitipINiu2YTYp9mEINin2YTZitmI2YUuIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIllvdSBzcGVuZCBhIGdvb2QgcGFydCBvZiB5b3VyIGRheSBzdGFuZGluZywgd2Fsa2luZyBvciBtb3ZpbmcgYXJvdW5kLiIsCiAgICAgICAgICAiYXIiOiAi2KzYstihINmD2KjZitixINmF2YYg2YrZiNmF2YMg2YHZitmHINmI2YLZiNmBINmI2YXYtNmKINmI2K3YsdmD2KkuIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIllvdeKAmXJlIG9uIHRoZSBtb3ZlIG1vc3Qgb2YgdGhlIGRheSBvciBoYXZlIGEgcGh5c2ljYWxseSBkZW1hbmRpbmcgam9iLiIsCiAgICAgICAgICAiYXIiOiAi2KjYqtiq2K3YsdmDINmF2LnYuNmFINin2YTZitmI2YUg2KPZiCDYt9io2YrYudipINi02LrZhNmDINmB2YrZh9inINmF2KzZh9mI2K8g2KjYr9mG2Yog2YPYqNmK2LEuIgogICAgICAgIH0KICAgICAgXSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAiaW5mb0NhcmRzIiwKICAgICAgICAic2hvd0luZm9Qb3BvdmVyIjogdHJ1ZSwKICAgICAgICAic2hvd0ltYWdlcyI6IHRydWUKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wNCIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAiYm9vbGVhbiIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiQXJlIHlvdSBhbGxlcmdpYyB0byBhbnkgZm9vZHM/IiwKICAgICAgICAiYXIiOiAi2LnZhtiv2YMg2K3Ys9in2LPZitipINmF2YYg2KPZg9mEINmF2LnZitmG2J8iCiAgICAgIH0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogInN0YXR1c1BpY2tlciIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wNC5kZXRhaWxzIiwKICAgICAgInNlY3Rpb25JZCI6ICJudXRyaXRpb24iLAogICAgICAidHlwZSI6ICJsb25nVGV4dCIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJjaGFyTGltaXQiOiAxMDAwLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkxpc3QgdGhlIGZvb2RzIHlvdSBhcmUgYWxsZXJnaWMgdG8uIiwKICAgICAgICAiYXIiOiAi2KfZg9iq2Kgg2KfZhNij2YPZhNin2Kog2KfZhNmE2Yog2LnZhtiv2YMg2K3Ys9in2LPZitipINmF2YbZh9inIgogICAgICB9LAogICAgICAicHJpdmFjeSI6ICJoZWFsdGgiLAogICAgICAid2hlbiI6IHsKICAgICAgICAibW9kZSI6ICJhbGwiLAogICAgICAgICJjb25kaXRpb25zIjogWwogICAgICAgICAgewogICAgICAgICAgICAicXVlc3Rpb25JZCI6ICJOMDQiLAogICAgICAgICAgICAib3BlcmF0b3IiOiAiZXF1YWxzIiwKICAgICAgICAgICAgInZhbHVlIjogdHJ1ZQogICAgICAgICAgfQogICAgICAgIF0KICAgICAgfSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAiZHluYW1pY0dyb3ciCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJOMDUiLAogICAgICAic2VjdGlvbklkIjogIm51dHJpdGlvbiIsCiAgICAgICJ0eXBlIjogImJvb2xlYW4iLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkFyZSB5b3UgY3VycmVudGx5IHRha2luZyBhbnkgbWVkaWNhdGlvbnMgb3Igc3VwcGxlbWVudHM/IiwKICAgICAgICAiYXIiOiAi2KjYqtiz2KrYrtiv2YUg2KPYr9mI2YrYqSDYo9mIINmF2YPZhdmE2KfYqiDYrdin2YTZitmL2KfYnyIKICAgICAgfSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAic3RhdHVzUGlja2VyIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiTjA1Lm1lZGljYXRpb25zIiwKICAgICAgInNlY3Rpb25JZCI6ICJudXRyaXRpb24iLAogICAgICAidHlwZSI6ICJsb25nVGV4dCIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJjaGFyTGltaXQiOiAxMDAwLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkxpc3QgdGhlIG1lZGljYXRpb25zIGFuZCBzdXBwbGVtZW50cyB5b3UgdGFrZS4iLAogICAgICAgICJhciI6ICLYp9mD2KrYqCDYo9iz2YXYp9ihINin2YTYo9iv2YjZitipINmI2KfZhNmF2YPZhdmE2KfYqiDYp9mE2YTZiiDYqNiq2LPYqtiu2K/ZhdmH2KciCiAgICAgIH0sCiAgICAgICJwcml2YWN5IjogImhlYWx0aCIsCiAgICAgICJ3aGVuIjogewogICAgICAgICJtb2RlIjogImFsbCIsCiAgICAgICAgImNvbmRpdGlvbnMiOiBbCiAgICAgICAgICB7CiAgICAgICAgICAgICJxdWVzdGlvbklkIjogIk4wNSIsCiAgICAgICAgICAgICJvcGVyYXRvciI6ICJlcXVhbHMiLAogICAgICAgICAgICAidmFsdWUiOiB0cnVlCiAgICAgICAgICB9CiAgICAgICAgXQogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJkeW5hbWljR3JvdyIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wNS5zdXBwbGVtZW50X3N1Z2dlc3Rpb24iLAogICAgICAic2VjdGlvbklkIjogIm51dHJpdGlvbiIsCiAgICAgICJ0eXBlIjogImJvb2xlYW4iLAogICAgICAicmVxdWlyZWQiOiBmYWxzZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXb3VsZCB5b3UgbGlrZSB1cyB0byBzdWdnZXN0IGRpZXRhcnkgc3VwcGxlbWVudHM/IiwKICAgICAgICAiYXIiOiAi2KrYrdioINmG2YLYqtix2K0g2LnZhNmK2YMg2YXZg9mF2YTYp9iqINi62LDYp9im2YrYqdifIgogICAgICB9LAogICAgICAid2hlbiI6IHsKICAgICAgICAibW9kZSI6ICJhbGwiLAogICAgICAgICJjb25kaXRpb25zIjogWwogICAgICAgICAgewogICAgICAgICAgICAicXVlc3Rpb25JZCI6ICJOMDUiLAogICAgICAgICAgICAib3BlcmF0b3IiOiAiZXF1YWxzIiwKICAgICAgICAgICAgInZhbHVlIjogZmFsc2UKICAgICAgICAgIH0KICAgICAgICBdCiAgICAgIH0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogInN0YXR1c1BpY2tlciIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wNiIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAibG9uZ1RleHQiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAiY2hhckxpbWl0IjogMTAwMCwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJUZWxsIHVzIHdoYXQgYSB0eXBpY2FsIGRheSBvZiBlYXRpbmcgbG9va3MgbGlrZSBmb3IgeW91LiIsCiAgICAgICAgImFyIjogItin2K3Zg9mK2YTZiiDZitmI2YUg2KPZg9mE2YMg2KfZhNmF2LnYqtin2K8g2LnYqNin2LHYqSDYudmGINil2YrZh9ifIgogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJkeW5hbWljR3JvdyIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wNy5tZWFsX2NvdW50IiwKICAgICAgInNlY3Rpb25JZCI6ICJudXRyaXRpb24iLAogICAgICAidHlwZSI6ICJtZWFsQ291bnQiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkhvdyBtYW55IG1lYWxzIHdvdWxkIHlvdSBsaWtlIHRvIGVhdCBwZXIgZGF5PyIsCiAgICAgICAgImFyIjogItit2KfYqNioINiq2KfZg9mEINmD2KfZhSDZiNis2KjYqSDZgdmKINin2YTZitmI2YXYnyIKICAgICAgfSwKICAgICAgImNob2ljZXMiOiBbCiAgICAgICAgIjIiLAogICAgICAgICIzIiwKICAgICAgICAiNCIsCiAgICAgICAgIjUiCiAgICAgIF0sCiAgICAgICJvcHRpb25MYWJlbHMiOiBbCiAgICAgICAgewogICAgICAgICAgImVuIjogIjIgbWVhbHMiLAogICAgICAgICAgImFyIjogItmI2KzYqNiq2YrZhiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzIG1lYWxzIiwKICAgICAgICAgICJhciI6ICIzINmI2KzYqNin2KoiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiNCBtZWFscyIsCiAgICAgICAgICAiYXIiOiAiNCDZiNis2KjYp9iqIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIjUgbWVhbHMiLAogICAgICAgICAgImFyIjogIjUg2YjYrNio2KfYqiIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogInJhZGlvM2QiCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJOMDcudHJhaW5pbmdfdGltaW5nIiwKICAgICAgInNlY3Rpb25JZCI6ICJudXRyaXRpb24iLAogICAgICAidHlwZSI6ICJkZXJpdmVkQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJBZnRlciB3aGljaCBtZWFsIHdvdWxkIHlvdSBsaWtlIHRvIHRyYWluPyIsCiAgICAgICAgImFyIjogItiq2K3YqCDYqtmF2LHZitmG2YMg2YrZg9mI2YYg2KjYudivINin2YTZiNis2KjYqSDYp9mE2YPYp9mF2J8iCiAgICAgIH0sCiAgICAgICJjaG9pY2VzIjogWwogICAgICAgICJtZWFsLTEiLAogICAgICAgICJtZWFsLTIiLAogICAgICAgICJtZWFsLTMiLAogICAgICAgICJtZWFsLTQiLAogICAgICAgICJtZWFsLTUiLAogICAgICAgICJiZWZvcmUtZmlyc3QiLAogICAgICAgICJuby1maXhlZC10aW1lIgogICAgICBdLAogICAgICAib3B0aW9uTGFiZWxzIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBZnRlciBtZWFsIHtudW1iZXJ9IiwKICAgICAgICAgICJhciI6ICLYqNi52K8g2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBZnRlciBtZWFsIHtudW1iZXJ9IiwKICAgICAgICAgICJhciI6ICLYqNi52K8g2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBZnRlciBtZWFsIHtudW1iZXJ9IiwKICAgICAgICAgICJhciI6ICLYqNi52K8g2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBZnRlciBtZWFsIHtudW1iZXJ9IiwKICAgICAgICAgICJhciI6ICLYqNi52K8g2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJBZnRlciBtZWFsIHtudW1iZXJ9IiwKICAgICAgICAgICJhciI6ICLYqNi52K8g2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJCZWZvcmUgdGhlIGZpcnN0IG1lYWwiLAogICAgICAgICAgImFyIjogItmC2KjZhCDYo9mI2YQg2YjYrNio2KkiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiSSBkb27igJl0IGhhdmUgYSBmaXhlZCB0aW1lIiwKICAgICAgICAgICJhciI6ICLZhdi52YbYr9mK2LQg2YXZiti52KfYryDYq9in2KjYqiIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJkZXJpdmVkT3B0aW9ucyI6IHsKICAgICAgICAic291cmNlUXVlc3Rpb25JZCI6ICJOMDcubWVhbF9jb3VudCIsCiAgICAgICAgImZpeGVkQ2hvaWNlcyI6IFsKICAgICAgICAgICJiZWZvcmUtZmlyc3QiLAogICAgICAgICAgIm5vLWZpeGVkLXRpbWUiCiAgICAgICAgXQogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJjaGlwcyIsCiAgICAgICAgImRlc2VsZWN0YWJsZSI6IHRydWUKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wOCIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAic2luZ2xlQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXaGF04oCZcyB5b3VyIGZvb2QgYnVkZ2V0PyIsCiAgICAgICAgImFyIjogItmF2YrYstin2YbZitiq2YMg2YTZhNij2YPZhCDYudin2YXZhNipINil2LLYp9mK2J8iCiAgICAgIH0sCiAgICAgICJjaG9pY2VzIjogWwogICAgICAgICJsb3ciLAogICAgICAgICJtZWRpdW0iLAogICAgICAgICJoaWdoIgogICAgICBdLAogICAgICAib3B0aW9uTGFiZWxzIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJMb3cgQnVkZ2V0IiwKICAgICAgICAgICJhciI6ICLZhdmK2LLYp9mG2YrYqSDYp9mC2KrYtdin2K/ZitipIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIk1lZGl1bSBCdWRnZXQiLAogICAgICAgICAgImFyIjogItmF2YrYstin2YbZitipINmF2KrZiNiz2LfYqSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJIaWdoIEJ1ZGdldCIsCiAgICAgICAgICAiYXIiOiAi2YXZitiy2KfZhtmK2Kkg2YXYsdiq2YHYudipIgogICAgICAgIH0KICAgICAgXSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAiYnVkZ2V0Q2FyZHMiLAogICAgICAgICJidWRnZXRTdHlsZSI6IHRydWUKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wOC5mb29kcyIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAibXVsdGlDaG9pY2UiLAogICAgICAicmVxdWlyZWQiOiBmYWxzZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJGb29kcyBpbiB5b3VyIGJ1ZGdldCIsCiAgICAgICAgImFyIjogItin2YTYo9mD2YTYp9iqINin2YTZhdiq2KfYrdipINmB2Yog2YXZitiy2KfZhtmK2KrZgyIKICAgICAgfSwKICAgICAgImNob2ljZXMiOiBbCiAgICAgICAgImxvdzpjb3R0YWdlLWNoZWVzZSIsCiAgICAgICAgImxvdzpwbGFudC1wcm90ZWluIiwKICAgICAgICAibG93OmVnZ3MiLAogICAgICAgICJsb3c6YmFsYWRpLWJyZWFkIiwKICAgICAgICAibWVkaXVtOmVnZ3MiLAogICAgICAgICJtZWRpdW06Y2hpY2tlbiIsCiAgICAgICAgIm1lZGl1bTptZWF0IiwKICAgICAgICAibWVkaXVtOnRvYXN0IiwKICAgICAgICAibWVkaXVtOmZpc2giLAogICAgICAgICJoaWdoOnNhbG1vbiIsCiAgICAgICAgImhpZ2g6c21va2VkLXR1cmtleSIsCiAgICAgICAgImhpZ2g6c3RlYWsiLAogICAgICAgICJoaWdoOnJpYmV5ZSIKICAgICAgXSwKICAgICAgIm9wdGlvbkxhYmVscyI6IFsKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiQ290dGFnZSBjaGVlc2UiLAogICAgICAgICAgImFyIjogItis2KjZhtipINmC2LHZiti0IgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIlBsYW50IHByb3RlaW4iLAogICAgICAgICAgImFyIjogItio2LHZiNiq2YrZhiDZhtio2KfYqtmKIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkVnZ3MiLAogICAgICAgICAgImFyIjogItio2YrYtiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJCYWxhZGkgYnJlYWQiLAogICAgICAgICAgImFyIjogIti52YrYtCDYqNmE2K/ZiiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJFZ2dzIiwKICAgICAgICAgICJhciI6ICLYqNmK2LYiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiQ2hpY2tlbiIsCiAgICAgICAgICAiYXIiOiAi2YHYsdin2K4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiTWVhdCIsCiAgICAgICAgICAiYXIiOiAi2YTYrdmF2KkiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiVG9hc3QiLAogICAgICAgICAgImFyIjogItiq2YjYs9iqIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgImVuIjogIkZpc2giLAogICAgICAgICAgImFyIjogItiz2YXZgyIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJTYWxtb24iLAogICAgICAgICAgImFyIjogItiz2KfZhNmF2YjZhiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJTbW9rZWQgdHVya2V5IiwKICAgICAgICAgICJhciI6ICLYqtix2YPZiiDZhdiv2K7ZhiIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJTdGVhayIsCiAgICAgICAgICAiYXIiOiAi2LPYqtmK2YMiCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiUmliZXllIiwKICAgICAgICAgICJhciI6ICLYsdmK2Kgg2KLZiiIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJ3aGVuIjogewogICAgICAgICJtb2RlIjogImFueSIsCiAgICAgICAgImNvbmRpdGlvbnMiOiBbCiAgICAgICAgICB7CiAgICAgICAgICAgICJxdWVzdGlvbklkIjogIk4wOCIsCiAgICAgICAgICAgICJvcGVyYXRvciI6ICJlcXVhbHMiLAogICAgICAgICAgICAidmFsdWUiOiAibG93IgogICAgICAgICAgfSwKICAgICAgICAgIHsKICAgICAgICAgICAgInF1ZXN0aW9uSWQiOiAiTjA4IiwKICAgICAgICAgICAgIm9wZXJhdG9yIjogImVxdWFscyIsCiAgICAgICAgICAgICJ2YWx1ZSI6ICJtZWRpdW0iCiAgICAgICAgICB9LAogICAgICAgICAgewogICAgICAgICAgICAicXVlc3Rpb25JZCI6ICJOMDgiLAogICAgICAgICAgICAib3BlcmF0b3IiOiAiZXF1YWxzIiwKICAgICAgICAgICAgInZhbHVlIjogImhpZ2giCiAgICAgICAgICB9CiAgICAgICAgXQogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJjaGlwcyIKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4wOS5saWtlZCIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAibXVsdGlDaG9pY2UiLAogICAgICAicmVxdWlyZWQiOiBmYWxzZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXaGljaCBmb29kcyBkbyB5b3UgbGlrZSBtb3N0PyIsCiAgICAgICAgImFyIjogItil2YrZhyDYo9mD2KrYsSDYo9mD2YTYp9iqINio2KrYrdio2YfYp9ifIgogICAgICB9LAogICAgICAicHJlc2VudGF0aW9uIjogewogICAgICAgICJyZW5kZXJlciI6ICJ0YWdJbnB1dCIsCiAgICAgICAgImF1dG9jb21wbGV0ZVNvdXJjZSI6ICJmb29kcyIsCiAgICAgICAgInRvbmUiOiAicG9zaXRpdmUiLAogICAgICAgICJwYWlyUm9sZSI6ICJsaWtlZCIsCiAgICAgICAgInBhaXJLZXkiOiAiTjA5IiwKICAgICAgICAiYWxsb3dDdXN0b20iOiB0cnVlCiAgICAgIH0KICAgIH0sCiAgICB7CiAgICAgICJpZCI6ICJOMDkuZGlzbGlrZWQiLAogICAgICAic2VjdGlvbklkIjogIm51dHJpdGlvbiIsCiAgICAgICJ0eXBlIjogIm11bHRpQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogZmFsc2UsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiV2hpY2ggZm9vZHMgZG8geW91IGRpc2xpa2U/IiwKICAgICAgICAiYXIiOiAi2KXZitmHINin2YTYo9mD2YTYp9iqINin2YTZhNmKINmF2LQg2KjYqtit2KjZh9in2J8iCiAgICAgIH0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogInRhZ0lucHV0IiwKICAgICAgICAiYXV0b2NvbXBsZXRlU291cmNlIjogImZvb2RzIiwKICAgICAgICAidG9uZSI6ICJuZWdhdGl2ZSIsCiAgICAgICAgInBhaXJSb2xlIjogImRpc2xpa2VkIiwKICAgICAgICAicGFpcktleSI6ICJOMDkiLAogICAgICAgICJhbGxvd0N1c3RvbSI6IHRydWUKICAgICAgfQogICAgfSwKICAgIHsKICAgICAgImlkIjogIk4xMCIsCiAgICAgICJzZWN0aW9uSWQiOiAibnV0cml0aW9uIiwKICAgICAgInR5cGUiOiAic2luZ2xlQ2hvaWNlIiwKICAgICAgInJlcXVpcmVkIjogdHJ1ZSwKICAgICAgImxhYmVsIjogewogICAgICAgICJlbiI6ICJXb3VsZCB5b3UgcmF0aGVyIHdlaWdoIGZvb2QgYmVmb3JlIG9yIGFmdGVyIGNvb2tpbmc/IiwKICAgICAgICAiYXIiOiAi2KrYrdioINiq2YjYstmGINij2YPZhNmDINmC2KjZhCDYp9mE2LfYqNiuINmI2YTYpyDYqNi52K/Zh9ifIgogICAgICB9LAogICAgICAiY2hvaWNlcyI6IFsKICAgICAgICAiYmVmb3JlIiwKICAgICAgICAiYWZ0ZXIiLAogICAgICAgICJub19wcmVmZXJlbmNlIgogICAgICBdLAogICAgICAib3B0aW9uTGFiZWxzIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICJCZWZvcmUgQ29va2luZyIsCiAgICAgICAgICAiYXIiOiAi2YLYqNmEINin2YTYt9io2K4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiQWZ0ZXIgQ29va2luZyIsCiAgICAgICAgICAiYXIiOiAi2KjYudivINin2YTYt9io2K4iCiAgICAgICAgfSwKICAgICAgICB7CiAgICAgICAgICAiZW4iOiAiTm8gUHJlZmVyZW5jZSIsCiAgICAgICAgICAiYXIiOiAi2YXYtCDZgdin2LHZgiDZhdi52KfZitinIgogICAgICAgIH0KICAgICAgXSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAic2VnbWVudGVkIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiTjExIiwKICAgICAgInNlY3Rpb25JZCI6ICJudXRyaXRpb24iLAogICAgICAidHlwZSI6ICJzbGlkZXIiLAogICAgICAicmVxdWlyZWQiOiB0cnVlLAogICAgICAibGFiZWwiOiB7CiAgICAgICAgImVuIjogIkhvdyBodW5ncnkgZG8geW91IGZlZWwsIGZyb20gMCB0byAxMD8iLAogICAgICAgICJhciI6ICLYqNiq2YLZitmR2YUg2KXYrdiz2KfYs9mDINio2KfZhNis2YjYuSDZg9in2YUg2YXZhiAxMNifIgogICAgICB9LAogICAgICAidmFsaWRhdGlvbiI6IHsKICAgICAgICAibWluIjogMCwKICAgICAgICAibWF4IjogMTAsCiAgICAgICAgInN0ZXAiOiAxCiAgICAgIH0sCiAgICAgICJsYWJlbHMiOiB7CiAgICAgICAgIm1pbmltdW0iOiB7CiAgICAgICAgICAiZW4iOiAiSSBiYXJlbHkgZmVlbCBodW5ncnkiLAogICAgICAgICAgImFyIjogItmF2LQg2KjYrNmI2Lkg2KrZgtix2YrYqNmL2KciCiAgICAgICAgfSwKICAgICAgICAibWlkZGxlIjogewogICAgICAgICAgImVuIjogIk1vZGVyYXRlIGh1bmdlciIsCiAgICAgICAgICAiYXIiOiAi2KzZiNi5INmF2KrZiNiz2LciCiAgICAgICAgfSwKICAgICAgICAibWF4aW11bSI6IHsKICAgICAgICAgICJlbiI6ICJWZXJ5IHN0cm9uZyBodW5nZXIiLAogICAgICAgICAgImFyIjogItis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyIKICAgICAgICB9CiAgICAgIH0sCiAgICAgICJmZWVkYmFja0JhbmRzIjogWwogICAgICAgIHsKICAgICAgICAgICJtaW4iOiAwLAogICAgICAgICAgIm1heCI6IDIsCiAgICAgICAgICAidGV4dCI6ICLZhdi0INio2KzZiNi5INiq2YLYsdmK2KjZi9inIgogICAgICAgIH0sCiAgICAgICAgewogICAgICAgICAgIm1pbiI6IDMsCiAgICAgICAgICAibWF4IjogNCwKICAgICAgICAgICJ0ZXh0IjogItis2YjYuSDYrtmB2YrZgSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJtaW4iOiA1LAogICAgICAgICAgIm1heCI6IDYsCiAgICAgICAgICAidGV4dCI6ICLYrNmI2Lkg2YXYqtmI2LPYtyIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJtaW4iOiA3LAogICAgICAgICAgIm1heCI6IDgsCiAgICAgICAgICAidGV4dCI6ICLYrNmI2Lkg2YXYsdiq2YHYuSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJtaW4iOiA5LAogICAgICAgICAgIm1heCI6IDEwLAogICAgICAgICAgInRleHQiOiAi2KzZiNi5INi02K/ZitivINis2K/Zi9inIgogICAgICAgIH0KICAgICAgXSwKICAgICAgInByZXNlbnRhdGlvbiI6IHsKICAgICAgICAicmVuZGVyZXIiOiAiYW1vdW50U2xpZGVyIgogICAgICB9CiAgICB9LAogICAgewogICAgICAiaWQiOiAiTjEyIiwKICAgICAgInNlY3Rpb25JZCI6ICJudXRyaXRpb24iLAogICAgICAidHlwZSI6ICJpbWFnZUNob2ljZSIsCiAgICAgICJyZXF1aXJlZCI6IHRydWUsCiAgICAgICJsYWJlbCI6IHsKICAgICAgICAiZW4iOiAiQ2hvb3NlIHRoZSBib2R5LWZhdCByZWZlcmVuY2UgdGhhdCBtb3N0IGNsb3NlbHkgcmVzZW1ibGVzIHlvdXIgYm9keSBzaGFwZS4iLAogICAgICAgICJhciI6ICLYp9iu2KrYp9ixINij2YLYsdioINmG2LPYqNipINiv2YfZiNmGINmE2LTZg9mEINis2LPZhdmDIgogICAgICB9LAogICAgICAiY2hvaWNlcyI6IFsKICAgICAgICAibWFsZS0xMCIsCiAgICAgICAgIm1hbGUtMTIiLAogICAgICAgICJtYWxlLTE1IiwKICAgICAgICAibWFsZS0xOCIsCiAgICAgICAgIm1hbGUtMjAiLAogICAgICAgICJtYWxlLTIyIiwKICAgICAgICAibWFsZS0yNSIsCiAgICAgICAgIm1hbGUtMjgiLAogICAgICAgICJtYWxlLTMwIiwKICAgICAgICAibWFsZS0zMiIsCiAgICAgICAgIm1hbGUtMzUiLAogICAgICAgICJtYWxlLTQwIiwKICAgICAgICAiZmVtYWxlLTE4IiwKICAgICAgICAiZmVtYWxlLTIwIiwKICAgICAgICAiZmVtYWxlLTIyIiwKICAgICAgICAiZmVtYWxlLTI1IiwKICAgICAgICAiZmVtYWxlLTI4IiwKICAgICAgICAiZmVtYWxlLTMwIiwKICAgICAgICAiZmVtYWxlLTMyIiwKICAgICAgICAiZmVtYWxlLTM1IiwKICAgICAgICAiZmVtYWxlLTM4IiwKICAgICAgICAiZmVtYWxlLTQwIiwKICAgICAgICAiZmVtYWxlLTQyIiwKICAgICAgICAiZmVtYWxlLTQ1IiwKICAgICAgICAiZmVtYWxlLTUwIgogICAgICBdLAogICAgICAib3B0aW9uTGFiZWxzIjogWwogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIxMCUiLAogICAgICAgICAgImFyIjogIjEwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIxMiUiLAogICAgICAgICAgImFyIjogIjEyJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIxNSUiLAogICAgICAgICAgImFyIjogIjE1JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIxOCUiLAogICAgICAgICAgImFyIjogIjE4JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyMCUiLAogICAgICAgICAgImFyIjogIjIwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyMiUiLAogICAgICAgICAgImFyIjogIjIyJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyNSUiLAogICAgICAgICAgImFyIjogIjI1JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyOCUiLAogICAgICAgICAgImFyIjogIjI4JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzMCUiLAogICAgICAgICAgImFyIjogIjMwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzMiUiLAogICAgICAgICAgImFyIjogIjMyJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzNSUiLAogICAgICAgICAgImFyIjogIjM1JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI0MCUiLAogICAgICAgICAgImFyIjogIjQwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIxOCUiLAogICAgICAgICAgImFyIjogIjE4JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyMCUiLAogICAgICAgICAgImFyIjogIjIwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyMiUiLAogICAgICAgICAgImFyIjogIjIyJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyNSUiLAogICAgICAgICAgImFyIjogIjI1JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIyOCUiLAogICAgICAgICAgImFyIjogIjI4JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzMCUiLAogICAgICAgICAgImFyIjogIjMwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzMiUiLAogICAgICAgICAgImFyIjogIjMyJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzNSUiLAogICAgICAgICAgImFyIjogIjM1JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICIzOCUiLAogICAgICAgICAgImFyIjogIjM4JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI0MCUiLAogICAgICAgICAgImFyIjogIjQwJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI0MiUiLAogICAgICAgICAgImFyIjogIjQyJSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI0NSUiLAogICAgICAgICAgImFyIjogIjQ1JSIKICAgICAgICB9LAogICAgICAgIHsKICAgICAgICAgICJlbiI6ICI1MCUiLAogICAgICAgICAgImFyIjogIjUwJSIKICAgICAgICB9CiAgICAgIF0sCiAgICAgICJhc3NldFJlZmVyZW5jZXMiOiBbCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvbWFsZS0xMC53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9tYWxlLTEyLndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L21hbGUtMTUud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvbWFsZS0xOC53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9tYWxlLTIwLndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L21hbGUtMjIud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvbWFsZS0yNS53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9tYWxlLTI4LndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L21hbGUtMzAud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvbWFsZS0zMi53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9tYWxlLTM1LndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L21hbGUtNDAud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvZmVtYWxlLTE4LndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L2ZlbWFsZS0yMC53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9mZW1hbGUtMjIud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvZmVtYWxlLTI1LndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L2ZlbWFsZS0yOC53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9mZW1hbGUtMzAud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvZmVtYWxlLTMyLndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L2ZlbWFsZS0zNS53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9mZW1hbGUtMzgud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvZmVtYWxlLTQwLndlYnAiLAogICAgICAgICIvaW1hZ2VzL2JvZHktZmF0LXRyYW5zcGFyZW50L2ZlbWFsZS00Mi53ZWJwIiwKICAgICAgICAiL2ltYWdlcy9ib2R5LWZhdC10cmFuc3BhcmVudC9mZW1hbGUtNDUud2VicCIsCiAgICAgICAgIi9pbWFnZXMvYm9keS1mYXQtdHJhbnNwYXJlbnQvZmVtYWxlLTUwLndlYnAiCiAgICAgIF0sCiAgICAgICJwcmVzZW50YXRpb24iOiB7CiAgICAgICAgInJlbmRlcmVyIjogImVsYXN0aWNHYWxsZXJ5IiwKICAgICAgICAic2VyaWVzU291cmNlIjogIkIwNiIsCiAgICAgICAgImRpc2NsYWltZXIiOiB7CiAgICAgICAgICAiZW4iOiAiVGhpcyBwZXJjZW50YWdlIGlzIGFuIGVzdGltYXRlIGFuZCBpcyBub3QgYSBzdWJzdGl0dXRlIGZvciBhIGJvZHktZmF0IG1lYXN1cmVtZW50LiIsCiAgICAgICAgICAiYXIiOiAi2KfZhNmG2LPYqNipINiv2Yog2KrZgtiv2YrYsdmK2Kkg2YjZhdi0INio2K/ZitmEINi52YYg2YLZitin2LMg2YbYs9io2Kkg2KfZhNiv2YfZiNmGLiIKICAgICAgICB9CiAgICAgIH0KICAgIH0KICBdLAogICJkZWFkbGluZURheXMiOiAzCn0K', 'base64'),
    'UTF8'
  )::jsonb;
  target record;
  next_ver integer;
begin
  if current_terms is null then
    return;
  end if;
  if not exists (
    select 1 from app_private.platform_master_intake_templates where version_number = 3
  ) then
    insert into app_private.platform_master_intake_templates (
      version_number, name, definition, status, terms_policy_version, created_by, published_at
    ) values (
      3, 'Your First Step', master_def, 'published', current_terms, null, clock_timestamp()
    );
  end if;

  for target in
    select d.workspace_id, d.form_id
    from public.workspace_default_onboarding_forms d
    where d.workspace_id in (
      '5c080f39-d575-45c9-bace-1412ecc85427'::uuid,
      'e6e876b0-3dae-480c-ad89-d48ca93a5bb1'::uuid
    )
  loop
    if not exists (
      select 1 from public.form_versions v
      where v.workspace_id = target.workspace_id
        and v.form_id = target.form_id
        and v.definition = master_def
        and v.status = 'published'
    ) then
      select coalesce(max(v.version_number), 0) + 1 into next_ver
      from public.form_versions v
      where v.workspace_id = target.workspace_id
        and v.form_id = target.form_id;

      insert into public.form_versions (
        workspace_id, form_id, version_number, terms_policy_version,
        policy_kind, definition, status, published_at
      ) values (
        target.workspace_id, target.form_id, next_ver, current_terms,
        'terms', master_def, 'published', clock_timestamp()
      );
    end if;

    -- Point active onboarding delivery policy for these non-customized default forms
    -- to the new published version without altering existing assignment snapshots.
    update app_private.form_assignment_policies p
    set version_number = (
      select max(v.version_number)
      from public.form_versions v
      where v.workspace_id = target.workspace_id
        and v.form_id = target.form_id
        and v.status = 'published'
    ),
    updated_at = transaction_timestamp()
    where p.workspace_id = target.workspace_id
      and p.form_id = target.form_id
      and p.trigger_kind = 'onboarding'
      and p.active = true;
  end loop;
end
$do$;
