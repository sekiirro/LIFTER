-- Clients for the Platform Owner: the list, one client's whole file, the readings staff take, and the file that leaves as CSV.
-- 1. f13_project_entitlement keeps every rule and answers the same, but looks up one client's rows instead of the whole workspace.
-- 2. The list is worked out for everybody at once; its page, its count, the walk from client to client and the CSV all stand on it.
-- 3. One read brings a client's subscriptions, payments, freezes, check-ins and measurements. Private notes keep their own read.
-- No price, payment, freeze, renewal or commission rule changes. The Workspace Owner's and the trainer's list are not touched.

-- Every id that stands for this subscription: itself, and the ones joined to it later. The same answer f19_resolve_subscription_id
-- gives, asked from the other side, so nobody has to resolve a whole workspace to find one client's rows.
create or replace function app_private.subscription_family(ws uuid, sid uuid)
returns uuid[] language sql stable security definer set search_path to '' as $$
  with recursive f(id) as (
    select sid
    union
    select a.successor_subscription_id from f join app_private.subscription_reattachments a
      on a.workspace_id = ws and a.continuous_subscription_id = f.id
  )
  select coalesce(array_agg(f.id), '{}') from f where app_private.f19_resolve_subscription_id(ws, f.id) = sid
$$;
revoke all on function app_private.subscription_family(uuid, uuid) from public, anon, authenticated;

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
  if exists(select 1 from public.refund_operations r where r.workspace_id=ws and r.subscription_id=any(family)) then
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


-- Where everybody's subscription stands today, in one pass. A plain history (one subscription, no refund, upgrade or undone freeze) is
-- worked out here by the same steps; anything else is asked of f22_subscription_core, once.
create function app_private.client_entitlements(p_workspaces uuid[], p_today date)
returns table (workspace_id uuid, client_id uuid, subscription_id uuid, status text, end_exclusive date)
language sql stable security definer set search_path = '' as $$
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
      and not exists (select 1 from public.refund_operations r where r.workspace_id = s.workspace_id and r.subscription_id = s.id)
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
$$;

-- The list's question, checked once for everything that asks it.
create function app_private.po_client_question(p_query jsonb) returns boolean
language plpgsql immutable security definer set search_path = '' as $$
begin
  return app_private.po_client_question_problem(p_query) is null;
exception when others then return false;
end $$;

create function app_private.po_client_question_problem(p_query jsonb) returns jsonb
language plpgsql immutable security definer set search_path = '' as $$
declare
  query_filters jsonb; query_sort jsonb; query_page jsonb; search_tokens jsonb; requested_workspaces uuid[]; requested_status text[];
  requested_packages uuid[]; requested_trainers uuid[]; include_unassigned boolean := false; expiring_hours integer := 72;
  requested_expiry text[]; requested_urgency text[]; sort_field text; sort_direction text; page_limit integer;
begin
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


  return null;
end $$;

-- Everybody the question means, with what the list says about each. The caller orders and cuts.
create function app_private.po_client_list(p_query jsonb)
returns table (id uuid, workspace_id uuid, workspace_name text, name text, first_name text, last_name text, approval_state text, created_at timestamptz,
  username_normalized text, telegram_username text, lifecycle_state text, end_exclusive date, expiry_seconds bigint, elapsed_seconds bigint, resumption_date date,
  version_id uuid, package_name text, tier_rank smallint, purchased_duration integer, trainer_user_id uuid, trainer_name text,
  initial_workout_delivered_at timestamptz, initial_nutrition_delivered_at timestamptz, urgency text, pending_activation boolean, urgency_kind text,
  urgency_due_at timestamptz, urgency_remaining_seconds bigint, urgency_source_assignment_id uuid, urgency_revision integer, sort_key text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  query_filters jsonb := p_query->'filters';
  words text[] := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(p_query->'search_tokens'));
  sort_field text := p_query->'sort'->>'field';
  include_unassigned boolean := coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false);
  expiring_hours integer := coalesce((p_query->'filters'->>'expiringHours')::integer, 72);
  requested_workspaces uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'workspaceIds', '[]'))::uuid);
  requested_status text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'status', '[]')));
  requested_packages uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'packageVersionIds', '[]'))::uuid);
  requested_trainers uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'trainerIds', '[]'))::uuid);
  requested_expiry text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'expiryBuckets', '[]')));
  requested_urgency text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'urgency', '[]')));
