-- T036: PO-only, append-only follow-up dispute history and explicit ledger outcomes.
create table app_private.workforce_checkin_disputes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  assignment_id uuid not null,
  reason_code text not null check (reason_code in (
    'follow_up_not_recorded','recorded_time_incorrect','client_unreachable',
    'wrong_trainer_attributed','system_or_technical_issue')),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  idempotency_key uuid not null,
  request_hash text not null,
  opened_at timestamptz not null default clock_timestamp() check (isfinite(opened_at)),
  foreign key (workspace_id,assignment_id)
    references app_private.form_submissions(workspace_id,assignment_id) on delete cascade,
  unique (workspace_id,id),
  unique (workspace_id,idempotency_key)
);
alter table app_private.workforce_checkin_disputes owner to postgres;
alter table app_private.workforce_checkin_disputes enable row level security;
alter table app_private.workforce_checkin_disputes force row level security;
revoke all on app_private.workforce_checkin_disputes from public,anon,authenticated,service_role;
create policy workforce_checkin_disputes_postgres_only on app_private.workforce_checkin_disputes
  for all to postgres using (true) with check (true);
create index workforce_checkin_disputes_assignment_idx
  on app_private.workforce_checkin_disputes(workspace_id,assignment_id,opened_at,id);
insert into app_private.retention_purge_allowlist(table_oid,can_delete,can_update,traverse)
values ('app_private.workforce_checkin_disputes'::regclass,true,false,true);

create table app_private.workforce_checkin_dispute_resolutions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  dispute_id uuid not null unique references app_private.workforce_checkin_disputes(id) on delete cascade,
  outcome text not null check (outcome in ('valid','falseFollowUp','additionalPenalty')),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  ledger_entry_id uuid,
  idempotency_key uuid not null,
  request_hash text not null,
  resolved_at timestamptz not null default clock_timestamp() check (isfinite(resolved_at)),
  foreign key (workspace_id,dispute_id)
    references app_private.workforce_checkin_disputes(workspace_id,id) on delete cascade,
  unique (workspace_id,idempotency_key),
  check ((outcome='falseFollowUp') = (ledger_entry_id is null))
);
alter table app_private.workforce_checkin_dispute_resolutions owner to postgres;
alter table app_private.workforce_checkin_dispute_resolutions enable row level security;
alter table app_private.workforce_checkin_dispute_resolutions force row level security;
revoke all on app_private.workforce_checkin_dispute_resolutions from public,anon,authenticated,service_role;
create policy workforce_checkin_dispute_resolutions_postgres_only on app_private.workforce_checkin_dispute_resolutions
  for all to postgres using (true) with check (true);
insert into app_private.retention_purge_allowlist(table_oid,can_delete,can_update,traverse)
values ('app_private.workforce_checkin_dispute_resolutions'::regclass,true,false,true);

alter table public.p7_adjustment_entries
  add column reversal_of_entry_id uuid references public.p7_adjustment_entries(id) on delete restrict;
create unique index p7_adjustment_entries_single_reversal_per_source_idx
  on public.p7_adjustment_entries(workspace_id,reversal_of_entry_id)
  where reversal_of_entry_id is not null;

create index workforce_checkin_disputes_workspace_page_idx
  on app_private.workforce_checkin_disputes(workspace_id,opened_at desc,id desc);

create function app_private.guard_workforce_checkin_dispute_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='DELETE' and app_private.retention_purge_context_allows(tg_relid,'DELETE') then return old; end if;
  raise exception 'workforce check-in dispute history is append-only' using errcode='23514';
end
$$;
alter function app_private.guard_workforce_checkin_dispute_history() owner to postgres;
revoke all on function app_private.guard_workforce_checkin_dispute_history() from public,anon,authenticated,service_role;
create trigger workforce_checkin_disputes_append_only before update or delete on app_private.workforce_checkin_disputes
  for each row execute function app_private.guard_workforce_checkin_dispute_history();
create trigger workforce_checkin_dispute_resolutions_append_only before update or delete on app_private.workforce_checkin_dispute_resolutions
  for each row execute function app_private.guard_workforce_checkin_dispute_history();
create function app_private.guard_workforce_checkin_dispute_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'workforce check-in dispute history is append-only' using errcode='23514';
end
$$;
alter function app_private.guard_workforce_checkin_dispute_truncate() owner to postgres;
revoke all on function app_private.guard_workforce_checkin_dispute_truncate() from public,anon,authenticated,service_role;
create trigger workforce_checkin_disputes_no_truncate before truncate on app_private.workforce_checkin_disputes
  for each statement execute function app_private.guard_workforce_checkin_dispute_truncate();
