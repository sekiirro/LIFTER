-- When a workspace became full, and when it stopped being full.
--
-- An episode is one stretch during which one kind of seat had none left. It opens when the last seat is taken or
-- the limit drops to what is used, and closes when a seat frees up, the limit rises or the limit is removed. The
-- next time the seats run out is a new episode.
--
-- `started_at` is only ever a moment the database saw. It is null for a workspace that was already full when
-- tracking began, and for a change found after a gap in the hourly check: nobody knows when those started.

-- No foreign key to workspaces: it would lock the workspace row after the seat rows, the opposite order to
-- po_set_workspace_limits, and could deadlock the owner's change. Readers join to workspaces instead.
create table app_private.workspace_full_episodes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  seat_kind text not null check (seat_kind in ('clients', 'trainers', 'sales')),
  started_at timestamptz,
  recorded_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  check (started_at is null or started_at <= recorded_at),
  check (ended_at is null or ended_at >= recorded_at)
);
create unique index workspace_full_episodes_open on app_private.workspace_full_episodes(workspace_id, seat_kind)
  where ended_at is null;
create index workspace_full_episodes_history on app_private.workspace_full_episodes(workspace_id, recorded_at);
alter table app_private.workspace_full_episodes enable row level security;
revoke all on app_private.workspace_full_episodes from public, anon, authenticated, service_role;

create table app_private.workspace_full_check (
  only_row boolean primary key default true check (only_row),
  checked_at timestamptz not null
);
alter table app_private.workspace_full_check enable row level security;
revoke all on app_private.workspace_full_check from public, anon, authenticated, service_role;

-- The seat kinds with none left, counted as po_workspace_capacity counts them. Only kinds with a limit are counted.
create or replace function app_private.workspace_full_kinds(p_workspace_id uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when l.max_clients is not null and app_private.po_client_seat_count(l.workspace_id) >= l.max_clients
      then 'clients' end,
    case when l.max_trainers is not null and (
      select count(*) from public.workspace_memberships m join public.staff_profiles p using (user_id)
      where m.workspace_id = l.workspace_id and m.revoked_at is null and p.role = 'trainer') >= l.max_trainers
      then 'trainers' end,
    case when l.max_sales is not null and (
      select count(*) from public.workspace_memberships m join public.staff_profiles p using (user_id)
      where m.workspace_id = l.workspace_id and m.revoked_at is null and p.role = 'sales') >= l.max_sales
      then 'sales' end], null)
  from public.workspace_limits l where l.workspace_id = p_workspace_id
$$;
alter function app_private.workspace_full_kinds(uuid) owner to postgres;
revoke all on function app_private.workspace_full_kinds(uuid) from public, anon, authenticated, service_role;

