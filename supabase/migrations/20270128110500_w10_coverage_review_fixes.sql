-- W10 coverage review fixes; definitions based on current Stack B/catalog definitions.
alter function public.client_portal_overview() owner to postgres;

create or replace function public.po_audit_staff_salary(p_user_id uuid,p_idempotency_key uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare revision_id uuid; amount_minor bigint; currency text; market text; effective_month date;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select r.id,r.amount_minor,r.currency,r.market,r.effective_month
    into revision_id,amount_minor,currency,market,effective_month
  from public.p7_salary_revisions r
  where r.employee_id=p_user_id and r.idempotency_key=p_idempotency_key;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('staff.salary_set:'||p_user_id::text||':'||p_idempotency_key::text,0));
  if not exists(select 1 from public.audit_events where action='staff.salary_set'
    and target_id=p_user_id and details->>'idempotency_key'=p_idempotency_key::text) then
    insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
      values(auth.uid(),'staff.salary_set','staff_profiles',p_user_id,
        jsonb_build_object('revision_id',revision_id,'amount_minor',amount_minor::text,
          'currency',currency,'market',market,'effective_month',effective_month,
          'idempotency_key',p_idempotency_key));
  end if;
  return true;
end $$;

alter function public.po_audit_staff_salary(uuid,uuid) owner to postgres;
revoke all on function public.po_audit_staff_salary(uuid,uuid) from public,anon,service_role;
grant execute on function public.po_audit_staff_salary(uuid,uuid) to authenticated;

create or replace function app_private.f15_builder_has_missing_translations(p_definition jsonb)
returns boolean
language plpgsql immutable set search_path = '' as $$
declare item jsonb;
begin
  if jsonb_typeof(p_definition->'title') is distinct from 'object'
    or jsonb_typeof(p_definition->'title'->'en') is distinct from 'string'
    or jsonb_typeof(p_definition->'title'->'ar') is distinct from 'string' then
    return true;
  end if;
  if btrim(p_definition->'title'->>'en') = '' or btrim(p_definition->'title'->>'ar') = '' then
    return true;
  end if;
  if jsonb_typeof(p_definition->'sections') is distinct from 'array'
    or jsonb_typeof(p_definition->'questions') is distinct from 'array' then
    return true;
  end if;
  for item in select value from jsonb_array_elements(p_definition->'sections') loop
    if jsonb_typeof(item->'title') is distinct from 'object'
      or jsonb_typeof(item->'title'->'en') is distinct from 'string'
      or jsonb_typeof(item->'title'->'ar') is distinct from 'string' then
      return true;
    end if;
    if btrim(item->'title'->>'en') = '' or btrim(item->'title'->>'ar') = '' then
      return true;
    end if;
  end loop;
  for item in select value from jsonb_array_elements(p_definition->'questions') loop
    if jsonb_typeof(item->'optionDescriptions')='array' and exists (select 1 from jsonb_array_elements(item->'optionDescriptions') d where jsonb_typeof(d->'en') is distinct from 'string' or jsonb_typeof(d->'ar') is distinct from 'string' or btrim(d->>'en')='' or btrim(d->>'ar')='') then return true; end if;
    if jsonb_typeof(item->'label') is distinct from 'object'
      or jsonb_typeof(item->'label'->'en') is distinct from 'string'
      or jsonb_typeof(item->'label'->'ar') is distinct from 'string' then
      return true;
    end if;
    if btrim(item->'label'->>'en') = '' or btrim(item->'label'->>'ar') = '' then
      return true;
    end if;
  end loop;
  return false;
end
$$;

alter function app_private.f15_builder_has_missing_translations(jsonb) owner to postgres;
revoke all on function app_private.f15_builder_has_missing_translations(jsonb) from public,anon,authenticated,service_role;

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
$$;;

alter function app_private.f15_valid_builder_definition_flat(jsonb,boolean) owner to postgres;
revoke all on function app_private.f15_valid_builder_definition_flat(jsonb,boolean) from public,anon,authenticated,service_role;