begin
  return query
  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.deletion_state = 'active' and (cardinality(requested_workspaces) = 0 or c.workspace_id = any(requested_workspaces))
      and not exists (select 1 from unnest(words) word where position(word in lower(normalize(concat_ws(chr(1), c.name, c.username_normalized, c.telegram_username), NFKC))) = 0)
  ), stands as materialized (
    select * from app_private.client_entitlements(requested_workspaces, today)
  ), written as materialized (
    -- The package in force: the last terms that have begun, not the first ones ever bought.
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id, case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid, r.package_version_id, r.recorded_at, r.id, coalesce((
          select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
            and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) as start_on
        from public.subscription_renewals r left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
        where cardinality(requested_workspaces) = 0 or r.workspace_id = any(requested_workspaces)
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id), u.package_version_id, u.recorded_at, u.id, u.service_start_date
        from public.subscription_upgrades u where cardinality(requested_workspaces) = 0 or u.workspace_id = any(requested_workspaces)) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
    join app_private.form_submission_slas sla on sla.workspace_id=a.workspace_id and sla.assignment_id=a.id
    where a.occurrence_key in ('initial:'||a.client_id::text,'initial')
      and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id=a.workspace_id and delivery.client_id=a.client_id
          and delivery.plan_kind='workout' and delivery.delivered_at>=submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id=a.workspace_id and delivery.client_id=a.client_id
          and delivery.plan_kind='nutrition' and delivery.delivered_at>=submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key='initial:'||a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, a.occurrence_key, submission.revision, submission.submitted_at,
      row_number() over (partition by a.workspace_id, a.client_id order by a.occurrence_key desc) as back
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id=policy.workspace_id and a.policy_id=policy.id
    left join app_private.form_submissions submission on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
    where policy.trigger_kind='weekly_checkin' and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.* from (
      -- Still to be sent by the client: the newest one only, and only while the subscription runs. A week that went by is history, not work.
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.back = 1 and w.submitted_at is null and w.client_deadline_at > sampled
        and (w.workspace_id, w.client_id) in (select s.workspace_id, s.client_id from stands s where s.status = 'active')
      union all
      select w.workspace_id, w.client_id, w.submitted_at + interval '24 hours', w.id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions transition
          where transition.workspace_id=w.workspace_id and transition.assignment_id=w.id and transition.status='Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions resolution
            on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
          where dispute.workspace_id=w.workspace_id and dispute.assignment_id=w.id and resolution.id is null)
    ) d order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.ended_at is null and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id, min(d.delivered_at) filter (where d.plan_kind='workout') as workout_at, min(d.delivered_at) filter (where d.plan_kind='nutrition') as nutrition_at
    from public.plan_deliveries d where cardinality(requested_workspaces) = 0 or d.workspace_id = any(requested_workspaces) group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, w.name as workspace_name, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state='pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive, coalesce(s.status,'')='awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name, version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date, v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    join public.workspaces w on w.id = c.workspace_id
    left join stands s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.subscriptions sub on sub.workspace_id=c.workspace_id and sub.id=s.subscription_id
    left join written y on y.workspace_id=c.workspace_id and y.sid=s.subscription_id
    left join public.package_versions version on version.workspace_id=c.workspace_id and version.id=coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id=version.workspace_id and offer.id=version.offer_id
    left join coached t on t.workspace_id=c.workspace_id and t.client_id=c.id
    left join plan_due p on p.workspace_id=c.workspace_id and p.client_id=c.id
    left join checkin k on k.workspace_id=c.workspace_id and k.client_id=c.id
    left join delivered v on v.workspace_id=c.workspace_id and v.client_id=c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status='frozen' and f.workspace_id=c.workspace_id and f.subscription_id=any(app_private.subscription_family(c.workspace_id, s.subscription_id))
        and app_private.f13_freeze_contribution(c.workspace_id,s.subscription_id,f.id)>0 and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id,s.subscription_id,f.id)
      order by f.applied_on desc,f.id desc limit 1
    ) freeze_data on true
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
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state='pending-approval' then '0' else '1' end)||':'||lifecycle_state
        when 'package' then lpad((4-coalesce(tier_rank,0))::text,2,'0')||':'||coalesce(package_name,'')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:'||to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC','YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end)||':'||
          coalesce(lpad((extract(epoch from urgency_due_at)*1000000)::numeric(20,0)::text,20,'0'),repeat('9',20))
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
  )
  select f.id, f.workspace_id, f.workspace_name, f.name, f.first_name, f.last_name, f.approval_state, f.created_at, f.username_normalized, f.telegram_username,
    f.lifecycle_state, f.end_exclusive, f.expiry_seconds, f.elapsed_seconds, f.resumption_date, f.version_id, f.package_name, f.tier_rank, f.purchased_duration,
    f.trainer_user_id, f.trainer_name, f.initial_workout_delivered_at, f.initial_nutrition_delivered_at, f.urgency, f.pending_activation, f.urgency_kind,
    f.urgency_due_at, f.urgency_remaining_seconds, f.urgency_source_assignment_id, f.urgency_revision, f.sort_key
  from filtered f;
end $$;

create or replace function public.po_client_directory_v2(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $function$
declare
  actor uuid := auth.uid(); query_page jsonb := p_query->'page'; sort_direction text := p_query->'sort'->>'direction'; page_limit integer;
  cursor_value jsonb; cursor_key text; cursor_id uuid; next_cursor text; result_clients jsonb;
begin
  if actor is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if not app_private.po_client_question(p_query) then return jsonb_build_object('status','invalid_input'); end if;
  page_limit := (query_page->>'limit')::integer;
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


  with ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction='asc' then sort_key end asc,
        case when sort_direction='desc' then sort_key end desc, id asc
    ) as row_number
    from app_private.po_client_list(p_query) filtered
    where cursor_id is null or
        (sort_direction='asc' and (sort_key>cursor_key or (sort_key=cursor_key and id>cursor_id))) or
        (sort_direction='desc' and (sort_key<cursor_key or (sort_key=cursor_key and id>cursor_id)))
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
      'urgencySourceSubmissionId',app_private.po_submission_revision_identifier(workspace_id,urgency_source_assignment_id,urgency_revision)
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

