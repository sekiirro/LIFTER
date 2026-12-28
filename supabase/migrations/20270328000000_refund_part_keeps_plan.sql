-- A part of the money can go back while the plan goes on (owner's decision, 2026-12-27).
--
-- Until now every refund ended the plan, even one pound of it. From here on: a refund of a part gives back that amount and nothing else
-- changes; a refund of everything that can still go back ends the plan exactly as before. Refunds recorded before today keep what they
-- did: a client whose app was closed by one stays closed. A refund can also cost a coach points, once, with the refund as its source.

-- The refunds after which the plan went on. Every refund that is not in here ended the plan.
create table app_private.refunds_plan_kept (
  refund_operation_id uuid primary key,
  workspace_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  foreign key (workspace_id, refund_operation_id) references public.refund_operations(workspace_id, id) on delete restrict
);
comment on table app_private.refunds_plan_kept is 'Refunds of a part of the money, after which the plan went on. A refund that is not listed ended the plan.';
alter table app_private.refunds_plan_kept owner to postgres;
revoke all on app_private.refunds_plan_kept from public, anon, authenticated, service_role;
alter table app_private.refunds_plan_kept enable row level security;
alter table app_private.refunds_plan_kept force row level security;
insert into app_private.retention_purge_allowlist(table_oid, can_delete, can_update, traverse)
  values ('app_private.refunds_plan_kept'::regclass, true, false, true);
create trigger refunds_plan_kept_no_change before update or delete on app_private.refunds_plan_kept
  for each row execute function app_private.guard_refund_reason();
create trigger refunds_plan_kept_no_truncate before truncate on app_private.refunds_plan_kept
  for each statement execute function app_private.forbid_delete();

create view app_private.ending_refunds as
  select r.* from public.refund_operations r
  where not exists (select 1 from app_private.refunds_plan_kept k where k.refund_operation_id = r.id);
alter view app_private.ending_refunds owner to postgres;
revoke all on app_private.ending_refunds from public, anon, authenticated, service_role;

-- Why: something written, or a coach, how many points it cost them and the entry that took them.
alter table app_private.refund_reasons
  add column kind text not null default 'other' check (kind in ('other', 'coach')),
  add column coach_user_id uuid references public.staff_profiles(user_id) on delete restrict,
  add column points numeric(10,2),
  add column entry_id uuid references public.p7_adjustment_entries(id) on delete restrict,
  alter column reason drop not null,
  add constraint refund_reasons_shape_check check (case kind
    when 'other' then reason is not null and coach_user_id is null and points is null and entry_id is null
    else coach_user_id is not null and points > 0 and entry_id is not null end);

CREATE OR REPLACE FUNCTION app_private.f13_project_entitlement(ws uuid, sid uuid, as_of date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sub public.subscriptions%rowtype; activation public.subscription_activations%rowtype;
  manual_adjustment public.subscription_manual_date_adjustments%rowtype; upgrade_row public.subscription_upgrades%rowtype;
  term record; term_start date; term_end date; next_start date; next_end date; term_days integer;
  last_end date; first_start date; has_current boolean:=false; coverage_end date;
  frozen boolean:=false; projected text; remove_floor date; contribution integer;
  anchor_time timestamptz; previous_end date; base_end date; removed_days integer:=0; removal_day date; removal_recorded_at timestamptz; upgrade_anchor_selected boolean:=false; family uuid[]; carried_freeze record;
begin
  if as_of is null or not isfinite(as_of) then raise exception 'invalid_input' using errcode='22023'; end if;
  sid := app_private.f19_resolve_subscription_id(ws, sid);
  select * into sub from public.subscriptions s where s.workspace_id=ws and s.id=sid;
  if not found then raise exception 'not_permitted' using errcode='42501'; end if;
  family := app_private.subscription_family(ws, sid);
  if exists(select 1 from app_private.ending_refunds r where r.workspace_id=ws and r.subscription_id=any(family)) then
    return jsonb_build_object('status','refunded','effective_end_exclusive',null,'coverage_end_exclusive',null); end if;
  select * into activation from public.subscription_activations a where a.workspace_id=ws and a.subscription_id=any(family);
  if sub.kind='initial' and not found then return jsonb_build_object('status','awaiting_activation','effective_end_exclusive',null,'coverage_end_exclusive',null); end if;
  if sub.kind<>'initial' then return jsonb_build_object('status','expired','effective_end_exclusive',null,'coverage_end_exclusive',null); end if;
  select * into manual_adjustment from public.subscription_manual_date_adjustments d
    where d.workspace_id=ws and d.subscription_id=any(family) order by d.recorded_at desc,d.id desc limit 1;
  select * into upgrade_row from public.subscription_upgrades u
    where u.workspace_id=ws and u.subscription_id=any(family) order by u.expected_revision desc,u.id desc limit 1;
  if upgrade_row.id is not null and (manual_adjustment.id is null or upgrade_row.recorded_at>manual_adjustment.recorded_at) then
    term_start:=coalesce(upgrade_row.service_start_date,(activation.activated_at at time zone 'Africa/Cairo')::date);
    term_end:=coalesce(upgrade_row.service_end_exclusive,term_start+upgrade_row.duration_days);
    anchor_time:=upgrade_row.recorded_at;
    upgrade_anchor_selected:=true;
  elsif manual_adjustment.id is not null then
    term_start:=manual_adjustment.new_service_start_date;
    term_end:=manual_adjustment.new_service_end_exclusive;
    anchor_time:=manual_adjustment.recorded_at;
  else
    term_start:=(activation.activated_at at time zone 'Africa/Cairo')::date;
    term_end:=term_start+sub.duration_days;
    anchor_time:=activation.activated_at;
  end if;
  if upgrade_anchor_selected then
    for carried_freeze in
      select f.id,
        case when stop_event.effective_on is null then f.duration_days
          else greatest(stop_event.effective_on-f.applied_on,1) end as contribution,
        removal.recorded_at as removed_at
      from public.subscription_freezes f
      join lateral (
        select e.recorded_at from public.subscription_freeze_events e
        where e.workspace_id=f.workspace_id and e.subscription_id=f.subscription_id
          and e.freeze_id=f.id and e.kind='remove' and e.recorded_at>anchor_time
        order by e.recorded_at,e.id limit 1
      ) removal on true
      left join lateral (
        select min(e.effective_on) as effective_on from public.subscription_freeze_events e
        where e.workspace_id=f.workspace_id and e.subscription_id=f.subscription_id
          and e.freeze_id=f.id and e.kind='stop'
      ) stop_event on true
      where f.workspace_id=ws and f.subscription_id=any(family) and f.recorded_at<=anchor_time
      order by removal.recorded_at,f.id
    loop
      removal_recorded_at:=carried_freeze.removed_at;
      removal_day:=(removal_recorded_at at time zone 'Africa/Cairo')::date;
      removed_days:=removed_days+least(carried_freeze.contribution,greatest(0,
        upgrade_row.service_end_exclusive
          - greatest(coalesce(upgrade_row.service_start_date,term_start)+upgrade_row.duration_days,removal_day+1)
          - removed_days));
    end loop;
    if removal_recorded_at is not null then term_end:=term_end-removed_days; end if;
  end if;  base_end:=term_end;
  loop
    previous_end:=term_end;
    contribution:=coalesce((select sum(app_private.f13_freeze_contribution(ws,sid,f.id))::integer
      from public.subscription_freezes f
      where f.workspace_id=ws and f.subscription_id=any(family) and f.recorded_at>anchor_time
        and f.applied_on>=term_start and f.applied_on<term_end),0);
    select max((e.recorded_at at time zone 'Africa/Cairo')::date+1) into remove_floor
      from public.subscription_freeze_events e
      where e.workspace_id=ws and e.subscription_id=any(family) and e.kind='remove' and e.recorded_at>anchor_time
        and exists(select 1 from public.subscription_freezes f where f.workspace_id=e.workspace_id
          and f.subscription_id=e.subscription_id and f.id=e.freeze_id
          and (f.applied_on>=term_start and f.applied_on<term_end or not exists(
            select 1 from public.subscription_renewals r
            where r.workspace_id=ws and r.subscription_id=any(family) and r.predecessor_subscription_id=any(family)
              and r.recorded_at>anchor_time
          )))
        and (e.recorded_at at time zone 'Africa/Cairo')::date>=term_start
        and (e.recorded_at at time zone 'Africa/Cairo')::date < coalesce((
          select min(coalesce(d.service_start_date,r.service_start_date))
          from public.subscription_renewals r
          left join lateral (select x.service_start_date from public.subscription_renewal_date_revisions x
            where x.workspace_id=r.workspace_id and x.subscription_id=r.subscription_id and x.renewal_id=r.id
            order by x.revision desc limit 1) d on true
          where r.workspace_id=ws and r.subscription_id=any(family) and r.predecessor_subscription_id=any(family)
            and r.recorded_at>anchor_time
        ),'infinity'::date);
    term_end:=greatest(base_end+contribution,coalesce(remove_floor,base_end));
    exit when term_end=previous_end;
  end loop;
  first_start:=term_start; last_end:=term_end;
  if as_of>=term_start and as_of<term_end then has_current:=true; coverage_end:=term_end; end if;
  for term in select r.*,coalesce(d.service_start_date,r.service_start_date) as projected_start,
      coalesce(d.service_end_exclusive,r.service_end_exclusive) as projected_end
    from public.subscription_renewals r
    left join lateral (select x.service_start_date,x.service_end_exclusive from public.subscription_renewal_date_revisions x
      where x.workspace_id=r.workspace_id and x.subscription_id=r.subscription_id and x.renewal_id=r.id
      order by x.revision desc limit 1) d on true
    where r.workspace_id=ws and r.subscription_id=any(family) and r.predecessor_subscription_id=any(family)
      and r.recorded_at>anchor_time order by r.expected_revision loop
    term_days:=term.projected_end-term.projected_start;
    if removed_days>0 and removal_recorded_at is not null and term.recorded_at<=removal_recorded_at
      and term.projected_start>removal_day then
      next_start:=greatest(term.projected_start-removed_days,last_end,term.recording_date);
    else
      next_start:=greatest(term.projected_start,last_end,term.recording_date);
    end if;
    next_end:=next_start+term_days;
    base_end:=next_end;
    loop
      previous_end:=next_end;
      contribution:=coalesce((select sum(app_private.f13_freeze_contribution(ws,sid,f.id))::integer
        from public.subscription_freezes f
        where f.workspace_id=ws and f.subscription_id=any(family) and f.recorded_at>anchor_time
          and f.applied_on>=next_start and f.applied_on<next_end),0);
      select max((e.recorded_at at time zone 'Africa/Cairo')::date+1) into remove_floor
        from public.subscription_freeze_events e
        where e.workspace_id=ws and e.subscription_id=any(family) and e.kind='remove' and e.recorded_at>anchor_time
          and exists(select 1 from public.subscription_freezes f where f.workspace_id=e.workspace_id
            and f.subscription_id=e.subscription_id and f.id=e.freeze_id
            and f.applied_on>=next_start and f.applied_on<next_end)
          and (e.recorded_at at time zone 'Africa/Cairo')::date>=next_start
          and (e.recorded_at at time zone 'Africa/Cairo')::date < coalesce((
            select min(coalesce(d.service_start_date,r.service_start_date))
            from public.subscription_renewals r
            left join lateral (select x.service_start_date from public.subscription_renewal_date_revisions x
              where x.workspace_id=r.workspace_id and x.subscription_id=r.subscription_id and x.renewal_id=r.id
              order by x.revision desc limit 1) d on true
            where r.workspace_id=ws and r.subscription_id=any(family) and r.predecessor_subscription_id=any(family)
              and r.recorded_at>anchor_time and r.expected_revision>term.expected_revision
          ),'infinity'::date);
      next_end:=greatest(base_end+contribution,coalesce(remove_floor,base_end));
      exit when next_end=previous_end;
    end loop;
    if as_of>=next_start and as_of<next_end then has_current:=true; coverage_end:=next_end;
    elsif has_current and next_start<=coverage_end then coverage_end:=greatest(coverage_end,next_end);
    end if;
    last_end:=next_end;
  end loop;
  if not has_current and as_of<first_start then projected:='future';
  elsif not has_current then projected:='expired';
  else
    select exists(select 1 from public.subscription_freezes f where f.workspace_id=ws and f.subscription_id=any(family)
      and f.recorded_at>anchor_time and app_private.f13_freeze_contribution(ws,sid,f.id)>0
      and as_of>=f.applied_on and as_of<f.applied_on+app_private.f13_freeze_contribution(ws,sid,f.id)) into frozen;
    projected:=case when frozen then 'frozen' else 'active' end;
  end if;
  return jsonb_build_object('status',projected,'effective_end_exclusive',last_end,'coverage_end_exclusive',coverage_end);
end $function$;

CREATE OR REPLACE FUNCTION app_private.client_entitlements(p_workspaces uuid[], p_today date)
 RETURNS TABLE(workspace_id uuid, client_id uuid, subscription_id uuid, status text, end_exclusive date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with subs as materialized (
    select s.workspace_id, s.client_id, s.id, s.kind, s.duration_days, a.activated_at,
      (a.activated_at at time zone 'Africa/Cairo')::date as began, count(*) over (partition by s.workspace_id, s.client_id) as many
    from public.subscriptions s
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    where cardinality(p_workspaces) = 0 or s.workspace_id = any(p_workspaces)
  ), plain as materialized (
    select s.workspace_id, s.client_id, s.id, s.began, coalesce(m.new_service_start_date, s.began) as start_on,
      coalesce(m.new_service_end_exclusive, s.began + s.duration_days) as end_on, coalesce(m.recorded_at, s.activated_at) as since
    from subs s
    left join lateral (select d.new_service_start_date, d.new_service_end_exclusive, d.recorded_at from public.subscription_manual_date_adjustments d
      where d.workspace_id = s.workspace_id and d.subscription_id = s.id order by d.recorded_at desc, d.id desc limit 1) m on true
    where s.many = 1 and s.kind = 'initial'
      and not exists (select 1 from app_private.ending_refunds r where r.workspace_id = s.workspace_id and r.subscription_id = s.id)
      and not exists (select 1 from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id)
      and not exists (select 1 from app_private.subscription_reattachments j where j.successor_subscription_id = s.id or j.continuous_subscription_id = s.id)
      and not exists (select 1 from public.subscription_freeze_events e where e.workspace_id = s.workspace_id and e.subscription_id = s.id and e.kind = 'remove')
  ), ice as materialized (
    select p.id, f.applied_on, case when x.stopped is null then f.duration_days else greatest(x.stopped - f.applied_on, 1) end as days
    from plain p
    join public.subscription_freezes f on f.workspace_id = p.workspace_id and f.subscription_id = p.id and f.recorded_at > p.since
    left join lateral (select min(e.effective_on) as stopped from public.subscription_freeze_events e
      where e.workspace_id = f.workspace_id and e.freeze_id = f.id and e.kind = 'stop') x on true
  ), terms as materialized (
    select p.id, 0::bigint as n, p.start_on, p.end_on, null::date as floor_on from plain p where p.began is not null
    union all
    select p.id, row_number() over (partition by p.id order by r.expected_revision), coalesce(d.service_start_date, r.service_start_date),
      coalesce(d.service_end_exclusive, r.service_end_exclusive), r.recording_date
    from plain p
    join public.subscription_renewals r on r.workspace_id = p.workspace_id and r.subscription_id = p.id and r.predecessor_subscription_id = p.id and r.recorded_at > p.since
    left join lateral (select x.service_start_date, x.service_end_exclusive from public.subscription_renewal_date_revisions x
      where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id order by x.revision desc limit 1) d on true
    where p.began is not null
  ), once as (
    select t.id, t.n, t.start_on, t.end_on, t.floor_on, coalesce(sum(i.days) filter (where i.applied_on >= t.start_on and i.applied_on < t.end_on), 0)::integer as more
    from terms t left join ice i on i.id = t.id group by 1, 2, 3, 4, 5
  ), twice as (
    select o.id, o.n, o.start_on, o.end_on + o.more as last_on, o.floor_on, o.more,
      coalesce(sum(i.days) filter (where i.applied_on >= o.start_on and i.applied_on < o.end_on + o.more), 0)::integer as again
    from once o left join ice i on i.id = o.id group by 1, 2, 3, 4, 5, 6
  ), dated as (
    select w.*, lag(w.last_on) over (partition by w.id order by w.n) as before_on from twice w
  ), known as (
    -- A freeze that reaches another freeze, or a renewal that would have to move, is left to the full rules.
    select d.id, max(d.last_on) as last_on, min(d.start_on) as first_on, bool_or(p_today >= d.start_on and p_today < d.last_on) as inside
    from dated d group by d.id
    having bool_and(d.more = d.again and (d.n = 0 or (d.start_on >= d.before_on and d.start_on >= d.floor_on)))
  ), quick as materialized (
    select p.workspace_id, p.client_id, p.id,
      case when p.began is null then 'awaiting_activation' when k.inside and exists (select 1 from ice i where i.id = p.id and i.days > 0
          and p_today >= i.applied_on and p_today < i.applied_on + i.days) then 'frozen'
        when k.inside then 'active' when p_today < k.first_on then 'future' else 'expired' end as status,
      k.last_on
    from plain p left join known k on k.id = p.id where p.began is null or k.id is not null
  ), rest as (
    select distinct s.workspace_id, s.client_id from subs s where not exists (select 1 from quick q where q.id = s.id)
  )
  select q.workspace_id, q.client_id, q.id, q.status, q.last_on from quick q
  union all
  select r.workspace_id, r.client_id, (c.v->>'subscription_id')::uuid, c.v->>'status', (c.v->>'effective_end_exclusive')::date
  from rest r cross join lateral (select app_private.f22_subscription_core(r.workspace_id, r.client_id) as v offset 0) c
$function$;

CREATE OR REPLACE FUNCTION app_private.workspace_seat_states(p_workspace_id uuid)
 RETURNS TABLE(client_id uuid, holds boolean, waiting boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, state.value='held', state.value='waiting'
  from public.clients c
  cross join lateral (
    select count(*) as many, (array_agg(s.id))[1] as id, bool_or(s.kind='initial') as initial
    from public.subscriptions s where s.workspace_id=c.workspace_id and s.client_id=c.id
  ) own
  cross join lateral (
    select case
      when own.many=0 then 'none'
      when own.many=1 and not exists(select 1 from app_private.subscription_reattachments a
        where a.workspace_id=c.workspace_id and own.id in (a.successor_subscription_id,a.continuous_subscription_id)) then
        case
          when exists(select 1 from app_private.ending_refunds r where r.workspace_id=c.workspace_id and r.subscription_id=own.id) then 'none'
          when own.initial and not exists(select 1 from public.subscription_activations v
            where v.workspace_id=c.workspace_id and v.subscription_id=own.id) then 'waiting'
          else 'held'
        end
      else (select case when core.status in ('active','expired','frozen','future') then 'held'
          when core.status='awaiting_activation' then 'waiting' else 'none' end
        from (select app_private.f22_subscription_core(c.workspace_id,c.id)->>'status' as status) core)
    end as value
  ) state
  where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
    and c.deletion_state='active'
$function$;

CREATE OR REPLACE FUNCTION app_private.f13_freeze_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sub public.subscriptions%rowtype; today_cairo date; client_deactivated_at timestamptz;
begin
  select * into sub from public.subscriptions s
    where s.workspace_id=new.workspace_id and s.id=new.subscription_id;
  if not found then raise exception 'not_permitted' using errcode='42501'; end if;
  select c.deactivated_at into client_deactivated_at from public.clients c where c.workspace_id=sub.workspace_id and c.id=sub.client_id for update;
  select * into sub from public.subscriptions s
    where s.workspace_id=new.workspace_id and s.id=new.subscription_id and s.client_id=sub.client_id for update;
  if not found then raise exception 'not_permitted' using errcode='42501'; end if;
  today_cairo:=(clock_timestamp() at time zone 'Africa/Cairo')::date;
  if client_deactivated_at is not null
    or exists(select 1 from app_private.ending_refunds r
      where r.workspace_id=new.workspace_id and r.subscription_id=new.subscription_id)
    or new.applied_by is distinct from auth.uid()
    or not app_private.f12_actor_allowed(new.workspace_id,'manage_freeze',false)
    or not exists(select 1 from public.subscription_activations a
      where a.workspace_id=new.workspace_id and a.subscription_id=new.subscription_id)
    or (sub.kind='renewal' and coalesce(
      (select d.service_start_date from public.subscription_renewal_date_revisions d
        where d.workspace_id=sub.workspace_id and d.subscription_id=sub.id order by d.revision desc limit 1),
      (select r.service_start_date from public.subscription_renewals r
        where r.workspace_id=sub.workspace_id and r.subscription_id=sub.id))>today_cairo)
    or new.recorded_at < statement_timestamp() or new.recorded_at > clock_timestamp() then
    raise exception 'invalid_freeze_actor_or_state' using errcode='23514';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION app_private.f13_freeze_event_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f public.subscription_freezes%rowtype;
begin
  select * into f from public.subscription_freezes x
    where x.workspace_id=new.workspace_id and x.subscription_id=new.subscription_id and x.id=new.freeze_id
    for update;
  if not found or exists (select 1 from app_private.ending_refunds r
      where r.workspace_id=new.workspace_id and r.subscription_id=new.subscription_id)
    or (new.kind='stop' and exists (
      select 1 from public.subscription_freeze_events e
      where e.workspace_id=new.workspace_id and e.subscription_id=new.subscription_id
        and e.freeze_id=new.freeze_id and e.kind='remove'))
    or new.actor_user_id is distinct from auth.uid()
    or not app_private.f12_actor_allowed(new.workspace_id,'manage_freeze',false)
    or new.effective_on < f.applied_on
    or (new.kind='stop' and new.effective_on >= f.applied_on + f.duration_days) then
    raise exception 'invalid_freeze_event' using errcode='23514';
  end if;
  return new;
end $function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.record_renewal(request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ws uuid; cid uuid; predecessor_id uuid; requested_offer_id uuid; request_id uuid;
  expected integer; c public.clients%rowtype; predecessor public.subscriptions%rowtype;
  offer public.package_offers%rowtype; version public.package_versions%rowtype;
  previous app_private.subscription_renewal_operations%rowtype;
  canonical jsonb; binding bytea; legacy_canonical jsonb; legacy_binding bytea; sampled timestamptz; recording date; start_on date; end_on date;
  renewal_id uuid; operation_id uuid; revision integer; seq integer;
  row jsonb; total numeric := 0; amount bigint; offset_days integer;
  receipt jsonb; result jsonb; projected jsonb;
  cap text;
  take_payment boolean; obligation public.subscription_installments%rowtype; event_id uuid; collect_id uuid;
begin
  if auth.uid() is null then return jsonb_build_object('status', 'not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or coalesce(request->>'workspace_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true) then
    return jsonb_build_object('status', 'not_permitted'); end if;
  ws := (request->>'workspace_id')::uuid;
  -- TP-PO-1: record_payment holders keep the full path; confirm_renewal_payment
  -- alone authorizes this renewal only, without installment configuration.
  if app_private.f13_actor_preflight(ws, 'record_payment', false) then cap := 'record_payment';
  elsif app_private.f13_actor_preflight(ws, 'confirm_renewal_payment', false) then cap := 'confirm_renewal_payment';
  else return jsonb_build_object('status', 'not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or request->>'workspace_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(request->>'client_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'predecessor_subscription_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'package_offer_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'request_key' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
    or coalesce(request->>'expected_revision' !~ '^(0|[1-9][0-9]{0,8})$', true)
    or request->'renewal_confirmed' is distinct from 'true'::jsonb
    or (request->'installments' is not null and request->'installments' <> 'null'::jsonb
      and (jsonb_typeof(request->'installments') <> 'array' or jsonb_array_length(request->'installments') = 0)) then
    return jsonb_build_object('status', 'invalid_input'); end if;
  if cap = 'confirm_renewal_payment' and coalesce(request->'installments', 'null'::jsonb) <> 'null'::jsonb then
    return jsonb_build_object('status', 'not_permitted'); end if;
  -- FR-011: a confirmed renewal payment is collected in the same transaction. Mandatory
  -- for confirm_renewal_payment; record_payment holders opt in with payment_received.
  if request->'payment_received' is not null and jsonb_typeof(request->'payment_received') <> 'boolean' then
    return jsonb_build_object('status', 'invalid_input'); end if;
  take_payment := cap = 'confirm_renewal_payment' or coalesce((request->>'payment_received')::boolean, false);
  if take_payment and coalesce(request->'installments', 'null'::jsonb) <> 'null'::jsonb then
    return jsonb_build_object('status', 'invalid_input'); end if;
  cid := (request->>'client_id')::uuid; predecessor_id := (request->>'predecessor_subscription_id')::uuid;
  requested_offer_id := (request->>'package_offer_id')::uuid; request_id := (request->>'request_key')::uuid;
  predecessor_id := app_private.f19_resolve_subscription_id(ws, predecessor_id);
  if predecessor_id is null then return jsonb_build_object('status', 'not_permitted'); end if;
  expected := (request->>'expected_revision')::integer;
  if not app_private.f12_actor_allowed(ws, cap, false) then return jsonb_build_object('status', 'not_permitted'); end if;
  canonical := jsonb_build_array(2, ws::text, cid::text, predecessor_id::text, requested_offer_id::text, expected,
    true, coalesce((select jsonb_agg(jsonb_build_array(x->>'amount_minor', x->>'due_offset_days') order by n)
      from jsonb_array_elements(case when jsonb_typeof(request->'installments') = 'array' then request->'installments' else '[]'::jsonb end)
        with ordinality as a(x, n)), '[]'::jsonb));
  binding := extensions.digest(convert_to(canonical::text, 'UTF8'), 'sha256');
  legacy_canonical := jsonb_build_array(1, ws::text, cid::text, predecessor_id::text, requested_offer_id::text, expected,
    true, coalesce((select jsonb_agg(jsonb_build_array(x->>'amount_minor', x->>'due_offset_days') order by n)
      from jsonb_array_elements(case when jsonb_typeof(request->'installments') = 'array' then request->'installments' else '[]'::jsonb end)
        with ordinality as a(x, n)), '[]'::jsonb));
  legacy_binding := extensions.digest(convert_to(legacy_canonical::text, 'UTF8'), 'sha256');
  select * into c from public.clients where workspace_id = ws and id = cid for update;
  if not found then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into predecessor from public.subscriptions where workspace_id = ws and client_id = cid and id = predecessor_id for update;
  if not found then return jsonb_build_object('status', 'not_permitted'); end if;
  perform i.id from public.subscription_installments i where i.workspace_id = ws
    and app_private.f19_resolve_subscription_id(i.workspace_id, i.subscription_id) = predecessor_id
    order by i.seq, i.id for update;
  if not app_private.f12_actor_allowed(ws, cap, false) then return jsonb_build_object('status', 'not_permitted'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f13.renewal:' || auth.uid()::text || ':' || request_id::text, 0));
  if not app_private.f12_actor_allowed(ws, cap, false) then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into previous from app_private.subscription_renewal_operations o where o.actor_user_id = auth.uid() and o.request_key = request_id;
  if found then
    if previous.workspace_id <> ws or previous.client_id <> cid
      or (previous.canonical_args_hash is distinct from binding and previous.canonical_args_hash is distinct from legacy_binding) then
      return jsonb_build_object('status', 'conflict'); end if;
    return previous.result_receipt;
  end if;
  if exists(select 1 from public.subscription_renewals r
    where r.workspace_id=ws and r.predecessor_subscription_id=predecessor_id
      and r.subscription_id<>predecessor_id
      and app_private.f19_resolve_subscription_id(r.workspace_id,r.subscription_id) is distinct from predecessor_id) then
    return jsonb_build_object('status','stale_state');
  end if;
  select count(*)::integer into revision from public.subscription_renewals r
    where r.workspace_id = ws and r.client_id = cid
      and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = predecessor_id
      and app_private.f19_resolve_subscription_id(r.workspace_id, r.predecessor_subscription_id) = predecessor_id;
  revision := revision + (select count(*)::integer from public.subscription_upgrades u
    where u.workspace_id = ws and u.client_id = cid
      and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = predecessor_id);
  if c.deletion_state <> 'active' or c.deactivated_at is not null or c.approval_state <> 'approved' or predecessor.kind <> 'initial'
    or not exists(select 1 from public.subscription_activations a where a.workspace_id = ws
      and app_private.f19_resolve_subscription_id(a.workspace_id, a.subscription_id) = predecessor_id)
    or exists(select 1 from app_private.ending_refunds r where r.workspace_id = ws
      and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = predecessor_id)
    or expected <> revision then return jsonb_build_object('status', 'stale_state'); end if;
  select * into offer from public.package_offers o where o.workspace_id = ws and o.id = requested_offer_id;
  if not found or offer.available is not true then return jsonb_build_object('status', 'stale_state'); end if;
  select * into version from public.package_versions v where v.workspace_id = ws and v.id = offer.current_version_id and v.offer_id = requested_offer_id;
  if not found then return jsonb_build_object('status', 'stale_state'); end if;
  if request->'installments' is not null and request->'installments' <> 'null'::jsonb
    and jsonb_array_length(request->'installments') > 1 and not app_private.f12_actor_allowed(ws, 'configure_installment_schedule', false) then
    return jsonb_build_object('status', 'not_permitted'); end if;
  if request->'installments' is not null and request->'installments' <> 'null'::jsonb then
    for row in select value from jsonb_array_elements(request->'installments') loop
      if jsonb_typeof(row) <> 'object' or row->>'amount_minor' !~ '^[1-9][0-9]{0,17}$' or row->>'due_offset_days' !~ '^(0|[1-9][0-9]{0,8})$' then return jsonb_build_object('status', 'invalid_input'); end if;
      amount := (row->>'amount_minor')::bigint; offset_days := (row->>'due_offset_days')::integer;
      if amount <= 0 or offset_days < 0 then return jsonb_build_object('status', 'invalid_input'); end if; total := total + amount;
    end loop;
  else total := version.price_minor; end if;
  if total <> version.price_minor then return jsonb_build_object('status', 'invalid_input'); end if;
  sampled := clock_timestamp(); recording := (sampled at time zone 'Africa/Cairo')::date;
  projected := app_private.f13_project_entitlement(ws, predecessor_id, recording);
  if projected->>'status' = 'frozen' then return jsonb_build_object('status', 'stale_state'); end if;
  start_on := case when projected->>'status' = 'expired' then recording
    else greatest(recording, coalesce((projected->>'effective_end_exclusive')::date, recording)) end;
  end_on := start_on + version.duration_days;
  renewal_id := gen_random_uuid(); operation_id := gen_random_uuid();
  receipt := jsonb_build_object('operation_id', operation_id, 'renewal_id', renewal_id, 'workspace_id', ws, 'client_id', cid,
    'predecessor_subscription_id', predecessor_id, 'subscription_id', predecessor_id, 'package_version_id', version.id,
    'price_minor', version.price_minor::text, 'currency', version.currency, 'duration_days', version.duration_days,
    'recording_date', recording, 'service_start_date', start_on, 'service_end_exclusive', end_on);
  result := jsonb_build_object('status', 'ok', 'receipt', receipt); set constraints all deferred;
  insert into public.subscription_renewals(id, workspace_id, client_id, predecessor_subscription_id, subscription_id,
    package_offer_id, package_version_id, expected_revision, recording_date, service_start_date, service_end_exclusive, recorded_by, recorded_at)
    values(renewal_id, ws, cid, predecessor_id, predecessor_id, requested_offer_id, version.id, revision, recording, start_on, end_on, auth.uid(), sampled);
  insert into app_private.subscription_renewal_operations(id, workspace_id, client_id, actor_user_id, request_key,
    predecessor_subscription_id, subscription_id, expected_revision, canonical_args_hash, result_receipt, recorded_at, renewal_id, transaction_id)
    values(operation_id, ws, cid, auth.uid(), request_id, predecessor_id, predecessor_id, revision, binding, result, sampled, renewal_id, pg_current_xact_id());
  select coalesce(max(i.seq), 0) into seq from public.subscription_installments i
    where i.workspace_id = ws and app_private.f19_resolve_subscription_id(i.workspace_id, i.subscription_id) = predecessor_id;
  if request->'installments' is not null and request->'installments' <> 'null'::jsonb then
    for row in select value from jsonb_array_elements(request->'installments') loop
      seq := seq + 1; amount := (row->>'amount_minor')::bigint; offset_days := (row->>'due_offset_days')::integer;
      insert into public.subscription_installments(workspace_id, subscription_id, seq, amount_minor, currency, issued_day_offset, source_kind, due_on, renewal_id, renewal_commission_rate_bp)
        values(ws, predecessor_id, seq, amount, version.currency, offset_days, 'renewal_schedule', recording + offset_days, renewal_id, version.commission_rate_bp);
    end loop;
  else
    insert into public.subscription_installments(workspace_id, subscription_id, seq, amount_minor, currency, issued_day_offset, source_kind, due_on, renewal_id, renewal_commission_rate_bp)
      values(ws, predecessor_id, seq + 1, version.price_minor, version.currency, 0, 'renewal_schedule', recording, renewal_id, version.commission_rate_bp)
      returning * into obligation;
  end if;
  if take_payment then
    event_id := gen_random_uuid(); collect_id := gen_random_uuid();
    insert into public.payment_events(id, workspace_id, subscription_id, obligation_id, installment_seq, revision, kind,
      amount_minor, currency, commission_minor, collected_on, effective_on, recorded_by, recorded_at, operation_id)
      values(event_id, ws, predecessor_id, obligation.id, obligation.seq, 1, 'collection', obligation.amount_minor, obligation.currency,
        app_private.f12_commission_minor(obligation.amount_minor, obligation.renewal_commission_rate_bp), recording, recording,
        auth.uid(), clock_timestamp(), collect_id);
    insert into app_private.registration_operations(id, workspace_id, actor_user_id, request_key, canonical_version, operation, client_id,
      subscription_id, obligation_id, event_id, expected_installment_seq, expected_revision, canonical_args_hash, result_receipt, recorded_at)
      values(collect_id, ws, auth.uid(), gen_random_uuid(), 1, 'collect', cid, predecessor_id, obligation.id, event_id, obligation.seq, 0,
        binding, jsonb_build_object('status', 'ok', 'receipt', jsonb_build_object('id', collect_id, 'operation', 'collect',
          'workspace_id', ws, 'client_id', cid, 'subscription_id', predecessor_id, 'obligation_id', obligation.id, 'event_id', event_id,
          'installment_seq', obligation.seq, 'revision', 1, 'outcome', 'collected', 'amount_minor', obligation.amount_minor::text,
          'currency', obligation.currency, 'collected_on', recording, 'recorded_at', clock_timestamp())), clock_timestamp());
  end if;
  set constraints all immediate; return result;
exception when others then return jsonb_build_object('status', 'unavailable');
end $function$;

CREATE OR REPLACE FUNCTION public.request_account_deletion(p_target_user_id uuid, p_financial_confirmation jsonb DEFAULT NULL::jsonb, p_financial_confirmation_audit_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  v_target_kind text;
  v_capability text;
  v_staff public.staff_profiles%rowtype;
  v_client public.clients%rowtype;
  v_ws uuid;
  v_cid uuid;
  v_owner_count bigint;
  v_lock_ws uuid;
  v_has_financial_obligation boolean := false;
  v_conf_audit_id bigint := p_financial_confirmation_audit_id;
  v_conf_event public.audit_events%rowtype;
  v_category text;
  v_acknowledgement text;
  v_intent_id uuid;
  v_proof text;
begin
  if actor is null or not app_private.is_platform_owner() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  if p_target_user_id is null then
    raise exception using errcode = '23514', message = 'invalid_input';
  end if;
  if p_financial_confirmation is not null and p_financial_confirmation_audit_id is not null then
    raise exception using errcode = '23514', message = 'invalid_input';
  end if;

  select * into v_staff from public.staff_profiles s where s.user_id = p_target_user_id;
  if found then
    v_target_kind := 'staff';
    v_capability := 'manage_staff_access';
  else
    select * into v_client from public.clients c where c.auth_user_id = p_target_user_id;
    if not found then
      raise exception using errcode = '42501', message = 'not_permitted';
    end if;
    v_target_kind := 'client';
    v_capability := 'delete_client';
    v_ws := v_client.workspace_id;
    v_cid := v_client.id;
  end if;

  if not app_private.role_has_capability(app_private.current_staff_role(), v_capability) then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  if v_target_kind = 'client' and not app_private.has_workspace_access(v_ws, 'delete_client') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  -- Global lock order (S64-R46(2)):
  -- 1) f3_platform_owner_state FOR UPDATE
  select owner_count into v_owner_count
  from app_private.f3_platform_owner_state
  where singleton
  for update;

  -- 2) per-target-user advisory lock (shared with workspace_memberships insert guard)
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.staff_deletion_target:' || p_target_user_id::text, 0)
  );

  -- Re-check actor authorization after lock waits (e.g. concurrent PO self-deletion).
  if not app_private.is_platform_owner() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  if exists (
    select 1 from app_private.account_deletion_intents i
    where i.target_user_id = p_target_user_id
  ) then
    raise exception using errcode = '23514', message = 'deletion_already_requested';
  end if;

  if v_target_kind = 'staff' then
    if p_financial_confirmation is not null or p_financial_confirmation_audit_id is not null then
      raise exception using errcode = '23514', message = 'invalid_input';
    end if;

    select * into v_staff from public.staff_profiles s where s.user_id = p_target_user_id for update;
    if v_staff.role = 'platform_owner'::public.staff_role then
      if v_owner_count is null or v_owner_count < 2 then
        raise exception using errcode = '42501', message = 'not_permitted';
      end if;
      update app_private.f3_platform_owner_state
      set owner_count = v_owner_count - 1
      where singleton;
    end if;

    -- 3) per-workspace advisory locks in ascending workspace_id order
    for v_lock_ws in
      select affected.ws_id from (
        select m.workspace_id as ws_id from public.workspace_memberships m
        where m.user_id = p_target_user_id and m.revoked_at is null
        union
        select a.workspace_id as ws_id from public.client_trainer_assignments a
        where a.trainer_user_id = p_target_user_id and a.ended_at is null
      ) affected
      order by affected.ws_id
    loop
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || v_lock_ws::text, 0)
      );
    end loop;
  else
    -- 3) per-workspace advisory lock
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || v_ws::text, 0)
    );

    -- 4) client row FOR UPDATE
    select * into v_client from public.clients c
      where c.workspace_id = v_ws and c.id = v_cid
      for update;
    if not found or v_client.deletion_state <> 'active' then
      raise exception using errcode = '23514', message = 'deletion_already_requested';
    end if;

    select exists (
      select 1
      from public.subscriptions s
      where s.workspace_id = v_ws
        and s.client_id = v_cid
        and not exists (
          select 1 from app_private.ending_refunds r
          where r.workspace_id = s.workspace_id and r.subscription_id = s.id
        )
        and (
          (app_private.f13_project_entitlement(
            s.workspace_id, s.id, (clock_timestamp() at time zone 'Africa/Cairo')::date
          )->>'status') in ('active', 'frozen', 'awaiting_activation', 'future')
          or exists (
            select 1
            from public.subscription_installments i
            where i.workspace_id = s.workspace_id
              and i.subscription_id = s.id
              and not exists (
                select 1 from public.subscription_obligation_cancellations c_cancel
                where c_cancel.workspace_id = i.workspace_id and c_cancel.obligation_id = i.id
              )
              and (
                select e.kind from public.payment_events e
                where e.workspace_id = i.workspace_id and e.obligation_id = i.id
                order by e.revision desc limit 1
              ) is distinct from 'collection'
          )
        )
    ) into v_has_financial_obligation;

    if p_financial_confirmation_audit_id is not null then
      select * into v_conf_event from public.audit_events e
        where e.id = p_financial_confirmation_audit_id;
      if not found
        or v_conf_event.action <> 'account_deletion.financial_confirmed'
        or v_conf_event.target_table <> 'clients'
        or v_conf_event.target_id <> v_cid
        or v_conf_event.workspace_id <> v_ws
        or not app_private.deletion_financial_confirmation_valid(
          v_conf_event.details->>'category',
          case when (v_conf_event.details->'acknowledgement_verified') = 'true'::jsonb
            then 'I understand this only records the financial resolution. It does not process a refund, collect a payment, or cancel any subscription or debt.'
            else '' end
        ) then
        raise exception using errcode = '23514', message = 'invalid_financial_confirmation';
      end if;
      if exists (
        select 1 from app_private.account_deletion_intents i
        where i.financial_confirmation_audit_id = p_financial_confirmation_audit_id
      ) then
        raise exception using errcode = '23514', message = 'financial_confirmation_already_used';
      end if;
      v_conf_audit_id := v_conf_event.id;
    elsif p_financial_confirmation is not null then
      if jsonb_typeof(p_financial_confirmation) is distinct from 'object'
        or exists (
          select 1 from jsonb_object_keys(p_financial_confirmation) k
          where k not in ('category', 'acknowledgement')
        )
        or jsonb_typeof(p_financial_confirmation->'category') is distinct from 'string'
        or jsonb_typeof(p_financial_confirmation->'acknowledgement') is distinct from 'string' then
        raise exception using errcode = '23514', message = 'invalid_financial_confirmation';
      end if;
      v_category := p_financial_confirmation->>'category';
      v_acknowledgement := p_financial_confirmation->>'acknowledgement';
      if not app_private.deletion_financial_confirmation_valid(v_category, v_acknowledgement) then
        raise exception using errcode = '23514', message = 'invalid_financial_confirmation';
      end if;
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (
        actor,
        'account_deletion.financial_confirmed',
        'clients',
        v_cid,
        v_ws,
        jsonb_build_object('category', v_category, 'acknowledgement_verified', true)
      )
      returning id into v_conf_audit_id;
    elsif v_has_financial_obligation then
      raise exception using errcode = '23514', message = 'financial_confirmation_required';
    end if;
  end if;

  insert into app_private.account_deletion_intents (
    target_user_id, target_kind, client_id, workspace_id,
    authorized_by_user_id, authorized_capability, financial_confirmation_audit_id, state
  ) values (
    p_target_user_id, v_target_kind, v_cid, v_ws,
    actor, v_capability, v_conf_audit_id, 'pending_ban'
  )
  returning id into v_intent_id;

  if v_target_kind = 'client' then
    v_proof := app_private.deletion_transition_proof(v_intent_id, 'deletion_pending');
    if v_proof is null then
      raise exception using errcode = '55000', message = 'deletion_proof_unavailable';
    end if;
    perform set_config('app_private.deletion_transition_proof', v_proof, true);
    update public.clients
    set deletion_state = 'deletion_pending'
    where workspace_id = v_ws and id = v_cid;
    perform set_config('app_private.deletion_transition_proof', '', true);
  end if;

  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (
    actor,
    'account_deletion.requested',
    'account_deletion_intents',
    v_intent_id,
    v_ws,
    jsonb_build_object('target_kind', v_target_kind, 'state', 'pending_ban')
  );

  return jsonb_build_object('status', 'deletion_pending', 'intent_id', v_intent_id);
