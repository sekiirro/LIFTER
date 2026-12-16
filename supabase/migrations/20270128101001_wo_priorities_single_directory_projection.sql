-- WO2: preserve the public 100-row directory contract while allowing its
-- owner-only priority reader to consume up to 1000 rows per projection call.
CREATE OR REPLACE FUNCTION public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  hide_trainers boolean := true;
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  requested_expiry text[];
  requested_urgency text[];
  sort_field text;
  sort_direction text;
  page_limit integer;
  cursor_value jsonb;
  cursor_key text;
  cursor_id uuid;
  next_cursor text;
  result_clients jsonb;
  sampled timestamptz := statement_timestamp();
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  -- TP-PO-1 (TP-BG-02): only owners see other trainers' identities.
  hide_trainers := coalesce(app_private.current_staff_role() not in
    ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role), true);
  if jsonb_typeof(p_query) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_query)) <> 4
    or not p_query ?& array['search_tokens','filters','sort','page']
    or jsonb_typeof(p_query->'search_tokens') is distinct from 'array'
    or jsonb_typeof(p_query->'filters') is distinct from 'object'
    or jsonb_typeof(p_query->'sort') is distinct from 'object'
    or jsonb_typeof(p_query->'page') is distinct from 'object' then
    return jsonb_build_object('status','invalid_input');
  end if;

  query_filters := p_query->'filters';
  query_sort := p_query->'sort';
  query_page := p_query->'page';
  search_tokens := p_query->'search_tokens';
  if (select count(*) from jsonb_object_keys(query_filters)) > 6
    or (query_filters - array['status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (select count(*) from jsonb_object_keys(query_sort)) <> 2
    or not query_sort ?& array['field','direction']
    or (select count(*) from jsonb_object_keys(query_page)) <> 2
    or not query_page ?& array['limit','cursor']
    or jsonb_array_length(search_tokens) > 10 then
    return jsonb_build_object('status','invalid_input');
  end if;

  if exists (select 1 from jsonb_array_elements(search_tokens) t(value)
    where jsonb_typeof(t.value) is distinct from 'string'
      or char_length(btrim(t.value#>>'{}')) not between 1 and 100)
    or exists (select 1 from jsonb_object_keys(query_filters) k
      where k <> 'includeUnassigned' and jsonb_typeof(query_filters->k) is distinct from 'array')
    or exists (select 1 from jsonb_each(query_sort) x where jsonb_typeof(x.value) is distinct from 'string')
    or jsonb_typeof(query_page->'limit') is distinct from 'number'
    or query_page->>'limit' !~ '^[0-9]{1,4}$'
    or jsonb_typeof(query_page->'cursor') not in ('null','string') then
    return jsonb_build_object('status','invalid_input');
  end if;

  page_limit := (query_page->>'limit')::integer;
  sort_field := query_sort->>'field';
  sort_direction := query_sort->>'direction';
  if page_limit not between 1 and 1000
    or (page_limit > 100 and current_setting('app.wo_priority_internal',true) is distinct from 'on')
    or sort_field not in ('status','package','expiry','urgency')
    or sort_direction not in ('asc','desc') then
    return jsonb_build_object('status','invalid_input');
  end if;

  if jsonb_typeof(query_filters->'status') = 'array' then
    if jsonb_array_length(query_filters->'status') > 20 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'status') x
      where x not in ('pending-approval','active','future','expiring',
        'expired','frozen','awaiting_activation','refunded','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_status
      from jsonb_array_elements_text(query_filters->'status') x(value);
  else requested_status := '{}'; end if;

  if jsonb_typeof(query_filters->'packageVersionIds') = 'array' then
    if jsonb_array_length(query_filters->'packageVersionIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'packageVersionIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_packages
      from jsonb_array_elements_text(query_filters->'packageVersionIds') x(value);
  else requested_packages := '{}'; end if;

  if jsonb_typeof(query_filters->'trainerIds') = 'array' then
    if jsonb_array_length(query_filters->'trainerIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'trainerIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_trainers
      from jsonb_array_elements_text(query_filters->'trainerIds') x(value);
  else requested_trainers := '{}'; end if;

  if jsonb_typeof(query_filters->'expiryBuckets') = 'array' then
    if jsonb_array_length(query_filters->'expiryBuckets') > 10 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'expiryBuckets') x
      where x not in ('awaiting_activation','active_over_72h','expiring_72h','expired','frozen','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_expiry
      from jsonb_array_elements_text(query_filters->'expiryBuckets') x(value);
  else requested_expiry := '{}'; end if;

  if jsonb_typeof(query_filters->'urgency') = 'array' then
    if jsonb_array_length(query_filters->'urgency') > 3 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'urgency') x
      where x not in ('HIGH','MID','LOW')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_urgency
      from jsonb_array_elements_text(query_filters->'urgency') x(value);
  else requested_urgency := '{}'; end if;

  include_unassigned := coalesce((query_filters->>'includeUnassigned')::boolean,false);

  if query_page->>'cursor' is not null then
    begin
      cursor_value := convert_from(decode(
        replace(replace(query_page->>'cursor','-','+'),'_','/') ||
          repeat('=',(4-length(query_page->>'cursor')%4)%4), 'base64'), 'UTF8')::jsonb;
      if jsonb_typeof(cursor_value) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(cursor_value)) <> 2
        or not cursor_value ?& array['id','key']
        or jsonb_typeof(cursor_value->'id') is distinct from 'string'
        or jsonb_typeof(cursor_value->'key') is distinct from 'string'
        or cursor_value->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or char_length(cursor_value->>'key') > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
      cursor_id := (cursor_value->>'id')::uuid;
      cursor_key := cursor_value->>'key';
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  with client_source as (
    select c.id, c.workspace_id, c.name, c.approval_state, c.created_at,
      c.username_normalized, c.telegram_username,
      coalesce(projected.summary->>'status', case when c.approval_state='pending-approval' then 'pending_approval' else 'other' end) as source_status,
      (projected.summary->>'subscription_id')::uuid as subscription_id,
      nullif(projected.summary->>'effective_end_exclusive','')::date as end_exclusive,
      coalesce(projected.summary->>'status','')='awaiting_activation' as pending_activation,
      current_trainer.trainer_user_id, trainer.display_name as trainer_name,
      sub.package_version_id as subscription_package_version_id,
      version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      plan_due.due_at as next_plan_due_at,
      plan_due.assignment_id as plan_assignment_id,
      plan_due.submission_id as plan_submission_id,
      checkin.due_at as next_checkin_due_at,
      review_source.assignment_id as review_assignment_id,
      review_source.submission_id as review_submission_id,
      freeze_data.started_at as freeze_started_at,
      freeze_data.resumption_date,
      delivered.initial_workout_delivered_at,
      delivered.initial_nutrition_delivered_at
    from public.clients c
    cross join lateral (select app_private.f22_subscription_core(c.workspace_id,c.id) as summary) projected
    left join public.subscriptions sub
      on sub.workspace_id=c.workspace_id and sub.id=(projected.summary->>'subscription_id')::uuid
    left join public.package_versions version
      on version.workspace_id=c.workspace_id and version.id=coalesce(sub.package_version_id,c.package_version_id)
    left join public.package_offers offer
      on offer.workspace_id=version.workspace_id and offer.id=version.offer_id
    left join lateral (select app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_user_id) current_trainer on true
    left join public.staff_profiles trainer on trainer.user_id=current_trainer.trainer_user_id
    left join lateral (
      select sla.deadline_at as due_at, assignment.id as assignment_id, app_private.po_submission_revision_identifier(submission.workspace_id,submission.assignment_id,submission.revision) as submission_id
      from public.form_assignments assignment
      join app_private.form_submissions submission
        on submission.workspace_id=assignment.workspace_id and submission.assignment_id=assignment.id
      
      join app_private.form_submission_slas sla
        on sla.workspace_id=assignment.workspace_id and sla.assignment_id=assignment.id
      where assignment.workspace_id=c.workspace_id and assignment.client_id=c.id
        and assignment.occurrence_key in ('initial:'||c.id::text,'initial')
        and not (
          exists (select 1 from public.plan_deliveries delivery
            where delivery.workspace_id=c.workspace_id and delivery.client_id=c.id
              and delivery.plan_kind='workout' and delivery.delivered_at>=submission.submitted_at)
          and exists (select 1 from public.plan_deliveries delivery
            where delivery.workspace_id=c.workspace_id and delivery.client_id=c.id
              and delivery.plan_kind='nutrition' and delivery.delivered_at>=submission.submitted_at)
        )
      order by case when assignment.occurrence_key='initial:'||c.id::text then 0 else 1 end,
        submission.submitted_at, assignment.id limit 1
    ) plan_due on true
    left join lateral (
      select min(due_at) as due_at from (
        select a.client_deadline_at as due_at
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and a.client_deadline_at is not null
          and not exists (select 1 from app_private.form_submissions submission
            where submission.workspace_id=a.workspace_id and submission.assignment_id=a.id)
        union all
        select submission.submitted_at + interval '24 hours' as due_at
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        join app_private.form_submissions submission
          on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and not exists (select 1 from app_private.workforce_checkin_transitions transition
            where transition.workspace_id=a.workspace_id and transition.assignment_id=a.id
              and transition.status='Followed Up')
          and not exists (select 1 from app_private.workforce_checkin_disputes dispute
            left join app_private.workforce_checkin_dispute_resolutions resolution
              on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
            where dispute.workspace_id=a.workspace_id and dispute.assignment_id=a.id and resolution.id is null)
      ) due_values
    ) checkin on true
    left join lateral (
      select candidate.assignment_id, candidate.submission_id
      from (
        select a.id as assignment_id, null::uuid as submission_id, a.client_deadline_at as due_at
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and a.client_deadline_at is not null
          and not exists (select 1 from app_private.form_submissions submission
            where submission.workspace_id=a.workspace_id and submission.assignment_id=a.id)
        union all
        select a.id, app_private.po_submission_revision_identifier(submission.workspace_id,submission.assignment_id,submission.revision), submission.submitted_at + interval '24 hours'
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        join app_private.form_submissions submission
          on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
        
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and not exists (select 1 from app_private.workforce_checkin_transitions transition
            where transition.workspace_id=a.workspace_id and transition.assignment_id=a.id
              and transition.status='Followed Up')
          and not exists (select 1 from app_private.workforce_checkin_disputes dispute
            left join app_private.workforce_checkin_dispute_resolutions resolution
              on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
            where dispute.workspace_id=a.workspace_id and dispute.assignment_id=a.id and resolution.id is null)
      ) candidate
      order by candidate.due_at, candidate.assignment_id limit 1
    ) review_source on review_source.assignment_id is not null
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, sub.id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where sub.id is not null and f.workspace_id=c.workspace_id and f.subscription_id=sub.id
        and app_private.f13_freeze_contribution(c.workspace_id,sub.id,f.id)>0
        and (statement_timestamp() at time zone 'Africa/Cairo')::date >= f.applied_on
        and (statement_timestamp() at time zone 'Africa/Cairo')::date <
          f.applied_on + app_private.f13_freeze_contribution(c.workspace_id,sub.id,f.id)
      order by f.applied_on desc,f.id desc limit 1
    ) freeze_data on true
    left join lateral (
      select min(d.delivered_at) filter (where d.plan_kind='workout') as initial_workout_delivered_at,
        min(d.delivered_at) filter (where d.plan_kind='nutrition') as initial_nutrition_delivered_at
      from public.plan_deliveries d
      where d.workspace_id=c.workspace_id and d.client_id=c.id
    ) delivered on true
    where c.workspace_id=p_workspace_id
  ), projected as (
    select source.*,
      case
        when source.approval_state='pending-approval' then 'pending_approval'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status='active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + interval '72 hours' then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state='pending-approval' then 'other'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null
          and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive)-sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status='expired' and source.end_exclusive is not null
        then greatest(0,(extract(epoch from (sampled-app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status='frozen' and source.freeze_started_at is not null
        then greatest(0,(extract(epoch from (sampled-source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))='infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))-sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_submission_id
        else source.review_submission_id end as urgency_source_submission_id
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state='pending-approval' then '0' else '1' end)||':'||lifecycle_state
        when 'package' then lpad((4-coalesce(tier_rank,0))::text,2,'0')||':'||coalesce(package_name,'')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:'||to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC','YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end)||':'||
          lpad((least(greatest(coalesce(urgency_remaining_seconds,100000000000000),-100000000000000)+100000000000000,199999999999999))::numeric(15,0)::text,15,'0')
      end as sort_key,
      case when name ~ '\s' then split_part(name,' ',1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name,'^\S+\s*','') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status)=0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value='pending-approval' and lifecycle_state='pending_approval')
          or (wanted.value='active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value=lifecycle_state)
          or (wanted.value='other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages)=0 or version_id=any(requested_packages))
      and ((cardinality(requested_trainers)=0 and not include_unassigned) or (trainer_user_id=any(requested_trainers) and (not hide_trainers or trainer_user_id=actor))
        or (include_unassigned and trainer_user_id is null))
      and (cardinality(requested_expiry)=0 or expiry_bucket=any(requested_expiry))
      and (cardinality(requested_urgency)=0 or urgency=any(requested_urgency))
      and (jsonb_array_length(search_tokens)=0 or not exists (
        select 1 from jsonb_array_elements_text(search_tokens) token(value)
        where position(lower(normalize(token.value,NFKC)) in lower(normalize(name,NFKC)))=0
          and position(lower(normalize(token.value,NFKC)) in lower(normalize(coalesce(username_normalized,''),NFKC)))=0
          and position(lower(normalize(token.value,NFKC)) in lower(normalize(coalesce(telegram_username,''),NFKC)))=0))
      and (cursor_id is null or
        (sort_direction='asc' and (sort_key>cursor_key or (sort_key=cursor_key and id>cursor_id))) or
        (sort_direction='desc' and (sort_key<cursor_key or (sort_key=cursor_key and id>cursor_id))))
  ), ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction='asc' then sort_key end asc,
        case when sort_direction='desc' then sort_key end desc, id asc
    ) as row_number
    from filtered
    order by case when sort_direction='asc' then sort_key end asc,
      case when sort_direction='desc' then sort_key end desc, id asc
    limit page_limit+1
  ), visible as (
    select * from ordered where row_number<=page_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'clientId',id,
      'platformUsername',username_normalized,
      'telegramUsername',telegram_username,
      'firstName',first_name,
      'lastName',last_name,
      'lifecycleState',lifecycle_state,
      'effectiveExpiry',case when end_exclusive is null then null else app_private.f23_cairo_date_start(end_exclusive) end,
      'remainingSeconds',case when urgency is not null and lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then expiry_seconds else null end,
      'elapsedSeconds',elapsed_seconds,
      'resumptionDate',resumption_date,
      'packageVersionId',version_id,
      'packageName',package_name,
      'packageTierRank',tier_rank,
      'purchasedDuration',purchased_duration,
      'responsibleTrainerName',case when hide_trainers and trainer_user_id is distinct from actor
        then null else trainer_name end,
      'isAssignedToMe',coalesce(trainer_user_id=actor,false),
      'hasResponsibleTrainer',trainer_user_id is not null,
      'initialWorkoutDeliveredAt',initial_workout_delivered_at,
      'initialNutritionDeliveredAt',initial_nutrition_delivered_at,
      'joinedAt',created_at,
      'urgency',urgency,
      'pendingActivation',pending_activation,
      'urgencyKind',urgency_kind,
      'urgencyDueAt',urgency_due_at,
      'urgencyRemainingSeconds',urgency_remaining_seconds,
      'urgencySourceAssignmentId',urgency_source_assignment_id,
      'urgencySourceSubmissionId',urgency_source_submission_id
    ) order by row_number),'[]'::jsonb),
    case when (select count(*) from ordered)>page_limit then
      rtrim(translate(replace(encode(convert_to(jsonb_build_object(
        'id',(select id from visible order by row_number desc limit 1),
        'key',(select sort_key from visible order by row_number desc limit 1)
      )::text,'UTF8'),'base64'),E'\n',''),'+/','-_'),'=') else null end
  from visible
  into result_clients,next_cursor;

  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return jsonb_build_object('status','ok','clients',result_clients,'next_cursor',next_cursor);
end
$function$;

CREATE OR REPLACE FUNCTION public.read_priorities(p_workspace_id uuid, p_cursor jsonb DEFAULT NULL::jsonb, p_page_size integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  directory_page jsonb;
  directory_cursor text := null;
  directory_page_setting text;
  directory_rows jsonb;
  directory_row jsonb;
  all_items jsonb := '[]'::jsonb;
  page_items jsonb;
  cursor_created timestamptz;
  cursor_key text;
  encoded_cursor text;
  last_item jsonb;
  unread_total integer := 0;
  total_rows integer := 0;
  exact_total integer := 0;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status','not_permitted');
  end if;
  if p_page_size is null or p_page_size not between 1 and 100
    or (p_cursor is not null and (
      jsonb_typeof(p_cursor) is distinct from 'object'
      or (select count(*) from jsonb_object_keys(p_cursor)) <> 2
      or not p_cursor ?& array['created_at','event_key']
      or jsonb_typeof(p_cursor->'created_at') is distinct from 'string'
      or jsonb_typeof(p_cursor->'event_key') is distinct from 'string'
    )) then
    return jsonb_build_object('status','invalid_input');
  end if;
  if p_cursor is not null then
    begin
      cursor_created := (p_cursor->>'created_at')::timestamptz;
      cursor_key := p_cursor->>'event_key';
      if not isfinite(cursor_created) or char_length(cursor_key) > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  -- Registration approvals remain open only while the authoritative state is pending.
  select coalesce(jsonb_agg(jsonb_build_object(
      'event_key','approval:'||c.id::text,'workspace_id',c.workspace_id,
      'kind','approval','source_ref',c.id::text,'created_at',c.created_at,
      'due_at',null,'read_at',s.read_at,'work_state','open','activities','[]'::jsonb,
      'display',jsonb_build_object('name',c.name,
        'href','/registration-approvals/'||c.id::text)
    ) order by c.created_at desc,c.id), '[]'::jsonb)
    into directory_rows
  from public.clients c
  left join app_private.priority_read_states s on s.recipient_user_id=actor
    and s.workspace_id=c.workspace_id and s.event_key='approval:'||c.id::text
  where c.workspace_id=p_workspace_id and c.approval_state='pending-approval'
    and app_private.f12_u5_authorized(p_workspace_id,'approve_registration');
  all_items := all_items || directory_rows;

  -- Due positive-balance installments, using the existing Cairo due-date and latest-ledger rules.
  with payment_rows as (
    select s.id subscription_id,s.client_id,i.id installment_id,i.amount_minor,s.currency,
      case when i.source_kind='renewal_schedule' then i.due_on
        when i.seq=1 or a.activated_at is null then null
        else ((a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset) end due_on,
      coalesce(t.paid_minor,0) paid_minor
    from public.subscriptions s
    join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
    left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    left join lateral (select case when e.kind='collection' then e.amount_minor else 0 end paid_minor
      from public.payment_events e where e.workspace_id=i.workspace_id
        and e.subscription_id=i.subscription_id and e.obligation_id=i.id
      order by e.revision desc limit 1) t on true
    where s.workspace_id=p_workspace_id
  )
  select all_items || coalesce(jsonb_agg(jsonb_build_object(
      'event_key','payment:'||p.installment_id::text,'workspace_id',p_workspace_id,
      'kind','payment','source_ref',p.installment_id::text,
      'created_at',coalesce(p.due_on::timestamp at time zone 'Africa/Cairo',statement_timestamp()),
      'due_at',case when p.due_on is null then null else app_private.f23_cairo_date_start(p.due_on)::text end,
      'read_at',rs.read_at,'work_state','open','activities','[]'::jsonb,
      'display',jsonb_build_object('name',c.name,'href','/payments/'||p.subscription_id::text||'?workspace='||p_workspace_id::text||'&client='||p.client_id::text)
    ) order by p.due_on,p.installment_id),'[]'::jsonb)
    into all_items
  from payment_rows p
  join public.clients c on c.workspace_id=p_workspace_id and c.id=p.client_id
  left join app_private.priority_read_states rs on rs.recipient_user_id=actor
    and rs.workspace_id=p_workspace_id and rs.event_key='payment:'||p.installment_id::text
  where p.due_on <= (statement_timestamp() at time zone 'Africa/Cairo')::date
    and greatest(p.amount_minor-p.paid_minor,0)>0
    and app_private.has_workspace_access(p_workspace_id,null);

  -- WO PLAN/REVIEW is sourced exclusively from the authorized directory projection.
  directory_page_setting := current_setting('app.wo_priority_internal',true);
  perform set_config('app.wo_priority_internal','on',true);
  loop
    directory_page := public.staff_client_directory_v2(p_workspace_id,
      jsonb_build_object('search_tokens','[]'::jsonb,'filters','{}'::jsonb,
        'sort',jsonb_build_object('field','status','direction','asc'),
        'page',jsonb_build_object('limit',1000,'cursor',directory_cursor)));
    if coalesce(directory_page->>'status','') <> 'ok' then
      raise exception 'priority_source_unavailable' using errcode='P0001';
    end if;
    directory_rows := directory_page->'clients';
    for directory_row in select value from jsonb_array_elements(directory_rows) loop
      if directory_row->>'urgencyKind' in ('plan','review') then
        declare
          source_assignment uuid := nullif(directory_row->>'urgencySourceAssignmentId','')::uuid;
          source_submission uuid := nullif(directory_row->>'urgencySourceSubmissionId','')::uuid;
          priority_kind text := directory_row->>'urgencyKind';
          priority_key text;
          activity_rows jsonb;
          state_read_at timestamptz;
          created timestamptz;
        begin
          if source_assignment is null then
            raise exception 'priority_source_unavailable' using errcode='P0001';
          end if;
          priority_key := priority_kind||':'||source_assignment::text||':'||coalesce(source_submission::text,'none');
          select coalesce(jsonb_agg(jsonb_build_object(
              'assignmentId',i.source_assignment_id,'submissionId',source_submission,
              'stage',i.stage,'createdAt',i.created_at,'readAt',i.read_at
            ) order by i.created_at,i.delivery_id),'[]'::jsonb)
            into activity_rows
          from app_private.form_alert_inbox i
          where i.workspace_id=p_workspace_id and i.recipient_user_id=actor
            and i.source_assignment_id=source_assignment
            and app_private.f15_alert_recipient_authorized(i.workspace_id,actor,i.stage)
            and i.stage in ('client_owners_immediate','client_trainer_24h','client_owners_24h','client_owners_48h','trainer_initial','trainer_owners_24h')
            and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(
              i.workspace_id,i.source_assignment_id,actor))
            and (source_submission is null or exists (
              select 1 from app_private.form_submissions fs
              where fs.workspace_id=i.workspace_id and fs.assignment_id=i.source_assignment_id
                and app_private.po_submission_revision_identifier(fs.workspace_id,fs.assignment_id,fs.revision)=source_submission));
          select s.read_at into state_read_at from app_private.priority_read_states s
          where s.recipient_user_id=actor and s.workspace_id=p_workspace_id and s.event_key=priority_key;
          created := coalesce(nullif(directory_row->>'urgencyDueAt','')::timestamptz,statement_timestamp());
          all_items := all_items || jsonb_build_array(jsonb_build_object(
            'event_key',priority_key,'workspace_id',p_workspace_id,'kind',priority_kind,
            'source_ref',source_assignment::text||':'||coalesce(source_submission::text,'none'),
            'created_at',created,'due_at',directory_row->>'urgencyDueAt','read_at',state_read_at,
            'work_state','open','activities',activity_rows,
            'display',jsonb_build_object(
              'name',concat_ws(' ',directory_row->>'firstName',directory_row->>'lastName'),
              'href','/clients/'||(directory_row->>'clientId'))));
        end;
      end if;
    end loop;
    directory_cursor := nullif(directory_page->>'next_cursor','');
    exit when directory_cursor is null;
  end loop;

  perform set_config('app.wo_priority_internal',coalesce(directory_page_setting,''),true);

  -- F23 replacement items retain their source request identity and existing per-recipient read_at.
  select all_items || coalesce(jsonb_agg(jsonb_build_object(
      'event_key','replacement:'||n.source_key::text,'workspace_id',n.workspace_id,
      'kind','replacement','source_ref',n.source_key::text,'created_at',n.created_at,
      'due_at',null,'read_at',n.read_at,'work_state','open','activities','[]'::jsonb,
      'display',jsonb_build_object('name',c.name,
        'href','/clients/'||c.id::text)
    ) order by n.created_at desc,n.id),'[]'::jsonb)
    into all_items
  from app_private.staff_inbox_notices n
  join public.food_replacement_requests q on q.workspace_id=n.workspace_id
    and q.id=n.source_key and q.status='open'
  join public.clients c on c.workspace_id=q.workspace_id and c.id=q.client_id
  where n.workspace_id=p_workspace_id and n.recipient_user_id=actor
    and n.notice_kind='food_replacement_open'
    and app_private.has_workspace_access(n.workspace_id,'coaching_work');

  -- Expiry notices remain open only while the existing source stage and
  -- effective-expiry revision are current. dismissed_at is not work state.
  select all_items || coalesce(jsonb_agg(jsonb_build_object(
      'event_key','notice:'||n.id::text,'workspace_id',n.workspace_id,
      'kind','notice','source_ref',n.source_key::text,'created_at',n.created_at,
      'due_at',app_private.f23_cairo_date_start(n.source_revision::date)::text,
      'read_at',n.read_at,'work_state','open','activities','[]'::jsonb,
      'display',jsonb_build_object('name',c.name,'href','/clients/'||c.id::text)
    ) order by n.created_at desc,n.id),'[]'::jsonb)
    into all_items
  from app_private.staff_inbox_notices n
  join public.subscriptions s on s.workspace_id=n.workspace_id and s.id=n.source_key
    and s.client_id=n.client_id
  join public.clients c on c.workspace_id=n.workspace_id and c.id=n.client_id
  cross join lateral (select app_private.f22_subscription_core(n.workspace_id,n.client_id) as summary) core
  where n.workspace_id=p_workspace_id and n.recipient_user_id=actor
    and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
    and n.source_revision=core.summary->>'effective_end_exclusive'
    and ((n.notice_kind='subscription_expired' and core.summary->>'status'='expired')
      or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead')
        and core.summary->>'status'='active'))
    and app_private.has_workspace_access(n.workspace_id,'coaching_work');

  -- Exact unread total is calculated before pagination.
  select coalesce(jsonb_agg(value order by (value->>'created_at')::timestamptz desc,value->>'event_key'),'[]'::jsonb)
    into all_items from jsonb_array_elements(all_items) value;
  select count(*) into unread_total from jsonb_array_elements(all_items) value
    where value->>'read_at' is null;
  select count(*) into exact_total from jsonb_array_elements(all_items);
  select coalesce(jsonb_agg(value order by (value->>'created_at')::timestamptz desc,value->>'event_key'),'[]'::jsonb)
    into all_items from jsonb_array_elements(all_items) value;
  if cursor_created is not null then
    select coalesce(jsonb_agg(value),'[]'::jsonb) into all_items
    from jsonb_array_elements(all_items) value
    where (value->>'created_at')::timestamptz < cursor_created
      or ((value->>'created_at')::timestamptz = cursor_created and value->>'event_key' > cursor_key);
  end if;
  select coalesce(jsonb_agg(value order by rn) filter(where rn<=p_page_size),'[]'::jsonb),
    count(*) into page_items,total_rows
  from (select value,row_number() over(order by (value->>'created_at')::timestamptz desc,value->>'event_key') rn
    from jsonb_array_elements(all_items) value) page;
  if total_rows>p_page_size then
    select value into last_item from jsonb_array_elements(page_items) value
      order by (value->>'created_at')::timestamptz asc,value->>'event_key' desc limit 1;
    encoded_cursor := rtrim(translate(replace(encode(convert_to(jsonb_build_object(
      'created_at',last_item->>'created_at','event_key',last_item->>'event_key')::text,'UTF8'),'base64'),'=',''),'+/','-_'),'=');
  else encoded_cursor := null; end if;
  return jsonb_build_object('status','ok','items',page_items,'next_cursor',encoded_cursor,
    'unread_count',unread_total,'total_count',exact_total);
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode='P0001';
end
$function$;
alter function public.staff_client_directory_v2(uuid,jsonb) owner to postgres;
revoke all on function public.staff_client_directory_v2(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.staff_client_directory_v2(uuid,jsonb) to authenticated;
alter function public.read_priorities(uuid,jsonb,integer) owner to postgres;
revoke all on function public.read_priorities(uuid,jsonb,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_priorities(uuid,jsonb,integer) to authenticated;