-- Where somebody stands in a list: how many there are, who comes before and after, and where each page begins.
create function public.po_client_place(p_query jsonb, p_client uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare result jsonb; down boolean := p_query->'sort'->>'direction' = 'desc'; size integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not app_private.po_client_question(p_query) then return jsonb_build_object('status', 'invalid_input'); end if;
  size := (p_query->'page'->>'limit')::integer;
  with l as materialized (
    select x.id, x.workspace_id, x.name, x.lifecycle_state, x.sort_key, row_number() over (order by case when not down then x.sort_key end asc, case when down then x.sort_key end desc, x.id asc) as n
    from app_private.po_client_list(p_query) x
  ), me as (select l.n from l where l.id = p_client)
  select jsonb_build_object('status', 'ok', 'total', (select count(*) from l), 'position', (select n from me),
    -- Who it is, also when they are not in this list.
    'me', (select jsonb_build_object('name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'life', case c.approval_state when 'pending-approval' then 'pending_approval' when 'rejected' then 'rejected'
        else coalesce((select x.lifecycle_state from l join lateral (select l.lifecycle_state) x on true where l.id = c.id), app_private.f22_subscription_core(c.workspace_id, c.id)->>'status', 'other') end)
      from public.clients c where c.id = p_client and c.deletion_state = 'active'),
    'prev', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n - 1),
    'next', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n + 1),
    'cursors', coalesce((select jsonb_agg(rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') order by l.n)
      from l where l.n % size = 0 and l.n < (select count(*) from l) and l.n <= size * 700), '[]'::jsonb)) into result;
  return result;
end $$;