end $function$;

CREATE OR REPLACE FUNCTION public.po_preview_client_overage(p_workspace_id uuid, p_new_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare used integer; overage integer; candidates jsonb; selected jsonb; eligible integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or (p_new_limit is not null and p_new_limit<=0) then return jsonb_build_object('status','invalid_input'); end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  used:=app_private.po_client_seat_count(p_workspace_id);
  overage:=case when p_new_limit is null then 0 else greatest(used-p_new_limit,0) end;
  with expired as (
    select c.id,c.auth_user_id,c.name,p.state->>'effective_end_exclusive' as expired_on,c.created_at
    from public.clients c cross join lateral (select app_private.f22_subscription_core(c.workspace_id,c.id) as state) p
    where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
      and c.deletion_state='active' and p.state->>'status'='expired' and c.auth_user_id is not null
      and not exists(select 1 from app_private.account_deletion_intents i where i.target_user_id=c.auth_user_id)
      and not exists(select 1 from public.subscriptions s where s.workspace_id=c.workspace_id and s.client_id=c.id
        and not exists(select 1 from app_private.ending_refunds r where r.workspace_id=s.workspace_id and r.subscription_id=s.id)
        and ((app_private.f13_project_entitlement(s.workspace_id,s.id,(clock_timestamp() at time zone 'Africa/Cairo')::date)->>'status') in ('active','frozen','awaiting_activation','future')
          or exists(select 1 from public.subscription_installments i where i.workspace_id=s.workspace_id and i.subscription_id=s.id
            and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
            and (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) is distinct from 'collection')))
  ), ordered as (select * from expired order by expired_on nulls first,created_at,id), chosen as (
    select * from ordered limit overage
  )
  select (select count(*)::integer from expired),
    coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'expired_on',expired_on) order by expired_on nulls first,created_at,id) from ordered),'[]'::jsonb),
    coalesce((select jsonb_agg(id order by expired_on nulls first,created_at,id) from chosen),'[]'::jsonb)
    into eligible,candidates,selected;
  return jsonb_build_object('status','ok','used',used,'overage',overage,'eligible',candidates,
    'selected_ids',selected,'shortfall',greatest(overage-eligible,0));
