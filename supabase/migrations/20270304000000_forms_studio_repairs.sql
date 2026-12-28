-- Forms Studio, 1 of 3: repairs in the shared form engine's server half. No table, row, form or answer is changed.
-- Bodies are the ones that were live, with the lines under each comment changed.


-- B2. Follow-ups with nested conditions were judged wrong on the server.
CREATE OR REPLACE FUNCTION app_private.f15_question_applies(p_questions jsonb, p_question jsonb, p_answers jsonb, p_depth integer DEFAULT 0)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  rule jsonb := p_question->'when';
  condition jsonb;
  dependency jsonb;
  answer jsonb;
  matches boolean;
  any_match boolean := false;
  all_match boolean := true;
  mode_name text;
begin
  if p_depth > 64 then return false; end if;
  if rule is null or rule='null'::jsonb then return true; end if;
  mode_name := rule->>'mode';
  for condition in select value from jsonb_array_elements(coalesce(rule->'conditions','[]'::jsonb)) loop
    select q.value into dependency from jsonb_array_elements(p_questions) q(value)
    where q.value->>'id'=condition->>'questionId';
    if not found or not app_private.f15_question_applies(p_questions,dependency,p_answers,p_depth+1) then
      matches := false;
    else
      answer := p_answers->(condition->>'questionId');
      if condition->>'operator'='isAnswered' then
        matches := app_private.f15_answer_is_present(answer);
      elsif not app_private.f15_answer_is_present(answer) then
        matches := false;
      elsif condition->>'operator'='equals' then
        matches := answer=condition->'value';
      elsif condition->>'operator'='notEquals' then
        matches := answer is distinct from condition->'value';
      elsif condition->>'operator'='contains' then
        matches := jsonb_typeof(answer)='array' and answer @> jsonb_build_array(condition->'value');
      else
        matches := false;
      end if;
    end if;
    any_match := any_match or matches;
    all_match := all_match and matches;
  end loop;
  -- Nested groups are accepted when a form is saved, so they must count here too.
  for condition in select value from jsonb_array_elements(coalesce(rule->'groups','[]'::jsonb)) loop
    matches := app_private.f15_question_applies(p_questions,jsonb_build_object('when',condition),p_answers,p_depth+1);
    any_match := any_match or matches;
    all_match := all_match and matches;
  end loop;
  if mode_name='all' then return all_match; end if;
  if mode_name='any' then return any_match; end if;
  return false;
end
$function$;

