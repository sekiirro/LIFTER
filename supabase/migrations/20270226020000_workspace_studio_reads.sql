-- Reads for the platform owner's Workspace Studio. Read only: nothing here writes.
--   po_workspace_client_stats  client counts by coach and status, over every client, in one snapshot
--   po_workspace_history       what changed in a workspace, with names, before and after, and month totals
--   po_workspace_setup         when each setup step first really happened, from recorded facts only
--   po_workspace_year          twelve months of people joining and money collected, by the platform's own definitions

create function public.po_workspace_client_stats(p_workspace_id uuid, p_expiring_hours integer default 336) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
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
  ), person as materialized (
    select c.id,c.name,c.approval_state,c.deactivated_at,k.trainer_user_id,
      case when c.approval_state<>'pending-approval' then app_private.f22_subscription_core(c.workspace_id,c.id) end as sub
    from public.clients c left join coach k on k.client_id=c.id
    where c.workspace_id=p_workspace_id and c.deletion_state='active'
  ), sorted as materialized (
    -- The same words as po_platform_client_counts, so the two always agree.
    select trainer_user_id,name,
      approval_state='approved' and deactivated_at is null and coalesce(sub->>'status','') in ('active','expired','frozen','future') as seated,
      case when approval_state='pending-approval' then 'pending_approval'
        when sub->>'status'='awaiting_activation' then 'awaiting_activation'
        when sub->>'status'='expired' then 'expired'
        when sub->>'status'='frozen' then 'frozen'
        when sub->>'status'='active' and nullif(sub->>'effective_end_exclusive','') is not null
          and app_private.f23_cairo_date_start((sub->>'effective_end_exclusive')::date)
            <= sampled+make_interval(hours=>p_expiring_hours) then 'expiring'
        when sub->>'status' in ('active','future') then 'active'
        else 'other' end as word,
      -- The last covered day, as clients and coaches see it.
      nullif(sub->>'effective_end_exclusive','')::date-1 as last_day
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
end $$;

-- Workspace events are a sliver of audit_events; without this the history reads every client event too.
create index audit_events_workspace_history_idx on public.audit_events(workspace_id,occurred_at desc,id desc)
  where action in ('workspace.created','workspace.updated','workspace.suspend','workspace.reactivate','workspace.archive','workspace.unarchive',
      'workspace_limits.changed','workspace_limits.client_overage_confirmed','workspace_features.changed',
      'membership.granted','membership.revoked','po_theme.published','po_theme.reset','po_login.published','po_login.reset',
      'po_assets.published','po_assets.reset','branding.published','po_document.published','po_document.reset');

create function public.po_workspace_history(p_workspace_id uuid, p_from date default null, p_to date default null,
  p_before timestamptz default null, p_before_id bigint default null, p_limit integer default 40) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare rows jsonb; months jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_limit is null or p_limit not between 1 and 100 or (p_before is null)<>(p_before_id is null)
    or (p_from is not null and not isfinite(p_from)) or (p_to is not null and not isfinite(p_to)) or p_from>=p_to then
    return jsonb_build_object('status','invalid_input');
  end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  with page as (
    select a.id,a.occurred_at,a.actor_user_id,a.action,a.details from public.audit_events a
    where a.workspace_id=p_workspace_id
      and a.action in ('workspace.created','workspace.updated','workspace.suspend','workspace.reactivate','workspace.archive','workspace.unarchive',
      'workspace_limits.changed','workspace_limits.client_overage_confirmed','workspace_features.changed',
      'membership.granted','membership.revoked','po_theme.published','po_theme.reset','po_login.published','po_login.reset',
      'po_assets.published','po_assets.reset','branding.published','po_document.published','po_document.reset')
      -- Saving without changing anything is not a change.
      and (not a.details ? 'before' or a.details->'before' is distinct from a.details->'after'
        -- The same limit confirmed again can still have deleted people.
        or jsonb_path_exists(a.details,'$.deleted_client_ids[*]'))
      and (p_from is null or a.occurred_at>=p_from::timestamp at time zone 'Africa/Cairo')
      and (p_to is null or a.occurred_at<p_to::timestamp at time zone 'Africa/Cairo')
      and (p_before is null or (a.occurred_at,a.id)<(p_before,p_before_id))
    order by a.occurred_at desc,a.id desc limit p_limit+1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'at',e.occurred_at,'action',e.action,
      -- null when the record has no author. The page says so; it never guesses.
      'actor',case when e.actor_user_id is not null then jsonb_build_object('id',e.actor_user_id,'name',by.display_name) end,
      'subject',case when e.action like 'membership.%' then jsonb_build_object('id',e.details->>'user_id','name',who.display_name,'role',who.role) end,
      'details',(e.details-'deleted_client_ids'-'deletion_workflow'-'user_id')
        ||case when jsonb_typeof(e.details->'deleted_client_ids')='array' and jsonb_array_length(e.details->'deleted_client_ids')>0
          then jsonb_build_object('deleted_clients',jsonb_array_length(e.details->'deleted_client_ids')) else '{}'::jsonb end)
    order by e.occurred_at desc,e.id desc),'[]'::jsonb) into rows
  from page e
  left join public.staff_profiles by on by.user_id=e.actor_user_id
  left join public.staff_profiles who on e.action like 'membership.%' and who.user_id=(e.details->>'user_id')::uuid;
  if p_before is null then
    select coalesce(jsonb_agg(jsonb_build_object('month',m.month,'changes',m.n) order by m.month desc),'[]'::jsonb) into months from (
      select to_char(a.occurred_at at time zone 'Africa/Cairo','YYYY-MM') as month,count(*)::integer as n
      from public.audit_events a where a.workspace_id=p_workspace_id
        and a.action in ('workspace.created','workspace.updated','workspace.suspend','workspace.reactivate','workspace.archive','workspace.unarchive',
      'workspace_limits.changed','workspace_limits.client_overage_confirmed','workspace_features.changed',
      'membership.granted','membership.revoked','po_theme.published','po_theme.reset','po_login.published','po_login.reset',
      'po_assets.published','po_assets.reset','branding.published','po_document.published','po_document.reset')
        and (not a.details ? 'before' or a.details->'before' is distinct from a.details->'after'
        -- The same limit confirmed again can still have deleted people.
        or jsonb_path_exists(a.details,'$.deleted_client_ids[*]'))
      group by 1) m;
  end if;
  return jsonb_build_object('status','ok','rows',case when jsonb_array_length(rows)>p_limit then rows-p_limit else rows end,
    'more',jsonb_array_length(rows)>p_limit,'months',months);
