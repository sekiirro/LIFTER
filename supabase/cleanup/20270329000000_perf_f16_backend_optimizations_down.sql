-- Rollback for 20270329000000_perf_f16_backend_optimizations.sql (merged main 948294b2, ledger 634)
drop function if exists public.wo_home_summary(uuid);
drop function if exists public.wo_home_payments_page(uuid, text, text, text, integer, integer);
drop function if exists public.workspace_payments_ledger_page(uuid, text, text, text, text, text, text, date, text, integer, integer);
drop function if exists public.po_finance_month_summary(date, uuid);
drop function if exists public.po_finance_month_lines(date, uuid, text, text, integer, integer);
drop function if exists public.po_finance_open_summary();
drop function if exists public.po_finance_open_dues(uuid, text, integer, integer);
drop function if exists public.read_priorities_summary(uuid);
drop function if exists public.read_priorities_filtered(uuid, jsonb, integer, boolean, text, text);
drop function if exists public.read_priority_client_facts(uuid, uuid[]);

CREATE OR REPLACE FUNCTION app_private.f22_refund_scope(p_workspace_id uuid, p_subscription_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with continuous as (
    select s.id from public.subscriptions s
    where s.workspace_id = p_workspace_id
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = p_subscription_id
  ), obligations as (
    select coalesce(t.amount_minor, 0) as collected_minor,
      coalesce((select sum(-x.amount_minor) from public.refund_allocation_events x
        where x.workspace_id = i.workspace_id and x.subscription_id = i.subscription_id
          and x.obligation_id = i.id), 0) as refunded_minor
    from public.subscription_installments i
    join continuous c on c.id = i.subscription_id
    left join lateral (
      select e.kind, e.amount_minor from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) t on true
    where i.workspace_id = p_workspace_id and t.kind = 'collection'
  )
  select case
    when not exists (
      select 1 from public.refund_operations r
      join continuous c on c.id = r.subscription_id
      where r.workspace_id = p_workspace_id
    ) then null
    -- The plan goes on: whatever went back, it was a part.
    when not exists (select 1 from app_private.ending_refunds r join continuous c on c.id = r.subscription_id
      where r.workspace_id = p_workspace_id) then 'partial'
    when exists (select 1 from obligations o where o.refunded_minor < o.collected_minor) then 'partial'
    else 'full'
  end
$function$
;

CREATE OR REPLACE FUNCTION app_private.po_money_lines(p_from date, p_to date)
 RETURNS TABLE(id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid, day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with events as materialized (
    select e.id, e.kind, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.collected_on, e.amount_minor, e.commission_minor,
      e.currency::text as currency, fx.status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.income_rates fx on fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= p_from::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < p_to::timestamp at time zone 'Africa/Cairo'
  ), nothing as (
    select c.id as a, r.id as b from events r
    join events c on c.workspace_id = r.workspace_id and c.id = r.reverses_event_id
    where date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.status is not distinct from r.status and c.rate is not distinct from r.rate))
  )
  select e.id, case e.kind when 'collection' then 'in' else 'undo' end, e.workspace_id, e.subscription_id, e.obligation_id,
    e.revision, e.reverses_event_id, e.day, e.collected_on, e.amount_minor, e.commission_minor, e.currency, e.rate, e.egp,
    e.commission_minor * e.rate
  from events e
  where not exists (select 1 from nothing n where n.a = e.id or n.b = e.id)
  union all
  -- A refund uses the rate of the payment it gives back, as the report does.
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null, coalesce(a.source_collection_event_id, a.source_upgrade_id),
    a.effective_on, null, a.amount_minor, a.commission_minor, a.currency::text, r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.income_rates fx
    on fx.workspace_id = a.workspace_id and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= p_from and a.effective_on < p_to
$function$
;