end $function$;

CREATE OR REPLACE FUNCTION public.po_finance_open()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with owing as materialized (
    select distinct i.subscription_id from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id and c.deletion_state = 'active' and c.approval_state = 'approved'
    left join lateral (select e.kind from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id order by e.revision desc limit 1) t on true
    where t.kind is distinct from 'collection'
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(o.subscription_id) from owing o)) x where not x.paid
  )
  select (select array_agg(distinct x.subscription_id) from steps x),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'ws', x.workspace_id, 'client', x.client_id, 'sub', x.subscription_id,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', x.why, 'pack', x.pack, 'minor', x.amount_minor,
      'share', x.commission_minor, 'cur', x.currency, 'on', x.due_on, 'rev', x.revision, 'tail', x.tail_id,
      'can', case when x.payable then true end,
      'back', case when exists (select 1 from app_private.ending_refunds o where o.workspace_id = x.workspace_id and o.subscription_id = x.subscription_id) then true end)) order by x.due_on nulls last, x.id), '[]'::jsonb)
    into subs, list from steps x;
  return jsonb_build_object('status', 'ok', 'today', today, 'dues', list,
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'rate', app_private.workspace_rate(w.id),
        'open', w.archived_at is null and w.suspended_at is null) order by w.name, w.id) from public.workspaces w), '[]'::jsonb))
    || app_private.po_money_names(coalesce(subs, '{}'));
