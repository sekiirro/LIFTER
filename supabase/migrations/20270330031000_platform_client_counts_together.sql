-- The Platform Owner's client counts read every plan of a gym together (W04-12, W04-13).
-- They asked app_private.f22_subscription_core once per client, 0.8 to 0.9 ms each, and stopped at the 8 second limit in a gym
-- of 10,000. app_private.client_entitlements gives the same status and the same last day for all of them in one read.
-- Same names, same arguments, same answers, same rights: only the way they are read changes.

-- po_workspace_client_stats: The Platform Owner's page of one gym
CREATE OR REPLACE FUNCTION public.po_workspace_client_stats(p_workspace_id uuid, p_expiring_hours integer DEFAULT 336)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sampled timestamptz := statement_timestamp(); most integer; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_expiring_hours is null or p_expiring_hours not between 1 and 8760 then
    return jsonb_build_object('status','invalid_input');
  end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  select l.max_clients into most from public.workspace_limits l where l.workspace_id=p_workspace_id;
  with coach as materialized (
    -- The rules of app_private.current_assigned_trainer, read once instead of once per client.
    select distinct on (a.client_id) a.client_id,a.trainer_user_id
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id=a.workspace_id and m.id=a.workspace_membership_id
      and m.user_id=a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id=a.trainer_user_id and p.role='trainer'::public.staff_role
    where a.workspace_id=p_workspace_id and a.ended_at is null
      and not exists(select 1 from app_private.account_deletion_intents i where i.target_user_id=a.trainer_user_id)
    order by a.client_id,a.assigned_at desc,a.id desc
  ), plan as materialized (
    -- Every plan of the gym read together, not one client at a time: 10,000 clients took longer than a page may wait.
    select e.client_id,e.status,e.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id],(sampled at time zone 'Africa/Cairo')::date) e
  ), person as materialized (
    select c.id,c.name,c.approval_state,c.deactivated_at,k.trainer_user_id,e.status,e.end_exclusive
    from public.clients c left join coach k on k.client_id=c.id
    left join plan e on e.client_id=c.id and c.approval_state<>'pending-approval'
    where c.workspace_id=p_workspace_id and c.deletion_state='active'
  ), sorted as materialized (
    -- The same words as po_platform_client_counts, so the two always agree.
    select trainer_user_id,name,
      approval_state='approved' and deactivated_at is null and coalesce(status,'') in ('active','expired','frozen','future') as seated,
      case when approval_state='pending-approval' then 'pending_approval'
        when status='awaiting_activation' then 'awaiting_activation'
        when status='expired' then 'expired'
        when status='frozen' then 'frozen'
        when status='active' and end_exclusive is not null
          and app_private.f23_cairo_date_start(end_exclusive)
            <= sampled+make_interval(hours=>p_expiring_hours) then 'expiring'
        when status in ('active','future') then 'active'
        else 'other' end as word,
      -- The last covered day, as clients and coaches see it.
      end_exclusive-1 as last_day
    from person
  ), tally as (
    select grouping(trainer_user_id)=1 as everyone,trainer_user_id,jsonb_build_object(
      'clients',count(*),
      'active',count(*) filter(where word='active'),
      'expiring',count(*) filter(where word='expiring'),
      'frozen',count(*) filter(where word='frozen'),
      'expired',count(*) filter(where word='expired'),
      'awaiting_activation',count(*) filter(where word='awaiting_activation'),
      'pending_approval',count(*) filter(where word='pending_approval'),
      'other',count(*) filter(where word='other')) as n
    from sorted group by grouping sets((trainer_user_id),())
  ), team as (
    select m.user_id,p.display_name,m.granted_at from public.workspace_memberships m
    join public.staff_profiles p on p.user_id=m.user_id
    where m.workspace_id=p_workspace_id and m.revoked_at is null and p.role='trainer'::public.staff_role
      and not exists(select 1 from app_private.account_deletion_intents i where i.target_user_id=m.user_id)
  ), nobody as (
    select jsonb_build_object('clients',0,'active',0,'expiring',0,'frozen',0,'expired',0,'awaiting_activation',0,'pending_approval',0,'other',0) as n
  )
  select jsonb_build_object('status','ok','as_of',sampled,'expiring_hours',p_expiring_hours,
    'totals',(select t.n from tally t where t.everyone),
    'coaches',coalesce((select jsonb_agg(jsonb_build_object('user_id',w.user_id,'name',w.display_name,'counts',coalesce(t.n,nobody.n))
      order by coalesce((t.n->>'clients')::integer,0) desc,w.display_name,w.user_id)
      from team w left join tally t on not t.everyone and t.trainer_user_id=w.user_id),'[]'::jsonb),
    -- People still waiting for approval have no coach yet by design; they are counted here and named in pending_approval.
    'without_coach',coalesce((select t.n from tally t where not t.everyone and t.trainer_user_id is null),nobody.n),
    'ending_days',coalesce((select jsonb_agg(jsonb_build_object('day',d.last_day,'clients',d.n,'names',d.names) order by d.last_day)
      -- Two names a day are enough to recognise it; the rest are a number and a link.
      from (select last_day,count(*)::integer as n,to_jsonb((array_agg(name order by name))[1:2]) as names
        from sorted where word='expiring' group by last_day) d),'[]'::jsonb),
    'seats',(select jsonb_build_object('limit',most,'used',count(*) filter(where seated),
      'free',greatest(most-(count(*) filter(where seated))::integer,0),
      'full',most is not null and count(*) filter(where seated)>=most) from sorted))
  into result from nobody;
  return result;