create trigger workforce_checkin_dispute_resolutions_no_truncate before truncate on app_private.workforce_checkin_dispute_resolutions
  for each statement execute function app_private.guard_workforce_checkin_dispute_truncate();

create or replace function app_private.p7_retention_has_open_dispute(p_workspace_id uuid,p_client_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.p7_refund_fault_reviews r
    where r.workspace_id=p_workspace_id and r.client_id=p_client_id and r.state='open')
    or exists (
    select 1 from app_private.workforce_checkin_disputes d
    join public.form_assignments a on a.workspace_id=d.workspace_id and a.id=d.assignment_id
    left join app_private.workforce_checkin_dispute_resolutions r
      on r.workspace_id=d.workspace_id and r.dispute_id=d.id
    where d.workspace_id=p_workspace_id and a.client_id=p_client_id
      and (r.dispute_id is null or r.resolved_at > clock_timestamp()-interval '30 days')
  )
$$;
alter function app_private.p7_retention_has_open_dispute(uuid,uuid) owner to postgres;
revoke all on function app_private.p7_retention_has_open_dispute(uuid,uuid) from public,anon,authenticated,service_role;

create function public.open_workforce_checkin_dispute(
  p_workspace_id uuid,p_assignment_id uuid,p_reason_code text,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); request_hash text; prior app_private.workforce_checkin_disputes%rowtype; dispute_id uuid;
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_assignment_id is null or p_idempotency_key is null or p_reason_code is null
    or p_reason_code not in ('follow_up_not_recorded','recorded_time_incorrect','client_unreachable','wrong_trainer_attributed','system_or_technical_issue') then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-followup:'||p_workspace_id::text||':'||p_assignment_id::text,0));
  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
  request_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(jsonb_build_object(
    'workspace_id',p_workspace_id,'assignment_id',p_assignment_id,'reason_code',p_reason_code,'actor',actor)::text,'UTF8'),'sha256'),'hex');
  select * into prior from app_private.workforce_checkin_disputes
    where workspace_id=p_workspace_id and idempotency_key=p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then return jsonb_build_object('status','key_conflict'); end if;
    return jsonb_build_object('status','ok','dispute_id',prior.id,'replayed',true);
  end if;
  if not exists (select 1 from app_private.form_submissions s join public.form_assignments a
      on a.workspace_id=s.workspace_id and a.id=s.assignment_id
      where s.workspace_id=p_workspace_id and s.assignment_id=p_assignment_id
        and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    return jsonb_build_object('status','not_found');
  end if;
  if not exists (select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id=p_workspace_id and t.assignment_id=p_assignment_id and t.status in ('Late','Followed Up')) then
    return jsonb_build_object('status','invalid_state');
  end if;
  if not exists (select 1 from public.p7_adjustment_entries e
      where e.workspace_id=p_workspace_id and e.source_key=p_assignment_id
        and e.reason_code='checkin_delay' and e.points=-0.50) then
    return jsonb_build_object('status','missing_checkin_penalty');
  end if;
  if exists (select 1 from app_private.workforce_checkin_disputes d
      where d.workspace_id=p_workspace_id and d.assignment_id=p_assignment_id) then
    return jsonb_build_object('status','duplicate');
  end if;
  insert into app_private.workforce_checkin_disputes(workspace_id,assignment_id,reason_code,actor_user_id,idempotency_key,request_hash)
    values(p_workspace_id,p_assignment_id,p_reason_code,actor,p_idempotency_key,request_hash) returning id into dispute_id;
  if not exists (select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id=p_workspace_id and t.assignment_id=p_assignment_id and t.status='Disputed') then
    insert into app_private.workforce_checkin_transitions(workspace_id,assignment_id,status,actor_user_id,occurred_at)
      values(p_workspace_id,p_assignment_id,'Disputed',actor,clock_timestamp());
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'audit.opaque_reference','opaque_reference',gen_random_uuid(),p_workspace_id,jsonb_build_object('reference_id',dispute_id));
  return jsonb_build_object('status','ok','dispute_id',dispute_id,'replayed',false);