-- Opens and closes episodes so that they match the seats. `p_seen` is true when the change is happening now.
create or replace function app_private.record_workspace_full(p_workspace_id uuid, p_seen boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare full_kinds text[];
begin
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then return; end if;
  -- One at a time per workspace, so two people taking and freeing the last seat cannot miss each other.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace_full:' || p_workspace_id::text, 0));
  full_kinds := coalesce(app_private.workspace_full_kinds(p_workspace_id), '{}');
  update app_private.workspace_full_episodes e set ended_at = clock_timestamp()
    where e.workspace_id = p_workspace_id and e.ended_at is null and not e.seat_kind = any(full_kinds);
  insert into app_private.workspace_full_episodes(workspace_id, seat_kind, started_at, recorded_at)
    select p_workspace_id, k, case when p_seen then at end, at
    from unnest(full_kinds) k cross join (select clock_timestamp() as at) t
    on conflict (workspace_id, seat_kind) where ended_at is null do nothing;
end $$;
alter function app_private.record_workspace_full(uuid, boolean) owner to postgres;
revoke all on function app_private.record_workspace_full(uuid, boolean) from public, anon, authenticated, service_role;

-- What changed in this transaction, read once when it commits. Waiting here, and not on the tables themselves, means
-- each workspace is counted once however many rows moved, and a workspace without a limit costs nothing.
create table app_private.workspace_full_queue (
  workspace_id uuid not null,
  written_by xid8 not null default pg_current_xact_id(),
  primary key (workspace_id, written_by)
);
alter table app_private.workspace_full_queue enable row level security;
revoke all on app_private.workspace_full_queue from public, anon, authenticated, service_role;

create or replace function app_private.track_workspace_full()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.workspace_full_queue(workspace_id)
  select x.id from (
    select m.workspace_id as id from public.workspace_memberships m
      where tg_table_name = 'staff_profiles' and m.user_id = (to_jsonb(new)->>'user_id')::uuid and m.revoked_at is null
    union
    select (to_jsonb(coalesce(new, old))->>'workspace_id')::uuid where tg_table_name <> 'staff_profiles'
  ) x
  where exists (select 1 from public.workspace_limits l where l.workspace_id = x.id
      and num_nonnulls(l.max_clients, l.max_trainers, l.max_sales) > 0)
    or exists (select 1 from app_private.workspace_full_episodes e where e.workspace_id = x.id and e.ended_at is null)
  order by x.id
  on conflict do nothing;
  return null;
end $$;
alter function app_private.track_workspace_full() owner to postgres;
revoke all on function app_private.track_workspace_full() from public, anon, authenticated, service_role;

-- It never stops the change it follows: if it cannot record, the hourly check does.
create or replace function app_private.settle_workspace_full()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from app_private.workspace_full_queue q where q.workspace_id = new.workspace_id and q.written_by = new.written_by;
  begin
    perform app_private.record_workspace_full(new.workspace_id, true);
  exception when others then
    raise warning 'workspace_full_not_recorded: %', sqlstate;
  end;
  return null;
end $$;
alter function app_private.settle_workspace_full() owner to postgres;
revoke all on function app_private.settle_workspace_full() from public, anon, authenticated, service_role;
create constraint trigger workspace_full_settle after insert on app_private.workspace_full_queue
  deferrable initially deferred for each row execute function app_private.settle_workspace_full();

create trigger workspace_full_limits after insert or update on public.workspace_limits
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_clients
  after insert or delete or update of approval_state, deactivated_at, deletion_state on public.clients
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_memberships after insert or update on public.workspace_memberships
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_roles after update of role on public.staff_profiles
  for each row when (old.role is distinct from new.role) execute function app_private.track_workspace_full();
-- A client takes a seat once their subscription has started, and gives it back when it is refunded.
create trigger workspace_full_subscriptions after insert on public.subscriptions
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_activations after insert on public.subscription_activations
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_refunds after insert on public.refund_operations
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_dates after insert on public.subscription_manual_date_adjustments
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_upgrades after insert on public.subscription_upgrades
  for each row execute function app_private.track_workspace_full();
create trigger workspace_full_renewals after insert on public.subscription_renewals
  for each row execute function app_private.track_workspace_full();

-- A subscription dated to start later takes its seat at midnight in Cairo, when nobody writes anything. The check
-- runs on every hour, which is where that midnight always falls. After a gap the start is unknown, not guessed.
create or replace function app_private.check_workspace_full()
returns integer language plpgsql security definer set search_path = '' as $$
declare last_check timestamptz; ws uuid; changed integer := 0;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('workspace_full_check', 0)) then return 0; end if;
  select c.checked_at into last_check from app_private.workspace_full_check c;
  for ws in
    select x.id from (
      select l.workspace_id as id from public.workspace_limits l
        where num_nonnulls(l.max_clients, l.max_trainers, l.max_sales) > 0
      union select e.workspace_id from app_private.workspace_full_episodes e where e.ended_at is null
    ) x
    where (select coalesce(array_agg(k order by k), '{}') from unnest(app_private.workspace_full_kinds(x.id)) k)
      is distinct from (select coalesce(array_agg(e.seat_kind order by e.seat_kind), '{}')
        from app_private.workspace_full_episodes e where e.workspace_id = x.id and e.ended_at is null)
    order by x.id
  loop
    perform app_private.record_workspace_full(ws, coalesce(last_check > clock_timestamp() - interval '90 minutes', false));
    changed := changed + 1;
  end loop;
  insert into app_private.workspace_full_check(checked_at) values (clock_timestamp())
    on conflict (only_row) do update set checked_at = excluded.checked_at;
  return changed;
end $$;
alter function app_private.check_workspace_full() owner to postgres;
revoke all on function app_private.check_workspace_full() from public, anon, authenticated, service_role;

-- Workspaces that are full today: recorded, with no start, because nothing says when they filled up.
select app_private.check_workspace_full();
select cron.schedule('lifter-workspace-full', '0 * * * *', 'select app_private.check_workspace_full();');