end $function$;

CREATE OR REPLACE FUNCTION app_private.f13_guard_terminal_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform 1 from public.subscriptions s
    where s.workspace_id=new.workspace_id and s.id=new.subscription_id for update;
  if exists (
    select 1 from app_private.ending_refunds r
    where r.workspace_id=new.workspace_id and r.subscription_id=new.subscription_id
  ) then
    raise exception 'terminal_refund_purchase' using errcode='23514';
  end if;
  -- A payment that was partly given back stays as it is: taking it back too would return the same money twice.
  if new.reverses_event_id is not null and exists (select 1 from public.refund_allocation_events a
    where a.workspace_id=new.workspace_id and a.source_collection_event_id=new.reverses_event_id) then
    raise exception 'refunded_payment' using errcode='23514';
  end if;
  if exists(select 1 from public.subscription_obligation_cancellations c
    where c.workspace_id=new.workspace_id and c.subscription_id=new.subscription_id and c.obligation_id=new.obligation_id) then
    raise exception 'cancelled_obligation' using errcode='23514';
  end if;
  return new;
end $function$;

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
$function$;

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
      'op', g.refund_operation_id, 'said', why.reason, 'coach', (select p.display_name from public.staff_profiles p where p.user_id = why.coach_user_id), 'points', why.points::text,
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
end $function$;