-- B3. Choosing a removed weekly check-in again said "configured" but left it off.
CREATE OR REPLACE FUNCTION app_private.f23_weekly_checkin_run(p_today date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare today date := coalesce(p_today, (clock_timestamp() at time zone 'Africa/Cairo')::date);
  policy app_private.form_assignment_policies%rowtype; form_version public.form_versions%rowtype;
  snapshot_at timestamptz := transaction_timestamp(); checkin_key text; client_ids uuid[]; deadline_days integer;
  assigned record; total integer := 0; latest_status text;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_checkin_owner_required' using errcode = '42501';
  end if;
  if not isfinite(today) then raise exception 'invalid_input' using errcode = '22023'; end if;
  checkin_key := 'weekly_checkin:' || today::text;
  for policy in
    select p.* from app_private.form_assignment_policies p where p.trigger_kind = 'weekly_checkin' and p.active
    order by p.workspace_id
  loop
    begin
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:'||policy.workspace_id::text||':'||policy.form_id::text, 0));
      if exists (select 1 from app_private.form_assignment_occurrences o
        where o.workspace_id = policy.workspace_id and o.policy_id = policy.id and o.occurrence_key = checkin_key) then
        continue;
      end if;
      select v.status into latest_status from public.form_versions v
        where v.workspace_id = policy.workspace_id and v.form_id = policy.form_id
        order by v.version_number desc limit 1;
      select v.* into form_version from public.form_versions v
        where v.workspace_id = policy.workspace_id and v.form_id = policy.form_id
          and v.version_number = policy.version_number and v.status = 'published'
          and app_private.f15_current_terms_policy(v.terms_policy_version);
      if not found or latest_status = 'retired' or not app_private.f23_checkin_definition_valid(form_version.definition) then
        continue;
      end if;
      deadline_days := coalesce((policy.timing->>'client_deadline_days')::integer, 3);
      -- FR-009: only clients with an active (not frozen, not expired) entitlement today.
      select coalesce(array_agg(c.id order by c.id), '{}'::uuid[]) into client_ids
      from public.clients c
      where c.workspace_id = policy.workspace_id and c.approval_state = 'approved' and c.deactivated_at is null
        and exists (select 1 from public.subscriptions s
          where s.workspace_id = c.workspace_id and s.client_id = c.id
            and app_private.f13_project_entitlement(s.workspace_id, s.id, today)->>'status' = 'active')
        and app_private.f23_checkin_due_index(c.workspace_id, c.id, today) is not null;
      insert into app_private.form_assignment_occurrences(workspace_id, policy_id, occurrence_key, snapshot_at,
        audience_client_ids, version_number, trigger_kind, created_by)
      values (policy.workspace_id, policy.id, checkin_key, snapshot_at, client_ids, policy.version_number,
        'weekly_checkin', policy.configured_by)
      on conflict (workspace_id, policy_id, occurrence_key) do nothing;
      for assigned in
        insert into public.form_assignments(workspace_id, client_id, form_id, version_number, terms_policy_version,
          policy_kind, version_snapshot, occurrence_key, audience_snapshot_at, client_deadline_at, policy_id, configured_by)
        select policy.workspace_id, x.id, form_version.form_id, form_version.version_number, form_version.terms_policy_version,
          form_version.policy_kind, form_version.definition, checkin_key, snapshot_at,
          (((today + deadline_days + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 millisecond'),
          policy.id, policy.configured_by
        from unnest(client_ids) x(id)
        on conflict (workspace_id, client_id, form_id, occurrence_key) do nothing
        returning id, client_id
      loop
        total := total + 1;
        insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
        values (null, 'form.assignment_occurrence_materialized', 'form_assignments', assigned.id, policy.workspace_id,
          jsonb_build_object('client_id', assigned.client_id, 'form_id', form_version.form_id, 'occurrence_key', checkin_key,
            'version_number', form_version.version_number, 'trigger_kind', 'weekly_checkin'));
      end loop;
    exception when others then
      -- A3: one failing policy never aborts the job for the other workspaces; the skip is audited.
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (null, 'form.weekly_checkin_policy_skipped', 'form_assignment_policies', policy.id, policy.workspace_id,
        jsonb_build_object('sqlstate', sqlstate, 'occurrence_key', checkin_key));
    end;
  end loop;
  return total;
end $function$;

CREATE OR REPLACE FUNCTION public.configure_weekly_checkin_form(p_workspace_id uuid, p_form_id uuid, p_version_number integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid(); role public.staff_role; policy_id uuid; latest_status text;
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_form_id is null or p_version_number is null then
    return '{"status":"invalid"}'::jsonb;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:'||p_workspace_id::text||':'||p_form_id::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f23-checkin:'||p_workspace_id::text, 0));
  role := app_private.current_staff_role();
  if role is null or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select v.status into latest_status from public.form_versions v
    where v.workspace_id = p_workspace_id and v.form_id = p_form_id
    order by v.version_number desc limit 1;
  if latest_status is null or latest_status = 'retired' or not exists (
    select 1 from public.form_versions v
    where v.workspace_id = p_workspace_id and v.form_id = p_form_id and v.version_number = p_version_number
      and v.status = 'published' and app_private.f15_current_terms_policy(v.terms_policy_version)) then
    return '{"status":"not_found"}'::jsonb;
  end if;
  if not app_private.f23_checkin_definition_valid((select v.definition from public.form_versions v
      where v.workspace_id = p_workspace_id and v.form_id = p_form_id and v.version_number = p_version_number)) then
    return '{"status":"invalid"}'::jsonb;
  end if;
  -- Another form already serves as the weekly check-in, or this form has a different F15 trigger.
  if exists (select 1 from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' and p.form_id <> p_form_id)
    or exists (select 1 from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.form_id = p_form_id and p.trigger_kind <> 'weekly_checkin') then
    return '{"status":"conflict"}'::jsonb;
  end if;
  insert into app_private.form_assignment_policies(workspace_id, form_id, version_number, audience_kind,
    specific_client_ids, trigger_kind, timing, stop_conditions, configured_by)
  values (p_workspace_id, p_form_id, p_version_number, 'all_active_clients', '{}', 'weekly_checkin',
    '{"client_deadline_days":3}'::jsonb, '{"frozen":true,"inactive":true}'::jsonb, actor)
  on conflict (workspace_id, form_id) do update set version_number = excluded.version_number,
    configured_by = excluded.configured_by, updated_at = transaction_timestamp(), active = true
  returning id into policy_id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'progress.checkin_form_configured', 'form_assignment_policies', policy_id, p_workspace_id,
    jsonb_build_object('form_id', p_form_id, 'version_number', p_version_number));
  return jsonb_build_object('status', 'configured', 'policy_id', policy_id);
end $function$;

-- B7. A client could not be approved when the rule of their first form had been switched off. That form is chosen for the
-- workspace, or by hand for one client, and goes out with the approval. The rule only decides what is sent by itself.
create or replace function app_private.guard_active_assignment_policy_occurrence() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare
  is_active boolean;
begin
  if new.trigger_kind = 'onboarding' and new.occurrence_key ~ '^initial:[0-9a-f-]{36}$' then return new; end if;
  select p.active into is_active
  from app_private.form_assignment_policies p
  where p.workspace_id = new.workspace_id
    and p.id = new.policy_id;
  if not coalesce(is_active, false) then
    raise exception 'assignment policy is deactivated' using errcode = '42501';
  end if;
  return new;
end
$function$;

-- B4. A copied form lost the meaning of its questions.
CREATE OR REPLACE FUNCTION app_private.copy_workspace_form(p_workspace_id uuid, p_source_form_id uuid, p_request_id uuid, p_actor_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  source_version public.form_versions%rowtype;
  source_name text;
  new_form uuid:=pg_catalog.gen_random_uuid();
  hash text;
  cached jsonb;
  result jsonb;
  new_definition jsonb;
begin
  if p_workspace_id is null or p_source_form_id is null or p_request_id is null or p_actor_user_id is null then
    return jsonb_build_object('status','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f15-builder-request:'||p_workspace_id::text||':'||p_actor_user_id::text||':'||p_request_id::text,0));
  if auth.uid() is not null and (
    app_private.current_staff_role() is null
    or not app_private.role_has_capability(app_private.current_staff_role(),'author_forms')
    or not app_private.has_workspace_access(p_workspace_id,'author_forms')
  ) then return null; end if;
  hash:=pg_catalog.md5(p_source_form_id::text);
  cached:=app_private.f15_builder_cached_result(p_workspace_id,p_actor_user_id,p_request_id,'copy',hash);
  if cached is not null then return cached; end if;
  select f.name into source_name from public.forms f
    where f.workspace_id=p_workspace_id and f.id=p_source_form_id;
  select v.* into source_version from public.form_versions v
    where v.workspace_id=p_workspace_id and v.form_id=p_source_form_id
    order by v.version_number desc limit 1;
  if source_name is null or not found then return jsonb_build_object('status','missing'); end if;
  if source_version.status='retired' then return jsonb_build_object('status','invalid'); end if;

  -- A question id is its meaning (workoutAdherence, B04...). Ids only need to be unique inside one form,
  -- so a copy keeps them, and every reference between questions stays right by itself.
  new_definition:=source_version.definition;
  insert into public.forms(workspace_id,id,name) values(p_workspace_id,new_form,source_name);
  insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
    values(p_workspace_id,new_form,1,source_version.terms_policy_version,new_definition,'draft');
  result:=jsonb_build_object('status','ok','formId',new_form,'revision',1,
    'definition',new_definition,'name',source_name,'formStatus','draft');
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(p_actor_user_id,'form.copied','forms',new_form,p_workspace_id,
      jsonb_build_object('form_id',new_form,'source_form_id',p_source_form_id));
  perform app_private.f15_builder_store_result(p_workspace_id,p_actor_user_id,p_request_id,'copy',hash,result);
  return result;
end
$function$;

-- B6. Let every form use the weight, small-number and glass controls of the intake form.
CREATE OR REPLACE FUNCTION app_private.f15_valid_presentation(p_pres jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
      'budgetCards','segmented','amountSlider','elasticGallery','date',
      'weightCounter','countScale','glassOptions'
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
$function$;

-- A draft is saved while it is being written, so an unfinished scale word or a range typed halfway must not stop the
-- save. Publishing still refuses both.
do $$
declare body text := pg_catalog.pg_get_functiondef('app_private.f15_valid_builder_definition_flat(jsonb,boolean)'::regprocedure);
  part text[];
begin
  foreach part slice 1 in array array[
    ['      or (question->''validation'' ? ''min'' and question->''validation'' ? ''max''',
     '      or (p_publishing and question->''validation'' ? ''min'' and question->''validation'' ? ''max'''],
    ['      or not app_private.f15_valid_slider_label(question->''labels''->''minimum'')',
     '      or p_publishing and not app_private.f15_valid_slider_label(question->''labels''->''minimum'')'],
    ['      or not app_private.f15_valid_slider_label(question->''labels''->''middle'')',
     '      or p_publishing and not app_private.f15_valid_slider_label(question->''labels''->''middle'')'],
    ['      or not app_private.f15_valid_slider_label(question->''labels''->''maximum'')) then return false; end if;',
     '      or p_publishing and not app_private.f15_valid_slider_label(question->''labels''->''maximum'')) then return false; end if;'],
    ['        or btrim(coalesce(question->''labels''->''minimum''->>''en''',
     '        or p_publishing and btrim(coalesce(question->''labels''->''minimum''->>''en'''],
    ['        or btrim(coalesce(question->''labels''->''middle''->>''en''',
     '        or p_publishing and btrim(coalesce(question->''labels''->''middle''->>''en'''],
    ['        or btrim(coalesce(question->''labels''->''maximum''->>''en''',
     '        or p_publishing and btrim(coalesce(question->''labels''->''maximum''->>''en''']
  ] loop
    if pg_catalog.array_length(pg_catalog.string_to_array(body, part[1]), 1) <> 2 then
      raise exception 'f15_valid_builder_definition_flat is not the reviewed version';
    end if;
    body := replace(body, part[1], part[2]);
  end loop;
  execute body;
end $$;
