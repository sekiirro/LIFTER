-- "Without a coach" is one thing everywhere: an approved client who is not being deleted and has no current trainer.
-- public.unassigned_clients and the Dashboard's coaches card already count exactly that. The client lists also
-- returned people who are still waiting for approval; those are reached by their own status, `pending-approval`.
--
-- The Platform Owner's list also accepts `expiringHours`, so a list opened from the Dashboard, where a subscription is
-- ending soon within 14 days, holds the clients that were counted there. Without it the list keeps its 72 hours.

CREATE OR REPLACE FUNCTION public.po_client_directory_v2(p_query jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  requested_workspaces uuid[];
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  expiring_hours integer := 72;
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
  if actor is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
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
  if (select count(*) from jsonb_object_keys(query_filters)) > 8
    or (query_filters - array['workspaceIds','status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned','expiringHours']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (query_filters ? 'expiringHours' and (jsonb_typeof(query_filters->'expiringHours') is distinct from 'number'
      or query_filters->>'expiringHours' !~ '^[1-9][0-9]{0,3}$'))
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
      where k not in ('includeUnassigned','expiringHours') and jsonb_typeof(query_filters->k) is distinct from 'array')
    or exists (select 1 from jsonb_each(query_sort) x where jsonb_typeof(x.value) is distinct from 'string')
    or jsonb_typeof(query_page->'limit') is distinct from 'number'
    or query_page->>'limit' !~ '^[0-9]{1,3}$'
    or jsonb_typeof(query_page->'cursor') not in ('null','string') then
    return jsonb_build_object('status','invalid_input');
  end if;

  page_limit := (query_page->>'limit')::integer;
  sort_field := query_sort->>'field';
  sort_direction := query_sort->>'direction';
  if page_limit not between 1 and 100
    or sort_field not in ('status','package','expiry','urgency')
    or sort_direction not in ('asc','desc') then
    return jsonb_build_object('status','invalid_input');
  end if;

  if jsonb_typeof(query_filters->'workspaceIds') = 'array' then
    if jsonb_array_length(query_filters->'workspaceIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'workspaceIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_workspaces
      from jsonb_array_elements_text(query_filters->'workspaceIds') x(value);
  else requested_workspaces := '{}'; end if;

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
  expiring_hours := coalesce((query_filters->>'expiringHours')::integer,72);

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
    select c.id, c.workspace_id, w.name as workspace_name,
      c.name, c.approval_state, c.created_at,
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
    join public.workspaces w on w.id = c.workspace_id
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
    where c.deletion_state = 'active'
      and (cardinality(requested_workspaces) = 0 or c.workspace_id = any(requested_workspaces))
  ), projected as (
    select source.*,
      case
        when source.approval_state='pending-approval' then 'pending_approval'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status='active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours) then 'expiring'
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
      and ((cardinality(requested_trainers)=0 and not include_unassigned) or trainer_user_id=any(requested_trainers) or (include_unassigned and trainer_user_id is null and approval_state='approved'))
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
      'workspaceId',workspace_id,
      'workspaceName',workspace_name,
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
      'responsibleTrainerName',trainer_name,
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
    or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return jsonb_build_object('status','ok','clients',result_clients,'next_cursor',next_cursor);
end
$function$;
alter function public.po_client_directory_v2(jsonb) owner to postgres;
revoke all on function public.po_client_directory_v2(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.po_client_directory_v2(jsonb) to authenticated;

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
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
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
        or (include_unassigned and trainer_user_id is null and approval_state='approved' and deletion_state='active'))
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
alter function public.staff_client_directory_v2(uuid, jsonb) owner to postgres;
revoke all on function public.staff_client_directory_v2(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_client_directory_v2(uuid, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.staff_client_trainer_facets(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  trainer_facets jsonb;
  unassigned_count integer;
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;

  with directory_rows as (
    select assignment.trainer_user_id, c.approval_state, c.deletion_state
    from public.clients c
    left join lateral (
      select app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_user_id
    ) assignment on true
    where c.workspace_id=p_workspace_id
  ), trainer_options as (
    select directory_rows.trainer_user_id as id, profile.display_name
    from directory_rows
    join public.staff_profiles profile on profile.user_id=directory_rows.trainer_user_id
    -- TP-PO-1 (TP-BG-02): a non-owner only ever gets their own facet.
    where app_private.current_staff_role() in
        ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role)
      or directory_rows.trainer_user_id=auth.uid()
    group by directory_rows.trainer_user_id, profile.display_name
  )
  select coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name)
      order by display_name,id) from trainer_options),'[]'::jsonb),
    (select count(*)::integer from directory_rows where trainer_user_id is null
      and approval_state='approved' and deletion_state='active')
  into trainer_facets,unassigned_count;

  if not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return jsonb_build_object('status','ok','trainers',trainer_facets,'unassigned_count',unassigned_count);