-- The feed. Rates and late installments come from the shared definitions; a full workspace comes from its episode.
-- `waiting_since` is null when the start is unknown. `created_at` only places the item in a newest-first list.
drop function app_private.po_priority_source();
create function app_private.po_priority_source()
 RETURNS TABLE(event_key text, kind text, workspace_id uuid, workspace_name text, created_at timestamp with time zone, quantity integer, href text, waiting_since timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select s.event_key, s.kind, s.workspace_id, s.workspace_name, s.created_at, s.quantity, s.href, s.created_at from (
  -- Payments, not financial transactions: a refund of a waiting payment needs no second decision.
  select 'fx:'||l.workspace_id::text||':'||l.currency||':EGP' as event_key,
    'fx_pending'::text as kind,l.workspace_id,w.name as workspace_name,min(l.waiting_since) as created_at,
    count(*)::integer as quantity,'/reports?workspace='||l.workspace_id::text as href
  from app_private.po_fx_waiting_lines(null,null) l join public.workspaces w on w.id=l.workspace_id
  where l.kind='collection' group by l.workspace_id,l.currency,w.name
  union all
  select 'registration:'||c.workspace_id::text,'registration',c.workspace_id,w.name,min(c.created_at),count(*)::integer,
    '/registration-approvals?workspace='||c.workspace_id::text
  from public.clients c join public.workspaces w on w.id=c.workspace_id
  where c.approval_state='pending-approval' and c.deactivated_at is null group by c.workspace_id,w.name
  union all
  select 'payroll:'||s.effective_month::text,'payroll',null::uuid,'Platform',min(s.created_at),count(*)::integer,'/payroll'
  from public.p7_payroll_snapshots s
  where s.version=(select max(s2.version) from public.p7_payroll_snapshots s2 where s2.employee_id=s.employee_id and s2.effective_month=s.effective_month)
    and not exists(select 1 from public.p7_payroll_approvals a where a.employee_id=s.employee_id and a.effective_month=s.effective_month and a.snapshot_id=s.id)
  group by s.effective_month
  union all
  select 'overdue:'||o.workspace_id::text,'overdue',o.workspace_id,w.name,
    min(o.due_on::timestamptz),count(*)::integer,
    '/payments?workspace='||o.workspace_id::text
  from app_private.po_open_installments(null) o join public.workspaces w on w.id=o.workspace_id
  where o.due_on<(statement_timestamp() at time zone 'Africa/Cairo')::date
  group by o.workspace_id,w.name
  union all
  select 'release:'||r.id::text,'release',null::uuid,'Platform',r.publish_at,1,'/studio/releases'
  from public.po_releases r where r.status='scheduled' and r.publish_at>now()
  ) s
  union all
  -- Full now, by the live count. The key belongs to the episode, so the next time it fills up is unread again.
  select 'capacity:'||w.id::text||coalesce(':'||(array_agg(e.id::text order by e.recorded_at,e.id) filter(where e.id is not null))[1],''),
    'capacity',w.id,w.name,coalesce(min(e.recorded_at),w.created_at),cardinality(f.kinds),
    '/workspaces?workspace='||w.id::text,
    -- Unknown for one kind of seat is unknown for the workspace: that one may be the oldest.
    case when count(e.started_at)=cardinality(f.kinds) then min(e.started_at) end
  from public.workspaces w
  join public.workspace_limits lim on lim.workspace_id=w.id
    and num_nonnulls(lim.max_clients,lim.max_trainers,lim.max_sales)>0
  cross join lateral (select app_private.workspace_full_kinds(w.id) as kinds) f
  left join app_private.workspace_full_episodes e
    on e.workspace_id=w.id and e.ended_at is null and e.seat_kind=any(f.kinds)
  where cardinality(f.kinds)>0
  group by w.id,w.name,w.created_at,f.kinds
$$;
alter function app_private.po_priority_source() owner to postgres;
revoke all on function app_private.po_priority_source() from public, anon, authenticated, service_role;

-- Unchanged except `waiting_since` on every item.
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
    select s.*, (r.read_at is not null) as is_read from source s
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
    'total_count',coalesce(total,0),'unread_count',coalesce(unread,0));
end $function$;
alter function public.po_read_priorities(integer, text) owner to postgres;
revoke all on function public.po_read_priorities(integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.po_read_priorities(integer, text) to authenticated;

notify pgrst, 'reload schema';