CREATE OR REPLACE FUNCTION app_private.po_plan_steps(p_subscriptions uuid[])
 RETURNS TABLE(id uuid, workspace_id uuid, client_id uuid, subscription_id uuid, plan uuid, seq integer, place integer, many integer, why text, pack text, amount_minor bigint, commission_minor bigint, currency text, due_on date, paid_on date, revision integer, tail_id uuid, paid boolean, payable boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select i.id, i.workspace_id, s.client_id, i.subscription_id, coalesce(i.renewal_id, i.subscription_id), i.seq, n.place, n.many,
    case when n.place > 1 then 'next' when i.renewal_id is not null or s.kind = 'renewal' then 'renewal' else 'new' end,
    v.name_en, i.amount_minor::bigint,
    app_private.f12_commission_minor(i.amount_minor, case when i.renewal_id is null then s.commission_rate_bp else i.renewal_commission_rate_bp end),
    i.currency::text,
    case when i.renewal_id is not null or s.kind = 'renewal' then i.due_on when i.seq = 1 or a.activated_at is null then null
      else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset end,
    case when t.kind = 'collection' then t.collected_on end, coalesce(t.revision, 0), t.id, coalesce(t.kind = 'collection', false),
    coalesce(t.kind, '') <> 'collection' and c.approval_state = 'approved' and c.deletion_state = 'active'
      and not exists (select 1 from app_private.ending_refunds o where o.workspace_id = i.workspace_id and o.subscription_id = i.subscription_id)
      and (i.seq = 1 or (a.activated_at is not null and not exists (
        select 1 from public.subscription_installments b
        left join lateral (select e.kind from public.payment_events e
          where e.workspace_id = b.workspace_id and e.obligation_id = b.id order by e.revision desc limit 1) z on true
        where b.workspace_id = i.workspace_id and b.subscription_id = i.subscription_id and b.seq < i.seq
          and b.renewal_id is not distinct from i.renewal_id and z.kind is distinct from 'collection')))
  from (
    select x.*, row_number() over w as place, count(*) over (partition by x.subscription_id, x.renewal_id) as many
    from public.subscription_installments x
    where x.subscription_id = any(p_subscriptions)
      and not exists (select 1 from public.subscription_obligation_cancellations q
        where q.workspace_id = x.workspace_id and q.obligation_id = x.id)
    window w as (partition by x.subscription_id, x.renewal_id order by x.seq)
  ) n
  join public.subscription_installments i on i.id = n.id
  join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
  join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
  left join public.subscription_renewals r on r.workspace_id = i.workspace_id and r.id = i.renewal_id
  left join public.package_versions v on v.workspace_id = i.workspace_id and v.id = coalesce(r.package_version_id, s.package_version_id)
  left join public.subscription_activations a on a.workspace_id = i.workspace_id and a.subscription_id = i.subscription_id
  left join lateral (select e.id, e.kind, e.revision, e.collected_on from public.payment_events e
    where e.workspace_id = i.workspace_id and e.obligation_id = i.id order by e.revision desc limit 1) t on true
$function$
;

CREATE OR REPLACE FUNCTION public.po_finance_month(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;

  with lines as materialized (
    select l.* from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(distinct l.subscription_id) from lines l)) x
  )
  select (select array_agg(distinct l.subscription_id) from lines l),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', s.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
      'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
      'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
      -- A rate that is missing: may it be typed already, or can the bank still send it? A refund waits with the payment it gives back.
      'type', case when l.rate is null and l.kind <> 'back' and app_private.po_rate_may_be_typed(l.currency, l.day) then true end,
      'typed', case when fx.provider_key = 'TYPED' then (fx.typed_at at time zone 'Africa/Cairo')::date end,
      -- One refund can give back several payments. They carry the same `op`.
      'op', g.refund_operation_id, 'said', why.reason, 'moved', case when why.kind = 'smaller' then (select v.name_en from public.subscription_package_changes g join public.package_versions v on v.workspace_id = g.workspace_id and v.id = g.package_version_id where g.workspace_id = l.workspace_id and g.refund_operation_id = why.refund_operation_id) end, 'coach', (select p.display_name from public.staff_profiles p where p.user_id = why.coach_user_id), 'points', why.points::text,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', case when u.id is not null then 'upgrade' else x.why end,
      'pack', coalesce(case when u.id is null then x.pack end, (select v.name_en from public.package_versions v where v.workspace_id = s.workspace_id
        and v.id = coalesce(u.package_version_id, s.package_version_id))),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end, 'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      -- Only the last word about an instalment can be taken back, and not when some of it was refunded or the plan has ended.
      'can', case when l.kind = 'in' and x.tail_id = l.id and not exists (select 1 from app_private.ending_refunds o
        where o.workspace_id = l.workspace_id and o.subscription_id = l.subscription_id)
        and not exists (select 1 from public.refund_allocation_events o where o.workspace_id = l.workspace_id and o.source_collection_event_id = l.id) then true end
    )) order by l.day, l.id), '[]'::jsonb)
    into subs, list
  from lines l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join steps x on x.id = l.obligation_id
  left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
    and u.id = case when l.kind = 'back' then l.source_id else l.id end
  left join public.refund_allocation_events g on l.kind = 'back' and g.workspace_id = l.workspace_id and g.id = l.id
  left join app_private.refund_reasons why on why.refund_operation_id = g.refund_operation_id
  left join app_private.income_rates fx on fx.workspace_id = l.workspace_id
    and fx.event_id = case when l.kind = 'back' then l.source_id else l.id end;
  return jsonb_build_object('status', 'ok', 'month', to_char(p_month, 'YYYY-MM'), 'lines', list,
      -- The newest saved rate of each currency, to compare a typed one with.
      'rates', coalesce((select jsonb_object_agg(q.source_currency, q.rate::text) from (
        select distinct on (s.source_currency) s.source_currency, s.rate from app_private.income_rates s
        where s.status = 'ready' and s.source_currency <> 'EGP' order by s.source_currency, s.transaction_at desc, s.event_id) q), '{}'::jsonb))
    || app_private.po_money_names(coalesce(subs, '{}'));