-- One client's subscriptions as stretches of days, oldest first, with what was paid and frozen in each. The dates follow
-- f13_project_entitlement step by step; the last day is always the one that function gives.
-- An upgrade that keeps the first day is the same stretch with another package; one that begins later is a stretch of its own.
create function app_private.client_terms(ws uuid, cid uuid, today date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  core jsonb := app_private.f22_subscription_core(ws, cid); sid uuid; family uuid[]; sub public.subscriptions%rowtype; activated timestamptz; terms jsonb[]; t jsonb; e record;
  anchor timestamptz; n integer; i integer; start_on date; end_on date; base date; was date; more integer; floor_on date; prev date; result jsonb := '[]'::jsonb; ices jsonb; pays jsonb;
begin
  sid := (core->>'subscription_id')::uuid;
  if sid is null then
    select s.id into sid from public.subscriptions s where s.workspace_id = ws and s.client_id = cid and s.kind = 'initial'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id order by s.created_at desc, s.id desc limit 1;
  end if;
  select * into sub from public.subscriptions s where s.workspace_id = ws and s.id = sid;
  if not found then return result; end if;
  family := app_private.subscription_family(ws, sid);
  select a.activated_at into activated from public.subscription_activations a where a.workspace_id = ws and a.subscription_id = any(family) order by a.activated_at limit 1;
  anchor := activated;
  terms := array[jsonb_build_object('id', sid, 'how', 'first', 'version', sub.package_version_id, 'price', sub.price_minor, 'cur', sub.currency, 'since', activated,
    'start', (activated at time zone 'Africa/Cairo')::date, 'end', (activated at time zone 'Africa/Cairo')::date + sub.duration_days, 'parts', to_jsonb(family), 'was', '[]'::jsonb, 'extra', '[]'::jsonb)];
  for e in
    select 'renewal' as how, r.id, r.package_version_id as version, v.price_minor as price, v.currency::text as cur, coalesce(d.service_start_date, r.service_start_date) as start_on,
      coalesce(d.service_end_exclusive, r.service_end_exclusive) as end_on, r.recording_date as floor_on, r.recorded_at, null::bigint as pay
    from public.subscription_renewals r join public.package_versions v on v.workspace_id = r.workspace_id and v.id = r.package_version_id
    left join lateral (select x.service_start_date, x.service_end_exclusive from public.subscription_renewal_date_revisions x
      where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id order by x.revision desc limit 1) d on true
    where r.workspace_id = ws and r.subscription_id = any(family)
    union all
    select 'upgrade', u.id, u.package_version_id, u.package_price_minor, u.currency, u.service_start_date, u.service_end_exclusive, null, u.recorded_at, u.additional_payment_minor
    from public.subscription_upgrades u where u.workspace_id = ws and u.subscription_id = any(family)
    union all
    select 'dates', m.id, null, null, null, m.new_service_start_date, m.new_service_end_exclusive, null, m.recorded_at, null
    from public.subscription_manual_date_adjustments m where m.workspace_id = ws and m.subscription_id = any(family) and activated is not null
    order by recorded_at, how, id
  loop
    n := cardinality(terms); t := terms[n];
    if e.how = 'renewal' then
      terms := terms || jsonb_build_object('id', e.id, 'how', 'renewal', 'version', e.version, 'price', e.price, 'cur', e.cur, 'since', anchor, 'start', e.start_on, 'end', e.end_on,
        'floor', e.floor_on, 'parts', jsonb_build_array(e.id), 'was', '[]'::jsonb, 'extra', '[]'::jsonb);
      continue;
    end if;
    -- From here on the dates start again from this one, as they do in the rules.
    if e.start_on is not null then anchor := e.recorded_at; end if;
    while n > 1 and (terms[n - 1]->>'start')::date >= e.start_on loop
      t := t || jsonb_build_object('parts', (terms[n - 1]->'parts') || (t->'parts'), 'was', (terms[n - 1]->'was') || (t->'was'), 'extra', (terms[n - 1]->'extra') || (t->'extra'), 'how', terms[n - 1]->'how');
      terms := terms[1:n - 2] || t; n := n - 1;
    end loop;
    if e.how = 'dates' then
      terms[n] := t || jsonb_build_object('start', e.start_on, 'end', e.end_on, 'since', anchor, 'fixed', true);
    elsif e.start_on is null or (t->>'start')::date >= e.start_on then
      terms[n] := t || jsonb_build_object('how', 'upgrade', 'version', e.version, 'price', e.price, 'cur', e.cur, 'fixed', true,
        'was', (t->'was') || jsonb_build_object('version', t->'version', 'on', (e.recorded_at at time zone 'Africa/Cairo')::date),
        'extra', (t->'extra') || jsonb_build_object('id', e.id, 'on', (e.recorded_at at time zone 'Africa/Cairo')::date, 'minor', e.pay))
        || case when e.start_on is null then '{}'::jsonb else jsonb_build_object('start', e.start_on, 'end', e.end_on, 'since', anchor) end;
    else
      terms[n] := t || jsonb_build_object('cut', e.start_on);
      terms := terms || jsonb_build_object('id', e.id, 'how', 'upgrade', 'version', e.version, 'price', e.price, 'cur', e.cur, 'since', anchor, 'start', e.start_on, 'end', e.end_on, 'fixed', true,
        'parts', '[]'::jsonb, 'was', jsonb_build_array(jsonb_build_object('version', t->'version', 'on', (e.recorded_at at time zone 'Africa/Cairo')::date)),
        'extra', jsonb_build_array(jsonb_build_object('id', e.id, 'on', (e.recorded_at at time zone 'Africa/Cairo')::date, 'minor', e.pay)));
    end if;
  end loop;

  n := cardinality(terms);
  for i in 1..n loop
    t := terms[i]; start_on := (t->>'start')::date; base := null; end_on := null;
    if start_on is not null then
      base := (t->>'end')::date;
      if not coalesce((t->>'fixed')::boolean, false) and i > 1 and greatest(start_on, prev, (t->>'floor')::date) > start_on then
        base := base + (greatest(start_on, prev, (t->>'floor')::date) - start_on); start_on := greatest(start_on, prev, (t->>'floor')::date);
      end if;
      end_on := base;
      loop
        was := end_on;
        select coalesce(sum(app_private.f13_freeze_contribution(ws, sid, f.id)), 0)::integer into more from public.subscription_freezes f
          where f.workspace_id = ws and f.subscription_id = any(family) and f.recorded_at > (t->>'since')::timestamptz and f.applied_on >= start_on and f.applied_on < end_on;
        -- Days that had already gone by when a freeze was undone stay given.
        select max((x.recorded_at at time zone 'Africa/Cairo')::date + 1) into floor_on from public.subscription_freeze_events x
          join public.subscription_freezes f on f.workspace_id = x.workspace_id and f.id = x.freeze_id
          where x.workspace_id = ws and x.subscription_id = any(family) and x.kind = 'remove' and x.recorded_at > (t->>'since')::timestamptz
            and f.applied_on >= start_on and f.applied_on < end_on and (x.recorded_at at time zone 'Africa/Cairo')::date >= start_on
            and (i = n or (x.recorded_at at time zone 'Africa/Cairo')::date < (terms[i + 1]->>'start')::date);
        end_on := greatest(base + more, coalesce(floor_on, base));
        exit when end_on = was;
      end loop;
      if t ? 'cut' then end_on := least(end_on, (t->>'cut')::date); base := least(base, end_on); end if;
      if i < n and coalesce((terms[i + 1]->>'fixed')::boolean, false) then end_on := least(end_on, greatest((terms[i + 1]->>'start')::date, start_on)); base := least(base, end_on); end if;
      if i = n and core->>'effective_end_exclusive' is not null then end_on := (core->>'effective_end_exclusive')::date; end if;
      prev := end_on;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'on', f.applied_on, 'days', f.duration_days, 'held', app_private.f13_freeze_contribution(ws, sid, f.id),
        'stopped', (select min(x.effective_on) from public.subscription_freeze_events x where x.workspace_id = ws and x.freeze_id = f.id and x.kind = 'stop'),
        'removed', exists (select 1 from public.subscription_freeze_events x where x.workspace_id = ws and x.freeze_id = f.id and x.kind = 'remove')) order by f.applied_on, f.recorded_at, f.id), '[]'::jsonb)
      into ices from public.subscription_freezes f where f.workspace_id = ws and f.subscription_id = any(family) and f.applied_on >= start_on and f.applied_on < end_on;
    select coalesce(jsonb_agg(p.j order by p.place, p.j->>'id'), '[]'::jsonb) into pays from (
      select s.seq as place, jsonb_build_object('id', s.id, 'n', s.place, 'of', s.many, 'minor', s.amount_minor, 'due', s.due_on, 'paid', s.paid_on, 'seq', s.seq,
        'booked', case when s.paid then (select (z.recorded_at at time zone 'Africa/Cairo')::date from public.payment_events z where z.id = s.tail_id) end,
        'back', coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.obligation_id = s.id), 0)) as j
      from app_private.po_plan_steps(family) s where t->'parts' ? s.plan::text
      union all
      select 1000000, jsonb_build_object('id', x->>'id', 'n', 1, 'of', 1, 'minor', (x->>'minor')::bigint, 'due', x->>'on', 'paid', x->>'on', 'seq', 0, 'booked', x->>'on', 'upgrade', true,
        'back', coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.source_upgrade_id = (x->>'id')::uuid), 0))
      from jsonb_array_elements(t->'extra') x where (x->>'minor')::bigint > 0) p;
    result := result || jsonb_build_object('id', t->'id', 'how', t->'how', 'start', start_on, 'end', end_on, 'contract', base, 'price', t->'price', 'cur', t->'cur', 'freezes', ices, 'payments', pays,
      'pack', (select jsonb_build_object('id', o.id, 'version', v.id, 'name', v.name_en, 'days', v.duration_days, 'tier', o.tier_rank) from public.package_versions v
        join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id where v.workspace_id = ws and v.id = (t->>'version')::uuid),
      'was', coalesce((select jsonb_agg(jsonb_build_object('name', v.name_en, 'on', x->'on')) from jsonb_array_elements(t->'was') x
        join public.package_versions v on v.workspace_id = ws and v.id = (x->>'version')::uuid), '[]'::jsonb));
  end loop;
  return result;