create or replace function public.workspace_payment_queue(
  workspace_id uuid,status_filter text,cursor_id uuid default null,page_size integer default 20
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; more boolean; next_id uuid; totals jsonb; unpaid_totals jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  if status_filter is null or status_filter not in ('all','installment','paid','refunded','notApproved')
    or page_size is null or page_size<1 or page_size>100 then return jsonb_build_object('status','invalid_input'); end if;
  with base as (
    select c.id client_id,s.id subscription_id,c.name,c.approval_state,
      coalesce(s.price_minor,l.price_minor,m.price_minor,0)::bigint price_minor,
      coalesce(s.currency,l.currency,m.currency,'EGP') currency,
      coalesce(sum(i.amount_minor) filter(where tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations cancel
          where cancel.workspace_id=i.workspace_id and cancel.obligation_id=i.id)),0)::bigint unpaid_minor
    from public.clients c
    left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    left join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
    left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
    where c.workspace_id=workspace_payment_queue.workspace_id
    group by c.id,s.id,l.price_minor,m.price_minor,l.currency,m.currency
  ), classified as (
    select b.*,case when b.approval_state is distinct from 'approved' then 'notApproved'
      when b.unpaid_minor>0 then 'installment'
      when b.subscription_id is not null and app_private.f22_refund_scope(workspace_payment_queue.workspace_id,b.subscription_id)='full' then 'refunded'
      else 'paid' end payment_status
    from base b
  ), page as (
    select c.* from classified c
    where (workspace_payment_queue.status_filter='all' or c.payment_status=workspace_payment_queue.status_filter)
      and (workspace_payment_queue.cursor_id is null or coalesce(c.subscription_id,c.client_id)>workspace_payment_queue.cursor_id)
    order by coalesce(c.subscription_id,c.client_id) limit workspace_payment_queue.page_size+1
  ), numbered as (select row_number() over(order by coalesce(p.subscription_id,p.client_id)) rn,p.* from page p)
  select coalesce(jsonb_agg(jsonb_build_object('client_id',n.client_id,'subscription_id',n.subscription_id,
      'name',n.name,'approval_state',n.approval_state,'package_name',(select v.name_en from public.package_versions v
        where v.workspace_id=workspace_payment_queue.workspace_id and v.id=coalesce(
          (select sx.package_version_id from public.subscriptions sx where sx.workspace_id=workspace_payment_queue.workspace_id and sx.id=n.subscription_id),
          (select cx.package_version_id from public.clients cx where cx.workspace_id=workspace_payment_queue.workspace_id and cx.id=n.client_id))),
      'price_minor',n.price_minor::text,'currency',n.currency,'payment_status',n.payment_status,
      'unpaid_by_currency',case when n.subscription_id is null then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('currency',q.currency,'unpaid_minor',q.unpaid_minor::text) order by q.currency)
        from (select i.currency,sum(i.amount_minor)::bigint unpaid_minor
          from public.subscription_installments i
          left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
          where i.workspace_id=workspace_payment_queue.workspace_id and i.subscription_id=n.subscription_id
            and tail.kind is distinct from 'collection' and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
          group by i.currency) q),'[]'::jsonb) end) order by n.rn) filter(where n.rn<=workspace_payment_queue.page_size),'[]'::jsonb),
      count(*)>workspace_payment_queue.page_size,
      (array_agg(coalesce(n.subscription_id,n.client_id) order by n.rn) filter(where n.rn<=workspace_payment_queue.page_size))[workspace_payment_queue.page_size]
    into items,more,next_id from numbered n;
  with row_balances as (
    select c.approval_state,s.id subscription_id,
      (app_private.f22_refund_scope(c.workspace_id,s.id)='full') has_full_refund,
      coalesce(sum(i.amount_minor) filter(where tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)),0)::bigint unpaid_minor
    from public.clients c left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
    left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
    where c.workspace_id=workspace_payment_queue.workspace_id group by c.id,s.id
  ), classified_rows as (
    select case when approval_state is distinct from 'approved' then 'notApproved'
      when unpaid_minor>0 then 'installment'
      when has_full_refund then 'refunded'
      else 'paid' end payment_status
    from row_balances
  ) select jsonb_build_object('all',count(*)::integer,
    'installment',count(*) filter(where payment_status='installment')::integer,
    'paid',count(*) filter(where payment_status='paid')::integer,
    'refunded',count(*) filter(where payment_status='refunded')::integer,
    'notApproved',count(*) filter(where payment_status='notApproved')::integer) into totals from classified_rows;
  select coalesce(jsonb_agg(jsonb_build_object('currency',q.currency,'unpaid_minor',q.amount::text) order by q.currency),'[]'::jsonb)
    into unpaid_totals from (select i.currency,sum(i.amount_minor) amount from public.subscription_installments i
      join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
      left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
      where i.workspace_id=workspace_payment_queue.workspace_id and tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
      group by i.currency) q;
  return jsonb_build_object('status','ok','items',items,'next_cursor',case when more then next_id else null end,'totals',totals,'unpaid_totals',unpaid_totals);
end $$;

