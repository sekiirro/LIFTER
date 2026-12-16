-- WO2: batch activity and read-state projection for all plan/review rows
-- returned by each internal directory page instead of issuing two queries per row.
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
  activity_map jsonb := '{}'::jsonb;
  state_map jsonb := '{}'::jsonb;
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
    with sources as (
      select distinct value->>'urgencyKind' as priority_kind,
        nullif(value->>'urgencySourceAssignmentId','')::uuid as source_assignment,
        nullif(value->>'urgencySourceSubmissionId','')::uuid as source_submission
      from jsonb_array_elements(directory_rows) d(value)
      where value->>'urgencyKind' in ('plan','review')
    ), activity_groups as (
      select source.priority_kind||':'||source.source_assignment::text||':'||
          coalesce(source.source_submission::text,'none') as priority_key,
        coalesce(jsonb_agg(jsonb_build_object(
          'assignmentId',i.source_assignment_id,'submissionId',source.source_submission,
          'stage',i.stage,'createdAt',i.created_at,'readAt',i.read_at
        ) order by i.created_at,i.delivery_id)
          filter(where i.source_assignment_id is not null),'[]'::jsonb) as activities,
        max(read_state.read_at) as read_at
      from sources source
      left join app_private.form_alert_inbox i
        on i.workspace_id=p_workspace_id and i.recipient_user_id=actor
        and i.source_assignment_id=source.source_assignment
        and app_private.f15_alert_recipient_authorized(i.workspace_id,actor,i.stage)
        and i.stage in ('client_owners_immediate','client_trainer_24h','client_owners_24h','client_owners_48h','trainer_initial','trainer_owners_24h')
        and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(
          i.workspace_id,i.source_assignment_id,actor))
        and (source.source_submission is null or exists (
          select 1 from app_private.form_submissions fs
          where fs.workspace_id=i.workspace_id and fs.assignment_id=i.source_assignment_id
            and app_private.po_submission_revision_identifier(fs.workspace_id,fs.assignment_id,fs.revision)=source.source_submission))
      left join app_private.priority_read_states read_state
        on read_state.recipient_user_id=actor and read_state.workspace_id=p_workspace_id
        and read_state.event_key=source.priority_kind||':'||source.source_assignment::text||':'||
          coalesce(source.source_submission::text,'none')
      group by source.priority_kind,source.source_assignment,source.source_submission
    )
    select coalesce(jsonb_object_agg(priority_key,activities),'{}'::jsonb),
      coalesce(jsonb_object_agg(priority_key,read_at),'{}'::jsonb)
      into activity_map,state_map
    from activity_groups;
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
          activity_rows := coalesce(activity_map->priority_key,'[]'::jsonb);
          state_read_at := nullif(state_map->>priority_key,'')::timestamptz;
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
alter function public.read_priorities(uuid,jsonb,integer) owner to postgres;
revoke all on function public.read_priorities(uuid,jsonb,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_priorities(uuid,jsonb,integer) to authenticated;
