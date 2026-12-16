-- S93 T002/T003: canonical WO Priorities read state and RPCs.
create table app_private.priority_read_states (
  recipient_user_id uuid not null references public.staff_profiles(user_id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  event_key text not null check (char_length(event_key) between 1 and 256),
  read_at timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (recipient_user_id, workspace_id, event_key)
);
create index priority_read_states_unread_idx
  on app_private.priority_read_states(recipient_user_id, workspace_id, read_at, event_key);
alter table app_private.priority_read_states owner to postgres;
alter table app_private.priority_read_states enable row level security;
alter table app_private.priority_read_states force row level security;
create policy priority_read_states_recipient_select on app_private.priority_read_states
  for select to authenticated using (recipient_user_id = (select auth.uid()));
revoke all on app_private.priority_read_states from public, anon, authenticated, service_role;

create function public.read_priorities(
  p_workspace_id uuid, p_cursor jsonb default null, p_page_size integer default 50
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  directory_page jsonb;
  directory_cursor text := null;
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
      'display',jsonb_build_object('name',c.name,'href','/subscriptions/'||p.subscription_id::text)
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
  loop
    directory_page := public.staff_client_directory_v2(p_workspace_id,
      jsonb_build_object('search_tokens','[]'::jsonb,'filters','{}'::jsonb,
        'sort',jsonb_build_object('field','status','direction','asc'),
        'page',jsonb_build_object('limit',100,'cursor',directory_cursor)));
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
            and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(
              i.workspace_id,i.source_assignment_id,actor))
            and (source_submission is null or exists (
              select 1 from app_private.form_submissions fs
              join public.form_answer_revisions ar on ar.workspace_id=fs.workspace_id
                and ar.assignment_id=fs.assignment_id and ar.revision=fs.revision
              where fs.workspace_id=i.workspace_id and fs.assignment_id=i.source_assignment_id
                and ar.id=source_submission));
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
    'unread_count',unread_total);
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode='P0001';
end
$$;
alter function public.read_priorities(uuid,jsonb,integer) owner to postgres;
revoke all on function public.read_priorities(uuid,jsonb,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_priorities(uuid,jsonb,integer) to authenticated;

create function public.set_priority_read_state(
  p_workspace_id uuid, p_event_key text, p_is_read boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  page_result jsonb;
  page_cursor text := null;
  cursor_json jsonb := null;
  current_item jsonb;
  valid_item boolean := false;
  source_id uuid;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id,'coaching_work')
    or p_event_key is null or char_length(p_event_key)>256 or p_is_read is null
    or split_part(p_event_key,':',1) not in ('approval','payment','plan','review','replacement','notice') then
    return jsonb_build_object('status','not_found');
  end if;
  -- Validate against the same authorized, current feed to reject forged, stale,
  -- foreign-workspace and resolved keys without leaking existence.
  loop
    page_result := public.read_priorities(p_workspace_id,cursor_json,100);
    if page_result->>'status' <> 'ok' then return jsonb_build_object('status','not_found'); end if;
    for current_item in select value from jsonb_array_elements(page_result->'items') loop
      if current_item->>'event_key'=p_event_key then valid_item := true; exit; end if;
    end loop;
    exit when valid_item or nullif(page_result->>'next_cursor','') is null;
    page_cursor := page_result->>'next_cursor';
    cursor_json := convert_from(decode(replace(replace(page_cursor,'-','+'),'_','/') ||
      repeat('=',(4-length(page_cursor)%4)%4),'base64'),'UTF8')::jsonb;
  end loop;
  if not valid_item then return jsonb_build_object('status','not_found'); end if;
  if split_part(p_event_key,':',1) in ('replacement','notice') then
    if split_part(p_event_key,':',1)='replacement' then
      source_id := split_part(p_event_key,':',2)::uuid;
      update app_private.staff_inbox_notices set read_at=case when p_is_read
        then coalesce(read_at,clock_timestamp()) else null end
        where workspace_id=p_workspace_id and recipient_user_id=actor and source_key=source_id
          and notice_kind='food_replacement_open';
    else
      source_id := split_part(p_event_key,':',2)::uuid;
      update app_private.staff_inbox_notices set read_at=case when p_is_read
        then coalesce(read_at,clock_timestamp()) else null end
        where workspace_id=p_workspace_id and recipient_user_id=actor and id=source_id
          and notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired');
    end if;
    if not found then return jsonb_build_object('status','not_found'); end if;
    return jsonb_build_object('status','ok');
  end if;
  insert into app_private.priority_read_states(recipient_user_id,workspace_id,event_key,read_at,updated_at)
  values(actor,p_workspace_id,p_event_key,case when p_is_read then clock_timestamp() else null end,clock_timestamp())
  on conflict(recipient_user_id,workspace_id,event_key) do update
    set read_at=case when p_is_read then coalesce(app_private.priority_read_states.read_at,clock_timestamp()) else null end,
        updated_at=clock_timestamp();
  return jsonb_build_object('status','ok');
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_found'); end if;
  raise exception 'priority_state_unavailable' using errcode='P0001';
end
$$;
alter function public.set_priority_read_state(uuid,text,boolean) owner to postgres;
revoke all on function public.set_priority_read_state(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_priority_read_state(uuid,text,boolean) to authenticated;

notify pgrst,'reload schema';