end
$$;
alter function public.open_workforce_checkin_dispute(uuid,uuid,text,uuid) owner to postgres;
revoke all on function public.open_workforce_checkin_dispute(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.open_workforce_checkin_dispute(uuid,uuid,text,uuid) to authenticated;

create function public.resolve_workforce_checkin_dispute(
  p_workspace_id uuid,p_dispute_id uuid,p_outcome text,p_additional_amount text,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); d app_private.workforce_checkin_disputes%rowtype;
  prior app_private.workforce_checkin_dispute_resolutions%rowtype; request_hash text; staff_id uuid;
  target_month date; entry_result jsonb; entry_id uuid; signed_points text; penalty_entry_id uuid;
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or p_dispute_id is null or p_idempotency_key is null
    or p_outcome is null or p_outcome not in ('valid','falseFollowUp','additionalPenalty')
    or (p_outcome='additionalPenalty' and (p_additional_amount is null or p_additional_amount !~ '^(0|[1-9][0-9]{0,7})\.[0-9]{2}$'
      or p_additional_amount::numeric<=0))
    or (p_outcome<>'additionalPenalty' and p_additional_amount is not null) then
    return jsonb_build_object('status','invalid_input');
  end if;
  request_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(jsonb_build_object(
    'workspace_id',p_workspace_id,'dispute_id',p_dispute_id,'outcome',p_outcome,'amount',p_additional_amount,'actor',actor)::text,'UTF8'),'sha256'),'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-dispute:'||p_workspace_id::text||':'||p_dispute_id::text,0));
  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
  select * into prior from app_private.workforce_checkin_dispute_resolutions
    where workspace_id=p_workspace_id and idempotency_key=p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then return jsonb_build_object('status','key_conflict'); end if;
    return jsonb_build_object('status','ok','dispute_id',prior.dispute_id,'ledger_entry_id',prior.ledger_entry_id,'replayed',true);
  end if;
  select * into d from app_private.workforce_checkin_disputes where workspace_id=p_workspace_id and id=p_dispute_id;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if exists(select 1 from app_private.workforce_checkin_dispute_resolutions r where r.workspace_id=p_workspace_id and r.dispute_id=p_dispute_id)
    then return jsonb_build_object('status','already_resolved'); end if;
  select e.staff_user_id,e.id into staff_id,penalty_entry_id from public.p7_adjustment_entries e
    where e.workspace_id=p_workspace_id and e.source_key=d.assignment_id and e.reason_code='checkin_delay' and e.points=-0.50;
  if not found then return jsonb_build_object('status','missing_checkin_penalty'); end if;
  if p_outcome='valid' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-point-key:'||p_idempotency_key::text,0));
    if auth.uid() is distinct from actor or not app_private.is_platform_owner()
      or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
    if exists(select 1 from public.p7_adjustment_entries e
      where e.workspace_id=p_workspace_id and e.idempotency_key=p_idempotency_key) then
      return jsonb_build_object('status','key_conflict');
    end if;
    target_month:=app_private.p7_month_for_trigger(clock_timestamp());
    perform app_private.p7_lock_period(p_workspace_id,target_month);
    if auth.uid() is distinct from actor or not app_private.is_platform_owner()
      or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
    insert into public.p7_adjustment_entries(workspace_id,staff_user_id,points,effective_month,
      source_key,source_hash,reason_code,reason,actor_user_id,operation,idempotency_key,reversal_of_entry_id)
    values(p_workspace_id,staff_id,0.50,target_month,p_idempotency_key,request_hash,null,
      'Follow-up dispute '||p_dispute_id::text||' outcome valid',actor,'add',p_idempotency_key,penalty_entry_id)
    returning id into entry_id;
    insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
      values(actor,'workforce.point_adjustment_recorded','p7_adjustment_entries',entry_id,p_workspace_id,
        jsonb_build_object('reference',entry_id::text));
  elsif p_outcome='additionalPenalty' then
    target_month:=app_private.p7_month_for_trigger(clock_timestamp());
    signed_points:='-'||p_additional_amount;
    entry_result:=public.p7_post_point_adjustment(p_workspace_id,staff_id,
      'deduct',signed_points,target_month,null,null,
      'Follow-up dispute '||p_dispute_id::text||' outcome '||p_outcome,p_idempotency_key);
    if entry_result->>'status'<>'ok' then return entry_result; end if;
    entry_id:=(entry_result->>'entry_id')::uuid;
  end if;
  insert into app_private.workforce_checkin_dispute_resolutions(workspace_id,dispute_id,outcome,actor_user_id,
    ledger_entry_id,idempotency_key,request_hash)
    values(p_workspace_id,p_dispute_id,p_outcome,actor,entry_id,p_idempotency_key,request_hash);
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'audit.opaque_reference','opaque_reference',gen_random_uuid(),p_workspace_id,jsonb_build_object('reference_id',p_dispute_id));
  return jsonb_build_object('status','ok','dispute_id',p_dispute_id,'ledger_entry_id',entry_id,'replayed',false);