end
$function$;
alter function public.staff_client_trainer_facets(uuid) owner to postgres;
revoke all on function public.staff_client_trainer_facets(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_client_trainer_facets(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.po_platform_client_directory(p_search text DEFAULT NULL::text, p_workspace_id uuid DEFAULT NULL::uuid, p_trainer_id uuid DEFAULT NULL::uuid, p_unassigned boolean DEFAULT false, p_limit integer DEFAULT 25, p_cursor_name text DEFAULT NULL::text, p_cursor_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  term text := lower(normalize(btrim(coalesce(p_search, '')), NFKC));
  items jsonb; more boolean; last_name text; last_id uuid;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if char_length(term) > 100
    or p_limit is null or p_limit not between 1 and 100
    or p_unassigned is null
    or (p_trainer_id is not null and p_unassigned)
    or (p_cursor_name is null) <> (p_cursor_id is null)
    or char_length(coalesce(p_cursor_name, '')) > 400 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  with base as (
    select c.id, c.workspace_id, coalesce(c.name, '') as sort_name, c.approval_state,
      app_private.current_assigned_trainer(c.workspace_id, c.id) as trainer_user_id
    from public.clients c
    where c.deletion_state = 'active'
      and (p_workspace_id is null or c.workspace_id = p_workspace_id)
      and (term = '' or position(term in lower(normalize(coalesce(c.name, ''), NFKC))) > 0)
      and (p_cursor_name is null or (coalesce(c.name, ''), c.id) > (p_cursor_name, p_cursor_id))
  ), filtered as (
    select b.* from base b
    where (p_trainer_id is null or b.trainer_user_id = p_trainer_id)
      and (not p_unassigned or (b.trainer_user_id is null and b.approval_state = 'approved'))
    order by b.sort_name, b.id
    limit p_limit + 1
  ), numbered as (
    select row_number() over (order by f.sort_name, f.id) as rn, f.* from filtered f
  ), shown as (
    select n.*, w.name as workspace_name, t.display_name as trainer_name,
      app_private.f22_subscription_core(n.workspace_id, n.id) as summary
    from numbered n
    join public.workspaces w on w.id = n.workspace_id
    left join public.staff_profiles t on t.user_id = n.trainer_user_id
    where n.rn <= p_limit
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', s.id, 'name', nullif(s.sort_name, ''),
      'workspace_id', s.workspace_id, 'workspace_name', s.workspace_name,
      'trainer_user_id', s.trainer_user_id, 'trainer_name', s.trainer_name,
      'status', case
        when s.approval_state = 'pending-approval' then 'pending_approval'
        when s.summary->>'status' in ('awaiting_activation', 'expired', 'frozen', 'active', 'future', 'refunded')
          then s.summary->>'status'
        else 'other' end) order by s.rn) from shown s), '[]'::jsonb),
    (select count(*) from numbered) > p_limit,
    (select sort_name from shown order by rn desc limit 1),
    (select id from shown order by rn desc limit 1)
  into items, more, last_name, last_id;

  return jsonb_build_object('status', 'ok', 'items', items,
    'next_cursor', case when more then jsonb_build_object('name', last_name, 'id', last_id) else null end);
end $function$;
alter function public.po_platform_client_directory(text, uuid, uuid, boolean, integer, text, uuid) owner to postgres;
revoke all on function public.po_platform_client_directory(text, uuid, uuid, boolean, integer, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_client_directory(text, uuid, uuid, boolean, integer, text, uuid) to authenticated;

notify pgrst, 'reload schema';
