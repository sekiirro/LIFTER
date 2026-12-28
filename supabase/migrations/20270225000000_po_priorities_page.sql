-- The Priorities page on real data.
--
-- 1. The feed says when it was read, and opening an item no longer hides who arrives under the same key later.
-- 2. `po_priority_details` lists what is inside each item, with everything its approval has to prove.
-- 3. `po_change_workspace_limit` moves one seat limit from the number the owner saw to the number they chose.
--
-- 4. Seats are counted once for each reading, and only where a workspace could be full.
--
-- No approval, payment, payroll or exchange-rate rule changes here.

-- The kinds of seat with none left, with their numbers. The same answer as before: counting client seats projects every
-- subscription and is slow in a big workspace, so it is skipped when there are fewer approved clients than seats.
create function app_private.workspace_full_seats(p_workspace_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind',s.kind,'used',s.used,'limit',s.most) order by s.n),'[]'::jsonb) from (
    select k.n,k.kind,k.most,case
      when k.kind='clients' then case when (select count(*) from public.clients c where c.workspace_id=l.workspace_id
          and c.approval_state='approved' and c.deactivated_at is null and c.deletion_state='active')>=k.most
        then app_private.po_client_seat_count(l.workspace_id) end
      else (select count(*)::integer from public.workspace_memberships m join public.staff_profiles p using (user_id)
        where m.workspace_id=l.workspace_id and m.revoked_at is null
          and p.role=(case k.kind when 'trainers' then 'trainer' else 'sales' end)::public.staff_role) end as used
    from public.workspace_limits l
    cross join lateral (values(1,'clients',l.max_clients),(2,'trainers',l.max_trainers),(3,'sales',l.max_sales)) k(n,kind,most)
    where l.workspace_id=p_workspace_id and k.most is not null
    offset 0
  ) s where s.used>=s.most
$$;
alter function app_private.workspace_full_seats(uuid) owner to postgres;
revoke all on function app_private.workspace_full_seats(uuid) from public, anon, authenticated, service_role;