CREATE OR REPLACE FUNCTION public.record_refund(request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<refund_fn>>
declare
  ws uuid; cid uuid; sid uuid; key uuid; requested bigint; requested_revision integer; canonical jsonb; binding bytea;
  c public.clients%rowtype; s public.subscriptions%rowtype; previous app_private.registration_operations%rowtype;
  source record; operation_id uuid; refund_id uuid; sampled timestamptz; effective date;
  available numeric; remaining numeric; residual numeric; principal numeric; commission_before numeric;
  commission_after numeric; commission_delta numeric; revision_count integer; receipt jsonb; result jsonb; full_refund boolean := false; acquisition record; period date; reversal_id uuid; review_id uuid;
begin
  if auth.uid() is null then return jsonb_build_object('status','not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or jsonb_typeof(request->'workspace_id') is distinct from 'string'
    or coalesce((request->>'workspace_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true) then
    return jsonb_build_object('status','not_permitted');
  end if;
  ws:=(request->>'workspace_id')::uuid;
  if not app_private.f13_actor_preflight(ws,'record_refund',true) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if jsonb_typeof(request) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(request)) not in (6,7)
    or exists(select 1 from jsonb_object_keys(request) k where k not in
      ('workspace_id','client_id','purchase_id','request_key','amount_minor','external_confirmation','expected_revision'))
    or jsonb_typeof(request->'workspace_id') is distinct from 'string'
    or jsonb_typeof(request->'client_id') is distinct from 'string'
    or jsonb_typeof(request->'purchase_id') is distinct from 'string'
    or jsonb_typeof(request->'request_key') is distinct from 'string'
    or jsonb_typeof(request->'amount_minor') is distinct from 'string'
    or jsonb_typeof(request->'external_confirmation') is distinct from 'boolean'
    or (request->>'workspace_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (request->>'client_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (request->>'purchase_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (request->>'request_key') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (request->>'amount_minor') !~ '^[1-9][0-9]{0,17}$'
    or (request ? 'expected_revision' and
      (jsonb_typeof(request->'expected_revision') is distinct from 'number'
        or (request->>'expected_revision') !~ '^(0|[1-9][0-9]{0,8})$')) then
    return jsonb_build_object('status','invalid_input');
  end if;
  if request->'external_confirmation'<>'true'::jsonb then
    return jsonb_build_object('status','invalid_input');
  end if;
  ws:=(request->>'workspace_id')::uuid; cid:=(request->>'client_id')::uuid;
  sid:=(request->>'purchase_id')::uuid; key:=(request->>'request_key')::uuid;
  requested:=(request->>'amount_minor')::bigint;
  if request ? 'expected_revision' then
    requested_revision:=(request->>'expected_revision')::integer;
  end if;
  -- Shared F12 order: client -> subscription -> obligations -> payment ledger.
  select * into c from public.clients x where x.workspace_id=ws and x.id=cid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select * into s from public.subscriptions x
    where x.workspace_id=ws and x.client_id=cid and x.id=sid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  perform i.id from public.subscription_installments i
    where i.workspace_id=ws and i.subscription_id=sid order by i.seq,i.id for update;
  perform e.id from public.payment_events e
    where e.workspace_id=ws and e.subscription_id=sid order by e.obligation_id,e.revision for update;
  perform u.id from public.subscription_upgrades u
    where u.workspace_id=ws and u.subscription_id=sid order by u.expected_revision,u.id for update;
  if not app_private.f12_actor_allowed(ws,'record_refund',true) then
    return jsonb_build_object('status','not_permitted');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f12.operation:'||auth.uid()::text||':'||key::text,0));
  if not app_private.f12_actor_allowed(ws,'record_refund',true) then
    return jsonb_build_object('status','not_permitted');
  end if;

  sampled:=clock_timestamp(); effective:=(sampled at time zone 'Africa/Cairo')::date;
  canonical:=jsonb_build_array(1,'refund',ws::text,cid::text,sid::text,requested::text,s.currency,true,requested_revision);
  binding:=extensions.digest(convert_to(canonical::text,'UTF8'),'sha256');
  select * into previous from app_private.registration_operations o
    where o.actor_user_id=auth.uid() and o.request_key=key;
  if found then
    if previous.canonical_version<>1 or previous.workspace_id<>ws or previous.client_id<>cid
      or previous.operation<>'refund' or previous.subscription_id<>sid
      or previous.canonical_args_hash is distinct from binding then
      return jsonb_build_object('status','key_conflict');
    end if;
    set constraints all immediate;
    return previous.result_receipt;
  end if;

  select count(*)::integer into revision_count from public.payment_events e
    where e.workspace_id=ws and e.subscription_id=sid;
  revision_count:=revision_count+(select count(*)::integer from public.subscription_upgrades u
    where u.workspace_id=ws and u.subscription_id=sid);
  if requested_revision is not null and requested_revision<>revision_count then
    return jsonb_build_object('status','stale_state');
  end if;
  select coalesce(sum(greatest(eligible.amount_minor-eligible.refunded_minor,0)),0)
    into available from (
      select payment_source.amount_minor,
        coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a
          where a.workspace_id=payment_source.workspace_id and a.subscription_id=payment_source.subscription_id
            and a.source_collection_event_id=payment_source.id),0) as refunded_minor
      from public.payment_events payment_source
      join public.subscription_installments purchase_obligation on purchase_obligation.workspace_id=payment_source.workspace_id
        and purchase_obligation.subscription_id=payment_source.subscription_id and purchase_obligation.id=payment_source.obligation_id
      where payment_source.workspace_id=ws and payment_source.subscription_id=sid and payment_source.kind='collection'
        and purchase_obligation.renewal_id is null
        and not exists(select 1 from public.payment_events correction
          where correction.workspace_id=payment_source.workspace_id and correction.reverses_event_id=payment_source.id)
      union all
      select upgrade_source.additional_payment_minor,
        coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a
          where a.workspace_id=upgrade_source.workspace_id and a.subscription_id=upgrade_source.subscription_id
            and a.source_upgrade_id=upgrade_source.id),0)
      from public.subscription_upgrades upgrade_source
      where upgrade_source.workspace_id=ws and upgrade_source.subscription_id=sid
        and upgrade_source.additional_payment_minor>0
    ) eligible;
  if requested::numeric>available then return jsonb_build_object('status','invalid_input'); end if;
  full_refund:=requested::numeric=available;

  operation_id:=gen_random_uuid(); refund_id:=gen_random_uuid(); remaining:=requested;
  receipt:=jsonb_build_object('operation_id',operation_id,'workspace_id',ws,'client_id',cid,
    'purchase_id',sid,'amount_minor',requested::text,'currency',s.currency);
  result:=jsonb_build_object('status','ok','receipt',receipt);

  set constraints all deferred;
  insert into app_private.registration_operations(id,workspace_id,actor_user_id,request_key,operation,
    client_id,subscription_id,expected_revision,canonical_args_hash,result_receipt,recorded_at)
  values(operation_id,ws,auth.uid(),key,'refund',cid,sid,revision_count,binding,result,sampled);
  insert into public.refund_operations(id,workspace_id,client_id,subscription_id,operation_id,
    actor_user_id,amount_minor,currency,effective_on,expected_revision,recorded_at)
  values(refund_id,ws,cid,sid,operation_id,auth.uid(),requested,s.currency,effective,revision_count,sampled);

  for source in
    select eligible.* from (
      select e.id as source_collection_event_id,null::uuid as source_upgrade_id,e.obligation_id,
        e.amount_minor,e.commission_minor,e.currency,e.collected_on::timestamp as source_time,i.seq as source_seq,
        coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a
          where a.workspace_id=e.workspace_id and a.subscription_id=e.subscription_id
            and a.source_collection_event_id=e.id),0) as refunded_minor,
        coalesce((select sum(-a.commission_minor) from public.refund_allocation_events a
          where a.workspace_id=e.workspace_id and a.subscription_id=e.subscription_id
            and a.source_collection_event_id=e.id),0) as commission_refunded
      from public.payment_events e
      join public.subscription_installments i on i.workspace_id=e.workspace_id
        and i.subscription_id=e.subscription_id and i.id=e.obligation_id
      where e.workspace_id=ws and e.subscription_id=sid and e.kind='collection' and i.renewal_id is null
        and not exists(select 1 from public.payment_events correction
          where correction.workspace_id=e.workspace_id and correction.reverses_event_id=e.id)
      union all
      select null::uuid,u.id as source_upgrade_id,null::uuid as obligation_id,
        u.additional_payment_minor as amount_minor,u.commission_minor,u.currency,u.recorded_at at time zone 'Africa/Cairo' as source_time,
        2147483647 as source_seq,
        coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a
          where a.workspace_id=u.workspace_id and a.subscription_id=u.subscription_id
            and a.source_upgrade_id=u.id),0) as refunded_minor,
        coalesce((select sum(-a.commission_minor) from public.refund_allocation_events a
          where a.workspace_id=u.workspace_id and a.subscription_id=u.subscription_id
            and a.source_upgrade_id=u.id),0) as commission_refunded
      from public.subscription_upgrades u
      where u.workspace_id=ws and u.subscription_id=sid and u.additional_payment_minor>0
    ) eligible
    order by eligible.source_time,eligible.source_seq,coalesce(eligible.source_collection_event_id,eligible.source_upgrade_id)
  loop
    residual:=source.amount_minor-source.refunded_minor;
    if residual<=0 then continue; end if;
    principal:=least(remaining,residual);
    commission_before:=div(2::numeric*source.commission_minor*source.refunded_minor+source.amount_minor,
      2::numeric*source.amount_minor);
    commission_after:=div(2::numeric*source.commission_minor*(source.refunded_minor+principal)+source.amount_minor,
      2::numeric*source.amount_minor);
    commission_delta:=commission_after-commission_before;
    insert into public.refund_allocation_events(workspace_id,subscription_id,obligation_id,
      refund_operation_id,source_collection_event_id,source_upgrade_id,amount_minor,commission_minor,currency,
      effective_on,recorded_by,recorded_at)
    values(ws,sid,source.obligation_id,refund_id,source.source_collection_event_id,source.source_upgrade_id,
      -principal,-commission_delta,source.currency,effective,auth.uid(),sampled);
    remaining:=remaining-principal;
    exit when remaining=0;
  end loop;
  if remaining<>0 then raise exception 'refund_balance_changed' using errcode='40001'; end if;

  -- A part of the money: the plan, the app and what is still to be paid stay. All of it: the plan ends.
  if not full_refund and not exists(select 1 from app_private.ending_refunds r
    where r.workspace_id=ws and r.subscription_id=sid and r.id<>refund_fn.refund_id) then
    insert into app_private.refunds_plan_kept(refund_operation_id,workspace_id) values(refund_id,ws);
  else
    insert into public.subscription_obligation_cancellations(workspace_id,subscription_id,
      obligation_id,refund_operation_id,actor_user_id,effective_on,recorded_at)
    select refund_fn.ws as workspace_id,refund_fn.sid as subscription_id,
      i.id as obligation_id,refund_fn.refund_id as refund_operation_id,
      auth.uid() as actor_user_id,refund_fn.effective as effective_on,
      refund_fn.sampled as recorded_at
    from public.subscription_installments i
    where i.workspace_id=refund_fn.ws and i.subscription_id=refund_fn.sid and i.renewal_id is null
      and not exists(select 1 from public.payment_events e
        where e.workspace_id=i.workspace_id and e.subscription_id=i.subscription_id
          and e.obligation_id=i.id and e.kind='collection'
          and not exists(select 1 from public.payment_events correction
            where correction.workspace_id=e.workspace_id and correction.reverses_event_id=e.id))
      and not exists(select 1 from public.subscription_obligation_cancellations existing_cancellation
        where existing_cancellation.workspace_id=i.workspace_id
          and existing_cancellation.obligation_id=i.id);

    insert into app_private.client_deactivation_state(client_id,auth_user_id,deactivated_at)
      values(cid,c.auth_user_id,sampled) on conflict(client_id) do nothing;
    insert into app_private.refund_auth_lockouts(client_id,auth_user_id)
      values(cid,c.auth_user_id) on conflict(client_id) do nothing;
    update public.clients set deactivated_at=sampled
      where workspace_id=ws and id=cid and deactivated_at is null;
  end if;
  select u.id,u.recipient_sales_user_id,e.effective_month into acquisition from public.sales_productivity_units u
    join app_private.registration_approval_events a on a.workspace_id=u.workspace_id
      and a.id=u.approval_event_id and a.subscription_id=sid
    join public.p7_earned_points e on e.workspace_id=u.workspace_id and e.source_key=u.id
    where u.workspace_id=ws and a.client_id=cid;
  if found then
    period:=app_private.p7_month_for_trigger(sampled);
    perform app_private.p7_lock_period(ws,period);
    insert into public.p7_adjustment_entries(workspace_id,staff_user_id,points,effective_month,original_month,source_key,source_hash,reason_code)
      values(ws,acquisition.recipient_sales_user_id,-1.00,period,acquisition.effective_month,acquisition.id,
        encode(extensions.digest(convert_to(ws::text||'|'||acquisition.id::text||'|-1.00|p7-sales-refund-v1','UTF8'),'sha256'),'hex'),'sales_acquisition_refund')
      on conflict(workspace_id,source_key) do nothing returning id into reversal_id;
    if reversal_id is not null then
      insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
        values(auth.uid(),'workforce.sales_acquisition_reversed','p7_adjustment_entries',reversal_id,ws,jsonb_build_object('reference',acquisition.id::text));
    end if;
    if full_refund then
      insert into public.p7_refund_fault_reviews(workspace_id,client_id,acquisition_key,purchase_id)
        values(ws,cid,acquisition.id,sid) on conflict(workspace_id,acquisition_key) do nothing returning id into review_id;
      if review_id is not null then
        insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
          values(auth.uid(),'workforce.refund_fault_review_opened','p7_refund_fault_reviews',review_id,ws,jsonb_build_object('reference',acquisition.id::text));
      end if;
    end if;
  end if;