end $$;

-- The weekly check-ins of one client as facts, oldest first. No answer is read here.
create function app_private.client_weeks(ws uuid, cid uuid, p_from date, p_until date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'on', d.day, 'until', a.client_deadline_at, 'sent', s.submitted_at, 'seen', t.occurred_at, 'by', t.actor_user_id, 'mark', f.state, 'why', f.reason,
    'open', exists (select 1 from app_private.workforce_checkin_disputes q left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = q.workspace_id and r.dispute_id = q.id
      where q.workspace_id = a.workspace_id and q.assignment_id = a.id and r.id is null)) order by d.day, a.id), '[]'::jsonb)
  from public.form_assignments a
  join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  cross join lateral (select substring(a.occurrence_key from 16)::date as day) d
  left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  left join app_private.workforce_checkin_transitions t on t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
  left join app_private.checkin_followups f on f.workspace_id = a.workspace_id and f.assignment_id = a.id
  where a.workspace_id = ws and a.client_id = cid and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and (p_from is null or d.day >= p_from) and (p_until is null or d.day <= p_until)
$$;

-- What a row of the list draws: the subscription that runs, its weeks and the weight in it. A page of people at a time.
create function public.po_client_rows(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) > 100 then return jsonb_build_object('status', 'invalid_input'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'coach', k.coach, 'term', t.v - 'payments' - 'was', 'from', x.anchor,
      'ice', coalesce((select jsonb_agg(jsonb_build_array(f.applied_on, app_private.f13_freeze_contribution(f.workspace_id, f.subscription_id, f.id)) order by f.applied_on) from public.subscription_freezes f
        join public.subscriptions s on s.workspace_id = f.workspace_id and s.id = f.subscription_id where s.workspace_id = c.workspace_id and s.client_id = c.id), '[]'::jsonb),
      'weeks', case when t.v->>'start' is null then '[]'::jsonb else app_private.client_weeks(c.workspace_id, c.id, (t.v->>'start')::date, (t.v->>'end')::date) end,
      'line', (select jsonb_build_object('type', m.measurement_type, 'unit_en', max(m.unit_en), 'unit_ar', max(m.unit_ar), 'points', jsonb_agg(jsonb_build_array(m.recorded_on, m.value) order by m.recorded_on))
        from public.progress_measurements m where m.workspace_id = c.workspace_id and m.client_id = c.id and m.recorded_on >= (t.v->>'start')::date and m.recorded_on < (t.v->>'end')::date and m.recorded_on <= today
        group by m.measurement_type order by m.measurement_type = 'bodyWeight' desc, count(*) desc, m.measurement_type limit 1))), '[]'::jsonb)
    into result
  from public.clients c
  cross join lateral (select app_private.client_terms(c.workspace_id, c.id, today) as v offset 0) h
  left join lateral (select e.v from jsonb_array_elements(h.v) with ordinality e(v, n) order by coalesce(e.v->>'start' is null or (e.v->>'start')::date <= today, false) desc,
    case when e.v->>'start' is null or (e.v->>'start')::date <= today then e.n else -e.n end desc limit 1) t on true
  left join lateral (select app_private.f23_client_checkin_anchor(c.workspace_id, c.id) as anchor) x on true
  left join lateral (select jsonb_build_object('id', p.user_id, 'name', p.display_name, 'look', p.look) as coach from public.staff_profiles p where p.user_id = app_private.current_assigned_trainer(c.workspace_id, c.id)) k on true
  where c.id = any(p_ids) and c.deletion_state = 'active';
  return jsonb_build_object('status', 'ok', 'today', today, 'now', statement_timestamp(), 'rows', result);
end $$;