-- As in 20270223000000, from the numbers above. Null for a workspace without a row of limits, as before.
create or replace function app_private.workspace_full_kinds(p_workspace_id uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select array(select x->>'kind' from jsonb_array_elements(app_private.workspace_full_seats(l.workspace_id)) x)
  from public.workspace_limits l where l.workspace_id=p_workspace_id
$$;
alter function app_private.workspace_full_kinds(uuid) owner to postgres;
revoke all on function app_private.workspace_full_kinds(uuid) from public, anon, authenticated, service_role;

-- As in 20270223000000, plus `latest_at`, the newest arrival inside the item, and `seats` for a full workspace.
drop function app_private.po_priority_source();
create function app_private.po_priority_source()
 RETURNS TABLE(event_key text, kind text, workspace_id uuid, workspace_name text, created_at timestamp with time zone, quantity integer, href text, waiting_since timestamp with time zone, latest_at timestamp with time zone, seats jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select s.event_key, s.kind, s.workspace_id, s.workspace_name, s.created_at, s.quantity, s.href, s.created_at, s.latest_at, null::jsonb from (
  -- Payments, not financial transactions: a refund of a waiting payment needs no second decision.
  select 'fx:'||l.workspace_id::text||':'||l.currency||':EGP' as event_key,
    'fx_pending'::text as kind,l.workspace_id,w.name as workspace_name,min(l.waiting_since) as created_at,
    count(*)::integer as quantity,'/reports?workspace='||l.workspace_id::text as href,
    max(l.waiting_since) as latest_at
  from app_private.po_fx_waiting_lines(null,null) l join public.workspaces w on w.id=l.workspace_id
  where l.kind='collection' group by l.workspace_id,l.currency,w.name
  union all
  select 'registration:'||c.workspace_id::text,'registration',c.workspace_id,w.name,min(c.created_at),count(*)::integer,
    '/registration-approvals?workspace='||c.workspace_id::text,max(c.created_at)
  from public.clients c join public.workspaces w on w.id=c.workspace_id
  where c.approval_state='pending-approval' and c.deactivated_at is null group by c.workspace_id,w.name
  union all
  select 'payroll:'||s.effective_month::text,'payroll',null::uuid,'Platform',min(s.created_at),count(*)::integer,'/payroll',max(s.created_at)
  from public.p7_payroll_snapshots s
  where s.version=(select max(s2.version) from public.p7_payroll_snapshots s2 where s2.employee_id=s.employee_id and s2.effective_month=s.effective_month)
    and not exists(select 1 from public.p7_payroll_approvals a where a.employee_id=s.employee_id and a.effective_month=s.effective_month and a.snapshot_id=s.id)
  group by s.effective_month
  union all
  select 'overdue:'||o.workspace_id::text,'overdue',o.workspace_id,w.name,
    min(o.due_on::timestamptz),count(*)::integer,
    '/payments?workspace='||o.workspace_id::text,
    -- An installment joins the list the day after it was due, at midnight in Cairo.
    max((o.due_on+1)::timestamp at time zone 'Africa/Cairo')
  from app_private.po_open_installments(null) o join public.workspaces w on w.id=o.workspace_id
  where o.due_on<(statement_timestamp() at time zone 'Africa/Cairo')::date
  group by o.workspace_id,w.name
  union all
  select 'release:'||r.id::text,'release',null::uuid,'Platform',r.publish_at,1,'/studio/releases',r.created_at
  from public.po_releases r where r.status='scheduled' and r.publish_at>now()
  ) s
  union all
  -- Full now, by the live count. The key belongs to the episode, so the next time it fills up is unread again.
  select 'capacity:'||w.id::text||coalesce(':'||(array_agg(e.id::text order by e.recorded_at,e.id) filter(where e.id is not null))[1],''),
    'capacity',w.id,w.name,coalesce(min(e.recorded_at),w.created_at),cardinality(f.kinds),
    '/workspaces?workspace='||w.id::text,
    -- Unknown for one kind of seat is unknown for the workspace: that one may be the oldest.
    case when count(e.started_at)=cardinality(f.kinds) then min(e.started_at) end,
    -- One key is one episode, so nothing newer can arrive under it.
    coalesce(min(e.recorded_at),w.created_at),f.seats
  from public.workspaces w
  join public.workspace_limits lim on lim.workspace_id=w.id
    and num_nonnulls(lim.max_clients,lim.max_trainers,lim.max_sales)>0
  cross join lateral (
    -- `offset 0` keeps each step to one count, however often its result is used.
    select q.seats,array(select x->>'kind' from jsonb_array_elements(q.seats) x) as kinds
    from (select app_private.workspace_full_seats(w.id) as seats offset 0) q offset 0
  ) f
  left join app_private.workspace_full_episodes e
    on e.workspace_id=w.id and e.ended_at is null and e.seat_kind=any(f.kinds)
  where cardinality(f.kinds)>0
  group by w.id,w.name,w.created_at,f.kinds,f.seats
$$;
alter function app_private.po_priority_source() owner to postgres;
revoke all on function app_private.po_priority_source() from public, anon, authenticated, service_role;

-- Unchanged except: read means read since the newest arrival, and `as_of` is when this answer was true.
CREATE OR REPLACE FUNCTION public.po_read_priorities(p_limit integer DEFAULT 25, p_cursor text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  cursor_at timestamptz;
  cursor_key text;
  items jsonb;
  next_value text;
  unread integer;
  total integer;
  has_more boolean;
begin
  if actor is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100
    or (p_cursor is not null and (position('|' in p_cursor) = 0
      or nullif(split_part(p_cursor,'|',1),'') is null or nullif(split_part(p_cursor,'|',2),'') is null)) then
    return jsonb_build_object('status','invalid_input');
  end if;
  if p_cursor is not null then
    begin cursor_at := split_part(p_cursor,'|',1)::timestamptz; cursor_key := split_part(p_cursor,'|',2);
    exception when others then return jsonb_build_object('status','invalid_input'); end;
  end if;
  with source as (select * from app_private.po_priority_source()), states as (
    select s.*, coalesce(r.read_at>=s.latest_at,false) as is_read from source s
    left join public.po_priority_reads r on r.user_id=actor and r.event_key=s.event_key
  ), stats as (
    select count(*)::integer as total_count,count(*) filter(where not is_read)::integer as unread_count from states
  ), filtered as (
    select * from states
    where cursor_at is null or (created_at,event_key)<(cursor_at,cursor_key)
    order by created_at desc,event_key desc limit p_limit+1
  ), numbered as (
    select row_number() over(order by created_at desc,event_key desc) as rn,* from filtered
  )
  select coalesce(jsonb_agg(jsonb_build_object('event_key',event_key,'kind',kind,'workspace_id',workspace_id,
    'workspace_name',workspace_name,'created_at',created_at,'waiting_since',waiting_since,'quantity',quantity,'href',href,'read',is_read)
    order by rn) filter(where rn<=p_limit),'[]'::jsonb),
    (array_agg(created_at::text||'|'||event_key order by rn) filter(where rn<=p_limit))[p_limit],
    count(*)>p_limit,(select total_count from stats),(select unread_count from stats)
  into items,next_value,has_more,total,unread from numbered;
  return jsonb_build_object('status','ok','items',items,'next_cursor',case when has_more then next_value else null end,
    'total_count',coalesce(total,0),'unread_count',coalesce(unread,0),'as_of',statement_timestamp());
end $function$;
alter function public.po_read_priorities(integer, text) owner to postgres;
revoke all on function public.po_read_priorities(integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.po_read_priorities(integer, text) to authenticated;


-- What is inside each item of the feed, from the same definitions the feed counts with. `quantity` is the feed's own
-- number in this same snapshot. Rows come oldest first and stop at 200 per item: `quantity` still says how many.
create function public.po_priority_details()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  most constant integer := 200;
  today constant date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  answer jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with feed as materialized (
    select s.* from app_private.po_priority_source() s
  ), registration as (
    select f.event_key, row_number() over(partition by f.event_key order by c.created_at,c.id) as rn,
      jsonb_build_object('client_id',c.id,'name',c.name,'package',v.name_en,'since',c.created_at,
        'amount_minor',coalesce(li.amount_minor,mi.amount_minor,l.price_minor,m.price_minor)::text,
        'currency',coalesce(l.currency,m.currency)) as line
    from feed f
    join public.clients c on c.workspace_id=f.workspace_id
      and c.approval_state='pending-approval' and c.deactivated_at is null
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join public.registration_link_installments li
      on li.workspace_id=l.workspace_id and li.link_id=l.id and li.seq=1
    left join app_private.manual_client_terms m
      on c.registration_link_id is null and m.workspace_id=c.workspace_id and m.client_id=c.id
    left join app_private.manual_client_installments mi
      on mi.workspace_id=m.workspace_id and mi.client_id=m.client_id and mi.seq=1
    where f.kind='registration'
  ), overdue as (
    select f.event_key, row_number() over(partition by f.event_key order by o.due_on,i.seq,o.obligation_id) as rn,
      jsonb_build_object('obligation_id',o.obligation_id,'client_id',o.client_id,'subscription_id',i.subscription_id,
        'name',c.name,'package',v.name_en,'seq',i.seq,'amount_minor',o.amount_minor::text,'currency',o.currency,
        'due_on',o.due_on,'days',today-o.due_on,'revision',coalesce(t.revision,0),'previous_event_id',t.id,
        -- A payment can only be recorded after the ones before it in the same plan.
        'after',(select e.id from public.subscription_installments e
          left join lateral (select p.kind from public.payment_events p
            where p.workspace_id=e.workspace_id and p.obligation_id=e.id order by p.revision desc limit 1) et on true
          where e.workspace_id=i.workspace_id and e.subscription_id=i.subscription_id and e.seq<i.seq
            and e.renewal_id is not distinct from i.renewal_id and et.kind is distinct from 'collection'
          order by e.seq desc limit 1)) as line
    from app_private.po_open_installments(null) o
    join feed f on f.kind='overdue' and f.workspace_id=o.workspace_id
    join public.subscription_installments i on i.workspace_id=o.workspace_id and i.id=o.obligation_id
    join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    join public.clients c on c.workspace_id=o.workspace_id and c.id=o.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    left join lateral (select e.id,e.revision from public.payment_events e
      where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
    where o.due_on<today
  ), payroll as (
    select f.event_key, row_number() over(partition by f.event_key order by p.display_name,s.employee_id) as rn,
      jsonb_build_object('employee_id',s.employee_id,'name',coalesce(p.display_name,u.email),'role',p.role,
        'snapshot_id',s.id,'version',s.version,'amount_minor',s.amount_minor::text,'currency',s.currency,
        'base_minor',s.lineage->>'salary_amount_minor') as line
    from feed f
    join public.p7_payroll_snapshots s on 'payroll:'||s.effective_month::text=f.event_key
    left join public.staff_profiles p on p.user_id=s.employee_id
    left join auth.users u on u.id=s.employee_id
    where f.kind='payroll'
      and s.version=(select max(x.version) from public.p7_payroll_snapshots x
        where x.employee_id=s.employee_id and x.effective_month=s.effective_month)
      and not exists(select 1 from public.p7_payroll_approvals a
        where a.employee_id=s.employee_id and a.effective_month=s.effective_month and a.snapshot_id=s.id)
  ), listed as (
    select x.event_key, jsonb_agg(x.line order by x.rn) as lines from (
      select * from registration union all select * from overdue union all select * from payroll
    ) x where x.rn<=most group by x.event_key
  ), waiting as materialized (
    select l.* from app_private.po_fx_waiting_lines(null,null) l where exists(select 1 from feed where kind='fx_pending')
  ), fx as (
    -- Reports open on the month of the longest wait and count every transaction in it, not only payments.
    select f.event_key, jsonb_build_object('currency',split_part(f.event_key,':',3),
        'lines',count(*),'refunds',count(*) filter(where w.kind='refund'),
        'rates',count(distinct w.rate_day),'rate_day',min(w.rate_day),
        'in_reports',(select count(*) from app_private.po_fx_waiting_lines(f.workspace_id,
            date_trunc('month',f.created_at at time zone 'Africa/Cairo')::date) r
          where r.currency=split_part(f.event_key,':',3))) as facts
    from feed f join waiting w on w.workspace_id=f.workspace_id and w.currency=split_part(f.event_key,':',3)
    where f.kind='fx_pending' group by f.event_key,f.workspace_id,f.created_at
  ), capacity as (
    select f.event_key, jsonb_build_object('seats',f.seats) as facts from feed f where f.kind='capacity'
  ), release as (
    select f.event_key, jsonb_build_object('title',r.content->'title','publish_at',r.publish_at) as facts
    from feed f join public.po_releases r on 'release:'||r.id::text=f.event_key where f.kind='release'
  )
  select coalesce(jsonb_agg(jsonb_build_object('event_key',f.event_key,'kind',f.kind,'quantity',f.quantity)
      ||coalesce(fx.facts,capacity.facts,release.facts,jsonb_build_object('rows',coalesce(listed.lines,'[]'::jsonb)))
    order by f.event_key),'[]'::jsonb) into answer
  from feed f left join listed using(event_key) left join fx using(event_key)
    left join capacity using(event_key) left join release using(event_key);
  return jsonb_build_object('status','ok','as_of',statement_timestamp(),'items',answer);
end $$;
alter function public.po_priority_details() owner to postgres;
revoke all on function public.po_priority_details() from public, anon, authenticated, service_role;
grant execute on function public.po_priority_details() to authenticated;

-- One limit, from the number on the screen to the number chosen. Asking twice changes it once, a limit somebody else
-- changed meanwhile is refused, and the other two limits stay as they are. The check on used seats and the record of
-- the change are those of po_set_workspace_limits, which does the writing.
create function public.po_change_workspace_limit(p_workspace_id uuid, p_kind text, p_expected integer, p_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare lim public.workspace_limits%rowtype; had integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_kind is null or p_kind not in ('clients','trainers','sales')
    or p_expected is null or p_limit is null or p_limit not between 1 and 99999 then
    return jsonb_build_object('status','invalid_input');
  end if;
  -- The workspace first, then its limits: the order po_set_workspace_limits takes them in.
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  select * into lim from public.workspace_limits where workspace_id=p_workspace_id for update;
  had := case p_kind when 'clients' then lim.max_clients when 'trainers' then lim.max_trainers else lim.max_sales end;
  if had=p_limit then return jsonb_build_object('status','ok'); end if;
  if had is distinct from p_expected then return jsonb_build_object('status','stale_state'); end if;
  return public.po_set_workspace_limits(p_workspace_id,
    case when p_kind='clients' then p_limit else lim.max_clients end,
    case when p_kind='trainers' then p_limit else lim.max_trainers end,
    case when p_kind='sales' then p_limit else lim.max_sales end);
end $$;
alter function public.po_change_workspace_limit(uuid,text,integer,integer) owner to postgres;
revoke all on function public.po_change_workspace_limit(uuid,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.po_change_workspace_limit(uuid,text,integer,integer) to authenticated;

notify pgrst, 'reload schema';