set constraints all immediate;
  return result;
exception
  when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
    or invalid_datetime_format then return jsonb_build_object('status','invalid_input');
  when others then return jsonb_build_object('status','unavailable');
end $function$;

CREATE OR REPLACE FUNCTION public.po_finance_purchase(p_subscription uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.subscriptions%rowtype; c public.clients%rowtype; r record; o record; tried jsonb; offers jsonb := '[]'::jsonb;
  rev integer; state text; owes bigint; owes_all bigint; unpaid integer; renewed bigint; upgrade jsonb; pack text; pack_days integer; today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into s from public.subscriptions x where x.id = p_subscription;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into strict c from public.clients x where x.workspace_id = s.workspace_id and x.id = s.client_id;
  select * into strict r from app_private.po_refund_state(s.workspace_id, s.id);
  -- What is not paid yet on the original package: a refund cancels it, an upgrade waits for it.
  select coalesce(sum(i.amount_minor), 0)::bigint, count(*)::integer into owes, unpaid from public.subscription_installments i
    where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.renewal_id is null
      and not exists (select 1 from public.subscription_obligation_cancellations q where q.workspace_id = i.workspace_id and q.obligation_id = i.id)
      and (select e.kind from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id
        order by e.revision desc limit 1) is distinct from 'collection';
  -- A renewal that is not paid yet is no part of a refund, and still has to come before an upgrade.
  select coalesce(sum(i.amount_minor - i.paid), 0)::bigint into owes_all from (
    select x.amount_minor, coalesce((select sum(e.amount_minor) from public.payment_events e
      where e.workspace_id = x.workspace_id and e.obligation_id = x.id), 0) as paid
    from public.subscription_installments x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) i;
  select coalesce(sum(e.amount_minor), 0)::bigint into renewed from public.payment_events e
    join public.subscription_installments i on i.workspace_id = e.workspace_id and i.id = e.obligation_id and i.renewal_id is not null
    where e.workspace_id = s.workspace_id and e.subscription_id = s.id;
  select (select count(*) from public.subscription_renewals x where x.workspace_id = s.workspace_id and x.subscription_id = s.id)
    + (select count(*) from public.subscription_upgrades x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) into rev;
  select v.name_en, v.duration_days into pack, pack_days from public.package_versions v where v.workspace_id = s.workspace_id and v.id = coalesce(
    (select u.package_version_id from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id
      order by u.expected_revision desc limit 1), s.package_version_id);
  state := case when r.returned > 0 then 'back' when c.deactivated_at is not null or c.approval_state <> 'approved' or s.kind <> 'initial' then 'closed'
    when exists (select 1 from public.subscription_installments i
      where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.amount_minor <> coalesce((select sum(e.amount_minor)
        from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id), 0)) then 'owes'
    else app_private.f13_project_entitlement(s.workspace_id, s.id, today) ->> 'status' end;
  if state not in ('back', 'closed', 'owes', 'frozen', 'expired', 'refunded') then
    for o in select x.id, x.tier_rank, v.name_en, v.duration_days from public.package_offers x
      join public.package_versions v on v.workspace_id = x.workspace_id and v.id = x.current_version_id
      where x.workspace_id = s.workspace_id and x.available and v.currency = s.currency
      order by v.price_minor, x.tier_rank, v.duration_days, x.id
    loop
      tried := null;
      begin
        tried := public.record_subscription_upgrade(jsonb_build_object('workspace_id', s.workspace_id, 'client_id', s.client_id,
          'subscription_id', s.id, 'package_offer_id', o.id, 'request_key', gen_random_uuid(), 'expected_revision', rev, 'upgrade_confirmed', true));
        raise exception 'only_tried' using errcode = 'LFTRY';
      exception when sqlstate 'LFTRY' then null;
      end;
      if tried ->> 'status' = 'ok' then
        upgrade := tried -> 'receipt';
        offers := offers || jsonb_build_object('id', o.id, 'name', o.name_en, 'days', o.duration_days, 'tier', o.tier_rank,
          'price', (upgrade ->> 'package_price_minor')::bigint, 'credit', (upgrade ->> 'credit_minor')::bigint,
          'add', (upgrade ->> 'additional_payment_minor')::bigint,
          'share', app_private.f12_commission_minor((upgrade ->> 'additional_payment_minor')::bigint, s.commission_rate_bp),
          'until', (upgrade ->> 'service_end_exclusive')::date - 1);
      end if;
    end loop;
    state := case when jsonb_array_length(offers) = 0 then 'none' end;
  end if;
  return jsonb_build_object('status', 'ok', 'cur', s.currency, 'pack', pack, 'days', pack_days,
    'refund', jsonb_build_object('left', r.available, 'back', r.returned, 'rev', r.revision, 'owes', owes, 'unpaid', unpaid, 'renewed', renewed,
      'ended', exists (select 1 from app_private.ending_refunds e where e.workspace_id = s.workspace_id and e.subscription_id = s.id) or c.deactivated_at is not null,
      -- Whose points a refund may cost: the coaches who work in this workspace now, the client's own marked.
      'coaches', coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.display_name,
          'own', p.user_id = app_private.current_assigned_trainer(s.workspace_id, s.client_id)) order by p.display_name, p.user_id)
        from public.staff_profiles p join public.workspace_memberships m on m.user_id = p.user_id and m.workspace_id = s.workspace_id and m.revoked_at is null
        where p.role = 'trainer'), '[]'::jsonb)),
    'upgrade', jsonb_strip_nulls(jsonb_build_object('rev', rev, 'owes', owes_all, 'why', state, 'offers', offers)));