end $function$
;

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
$function$
;

CREATE OR REPLACE FUNCTION public.staff_client_directory(p_workspace_id uuid, p_search text DEFAULT NULL::text, p_approval_state text DEFAULT NULL::text, p_subscription_status text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_assignment text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  needle text;
  rows jsonb;
  more boolean;
  actor uuid := auth.uid();
  can_assign boolean;
  code_needle text;
  username_needle text;
  sampled timestamptz := statement_timestamp();
begin
  if p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  can_assign := actor is not null and (
    app_private.is_platform_owner()
    or exists (
      select 1 from public.workspace_memberships m
      join public.staff_profiles p on p.user_id = m.user_id
      where m.workspace_id = p_workspace_id and m.user_id = actor
        and m.revoked_at is null and p.role = 'workspace_owner'
    )
  );
  if p_subscription_status = 'home_expiry' and not can_assign then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  code_needle := case when can_assign then app_private.normalize_client_code(p_search) end;
  if can_assign and p_assignment is not null
    and p_assignment not in ('assigned', 'unassigned') then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000
    or (p_search is not null and char_length(p_search) > 100)
    or (p_approval_state is not null
      and p_approval_state not in ('pending-approval', 'approved', 'rejected'))
    or (p_subscription_status is not null and p_subscription_status not in
      ('awaiting_activation', 'future', 'active', 'frozen', 'expired', 'refunded', 'expiring', 'home_expiry')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  username_needle := case when nullif(btrim(p_search), '') is not null then
    '%' || replace(replace(replace(lower(normalize(btrim(p_search), NFKC)), chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
  end;
  with matched as (
    select c.id, c.name, c.approval_state,
      app_private.f22_subscription_core(c.workspace_id, c.id) as summary,
      case when can_assign then app_private.format_client_code(c.client_code) end as client_code,
      case when can_assign and c.approval_state = 'approved' then
        case when app_private.current_assigned_trainer(c.workspace_id, c.id) is null
          then 'unassigned' else 'assigned' end
      end as assignment,
      (select count(*)::integer from public.plan_roots p
        where p.workspace_id = c.workspace_id and p.client_id = c.id
          and p.discarded_at is null
          and not exists (select 1 from public.plan_revisions r
            where r.workspace_id = p.workspace_id and r.plan_id = p.id)) as plans_waiting,
      (select count(*)::integer from public.food_replacement_requests q
        where q.workspace_id = c.workspace_id and q.client_id = c.id
          and q.status = 'open') as pending_replacements,
      (select count(*)::integer from app_private.form_submissions s
       join public.form_assignments a
         on a.workspace_id = s.workspace_id and a.id = s.assignment_id
       join app_private.form_assignment_policies p
         on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
       where s.workspace_id = c.workspace_id and a.client_id = c.id
         and s.submitted_at >= now() - interval '7 days') as new_check_ins
    from public.clients c
    where c.workspace_id = p_workspace_id
      and (needle is null or c.name ilike needle or c.email_normalized ilike needle
        or c.phone_e164 like needle or c.username_normalized ilike username_needle
        or (code_needle is not null and c.client_code = code_needle))
      and (p_approval_state is null or c.approval_state = p_approval_state)
  ), bucketed as (
    select m.*,
      case
        when m.summary->>'status' = 'expired' then 'expired'
        when m.summary->>'status' in ('future', 'active', 'frozen')
          and app_private.f23_cairo_date_start(
            nullif(m.summary->>'effective_end_exclusive', '')::date) >= sampled
          and app_private.f23_cairo_date_start(
            nullif(m.summary->>'effective_end_exclusive', '')::date) < sampled + interval '72 hours'
          then 'expiring'
        else null
      end as expiry_bucket
    from matched m
  ), assigned as (
    select m.* from bucketed m
    where not can_assign or p_assignment is null or m.assignment = p_assignment
  ), filtered as (
    select m.* from assigned m
    where p_subscription_status is null
      or (p_subscription_status = 'expiring' and m.expiry_bucket = 'expiring')
      or (p_subscription_status = 'home_expiry' and
        (m.summary->>'status' = 'expired' or
          (m.summary->>'status' = 'active' and m.expiry_bucket = 'expiring')))
      or (p_subscription_status not in ('expiring', 'home_expiry')
        and m.summary->>'status' = p_subscription_status
        and (p_subscription_status <> 'refunded' or m.summary->>'refund_scope' = 'full'))
    order by m.name, m.id offset p_offset limit p_limit + 1
  ), numbered as (
    select row_number() over (order by f.name, f.id) as rn, f.* from filtered f
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'client_id', n.id, 'name', n.name, 'approval_state', n.approval_state,
      'subscription_status', n.summary->>'status', 'refund_scope', n.summary->>'refund_scope',
      'expiry_bucket', n.expiry_bucket,
      'plans_waiting_for_delivery', n.plans_waiting,
      'pending_food_replacements', n.pending_replacements,
      'new_check_ins', n.new_check_ins)
      || case when p_subscription_status = 'home_expiry' then jsonb_build_object(
        'subscription_id', n.summary->>'subscription_id',
        'effective_expiry', app_private.f23_cairo_date_start(
          nullif(n.summary->>'effective_end_exclusive', '')::date),
        'expiry_state', case when n.summary->>'status' = 'expired'
          then 'expired' else 'expiring' end)
        else '{}'::jsonb end
      || case when can_assign then jsonb_build_object('assignment', n.assignment,
        'client_code', n.client_code) else '{}'::jsonb end order by n.rn)
      filter (where n.rn <= p_limit), '[]'::jsonb), count(*) > p_limit
    into rows, more from numbered n;
  return jsonb_build_object('status', 'ok', 'clients', rows, 'has_more', more);
end $function$
;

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
      on version.workspace_id=c.workspace_id and version.id=coalesce(app_private.subscription_current_version(sub.workspace_id,sub.id,(statement_timestamp() at time zone 'Africa/Cairo')::date),c.package_version_id)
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
$function$
;

CREATE OR REPLACE FUNCTION public.workspace_payment_queue(workspace_id uuid, status_filter text, cursor_id uuid DEFAULT NULL::uuid, page_size integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;

CREATE OR REPLACE FUNCTION public.workspace_payment_queue(workspace_id uuid, cursor_id uuid DEFAULT NULL::uuid, page_size integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  result:=public.workspace_payment_queue(workspace_id,'installment',cursor_id,page_size);
  if result->>'status'<>'ok' then return result; end if;
  return jsonb_build_object('status','ok','items',result->'items','next_cursor',result->'next_cursor','totals',result->'unpaid_totals');
end $function$
;

CREATE OR REPLACE FUNCTION public.workspace_payments_ledger(workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  with obligations as (
    select i.subscription_id,i.id,i.seq,i.amount_minor,i.currency,
      t.id tail_event_id,coalesce(t.revision,0) revision,coalesce(t.kind='collection',false) paid,
      case when t.kind='collection' then t.collected_on end collected_on,
      coalesce(r.principal_minor,0)::bigint refunded_minor,
      exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id) cancelled,
      case when i.renewal_id is not null or s.kind='renewal' then i.due_on when i.seq=1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end due_on,
      (i.seq=1 or (a.activated_at is not null and not exists(select 1 from public.subscription_installments prior
        left join lateral (select e.kind from public.payment_events e where e.workspace_id=prior.workspace_id and e.obligation_id=prior.id order by e.revision desc limit 1) prior_tail on true
        where prior.workspace_id=i.workspace_id and prior.subscription_id=i.subscription_id and prior.seq<i.seq and coalesce(prior_tail.kind,'')<>'collection'))) ready
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    left join lateral (select e.id,e.revision,e.kind,e.collected_on from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
    left join lateral (select sum(-x.amount_minor) principal_minor from public.refund_allocation_events x where x.workspace_id=i.workspace_id and x.subscription_id=i.subscription_id and x.obligation_id=i.id) r on true
    where i.workspace_id=workspace_payments_ledger.workspace_id
  ), rows as (
    select c.id client_id,s.id subscription_id,c.name,c.approval_state,c.created_at registered_at,
      (select v.name_en from public.package_versions v where v.workspace_id=c.workspace_id and v.id=coalesce(
        (select u.package_version_id from public.subscription_upgrades u where u.workspace_id=s.workspace_id and u.subscription_id=s.id order by u.expected_revision desc limit 1),
        s.package_version_id,c.package_version_id)) package_name,
      -- What the plan costs with what was added for an upgrade.
      (coalesce(s.price_minor,l.price_minor,m.price_minor,0)+coalesce((select sum(u.additional_payment_minor) from public.subscription_upgrades u
        where u.workspace_id=s.workspace_id and u.subscription_id=s.id),0))::bigint price_minor,
      coalesce(s.currency,l.currency,m.currency,'EGP') currency
    from public.clients c
    left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    where c.workspace_id=workspace_payments_ledger.workspace_id
  )
  select jsonb_build_object('status','ok',
    'today',(clock_timestamp() at time zone 'Africa/Cairo')::date,
    'rows',coalesce(jsonb_agg(jsonb_build_object(
      'client_id',w.client_id,'subscription_id',w.subscription_id,'name',w.name,'approval_state',w.approval_state,
      'registered_at',w.registered_at,'package_name',w.package_name,'price_minor',w.price_minor::text,'currency',w.currency,
      'obligations',coalesce((select jsonb_agg(jsonb_build_object(
          'obligation_id',o.id,'seq',o.seq,'amount_minor',o.amount_minor::text,'currency',o.currency,'due_on',o.due_on,
          'paid',o.paid,'collected_on',o.collected_on,'revision',o.revision,'tail_event_id',o.tail_event_id,
          'refunded_minor',o.refunded_minor::text,'cancelled',o.cancelled,
          'payable',w.approval_state='approved' and not o.paid and not o.cancelled and o.ready) order by o.seq,o.id)
        from obligations o where o.subscription_id=w.subscription_id),'[]'::jsonb),
      'upgrades',coalesce((select jsonb_agg(jsonb_build_object(
          'upgrade_id',u.id,'package_name',(select v.name_en from public.package_versions v where v.workspace_id=u.workspace_id and v.id=u.package_version_id),
          'amount_minor',u.additional_payment_minor::text,'currency',u.currency,'recorded_at',u.recorded_at,
          'refunded_minor',coalesce((select sum(-x.amount_minor) from public.refund_allocation_events x where x.workspace_id=u.workspace_id and x.source_upgrade_id=u.id),0)::text)
          order by u.expected_revision)
        from public.subscription_upgrades u where u.workspace_id=workspace_payments_ledger.workspace_id and u.subscription_id=w.subscription_id),'[]'::jsonb),
      'events',coalesce((select jsonb_agg(jsonb_build_object(
          'seq',e.installment_seq,'kind',e.kind,'amount_minor',e.amount_minor::text,'currency',e.currency,
          'effective_on',e.effective_on,'recorded_at',e.recorded_at) order by e.recorded_at,e.revision)
        from public.payment_events e where e.workspace_id=workspace_payments_ledger.workspace_id and e.subscription_id=w.subscription_id),'[]'::jsonb)
    ) order by w.registered_at desc,w.client_id,w.subscription_id),'[]'::jsonb))
  into result from rows w;
  return result;
end $function$
;


notify pgrst, 'reload schema';
delete from supabase_migrations.schema_migrations where version = '20270329000000';