-- One client's file. Measurements are personal, so opening it is recorded as it already was. Notes and answers are not in it.
create function public.po_client_file(p_workspace_id uuid, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' set jit = off as $$
declare c public.clients%rowtype; now_at timestamptz := statement_timestamp(); today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; core jsonb; life text; form jsonb; terms jsonb; weeks jsonb; coach uuid;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) or p_workspace_id is null or p_client_id is null then raise exception 'not_permitted' using errcode = '42501'; end if;
  select * into c from public.clients x where x.workspace_id = p_workspace_id and x.id = p_client_id and x.deletion_state = 'active';
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  core := app_private.f22_subscription_core(p_workspace_id, p_client_id);
  life := case when c.approval_state = 'pending-approval' then 'pending_approval' when c.approval_state = 'rejected' then 'rejected'
    when core->>'status' = 'active' and app_private.f23_cairo_date_start((core->>'effective_end_exclusive')::date) <= now_at + interval '72 hours' then 'expiring' else coalesce(core->>'status', 'other') end;
  terms := app_private.client_terms(p_workspace_id, p_client_id, today);
  weeks := app_private.client_weeks(p_workspace_id, p_client_id, null, null);
  coach := app_private.current_assigned_trainer(p_workspace_id, p_client_id);
  select v.definition into form from app_private.form_assignment_policies p join public.form_versions v on v.workspace_id = p.workspace_id and v.form_id = p.form_id and v.version_number = p.version_number and v.status = 'published'
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' order by p.active desc limit 1;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details) values (auth.uid(), 'progress.measurements_read', 'clients', p_client_id, p_workspace_id, '{}'::jsonb);
  return jsonb_build_object('status', 'ok', 'now', now_at, 'today', today, 'life', life, 'from', app_private.f23_client_checkin_anchor(p_workspace_id, p_client_id),
    'client', jsonb_build_object('id', c.id, 'ws', c.workspace_id, 'ws_name', (select w.name from public.workspaces w where w.id = c.workspace_id), 'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
      'username', c.username_normalized, 'telegram', c.telegram_username, 'code', c.client_code, 'joined', (c.created_at at time zone 'Africa/Cairo')::date, 'approval', c.approval_state, 'closed', c.deactivated_at is not null),
    'coach', coach, 'terms', terms, 'weeks', weeks,
    'refund', (select jsonb_build_object('on', max(r.effective_on), 'minor', sum(r.amount_minor), 'cur', max(r.currency)) from public.refund_operations r
      join public.subscriptions s on s.workspace_id = r.workspace_id and s.id = r.subscription_id where r.workspace_id = p_workspace_id and s.client_id = p_client_id having count(*) > 0),
    'readings', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.measurement_type, 'value', m.value, 'unit_en', m.unit_en, 'unit_ar', m.unit_ar, 'on', m.recorded_on, 'from', m.source_kind,
        'by', case when m.source_kind = 'manual' then m.entered_by end, 'week', m.source_assignment_id, 'stamp', m.updated_at,
        'label', case when m.source_assignment_id is null then null else (select q->'label' from public.form_assignments a, jsonb_array_elements(a.version_snapshot->'questions') q
          where a.workspace_id = m.workspace_id and a.id = m.source_assignment_id and q->>'id' = m.measurement_type limit 1) end,
        'was', (select jsonb_agg(jsonb_build_object('value', k.previous_value, 'at', k.recorded_at, 'by', k.actor_user_id) order by k.recorded_at, k.id) from app_private.progress_measurement_corrections k
          where k.workspace_id = m.workspace_id and k.measurement_id = m.id and k.previous_value is distinct from k.new_value)) order by m.recorded_on, m.id)
      from public.progress_measurements m where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.recorded_on <= today), '[]'::jsonb),
    -- What staff may add: the measurements this workspace asks for now, with the limits the client has.
    'asked', case when c.approval_state <> 'approved' or c.deactivated_at is not null or not app_private.workspace_feature_enabled(p_workspace_id, 'progress_tracking') then '[]'::jsonb
      else coalesce((select jsonb_agg(jsonb_build_object('type', q->>'id', 'label', q->'label', 'unit_en', app_private.f23_unit_text(q, 'en'), 'unit_ar', app_private.f23_unit_text(q, 'ar'),
        'min', q->'validation'->'min', 'max', q->'validation'->'max') order by n) from jsonb_array_elements(case when jsonb_typeof(form->'questions') = 'array' then form->'questions' else '[]'::jsonb end) with ordinality x(q, n)
        where app_private.f23_measurement_question(form, q->>'id') is not null), '[]'::jsonb) end,
    'intake', (select jsonb_build_object('title', coalesce(a.version_snapshot->'title', v.definition->'title'), 'sent', s.submitted_at, 'given', a.id is not null) from (select 1) one
      left join app_private.form_assignment_selections k on k.workspace_id = p_workspace_id and k.client_id = p_client_id
      left join lateral (select x.id, x.version_snapshot from public.form_assignments x where x.workspace_id = p_workspace_id and x.client_id = p_client_id
        and x.occurrence_key in ('initial', 'initial:' || p_client_id::text) order by x.created_at desc, x.id desc limit 1) a on true
      left join app_private.form_submissions s on s.workspace_id = p_workspace_id and s.assignment_id = a.id
      left join public.form_versions v on v.workspace_id = p_workspace_id and v.form_id = k.form_id and v.version_number = k.version_number
      where a.id is not null or k.form_id is not null),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', x.form_id, 'version', x.version_number, 'title', x.definition->'title') order by x.form_id) from (
      select distinct on (v.form_id) v.* from public.form_versions v where v.workspace_id = p_workspace_id and v.status = 'published' and app_private.f15_current_terms_policy(v.terms_policy_version)
        and not exists (select 1 from app_private.form_assignment_policies w where w.workspace_id = v.workspace_id and w.form_id = v.form_id and w.trigger_kind = 'weekly_checkin')
      order by v.form_id, v.version_number desc) x
      where not exists (select 1 from public.form_versions z where z.workspace_id = x.workspace_id and z.form_id = x.form_id and z.version_number > x.version_number and z.status = 'retired')), '[]'::jsonb),
    'people', coalesce((select jsonb_object_agg(p.user_id, jsonb_build_object('name', p.display_name, 'role', p.role, 'look', p.look, 'here', p.role = 'trainer' and exists (select 1 from public.workspace_memberships m
          where m.workspace_id = p_workspace_id and m.user_id = p.user_id and m.revoked_at is null))) from public.staff_profiles p
      where p.user_id = auth.uid() or p.user_id = coach or exists (select 1 from public.workspace_memberships m where m.workspace_id = p_workspace_id and m.user_id = p.user_id)
        or exists (select 1 from public.client_notes n where n.workspace_id = p_workspace_id and n.client_id = p_client_id and n.author_user_id = p.user_id)
        or exists (select 1 from jsonb_array_elements(weeks) w where w->>'by' = p.user_id::text)), '{}'::jsonb),
    'twins', case when c.name is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'ws', x.workspace_id, 'ws_name', x.ws_name, 'username', x.username_normalized)) from (
      select o.id, o.workspace_id, w.name as ws_name, o.username_normalized from public.clients o join public.workspaces w on w.id = o.workspace_id
      where o.id <> c.id and o.deletion_state = 'active' and app_private.registration_name_key(o.name) = app_private.registration_name_key(c.name) order by o.workspace_id = c.workspace_id desc, o.created_at desc, o.id limit 5) x), '[]'::jsonb) end);
