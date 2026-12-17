-- PB2 (PO-BG-17, PO-BG-10, PO-BG-12, PO-BG-09): platform-owner-only cross-workspace reads.
-- Pure reads. Rules are reused, not redefined:
--  * client lifecycle = app_private.f22_subscription_core + the staff directory buckets
--    (expiring is the directory's rule: still active and ends within p_expiring_hours, default 72h);
--  * overdue = app_private.f13_project_overdue rule (unpaid tail, not cancelled, due_on strictly
--    before the Cairo day);
--  * current trainer = app_private.current_assigned_trainer rule.
-- Amounts stay per currency and are never summed across currencies.

create or replace function public.po_platform_client_counts(
  p_month_start date default null,
  p_workspace_limit integer default 10,
  p_workspace_id uuid default null,
  p_expiring_hours integer default 72
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sampled timestamptz := statement_timestamp();
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if (p_month_start is not null and (not isfinite(p_month_start) or extract(day from p_month_start) <> 1))
    or p_workspace_limit is null or p_workspace_limit not between 1 and 100
    or p_expiring_hours is null or p_expiring_hours not between 1 and 8760 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_workspace_id is not null
    and not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with src as (
    select c.workspace_id, c.approval_state, c.created_at,
      app_private.f22_subscription_core(c.workspace_id, c.id) as summary
    from public.clients c
    where c.deletion_state = 'active'
      and (p_workspace_id is null or c.workspace_id = p_workspace_id)
  ), cls as (
    select s.workspace_id,
      case
        when s.approval_state = 'pending-approval' then 'pending_approval'
        when s.summary->>'status' = 'awaiting_activation' then 'awaiting_activation'
        when s.summary->>'status' = 'expired' then 'expired'
        when s.summary->>'status' = 'frozen' then 'frozen'
        when s.summary->>'status' = 'active'
          and nullif(s.summary->>'effective_end_exclusive', '') is not null
          and app_private.f23_cairo_date_start((s.summary->>'effective_end_exclusive')::date)
            <= sampled + make_interval(hours => p_expiring_hours) then 'expiring'
        when s.summary->>'status' in ('active', 'future') then 'active'
        else 'other'
      end as lifecycle,
      (p_month_start is null or (
        s.created_at >= p_month_start::timestamp at time zone 'Africa/Cairo'
        and s.created_at < (p_month_start + interval '1 month')::timestamp at time zone 'Africa/Cairo'
      )) as is_new
    from src s
  ), per_ws as (
    select c.workspace_id,
      count(*)::integer as clients,
      count(*) filter (where lifecycle = 'active')::integer as active,
      count(*) filter (where lifecycle = 'frozen')::integer as frozen,
      count(*) filter (where lifecycle = 'expiring')::integer as expiring,
      count(*) filter (where lifecycle = 'expired')::integer as expired,
      count(*) filter (where lifecycle = 'awaiting_activation')::integer as awaiting_activation,
      count(*) filter (where lifecycle = 'pending_approval')::integer as pending_approvals,
      count(*) filter (where is_new)::integer as new_clients
    from cls c group by c.workspace_id
  ), top as (
    select p.*, w.name as workspace_name
    from per_ws p join public.workspaces w on w.id = p.workspace_id
    order by p.active desc, p.clients desc, p.workspace_id
    limit p_workspace_limit
  )
  select jsonb_build_object(
    'status', 'ok',
    'month_start', p_month_start,
    'expiring_hours', p_expiring_hours,
    'totals', jsonb_build_object(
      'clients', coalesce(sum(p.clients), 0)::integer,
      'active', coalesce(sum(p.active), 0)::integer,
      'frozen', coalesce(sum(p.frozen), 0)::integer,
      'expiring', coalesce(sum(p.expiring), 0)::integer,
      'expired', coalesce(sum(p.expired), 0)::integer,
      'awaiting_activation', coalesce(sum(p.awaiting_activation), 0)::integer,
      'pending_approvals', coalesce(sum(p.pending_approvals), 0)::integer,
      'new_clients', coalesce(sum(p.new_clients), 0)::integer),
    'workspace_total', count(*)::integer,
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object(
        'workspace_id', t.workspace_id, 'workspace_name', t.workspace_name,
        'clients', t.clients, 'active', t.active, 'frozen', t.frozen, 'expiring', t.expiring,
        'expired', t.expired, 'awaiting_activation', t.awaiting_activation,
        'pending_approvals', t.pending_approvals, 'new_clients', t.new_clients)
        order by t.active desc, t.clients desc, t.workspace_id) from top t), '[]'::jsonb)
  ) into result from per_ws p;
  return result;