end
$$;
alter function public.resolve_workforce_checkin_dispute(uuid,uuid,text,text,uuid) owner to postgres;
revoke all on function public.resolve_workforce_checkin_dispute(uuid,uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.resolve_workforce_checkin_dispute(uuid,uuid,text,text,uuid) to authenticated;

-- PO-only read projection. Dispute identifiers and reason codes stay out of the
-- trainer-facing get_trainer_checkins contract.
create function public.p7_list_followup_disputes(
  p_workspace_id uuid,
  p_limit integer default 50,
  p_after_opened_at timestamptz default null,
  p_after_dispute_id uuid default null
) returns table (
  dispute_id uuid,
  assignment_id uuid,
  workspace_id uuid,
  responsible_trainer_id uuid,
  reason_code text,
  state text,
  outcome text,
  additional_amount text,
  opened_at timestamptz,
  resolved_at timestamptz,
  opened_by_user_id uuid,
  resolved_by_user_id uuid
) language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_limit is null or p_limit < 1 or p_limit > 100
    or ((p_after_opened_at is null)<>(p_after_dispute_id is null)) then
    raise exception 'invalid_input' using errcode='22023';
  end if;

  return query
  select d.id,d.assignment_id,d.workspace_id,
    coalesce((select h.trainer_user_id
      from public.client_trainer_assignments h
      join public.form_assignments a on a.workspace_id=h.workspace_id and a.client_id=h.client_id
      join app_private.form_submissions s on s.workspace_id=a.workspace_id and s.assignment_id=a.id
      where a.workspace_id=d.workspace_id and a.id=d.assignment_id
        and h.assigned_at<=s.submitted_at and (h.ended_at is null or h.ended_at>s.submitted_at)
      order by h.assigned_at desc,h.id desc limit 1),
      (select app_private.current_assigned_trainer(d.workspace_id,a.client_id)
       from public.form_assignments a where a.workspace_id=d.workspace_id and a.id=d.assignment_id)),
    d.reason_code,
    case when r.dispute_id is null then 'open' else 'resolved' end,
    r.outcome,
    case when r.outcome='additionalPenalty' then abs(e.points)::text else null end,
    d.opened_at,r.resolved_at,d.actor_user_id,r.actor_user_id
  from app_private.workforce_checkin_disputes d
  left join app_private.workforce_checkin_dispute_resolutions r
    on r.workspace_id=d.workspace_id and r.dispute_id=d.id
  left join public.p7_adjustment_entries e
    on e.workspace_id=r.workspace_id and e.id=r.ledger_entry_id
  where d.workspace_id=p_workspace_id
    and (p_after_opened_at is null or (d.opened_at,d.id)<(p_after_opened_at,p_after_dispute_id))
  order by d.opened_at desc,d.id desc
  limit p_limit;

  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
end
$$;
alter function public.p7_list_followup_disputes(uuid,integer,timestamptz,uuid) owner to postgres;
revoke all on function public.p7_list_followup_disputes(uuid,integer,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.p7_list_followup_disputes(uuid,integer,timestamptz,uuid) to authenticated;

-- The open display comes from the unresolved immutable dispute row. After a
-- resolution it falls back to the earlier Followed Up/Late history; the
-- Disputed and resolution events remain visible in followup_history.
create or replace function public.get_trainer_checkins(
  p_workspace_id uuid, p_from date, p_to date,
  p_limit integer default 50, p_offset integer default 0
) returns table (
  client_id uuid, assignment_id uuid, client_name text, phone_e164 text,
  username_normalized text, telegram_username text, responsible_trainer_id uuid,
  scheduled_at timestamptz, submitted_at timestamptz, followup_due_at timestamptz,
  form_status text, followup_status text, followup_actor_id uuid, followup_at timestamptz,
  answer_history jsonb, followup_history jsonb
) language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  reference_id uuid := gen_random_uuid();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role, 'trainer'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_from is null or p_to is null
    or not isfinite(p_from) or not isfinite(p_to) or p_to < p_from or p_to - p_from > 400
    or p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
  with checkins as (
    select a.workspace_id, a.id as assignment_id, a.client_id, a.occurrence_key,
      a.created_at as scheduled_at, a.client_deadline_at, c.name as client_name,
      c.phone_e164, c.username_normalized, c.telegram_username,
      case when s.submitted_at is null then app_private.current_assigned_trainer(a.workspace_id, a.client_id)
        else (select h.trainer_user_id from public.client_trainer_assignments h
          where h.workspace_id=a.workspace_id and h.client_id=a.client_id
            and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
          order by h.assigned_at desc,h.id desc limit 1)
      end as responsible_trainer_id,
      s.submitted_at,
      case
        when substring(a.occurrence_key from 16)::date > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
        when s.assignment_id is null and a.client_deadline_at is not null and a.client_deadline_at <= clock_timestamp() then 'Client Overdue'
        when s.assignment_id is null then 'Awaiting Client'
        else 'Submitted'
      end as form_status,
      s.submitted_at + interval '24 hours' as followup_due_at
    from public.form_assignments a
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    left join app_private.form_submissions s
      on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_from and p_to
  ), projected as (
    select c.*,
      case
        when exists (select 1 from app_private.workforce_checkin_disputes d
          left join app_private.workforce_checkin_dispute_resolutions r
            on r.workspace_id=d.workspace_id and r.dispute_id=d.id
          where d.workspace_id=c.workspace_id and d.assignment_id=c.assignment_id and r.id is null) then 'Disputed'
        when exists (select 1 from app_private.workforce_checkin_transitions t
          where t.workspace_id=c.workspace_id and t.assignment_id=c.assignment_id and t.status='Followed Up') then 'Followed Up'
        when c.submitted_at is not null and clock_timestamp() > c.followup_due_at then 'Late'
        else 'Pending'
      end as followup_status,
      (select t.actor_user_id from app_private.workforce_checkin_transitions t
        where t.workspace_id=c.workspace_id and t.assignment_id=c.assignment_id and t.status='Followed Up'
        order by t.occurred_at desc, t.id desc limit 1) as followup_actor_id,
      (select t.occurred_at from app_private.workforce_checkin_transitions t
        where t.workspace_id=c.workspace_id and t.assignment_id=c.assignment_id and t.status='Followed Up'
        order by t.occurred_at desc, t.id desc limit 1) as followup_at,
      case when c.submitted_at is null then '[]'::jsonb
        else jsonb_build_array(jsonb_build_object(
          'answers', public.read_form_answer(c.workspace_id,c.assignment_id)))
      end as answer_history,
      (select jsonb_agg(jsonb_build_object('status',h.status,'actor_user_id',h.actor_user_id,'occurred_at',h.occurred_at)
        order by h.occurred_at,h.id)
       from (
         select t.status,t.actor_user_id,t.occurred_at,t.id
         from app_private.workforce_checkin_transitions t
         where t.workspace_id=c.workspace_id and t.assignment_id=c.assignment_id
         union all
         select 'Late',null::uuid,c.followup_due_at,gen_random_uuid()
         where c.submitted_at is not null and clock_timestamp() > c.followup_due_at
           and not exists (select 1 from app_private.workforce_checkin_transitions t
             where t.workspace_id=c.workspace_id and t.assignment_id=c.assignment_id and t.status='Late')
           and not exists (select 1 from app_private.workforce_checkin_transitions t
             where t.workspace_id=c.workspace_id and t.assignment_id=c.assignment_id
               and t.status='Followed Up' and t.occurred_at <= c.followup_due_at)
          union all
          select 'Resolved: '||r.outcome,r.actor_user_id,r.resolved_at,r.id
          from app_private.workforce_checkin_disputes d join app_private.workforce_checkin_dispute_resolutions r
            on r.workspace_id=d.workspace_id and r.dispute_id=d.id
          where d.workspace_id=c.workspace_id and d.assignment_id=c.assignment_id
       ) h) as followup_history
    from checkins c
  )
  select p.client_id,p.assignment_id,p.client_name,p.phone_e164,p.username_normalized,
    p.telegram_username,p.responsible_trainer_id,p.scheduled_at,p.submitted_at,
    p.followup_due_at,p.form_status,p.followup_status,p.followup_actor_id,p.followup_at,
    p.answer_history,coalesce(p.followup_history,'[]'::jsonb)
  from projected p
  order by substring(p.occurrence_key from 16)::date,p.client_name,p.assignment_id
  offset p_offset limit p_limit;

  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values (actor,'audit.opaque_reference','opaque_reference',reference_id,p_workspace_id,
    jsonb_build_object('reference_id',reference_id));
end
$$;
alter function public.get_trainer_checkins(uuid,date,date,integer,integer) owner to postgres;
revoke all on function public.get_trainer_checkins(uuid,date,date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_trainer_checkins(uuid,date,date,integer,integer) to authenticated;
