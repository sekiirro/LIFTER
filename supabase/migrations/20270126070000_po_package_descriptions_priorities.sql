-- PB7: immutable bilingual package descriptions and the Platform Owner priority inbox.

alter table public.package_versions
  add column if not exists description_ar text not null default '',
  add column if not exists description_en text not null default '';

alter table public.package_versions drop constraint if exists package_versions_description_ar_plain;
alter table public.package_versions add constraint package_versions_description_ar_plain
  check (char_length(description_ar) <= 1000 and description_ar !~ '<[^>]*>' and description_ar !~ E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]');
alter table public.package_versions drop constraint if exists package_versions_description_en_plain;
alter table public.package_versions add constraint package_versions_description_en_plain
  check (char_length(description_en) <= 1000 and description_en !~ '<[^>]*>' and description_en !~ E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]');

create or replace function public.publish_package_version_with_description(
  workspace_id uuid, package_id uuid, duration_months smallint, duration_days integer,
  tier_rank smallint, name_ar text, name_en text, price_minor bigint, currency text,
  commission_rate_bp integer, description_ar text, description_en text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  offer public.package_offers%rowtype;
  category public.packages%rowtype;
  result uuid;
  next_version integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() or workspace_id is null
    or not app_private.has_workspace_access(workspace_id, 'set_package_pricing') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if tier_rank is null or tier_rank not between 1 and 3
    or duration_days is null or duration_days < 1
    or (duration_months is not null and (duration_months not in (1,3,6,8,12) or duration_days <> duration_months * 30))
    or name_ar is null or char_length(name_ar) not between 1 and 120 or char_length(btrim(name_ar)) < 1 or name_ar !~ '[^[:space:]]'
    or name_en is null or char_length(name_en) not between 1 and 120 or char_length(btrim(name_en)) < 1 or name_en !~ '[^[:space:]]'
    or price_minor is null or price_minor <= 0 or currency is null or currency !~ '^[A-Z]{3}$'
    or commission_rate_bp is null or commission_rate_bp not between 0 and 10000
    or description_ar is null or char_length(description_ar) > 1000 or description_ar ~ '<[^>]*>' or description_ar ~ E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]'
    or description_en is null or char_length(description_en) > 1000 or description_en ~ '<[^>]*>' or description_en ~ E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select p.* into category from public.packages p
    where p.id = publish_package_version_with_description.package_id
      and p.workspace_id = publish_package_version_with_description.workspace_id;
  if not found or category.market is null or category.type is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if not ((category.market = 'Egypt' and currency = 'EGP')
    or (category.market = 'International' and currency in ('EGP', 'USD', 'SAR'))) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'packages:' || workspace_id::text || ':' || package_id::text || ':' || duration_days::text || ':' || tier_rank::text, 0));
  select o.* into offer from public.package_offers o
    where o.workspace_id = publish_package_version_with_description.workspace_id and o.package_id = publish_package_version_with_description.package_id
      and o.duration_days = publish_package_version_with_description.duration_days and o.tier_rank = publish_package_version_with_description.tier_rank for update;
  if not found then
    insert into public.package_offers(workspace_id,package_id,duration_days,duration_months,tier_rank)
      values (workspace_id,package_id,duration_days,duration_months,tier_rank) returning * into offer;
  end if;
  if offer.duration_months is distinct from duration_months then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select v.id into result from public.package_versions v where v.id = offer.current_version_id
    and v.workspace_id = offer.workspace_id and v.offer_id = offer.id
    and v.name_ar = publish_package_version_with_description.name_ar and v.name_en = publish_package_version_with_description.name_en
    and v.description_ar = publish_package_version_with_description.description_ar and v.description_en = publish_package_version_with_description.description_en
    and v.price_minor = publish_package_version_with_description.price_minor and v.currency = publish_package_version_with_description.currency
    and v.commission_rate_bp = publish_package_version_with_description.commission_rate_bp
    and v.duration_days = offer.duration_days and v.duration_months is not distinct from offer.duration_months
    and v.market is not distinct from category.market and v.type is not distinct from category.type;
  if result is not null then return result; end if;
  select coalesce(max(v.version),0)+1 into next_version from public.package_versions v where v.offer_id = offer.id;
  insert into public.package_versions(workspace_id,offer_id,version,name_ar,name_en,description_ar,description_en,
    price_minor,currency,commission_rate_bp,duration_days,duration_months,published_by)
  values (offer.workspace_id,offer.id,next_version,name_ar,name_en,description_ar,description_en,
    price_minor,currency,commission_rate_bp,offer.duration_days,offer.duration_months,auth.uid()) returning id into result;
  update public.package_offers o set current_version_id = result where o.id = offer.id;
  return result;