end $$;

-- The answers of one client's check-ins, read through read_form_answer so each one is recorded.
create function public.po_client_answers(p_workspace_id uuid, p_client_id uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) or p_workspace_id is null or p_client_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 60 then return jsonb_build_object('status', 'invalid_input'); end if;
  with mine as materialized (
    select a.id, a.form_id, a.version_number, a.version_snapshot from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = any(p_ids))
  select jsonb_build_object('status', 'ok',
    'answers', coalesce((select jsonb_object_agg(m.id, jsonb_build_object('form', m.form_id || ':' || m.version_number, 'said', public.read_form_answer(p_workspace_id, m.id))) from mine m), '{}'::jsonb),
    'forms', coalesce((select jsonb_object_agg(f.k, f.q) from (select distinct on (m.form_id, m.version_number) m.form_id || ':' || m.version_number as k, jsonb_build_object('questions', m.version_snapshot->'questions') as q
      from mine m order by m.form_id, m.version_number, m.id) f), '{}'::jsonb)) into result;
  return result;
end $$;

-- A reading taken by staff: the same limits as the client's own entry, for anyone who may coach in this workspace. Never over another one:
-- that day's reading is corrected instead, and a correction keeps what it replaced.
create function public.record_client_measurement(p_workspace_id uuid, p_client_id uuid, p_measurement_type text, p_value numeric, p_recorded_on date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); form jsonb; q jsonb; c public.clients%rowtype; old public.progress_measurements%rowtype; made uuid; today date := (clock_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if actor is null or p_workspace_id is null or p_client_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_measurement_type is null or p_value is null or p_recorded_on is null or not isfinite(p_recorded_on) then return '{"status":"invalid"}'::jsonb; end if;
  -- The same lock the check-in takes, so two readings of one day cannot pass each other.
  select * into c from public.clients x where x.workspace_id = p_workspace_id and x.id = p_client_id and x.deletion_state = 'active' for update;
  if not found or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then raise exception 'not_permitted' using errcode = '42501'; end if;
  if c.approval_state <> 'approved' or c.deactivated_at is not null then return '{"status":"closed"}'::jsonb; end if;
  if not app_private.workspace_feature_enabled(p_workspace_id, 'progress_tracking') then return '{"status":"off"}'::jsonb; end if;
  if p_recorded_on > today or p_recorded_on < today - 366 then return '{"status":"invalid"}'::jsonb; end if;
  select v.definition into form from app_private.form_assignment_policies p join public.form_versions v on v.workspace_id = p.workspace_id and v.form_id = p.form_id and v.version_number = p.version_number and v.status = 'published'
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' order by p.active desc limit 1;
  q := app_private.f23_measurement_question(form, p_measurement_type);
  if q is null or not app_private.f23_measurement_value_fits(q, p_value) then return '{"status":"invalid"}'::jsonb; end if;
  select * into old from public.progress_measurements m where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.measurement_type = p_measurement_type and m.recorded_on = p_recorded_on;
  if found then
    -- The same number, sent again by the same person because the answer was lost, is the same reading.
    if old.source_kind = 'manual' and old.entered_by = actor and old.value = p_value and old.created_at > clock_timestamp() - interval '10 minutes' then
      return jsonb_build_object('status', 'recorded', 'measurement_id', old.id); end if;
    return jsonb_build_object('status', 'taken', 'measurement_id', old.id);
  end if;
  insert into public.progress_measurements(workspace_id, client_id, measurement_type, value, unit_en, unit_ar, recorded_on, source_kind, entered_by, updated_by)
    values (p_workspace_id, p_client_id, p_measurement_type, p_value, app_private.f23_unit_text(q, 'en'), app_private.f23_unit_text(q, 'ar'), p_recorded_on, 'manual', actor, actor) returning id into made;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'progress.measurement_recorded', 'progress_measurements', made, p_workspace_id, jsonb_build_object('client_id', p_client_id, 'source_kind', 'manual', 'by_staff', true));
  return jsonb_build_object('status', 'recorded', 'measurement_id', made);