end $function$;

-- po_preview_client_overage: what a smaller seat limit would mean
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
  with ended as materialized (
    -- Every plan of the gym read together, not one client at a time.
    select e.client_id,e.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id],(statement_timestamp() at time zone 'Africa/Cairo')::date) e
    where e.status='expired'
  ), expired as (
    select c.id,c.auth_user_id,c.name,p.end_exclusive::text as expired_on,c.created_at
    from public.clients c join ended p on p.client_id=c.id
    where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
      and c.deletion_state='active' and c.auth_user_id is not null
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

-- po_platform_client_counts: the client numbers on the Platform Owner's first page
CREATE OR REPLACE FUNCTION public.po_platform_client_counts(p_month_start date DEFAULT NULL::date, p_workspace_limit integer DEFAULT 10, p_workspace_id uuid DEFAULT NULL::uuid, p_expiring_hours integer DEFAULT 336)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sampled timestamptz := statement_timestamp();
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if (p_month_start is not null and (not isfinite(p_month_start) or extract(day from p_month_start) <> 1))
    or p_workspace_limit is null or p_workspace_limit not between 1 and 1000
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
  ), summaries as materialized (
    -- Every plan read together, not one client at a time. No workspace: all of them.
    select e.workspace_id, e.client_id as id, e.status, e.end_exclusive
    from app_private.client_entitlements(
      case when p_workspace_id is null then '{}'::uuid[] else array[p_workspace_id] end,
      (sampled at time zone 'Africa/Cairo')::date) e
  ), cls as (
    select c.workspace_id,
      case
        when c.approval_state = 'pending-approval' then 'pending_approval'
        when s.status = 'awaiting_activation' then 'awaiting_activation'
        when s.status = 'expired' then 'expired'
        when s.status = 'frozen' then 'frozen'
        when s.status = 'active'
          and s.end_exclusive is not null
          and app_private.f23_cairo_date_start(s.end_exclusive)
            <= sampled + make_interval(hours => p_expiring_hours) then 'expiring'
        when s.status in ('active', 'future') then 'active'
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
    where w.archived_at is null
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
      where w.archived_at is null and (p_workspace_id is null or w.id = p_workspace_id)),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object(
      'workspace_id', t.workspace_id, 'workspace_name', t.workspace_name,
      'clients', t.clients, 'active', t.active, 'frozen', t.frozen, 'expiring', t.expiring,
      'expired', t.expired, 'awaiting_activation', t.awaiting_activation,
      'pending_approvals', t.pending_approvals, 'new_clients', t.new_clients)
      order by t.active desc, t.clients desc, t.workspace_id) from top t), '[]'::jsonb)
  ) into result from (select 1) one left join per_ws p on true;
  return result;