alter function public.workspace_payment_queue(uuid,text,uuid,integer) owner to postgres;
revoke all on function public.workspace_payment_queue(uuid,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_payment_queue(uuid,text,uuid,integer) to authenticated;

create or replace function public.manual_client_create(request jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); role public.staff_role; ws uuid; version_id uuid; client_id uuid:=gen_random_uuid(); user_id uuid:=gen_random_uuid();
  fields jsonb; schedule jsonb; canonical record; version public.package_versions%rowtype; offer public.package_offers%rowtype;
  email_key text; phone_key text; normalized_username text; username_compact text; birth_date date; password_hash text;
  item jsonb; index_value integer:=0; prior_offset integer:=-1; total numeric:=0; cost integer; sampled timestamptz:=clock_timestamp();
  violated_constraint text; duplicate_field text;
begin
  if actor is null or not app_private.signup_auth_schema_compatible() then return '{"status":"unavailable"}'::jsonb; end if;
  role:=app_private.current_staff_role();
  if role not in ('platform_owner','workspace_owner') then return '{"status":"not_permitted"}'::jsonb; end if;
  if jsonb_typeof(request) is distinct from 'object' or (select count(*) from jsonb_object_keys(request))<>4
    or not request ?& array['workspace_id','package_version_id','fields','installments']
    or jsonb_typeof(request->'workspace_id') is distinct from 'string'
    or jsonb_typeof(request->'package_version_id') is distinct from 'string' then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  begin
    ws:=(request->>'workspace_id')::uuid; version_id:=(request->>'package_version_id')::uuid;
  exception when invalid_text_representation then
    return '{"status":"invalid_input"}'::jsonb;
  end;
  if not app_private.f12_actor_allowed(ws,'approve_registration',false)
    or not app_private.has_workspace_access(ws,'approve_registration') then return '{"status":"not_permitted"}'::jsonb; end if;
  fields:=request->'fields'; schedule:=nullif(request->'installments','null'::jsonb);
  if jsonb_typeof(fields) is distinct from 'object' or (select count(*) from jsonb_object_keys(fields))<>7
    or not fields ?& array['name','date_of_birth','username','telegram_username','email','phone','password']
    or exists(select 1 from jsonb_object_keys(fields) k where jsonb_typeof(fields->k) is distinct from 'string')
    or not app_private.signup_password_acceptable(fields->>'password')
    or cardinality(array_remove(regexp_split_to_array(fields->>'name','\s+'),''))<3
    or fields->>'date_of_birth' !~ '^\d{4}-\d{2}-\d{2}$'
    or length(btrim(fields->>'username'))=0
    or (fields->>'telegram_username'<>'' and fields->>'telegram_username' !~ '^@?[A-Za-z][A-Za-z0-9_]{4,31}$') then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  begin birth_date:=(fields->>'date_of_birth')::date; exception when others then return '{"status":"invalid_input"}'::jsonb; end;
  if birth_date >= (clock_timestamp() at time zone 'Africa/Cairo')::date then return '{"status":"invalid_input"}'::jsonb; end if;
  select * into canonical from app_private.signup_identity_normalization(fields->>'email',fields->>'phone');
  email_key:=canonical.email_key; phone_key:=canonical.phone_key;
  if email_key is null or phone_key is null then return '{"status":"invalid_input"}'::jsonb; end if;
  normalized_username:=lower(normalize(fields->>'username',NFKC));
  username_compact:=regexp_replace(normalized_username,'[\s_.-]+','','g');
  if normalized_username !~ '^[a-z0-9_.]{3,20}$' or username_compact=''
    or exists(select 1 from jsonb_array_elements_text(app_private.signup_reserved_usernames()) r(value)
      where regexp_replace(lower(normalize(r.value,NFKC)),'[\s_.-]+','','g')=username_compact)
    or exists(select 1 from public.workspaces w where w.id=ws and (normalized_username in (lower(normalize(w.slug,NFKC)),lower(normalize(w.name,NFKC)))
      or username_compact in (regexp_replace(lower(normalize(w.slug,NFKC)),'[\s_.-]+','','g'),regexp_replace(lower(normalize(w.name,NFKC)),'[\s_.-]+','','g')))) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  perform 1 from public.workspaces w where w.id=ws for share;
  if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  if role='workspace_owner' then
    perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=actor and m.revoked_at is null for share;
    if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  end if;
  select * into version from public.package_versions p where p.workspace_id=ws and p.id=version_id;
  if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  select * into offer from public.package_offers o where o.workspace_id=ws and o.id=version.offer_id for update;
  role:=app_private.current_staff_role();
  if role not in ('platform_owner','workspace_owner') then return '{"status":"not_permitted"}'::jsonb; end if;
  if not app_private.f12_actor_allowed(ws,'approve_registration',false)
    or not app_private.has_workspace_access(ws,'approve_registration') then return '{"status":"not_permitted"}'::jsonb; end if;
  if role='workspace_owner' then
    perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=actor and m.revoked_at is null for share;
    if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  end if;
  if offer.id is null or not offer.available or offer.current_version_id is distinct from version_id then return '{"status":"invalid_input"}'::jsonb; end if;
  if schedule is not null then
    if jsonb_typeof(schedule) is distinct from 'array' or jsonb_array_length(schedule)=0 then return '{"status":"invalid_input"}'::jsonb; end if;
    for item in select value from jsonb_array_elements(schedule) loop
      index_value:=index_value+1;
      if jsonb_typeof(item) is distinct from 'object' or (select count(*) from jsonb_object_keys(item))<>3
        or not item ?& array['seq','amount_minor','due_offset_days']
        or jsonb_typeof(item->'seq') is distinct from 'number' or (item->>'seq')::numeric<>index_value
        or jsonb_typeof(item->'amount_minor') is distinct from 'string' or item->>'amount_minor' !~ '^[0-9]+$'
        or length(ltrim(item->>'amount_minor','0'))>19 or (item->>'amount_minor')::numeric not between 1 and 9223372036854775807
        or jsonb_typeof(item->'due_offset_days') is distinct from 'number' or item->>'due_offset_days' !~ '^[0-9]+$'
        or (item->>'due_offset_days')::numeric not between 0 and 2147483647 then return '{"status":"invalid_input"}'::jsonb; end if;
      if (item->>'due_offset_days')::integer<=prior_offset then return '{"status":"invalid_input"}'::jsonb; end if;
      prior_offset:=(item->>'due_offset_days')::integer; total:=total+(item->>'amount_minor')::numeric;
    end loop;
    if total<>version.price_minor then return '{"status":"invalid_input"}'::jsonb; end if;
  end if;
  perform app_private.signup_lock_identity_keys(user_id,array['email:'||email_key,'phone:'||phone_key]);
  cost:=app_private.signup_bcrypt_cost();
  if cost is distinct from 10 then return '{"status":"unavailable"}'::jsonb; end if;
  password_hash:=extensions.crypt(fields->>'password',extensions.gen_salt('bf',cost));
  insert into app_private.manual_client_terms(workspace_id,client_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by)
    values(ws,client_id,version_id,version.price_minor,version.currency,version.commission_rate_bp,version.duration_days,version.duration_months,actor);
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,invited_at,
    confirmation_token,confirmation_sent_at,recovery_token,recovery_sent_at,email_change_token_new,email_change,email_change_sent_at,
    last_sign_in_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,phone,phone_confirmed_at,phone_change,phone_change_token,
    phone_change_sent_at,email_change_token_current,email_change_confirm_status,banned_until,reauthentication_token,
    reauthentication_sent_at,is_sso_user,deleted_at,is_anonymous)
  values('00000000-0000-0000-0000-000000000000',user_id,'authenticated','authenticated',email_key,password_hash,sampled,null,
    '',null,'',null,'','',null,null,'{"provider":"email","providers":["email"]}'::jsonb,'{"email_verified":true}'::jsonb,
    sampled,sampled,null,null,'','',null,'',0,null,'',null,false,null,false);
  insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    values(gen_random_uuid(),user_id::text,user_id,jsonb_build_object('sub',user_id::text,'email',email_key,'email_verified',false,'phone_verified',false),'email',sampled,sampled,sampled);
  insert into public.clients(id,workspace_id,auth_user_id,registration_link_id,package_version_id,email_normalized,phone_e164,name,date_of_birth,username_normalized,telegram_username)
    values(client_id,ws,user_id,null,version_id,email_key,phone_key,fields->>'name',birth_date,normalized_username,nullif(fields->>'telegram_username',''));
  if schedule is not null then
    insert into app_private.manual_client_installments(workspace_id,client_id,seq,amount_minor,due_offset_days)
      select ws,client_id,(value->>'seq')::integer,(value->>'amount_minor')::bigint,(value->>'due_offset_days')::integer from jsonb_array_elements(schedule);
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'client.manual_created','clients',client_id,ws,jsonb_build_object('source','manual','timestamp',sampled,'workspace_id',ws));
  set constraints all immediate;
  return jsonb_build_object('status','ok','client_id',client_id);
exception when unique_violation then
  get stacked diagnostics violated_constraint = constraint_name;
  duplicate_field:=case violated_constraint
    when 'users_email_partial_key' then 'email'
    when 'clients_email_normalized_key' then 'email'
    when 'account_identifier_claims_email_key_key' then 'email'
    when 'users_phone_key' then 'phone'
    when 'clients_phone_e164_key' then 'phone'
    when 'account_identifier_claims_phone_key_key' then 'phone'
    when 'clients_workspace_id_username_normalized_key' then 'username'
    else null
  end;
  if duplicate_field is null then return '{"status":"duplicate"}'::jsonb; end if;
  return jsonb_build_object('status','duplicate','field',duplicate_field);
when others then
  return '{"status":"unavailable"}'::jsonb;
end $$;

alter function public.manual_client_create(jsonb) owner to postgres;
revoke all on function public.manual_client_create(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.manual_client_create(jsonb) to authenticated;