end $$;

-- The people of one list, for a CSV. Up to 10,000, whole or not at all, and it is recorded who took it and how many went.
-- Notes, answers and health facts are never in it. The older export job (request_po_client_export) stays as it is.
create function public.po_client_csv(p_query jsonb, p_ids uuid[] default null) returns jsonb
language plpgsql security definer set search_path = '' set jit = off as $$
declare many integer; result jsonb; down boolean := p_query->'sort'->>'direction' = 'desc'; one uuid; today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not app_private.po_client_question(p_query) or cardinality(p_ids) not between 1 and 10000 then return jsonb_build_object('status', 'invalid_input'); end if;
  with l as materialized (
    select x.*, row_number() over (order by case when not down then x.sort_key end asc, case when down then x.sort_key end desc, x.id asc) as n
    from app_private.po_client_list(case when p_ids is null then p_query else p_query || '{"search_tokens":[],"filters":{}}'::jsonb end) x where p_ids is null or x.id = any(p_ids)
  ), cut as (select * from l where (select count(*) from l) <= 10000)
  select (select count(*) from l), coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'ws_name', l.workspace_name, 'name', c.name, 'code', c.client_code, 'username', c.username_normalized, 'telegram', c.telegram_username,
      'phone', c.phone_e164, 'email', c.email_normalized, 'life', l.lifecycle_state, 'pack', l.package_name, 'days', l.purchased_duration, 'last_day', l.end_exclusive - 1, 'back_on', l.resumption_date,
      'first_day', coalesce((select coalesce(d.service_start_date, r.service_start_date) from public.subscription_renewals r left join lateral (select x.service_start_date from public.subscription_renewal_date_revisions x
          where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id order by x.revision desc limit 1) d on true
          where r.workspace_id = l.workspace_id and r.client_id = l.id and coalesce(d.service_start_date, r.service_start_date) <= today order by r.expected_revision desc limit 1), f.began),
      'coach', l.trainer_name, 'coach_since', (select (a.assigned_at at time zone 'Africa/Cairo')::date from public.client_trainer_assignments a
        where a.workspace_id = l.workspace_id and a.client_id = l.id and a.ended_at is null and a.trainer_user_id = l.trainer_user_id order by a.assigned_at desc limit 1),
      'goal', g.goal_type, 'joined', (c.created_at at time zone 'Africa/Cairo')::date, 'intake', i.sent) order by l.n), '[]'::jsonb),
    case when count(distinct l.workspace_id) = 1 then min(l.workspace_id::text)::uuid end
    into many, result, one
  from cut l join public.clients c on c.workspace_id = l.workspace_id and c.id = l.id
  left join public.client_goal_types g on g.workspace_id = c.workspace_id and g.client_id = c.id
  left join lateral (select coalesce(m.new_service_start_date, (a.activated_at at time zone 'Africa/Cairo')::date) as began from public.subscriptions s
    join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join lateral (select z.new_service_start_date from public.subscription_manual_date_adjustments z where z.workspace_id = s.workspace_id and z.subscription_id = s.id order by z.recorded_at desc, z.id desc limit 1) m on true
    where s.workspace_id = c.workspace_id and s.client_id = c.id and s.kind = 'initial' limit 1) f on true
  left join lateral (select max((s.submitted_at at time zone 'Africa/Cairo')::date) as sent from public.form_assignments a join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = c.workspace_id and a.client_id = c.id and a.occurrence_key in ('initial', 'initial:' || c.id::text)) i on true;
  if many > 10000 then return jsonb_build_object('status', 'too_many', 'total', many); end if;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details) values (auth.uid(), 'clients.exported', 'clients', coalesce(one, auth.uid()), one,
    jsonb_build_object('rows', many, 'picked', p_ids is not null, 'filters', (select count(*) from jsonb_each(p_query->'filters') x where jsonb_typeof(x.value) <> 'array' or jsonb_array_length(x.value) > 0), 'searched', jsonb_array_length(p_query->'search_tokens') > 0));
  return jsonb_build_object('status', 'ok', 'rows', result);
end $$;

do $$
declare f text;
begin
  foreach f in array array['app_private.subscription_family(uuid,uuid)', 'app_private.client_entitlements(uuid[],date)', 'app_private.po_client_question(jsonb)', 'app_private.po_client_question_problem(jsonb)',
    'app_private.po_client_list(jsonb)', 'app_private.client_terms(uuid,uuid,date)', 'app_private.client_weeks(uuid,uuid,date,date)', 'public.po_client_directory_v2(jsonb)', 'public.po_client_place(jsonb,uuid)',
    'public.po_client_rows(uuid[])', 'public.po_client_file(uuid,uuid)', 'public.po_client_answers(uuid,uuid,uuid[])', 'public.po_client_csv(jsonb,uuid[])', 'public.record_client_measurement(uuid,uuid,text,numeric,date)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if f like 'public.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
