-- Keep platform counts under the database statement budget: only project lifecycle
-- for clients that actually have a subscription. This is the same F22 projection.
create or replace function public.po_platform_client_counts(
  p_month_start date default null,
  p_workspace_limit integer default 10,
  p_workspace_id uuid default null,
  p_expiring_hours integer default 336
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
  if p_workspace_id is not null and not exists (
    select 1 from public.workspaces w where w.id = p_workspace_id
  ) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with client_base as (
    select c.id, c.workspace_id, c.approval_state, c.created_at
    from public.clients c
    where c.deletion_state = 'active'
      and (p_workspace_id is null or c.workspace_id = p_workspace_id)
  ), summaries as (
    select c.workspace_id, c.id,
      app_private.f22_subscription_core(c.workspace_id, c.id) as summary
    from client_base c
    where c.approval_state <> 'pending-approval'
      and exists (select 1 from public.subscriptions s
        where s.workspace_id = c.workspace_id and s.client_id = c.id)
  ), cls as (
    select c.workspace_id,
      case
        when c.approval_state = 'pending-approval' then 'pending_approval'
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
      (p_month_start is not null and
        c.created_at >= p_month_start::timestamp at time zone 'Africa/Cairo' and
        c.created_at < (p_month_start + interval '1 month')::timestamp at time zone 'Africa/Cairo') as is_new
    from client_base c
    left join summaries s on s.workspace_id = c.workspace_id and s.id = c.id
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
    order by p.active desc, p.clients desc, p.workspace_id limit p_workspace_limit
  )
  select jsonb_build_object(
    'status', 'ok', 'month_start', p_month_start, 'expiring_hours', p_expiring_hours,
    'totals', jsonb_build_object(
      'clients', coalesce(sum(p.clients), 0)::integer,
      'active', coalesce(sum(p.active), 0)::integer,
      'frozen', coalesce(sum(p.frozen), 0)::integer,
      'expiring', coalesce(sum(p.expiring), 0)::integer,
      'expired', coalesce(sum(p.expired), 0)::integer,
      'awaiting_activation', coalesce(sum(p.awaiting_activation), 0)::integer,
      'pending_approvals', coalesce(sum(p.pending_approvals), 0)::integer,
      'new_clients', coalesce(sum(p.new_clients), 0)::integer),
    'workspace_total', (select count(*)::integer from public.workspaces w
      where p_workspace_id is null or w.id = p_workspace_id),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object(
      'workspace_id', t.workspace_id, 'workspace_name', t.workspace_name,
      'clients', t.clients, 'active', t.active, 'frozen', t.frozen, 'expiring', t.expiring,
      'expired', t.expired, 'awaiting_activation', t.awaiting_activation,
      'pending_approvals', t.pending_approvals, 'new_clients', t.new_clients)
      order by t.active desc, t.clients desc, t.workspace_id) from top t), '[]'::jsonb)
  ) into result from (select 1) one left join per_ws p on true;
  return result;
end $$;
alter function public.po_platform_client_counts(date, integer, uuid, integer) owner to postgres;
revoke all on function public.po_platform_client_counts(date, integer, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_client_counts(date, integer, uuid, integer) to authenticated;
notify pgrst, 'reload schema';