end $function$;

-- po_package_people: who is on each package
CREATE OR REPLACE FUNCTION app_private.po_package_people(p_workspace_id uuid)
 RETURNS TABLE(id uuid, name text, state text, version_id uuid, last_day date, ends_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with today as (select (statement_timestamp() at time zone 'Africa/Cairo')::date as d),
  -- Every plan of the gym read together. It answers one plan for a client; any other is asked for by itself.
  plan as materialized (
    select n.client_id, n.subscription_id, n.status, n.end_exclusive from today cross join lateral app_private.client_entitlements(array[p_workspace_id], today.d) n
  ),
  held as (
    select c.id, c.name, s.id as sid, coalesce(t.package_version_id, s.package_version_id) as version_id,
      case when n.subscription_id is null then app_private.f13_project_entitlement(p_workspace_id, s.id, today.d)
        else jsonb_build_object('status', n.status, 'effective_end_exclusive', n.end_exclusive) end as e
    from public.subscriptions s cross join today
    left join plan n on n.client_id = s.client_id and n.subscription_id = s.id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
    left join lateral (
      select x.package_version_id from (
        select r.package_version_id, r.expected_revision, r.recorded_at, r.id from public.subscription_renewals r
          where r.workspace_id = s.workspace_id and r.client_id = s.client_id and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = s.id
        union all
        select u.package_version_id, u.expected_revision, u.recorded_at, u.id from public.subscription_upgrades u
          where u.workspace_id = s.workspace_id and u.client_id = s.client_id and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = s.id
        union all
        -- It moves no revision, so it stands with the last one before it, and its time says it is newer.
        select g.package_version_id, coalesce((select max(z.r) from (select a.expected_revision as r from public.subscription_renewals a where a.workspace_id = g.workspace_id and a.subscription_id = g.subscription_id and a.recorded_at < g.recorded_at
            union all select b.expected_revision from public.subscription_upgrades b where b.workspace_id = g.workspace_id and b.subscription_id = g.subscription_id and b.recorded_at < g.recorded_at) z), 0), g.recorded_at, g.id
          from public.subscription_package_changes g
          where g.workspace_id = s.workspace_id and g.client_id = s.client_id and app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id) = s.id
      ) x order by x.expected_revision desc, x.recorded_at desc, x.id desc limit 1) t on true
    where s.workspace_id = p_workspace_id and s.kind = 'initial'
      and c.approval_state = 'approved' and c.deactivated_at is null and c.deletion_state = 'active'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id
  )
  select h.id, coalesce(h.name, ''), case h.e->>'status' when 'expired' then 'ended' when 'awaiting_activation' then 'ready' when 'future' then 'ready' when 'frozen' then 'frozen' else 'on' end,
    h.version_id, (h.e->>'effective_end_exclusive')::date - 1, null::timestamptz
  from held h where h.e->>'status' in ('active', 'frozen', 'future', 'expired', 'awaiting_activation')
  union all
  select c.id, coalesce(c.name, ''), 'waiting', c.package_version_id, null, null
  from public.clients c where c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval' and c.deactivated_at is null and c.deletion_state = 'active'
  union all
  -- A link has nobody's name yet: it carries the name of whoever sent it.
  select l.id, coalesce(sp.display_name, ''), 'link', l.package_version_id, null,
    case when l.opened_at < l.expires_at then greatest(l.expires_at, l.opened_at + interval '30 minutes') else l.expires_at end
  from public.registration_links l left join public.staff_profiles sp on sp.user_id = l.created_by
  where l.workspace_id = p_workspace_id and app_private.registration_link_is_valid(l.expires_at, l.opened_at, l.consumed_at, statement_timestamp())
$function$;

notify pgrst, 'reload schema';