end $$;
alter function public.po_platform_client_counts(date, integer, uuid, integer) owner to postgres;
revoke all on function public.po_platform_client_counts(date, integer, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_client_counts(date, integer, uuid, integer) to authenticated;

create or replace function public.po_platform_workforce_rollup(p_workspace_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is not null
    and not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with staff as (
    select distinct m.user_id, p.role
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id
    where m.revoked_at is null
      and p.role in ('trainer', 'sales', 'workspace_owner')
      and (p_workspace_id is null or m.workspace_id = p_workspace_id)
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), clients_in_scope as (
    select c.workspace_id, c.id,
      app_private.current_assigned_trainer(c.workspace_id, c.id) as trainer_user_id
    from public.clients c
    where c.deletion_state = 'active' and c.approval_state = 'approved'
      and (p_workspace_id is null or c.workspace_id = p_workspace_id)
  ), load as (
    select s.user_id, count(c.id)::integer as clients
    from staff s
    left join clients_in_scope c on c.trainer_user_id = s.user_id
    where s.role = 'trainer'
    group by s.user_id
  ), bucket(label, lo, hi, ord) as (
    values ('0', 0, 0, 1), ('1-10', 1, 10, 2), ('11-25', 11, 25, 3), ('26-50', 26, 50, 4), ('51+', 51, 2147483647, 5)
  )
  select jsonb_build_object(
    'status', 'ok',
    'trainers', (select count(*) from staff where role = 'trainer')::integer,
    'sales', (select count(*) from staff where role = 'sales')::integer,
    'workspace_owners', (select count(*) from staff where role = 'workspace_owner')::integer,
    'clients', (select count(*) from clients_in_scope)::integer,
    'assigned_clients', (select count(*) from clients_in_scope where trainer_user_id is not null)::integer,
    'unassigned_clients', (select count(*) from clients_in_scope where trainer_user_id is null)::integer,
    'avg_clients_per_trainer', (select round(avg(clients)::numeric, 2) from load),
    'median_clients_per_trainer', (select percentile_disc(0.5) within group (order by clients) from load),
    'max_clients_per_trainer', (select max(clients) from load),
    'distribution', (select jsonb_agg(jsonb_build_object(
        'label', b.label, 'min', b.lo, 'max', case when b.hi = 2147483647 then null else b.hi end,
        'trainers', (select count(*) from load l where l.clients between b.lo and b.hi)::integer)
        order by b.ord) from bucket b),
    -- No capacity rule exists in the specs or schema (per-workspace limits are PO-BG-01).
    'capacity', jsonb_build_object('rule', null, 'over_capacity_trainers', null)
  ) into result;
  return result;
end $$;
alter function public.po_platform_workforce_rollup(uuid) owner to postgres;
revoke all on function public.po_platform_workforce_rollup(uuid) from public, anon, authenticated, service_role;
grant execute on function public.po_platform_workforce_rollup(uuid) to authenticated;

create or replace function public.po_platform_payment_queue(
  p_status text default 'overdue',
  p_workspace_id uuid default null,
  p_limit integer default 25,
  p_cursor_due date default null,
  p_cursor_id uuid default null,
  p_horizon_days integer default 14
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  items jsonb; more boolean; last_due date; last_id uuid; totals jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('overdue', 'upcoming')
    or p_limit is null or p_limit not between 1 and 100
    or p_horizon_days is null or p_horizon_days not between 1 and 365
    or (p_cursor_due is null) <> (p_cursor_id is null)
    or (p_cursor_due is not null and not isfinite(p_cursor_due)) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_workspace_id is not null
    and not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with due as (
    select i.id as obligation_id, i.workspace_id, i.subscription_id, i.seq, i.amount_minor, i.currency,
      s.client_id,
      case
        when i.renewal_id is not null or s.kind = 'renewal' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset
      end as due_on
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    left join public.subscription_activations a
      on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join lateral (
      select e.kind from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) t on true
    where (p_workspace_id is null or i.workspace_id = p_workspace_id)
      and coalesce(t.kind = 'collection', false) = false
      and not exists (
        select 1 from public.subscription_obligation_cancellations x
        where x.workspace_id = i.workspace_id and x.obligation_id = i.id)
  ), scoped as (
    select d.*, c.name as client_name, w.name as workspace_name
    from due d
    join public.clients c on c.workspace_id = d.workspace_id and c.id = d.client_id
      and c.deletion_state = 'active'
    join public.workspaces w on w.id = d.workspace_id
    where d.due_on is not null
      and ((p_status = 'overdue' and d.due_on < today)
        or (p_status = 'upcoming' and d.due_on >= today and d.due_on <= today + p_horizon_days))
  ), page as (
    select s.* from scoped s
    where p_cursor_due is null or (s.due_on, s.obligation_id) > (p_cursor_due, p_cursor_id)
    order by s.due_on, s.obligation_id
    limit p_limit + 1
  ), numbered as (
    select row_number() over (order by p.due_on, p.obligation_id) as rn, p.* from page p
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'obligation_id', n.obligation_id, 'workspace_id', n.workspace_id, 'workspace_name', n.workspace_name,
      'client_id', n.client_id, 'client_name', n.client_name, 'subscription_id', n.subscription_id,
      'seq', n.seq, 'amount_minor', n.amount_minor::text, 'currency', n.currency,
      'due_on', n.due_on, 'days_overdue', greatest(today - n.due_on, 0)
    ) order by n.rn) filter (where n.rn <= p_limit), '[]'::jsonb),
    count(*) > p_limit,
    (array_agg(n.due_on order by n.rn) filter (where n.rn <= p_limit))[p_limit],
    (array_agg(n.obligation_id order by n.rn) filter (where n.rn <= p_limit))[p_limit]
  into items, more, last_due, last_id from numbered n;

  with due as (
    select i.id as obligation_id, i.workspace_id, i.amount_minor, i.currency,
      case
        when i.renewal_id is not null or s.kind = 'renewal' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset
      end as due_on,
      s.client_id
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    left join public.subscription_activations a
      on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join lateral (
      select e.kind from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) t on true
    where (p_workspace_id is null or i.workspace_id = p_workspace_id)
      and coalesce(t.kind = 'collection', false) = false
      and not exists (
        select 1 from public.subscription_obligation_cancellations x
        where x.workspace_id = i.workspace_id and x.obligation_id = i.id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'currency', q.currency, 'count', q.cnt, 'amount_minor', q.amount::text) order by q.currency), '[]'::jsonb)
  into totals
  from (
    select d.currency, count(*)::integer as cnt, sum(d.amount_minor)::bigint as amount
    from due d
    join public.clients c on c.workspace_id = d.workspace_id and c.id = d.client_id and c.deletion_state = 'active'
    where d.due_on is not null
      and ((p_status = 'overdue' and d.due_on < today)
        or (p_status = 'upcoming' and d.due_on >= today and d.due_on <= today + p_horizon_days))
    group by d.currency
  ) q;

  return jsonb_build_object(
    'status', 'ok', 'as_of', today, 'filter', p_status, 'items', items,
    'next_cursor', case when more then jsonb_build_object('due_on', last_due, 'id', last_id) else null end,
    'totals', totals);
end $$;
alter function public.po_platform_payment_queue(text, uuid, integer, date, uuid, integer) owner to postgres;
revoke all on function public.po_platform_payment_queue(text, uuid, integer, date, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_payment_queue(text, uuid, integer, date, uuid, integer) to authenticated;

create or replace function public.po_platform_client_directory(
  p_search text default null,
  p_workspace_id uuid default null,
  p_trainer_id uuid default null,
  p_unassigned boolean default false,
  p_limit integer default 25,
  p_cursor_name text default null,
  p_cursor_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
      and (not p_unassigned or b.trainer_user_id is null)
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
end $$;
alter function public.po_platform_client_directory(text, uuid, uuid, boolean, integer, text, uuid) owner to postgres;
revoke all on function public.po_platform_client_directory(text, uuid, uuid, boolean, integer, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_client_directory(text, uuid, uuid, boolean, integer, text, uuid) to authenticated;
notify pgrst, 'reload schema';