end $function$;

-- `whole` is what the page said would happen: true ends the plan, false keeps it. If the amount says something else, nothing is saved.
create or replace function public.po_finance_refund(p_refund jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ws uuid; cid uuid; sid uuid; ask uuid; minor bigint; why text; about text; coach uuid; cost numeric; whole boolean;
  sub public.subscriptions%rowtype; now_at record; answer jsonb; again boolean; op public.refund_operations%rowtype;
  review public.p7_refund_fault_reviews%rowtype; month date; entry uuid; settled jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  begin
    ws := (p_refund ->> 'ws')::uuid; cid := (p_refund ->> 'client')::uuid; sid := (p_refund ->> 'sub')::uuid; ask := (p_refund ->> 'key')::uuid;
    minor := (p_refund ->> 'minor')::bigint; whole := (p_refund ->> 'whole')::boolean; about := p_refund ->> 'about';
    why := nullif(pg_catalog.btrim(coalesce(p_refund ->> 'reason', ''), E' \t\n\r'), '');
    if about = 'coach' then
      coach := (p_refund ->> 'coach')::uuid;
      if coalesce(p_refund ->> 'points', '') !~ '^(0|[1-9][0-9]{0,7})\.[0-9]{2}$' then return jsonb_build_object('status', 'invalid_input'); end if;
      cost := (p_refund ->> 'points')::numeric;
    end if;
    if ws is null or cid is null or sid is null or ask is null or minor is null or minor <= 0 or (p_refund ->> 'rev')::integer is null
      or (p_refund ->> 'back')::bigint is null or whole is null or about is null or about not in ('other', 'coach')
      or (about = 'other' and why is null) or (why is not null and length(why) not between 3 and 500)
      or (about = 'coach' and (coach is null or cost <= 0)) then return jsonb_build_object('status', 'invalid_input'); end if;
  exception when others then return jsonb_build_object('status', 'invalid_input');
  end;
  -- The order record_refund locks in.
  perform 1 from public.clients c where c.workspace_id = ws and c.id = cid for update;
  select * into sub from public.subscriptions s where s.workspace_id = ws and s.client_id = cid and s.id = sid for update;
  if not found or sub.currency is distinct from p_refund ->> 'cur' then return jsonb_build_object('status', 'invalid_input'); end if;
  -- An answer that got lost: the same request gives the same receipt and writes nothing.
  again := exists (select 1 from app_private.registration_operations o where o.actor_user_id = auth.uid() and o.request_key = ask);
  if not again then
    select * into strict now_at from app_private.po_refund_state(ws, sid);
    if now_at.returned <> (p_refund ->> 'back')::bigint or now_at.revision <> (p_refund ->> 'rev')::integer then
      return jsonb_build_object('status', 'changed');
    end if;
    if minor > now_at.available then return jsonb_build_object('status', 'too_much', 'left', now_at.available); end if;
    if whole <> (minor = now_at.available) then return jsonb_build_object('status', 'changed'); end if;
    if about = 'coach' and not exists (select 1 from public.staff_profiles p
      join public.workspace_memberships m on m.user_id = p.user_id and m.workspace_id = ws and m.revoked_at is null
      where p.user_id = coach and p.role = 'trainer') then return jsonb_build_object('status', 'changed'); end if;
  end if;
  answer := public.record_refund(jsonb_build_object('workspace_id', ws, 'client_id', cid, 'purchase_id', sid, 'request_key', ask,
    'amount_minor', minor::text, 'external_confirmation', true, 'expected_revision', (p_refund ->> 'rev')::integer));
  if answer ->> 'status' = 'stale_state' then return jsonb_build_object('status', 'changed'); end if;
  if answer ->> 'status' <> 'ok' then return jsonb_build_object('status', answer ->> 'status'); end if;
  select * into strict op from public.refund_operations o where o.workspace_id = ws and o.operation_id = (answer #>> '{receipt,operation_id}')::uuid;
  if again then
    -- The same request with another reason is another request.
    if not exists (select 1 from app_private.refund_reasons q where q.refund_operation_id = op.id and q.kind = about
      and q.reason is not distinct from why and q.coach_user_id is not distinct from coach and q.points is not distinct from cost) then
      return jsonb_build_object('status', 'key_conflict');
    end if;
    return jsonb_build_object('status', 'ok', 'on', op.effective_on);
  end if;
  if about = 'coach' then
    -- All of a first purchase went back, so the question whose fault it was has just been opened. This is its answer: the points go once.
    select r.* into review from public.p7_refund_fault_reviews r where r.workspace_id = ws and r.purchase_id = sid and r.state = 'open';
    if found then
      settled := public.p7_resolve_refund_fault_review(jsonb_build_object('workspace_id', ws, 'review_id', review.id, 'request_key', op.id,
        'expected_revision', 0, 'staff_fault', true, 'staff_deductions', jsonb_build_array(jsonb_build_object('staff_user_id', coach, 'points', '-' || cost::numeric(10,2)::text))));
      entry := (settled #>> '{deductions,0,entry_id}')::uuid;
      if settled ->> 'status' <> 'ok' or entry is null then raise exception 'refund_points_failed' using errcode = 'P0001'; end if;
    else
      -- The running month. A month that is closed sends it on by itself, as it does for every point.
      month := app_private.p7_month_for_trigger(clock_timestamp());
      perform app_private.p7_lock_period(ws, month);
      insert into public.p7_adjustment_entries(workspace_id, staff_user_id, points, effective_month, original_month, source_key, source_hash, reason_code, operation, actor_user_id)
        values (ws, coach, -cost, month, month, op.id,
          encode(extensions.digest(convert_to(op.id::text || '|' || coach::text || '|-' || cost::numeric(10,2)::text || '|refund-coach-v1', 'UTF8'), 'sha256'), 'hex'), 'refund_staff_fault', 'deduct', auth.uid())
        returning id into entry;
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
        values (auth.uid(), 'workforce.point_adjustment_recorded', 'p7_adjustment_entries', entry, ws, jsonb_build_object('reference', entry::text));
    end if;
  end if;
  insert into app_private.refund_reasons(refund_operation_id, workspace_id, reason, recorded_by, kind, coach_user_id, points, entry_id)
    values (op.id, ws, why, auth.uid(), about, coach, cost, entry);
  return jsonb_build_object('status', 'ok', 'on', op.effective_on);
end $$;
notify pgrst, 'reload schema';