end $$;

create function public.po_workspace_setup(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  return jsonb_build_object('status','ok',
    'owner_since',(select min(m.granted_at) from public.workspace_memberships m join public.staff_profiles p using(user_id)
      where m.workspace_id=p_workspace_id and m.revoked_at is null and p.role='workspace_owner'::public.staff_role),
    'coach_since',(select min(m.granted_at) from public.workspace_memberships m join public.staff_profiles p using(user_id)
      where m.workspace_id=p_workspace_id and m.revoked_at is null and p.role='trainer'::public.staff_role),
    -- The first time it was really published. The publication row is also written by a reset, and moves with every publish.
    'look_published_at',(select min(a.occurred_at) from public.audit_events a where a.workspace_id=p_workspace_id and a.action='po_theme.published'),
    -- Four separate facts. LIFTER sees a link being created, opened and used. It never sees one copied or sent.
    'links',(select jsonb_build_object('created',count(*),'first_created_at',min(l.created_at),
        'opened',count(l.opened_at),'first_opened_at',min(l.opened_at),
        'registered',count(l.consumed_at),'first_registered_at',min(l.consumed_at))
      from public.registration_links l where l.workspace_id=p_workspace_id),
    'first_started_at',(select min(s.activated_at) from public.subscription_activations s where s.workspace_id=p_workspace_id));
end $$;

create function public.po_workspace_year(p_workspace_id uuid, p_last_month date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  now_local timestamp := statement_timestamp() at time zone 'Africa/Cairo';
  last_month date := coalesce(p_last_month, date_trunc('month', statement_timestamp() at time zone 'Africa/Cairo')::date);
  first_month date; month_end date; prev_start date; opened date; point timestamptz; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or not isfinite(last_month) or extract(day from last_month)<>1 then
    return jsonb_build_object('status','invalid_input');
  end if;
  select date_trunc('month',w.created_at at time zone 'Africa/Cairo')::date into opened from public.workspaces w where w.id=p_workspace_id;
  if not found then return jsonb_build_object('status','not_found'); end if;
  first_month := (last_month-interval '11 months')::date;
  month_end := (last_month+interval '1 month')::date;
  prev_start := (last_month-interval '1 month')::date;
  -- The same day and time one month earlier, exactly as po_platform_month_compare places it.
  point := case when now_local>=last_month and now_local<month_end then
    least(prev_start+(now_local-last_month::timestamp),last_month::timestamp) at time zone 'Africa/Cairo' end;
  with money as (
    -- The lines and rates of po_platform_month_compare, for one workspace and twelve months.
    select e.currency::text as currency,e.recorded_at as at,(e.recorded_at at time zone 'Africa/Cairo')::date as rate_day,
      e.kind::text as kind,e.amount_minor::numeric as amount,
      case when e.currency='EGP' then e.amount_minor::numeric when fx.status='ready' then fx.exact_egp_minor end as egp
    from public.payment_events e
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id
    where e.workspace_id=p_workspace_id and e.kind in ('collection','correction_reversal')
      and e.recorded_at>=first_month::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at<month_end::timestamp at time zone 'Africa/Cairo'
    union all
    select a.currency::text,a.effective_on::timestamp at time zone 'Africa/Cairo',(e.recorded_at at time zone 'Africa/Cairo')::date,
      'refund',a.amount_minor::numeric,
      case when a.currency='EGP' then a.amount_minor::numeric when fx.status='ready' then a.amount_minor::numeric*fx.rate end
    from public.refund_allocation_events a
    left join public.payment_events e on e.workspace_id=a.workspace_id and e.id=a.source_collection_event_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id=a.workspace_id and fx.payment_event_id=a.source_collection_event_id
    where a.workspace_id=p_workspace_id and a.effective_on>=first_month and a.effective_on<month_end
  ), spans as (
    select m::date as month,m::timestamp at time zone 'Africa/Cairo' as lo,(m+interval '1 month')::timestamp at time zone 'Africa/Cairo' as hi
      from generate_series(first_month::timestamp,last_month::timestamp,interval '1 month') m
    union all select null,prev_start::timestamp at time zone 'Africa/Cairo',point where point is not null
  ), by_currency as (
    select s.month,m.currency,sum(m.egp) as exact,sum(m.amount) filter(where m.egp is null) as apart,
      count(*) filter(where m.egp is null and m.kind='collection')::integer as payments
    from spans s join money m on m.at>=s.lo and m.at<s.hi group by s.month,m.currency
  ), filled as (
    select s.month,
      (select count(*)::integer from public.clients c where c.workspace_id=p_workspace_id and c.created_at>=s.lo and c.created_at<s.hi) as joined,
      -- Rounded per currency, as in every report.
      (select coalesce(sum(case when b.exact<0 then ceil(b.exact-0.5) else floor(b.exact+0.5) end),0)::bigint::text
        from by_currency b where b.month is not distinct from s.month) as egp_minor,
      (select coalesce(jsonb_agg(jsonb_build_object('currency',b.currency,'amount_minor',b.apart::bigint::text) order by b.currency),'[]'::jsonb)
        from by_currency b where b.month=s.month and b.apart<>0) as apart,
      (select coalesce(sum(b.payments),0)::integer from by_currency b where b.month=s.month) as payments,
      -- Null when a line has no known rate day: a smaller number would claim too much.
      (select case when count(*) filter(where m.rate_day is null)=0 then count(distinct (m.currency,m.rate_day))::integer end
        from money m where m.egp is null and m.at>=s.lo and m.at<s.hi) as rates
    from spans s
  )
  select jsonb_build_object('status','ok','as_of',statement_timestamp(),'today',now_local::date,
    'months',(select jsonb_agg(jsonb_build_object('month',to_char(f.month,'YYYY-MM'),'open',f.month>=opened,'joined',f.joined,
      'egp_minor',f.egp_minor,'apart',f.apart,'payments',f.payments,'rates',f.rates) order by f.month) from filled f where f.month is not null),
    -- Only when the workspace was already there.
    'same_point',(select jsonb_build_object('joined',f.joined,'egp_minor',f.egp_minor) from filled f where f.month is null and prev_start>=opened))
  into result;
  return result;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.po_workspace_client_stats(uuid,integer)',
    'public.po_workspace_history(uuid,date,date,timestamptz,bigint,integer)','public.po_workspace_setup(uuid)',
    'public.po_workspace_year(uuid,date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role',f);
    execute format('grant execute on function %s to authenticated',f);
  end loop;
end $$;

notify pgrst, 'reload schema';