end $$;
alter function public.publish_package_version_with_description(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer,text,text) owner to postgres;
revoke all on function public.publish_package_version_with_description(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.publish_package_version_with_description(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer,text,text)
  to authenticated;

-- Preserve the prior signature as a compatibility wrapper. It creates a version with empty descriptions.
create or replace function public.publish_package_version(
  workspace_id uuid, package_id uuid, duration_months smallint, duration_days integer,
  tier_rank smallint, name_ar text, name_en text, price_minor bigint, currency text,
  commission_rate_bp integer
) returns uuid language sql security definer set search_path = '' as $$
  select public.publish_package_version_with_description(workspace_id, package_id, duration_months, duration_days,
    tier_rank, name_ar, name_en, price_minor, currency, commission_rate_bp, '', '')
$$;
alter function public.publish_package_version(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer) owner to postgres;
revoke all on function public.publish_package_version(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.publish_package_version(uuid,uuid,smallint,integer,smallint,text,text,bigint,text,integer)
  to authenticated;

create or replace view public.package_versions_safe
with (security_invoker = true) as
  select workspace_id,id,offer_id,version,name_ar,name_en,price_minor::text as price_minor,
    currency,duration_days,duration_months,published_at,published_by,market,type,description_ar,description_en
  from public.package_versions;
revoke all on public.package_versions_safe from public, anon, authenticated, service_role;
grant select on public.package_versions_safe to authenticated;
grant select (description_ar,description_en) on public.package_versions to authenticated;

create or replace function public.registration_link_package_description(token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if token is null or token !~ '^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$' then return '{"status":"invalid"}'::jsonb; end if;
  select jsonb_build_object('status','ok','name_ar',v.name_ar,'name_en',v.name_en,
    'description_ar',v.description_ar,'description_en',v.description_en)
    into result from public.registration_links l join public.package_versions v
      on v.workspace_id=l.workspace_id and v.id=l.package_version_id
    where l.token_hash=encode(extensions.digest(token,'sha256'),'hex')
      and app_private.registration_link_is_valid(l.expires_at,l.opened_at,l.consumed_at,statement_timestamp());
  return coalesce(result,'{"status":"invalid"}'::jsonb);
end $$;
alter function public.registration_link_package_description(text) owner to postgres;
revoke all on function public.registration_link_package_description(text) from public,anon,authenticated,service_role;
grant execute on function public.registration_link_package_description(text) to anon,authenticated;

create table if not exists public.po_priority_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null check (char_length(event_key) between 3 and 240),
  read_at timestamptz not null default now(),
  primary key (user_id,event_key)
);
alter table public.po_priority_reads enable row level security;
alter table public.po_priority_reads force row level security;
revoke all on public.po_priority_reads from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.po_priority_reads to authenticated;
drop policy if exists po_priority_reads_owner on public.po_priority_reads;
create policy po_priority_reads_owner on public.po_priority_reads for all to authenticated
  using (user_id = auth.uid() and coalesce(app_private.is_platform_owner(),false))
  with check (user_id = auth.uid() and coalesce(app_private.is_platform_owner(),false));

create or replace function app_private.po_priority_source()
returns table(event_key text,kind text,workspace_id uuid,workspace_name text,created_at timestamptz,quantity integer,href text)
language sql stable security definer set search_path = '' as $$
  select 'fx:'||s.workspace_id::text||':'||s.source_currency||':'||s.target_currency,
    'fx_pending',s.workspace_id,w.name,min(s.transaction_at),count(*)::integer,
    '/reports?workspace='||s.workspace_id::text
  from app_private.package_reporting_fx_snapshots s join public.workspaces w on w.id=s.workspace_id
  where s.status='pending' group by s.workspace_id,s.source_currency,s.target_currency,w.name
  union all
  select 'registration:'||c.workspace_id::text,'registration',c.workspace_id,w.name,min(c.created_at),count(*)::integer,
    '/registration-approvals?workspace='||c.workspace_id::text
  from public.clients c join public.workspaces w on w.id=c.workspace_id
  where c.approval_state='pending-approval' and c.deactivated_at is null group by c.workspace_id,w.name
  union all
  select 'capacity:'||w.id::text,'capacity',w.id,w.name,w.created_at,count(*)::integer,
    '/workspaces?workspace='||w.id::text
  from public.workspaces w
  cross join lateral public.po_workspace_capacity(w.id) cap_read
  cross join lateral jsonb_array_elements(cap_read->'seats') seat
  where cap_read->>'status'='ok' and seat->>'limit' is not null
    and (seat->>'used')::integer >= (seat->>'limit')::integer
  group by w.id,w.name,w.created_at
  union all
  select 'payroll:'||s.effective_month::text,'payroll',null::uuid,'Platform',min(s.created_at),count(*)::integer,'/payroll'
  from public.p7_payroll_snapshots s
  where s.version=(select max(s2.version) from public.p7_payroll_snapshots s2 where s2.employee_id=s.employee_id and s2.effective_month=s.effective_month)
    and not exists(select 1 from public.p7_payroll_approvals a where a.employee_id=s.employee_id and a.effective_month=s.effective_month and a.snapshot_id=s.id)
  group by s.effective_month
  union all
  select 'overdue:'||i.workspace_id::text,'overdue',i.workspace_id,w.name,
    min(((case when i.renewal_id is not null or s.kind='renewal' then i.due_on when i.seq=1 or a.activated_at is null then null else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end)::timestamptz)),count(*)::integer,
    '/payments?workspace='||i.workspace_id::text
  from public.subscription_installments i join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
  join public.clients c on c.workspace_id=i.workspace_id and c.id=s.client_id and c.deletion_state='active'
  join public.workspaces w on w.id=i.workspace_id
  left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) pe on true
  left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  where coalesce(pe.kind='collection',false)=false and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
    and (case when i.renewal_id is not null or s.kind='renewal' then i.due_on when i.seq=1 or a.activated_at is null then null else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end)
      < (statement_timestamp() at time zone 'Africa/Cairo')::date
  group by i.workspace_id,w.name
  union all
  select 'release:'||r.id::text,'release',null::uuid,'Platform',r.publish_at,1,'/studio/releases'
  from public.po_releases r where r.status='scheduled' and r.publish_at>now()
$$;
alter function app_private.po_priority_source() owner to postgres;
revoke all on function app_private.po_priority_source() from public,anon,authenticated,service_role;

create or replace function public.po_read_priorities(p_limit integer default 25, p_cursor text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    'workspace_name',workspace_name,'created_at',created_at,'quantity',quantity,'href',href,'read',is_read)
    order by rn) filter(where rn<=p_limit),'[]'::jsonb),
    (array_agg(created_at::text||'|'||event_key order by rn) filter(where rn<=p_limit))[p_limit],
    count(*)>p_limit,(select total_count from stats),(select unread_count from stats)
  into items,next_value,has_more,total,unread from numbered;
  return jsonb_build_object('status','ok','items',items,'next_cursor',case when has_more then next_value else null end,
    'total_count',coalesce(total,0),'unread_count',coalesce(unread,0));
end $$;
alter function public.po_read_priorities(integer,text) owner to postgres;
revoke all on function public.po_read_priorities(integer,text) from public,anon,authenticated,service_role;
grant execute on function public.po_read_priorities(integer,text) to authenticated;

create or replace function public.po_mark_priority_read(p_event_key text,p_is_read boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_event_key is null or char_length(p_event_key) not between 3 and 240 or p_is_read is null then return jsonb_build_object('status','invalid_input'); end if;
  if not exists (select 1 from app_private.po_priority_source() s where s.event_key=p_event_key) then
    return jsonb_build_object('status','not_found');
  end if;
  if p_is_read then
    insert into public.po_priority_reads(user_id,event_key) values(auth.uid(),p_event_key)
      on conflict(user_id,event_key) do update set read_at=excluded.read_at;
  else delete from public.po_priority_reads where user_id=auth.uid() and event_key=p_event_key; end if;
  return jsonb_build_object('status','ok');
end $$;
alter function public.po_mark_priority_read(text,boolean) owner to postgres;
revoke all on function public.po_mark_priority_read(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.po_mark_priority_read(text,boolean) to authenticated;
