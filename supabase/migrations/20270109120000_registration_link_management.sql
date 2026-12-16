-- Registration Links management: idempotent issuance and a server-paginated list.
-- Additive. Token storage, lifecycle rules, limits and existing grants are unchanged.

create table app_private.registration_link_requests (
  actor_id uuid not null,
  request_key uuid not null,
  workspace_id uuid not null,
  link_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, request_key),
  foreign key (workspace_id, link_id)
    references public.registration_links (workspace_id, id) on delete cascade
);
alter table app_private.registration_link_requests enable row level security;
alter table app_private.registration_link_requests force row level security;
revoke all on app_private.registration_link_requests from public, anon, authenticated, service_role;

-- One request key issues at most one link. A replay is refused: the raw token
-- is never stored, so the first address cannot be returned a second time.
create function public.issue_registration_link_once(
  workspace_id uuid,
  package_version_id uuid,
  token_hash text,
  installments jsonb,
  upfront_amount_minor text,
  total_payment_count integer,
  request_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  -- Authorization precedes any duplicate disclosure.
  if auth.uid() is null or workspace_id is null
    or not app_private.has_workspace_access(workspace_id, 'generate_registration_link') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if request_key is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- Same lock the issuer takes, so concurrent replays serialize here.
  perform pg_advisory_xact_lock(hashtextextended('registration-links:' || auth.uid()::text, 0));
  if exists (
    select 1 from app_private.registration_link_requests r
    where r.actor_id = auth.uid() and r.request_key = issue_registration_link_once.request_key
  ) then
    raise exception 'duplicate_request' using errcode = '22023';
  end if;
  if upfront_amount_minor is null then
    result_id := public.issue_registration_link(
      workspace_id, package_version_id, token_hash, installments);
  else
    result_id := public.issue_flexible_registration_link(
      workspace_id, package_version_id, token_hash,
      upfront_amount_minor, total_payment_count, installments);
  end if;
  insert into app_private.registration_link_requests (actor_id, request_key, workspace_id, link_id)
    values (auth.uid(), issue_registration_link_once.request_key,
      issue_registration_link_once.workspace_id, result_id);
  return result_id;
end $$;

create function public.list_registration_links(
  workspace_id uuid,
  status_filter text default 'all',
  search text default '',
  search_markets text[] default '{}',
  currency_filter text default null,
  duration_filter integer default null,
  created_on date default null,
  sort_order text default 'newest',
  page_number integer default 1,
  page_size integer default 12
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  see_commission boolean;
  needle text;
  size integer := least(greatest(coalesce(page_size, 12), 1), 50);
  result jsonb;
begin
  if auth.uid() is null or workspace_id is null
    or not app_private.has_workspace_access(workspace_id, 'generate_registration_link')
    or not exists (select 1 from public.workspaces w where w.id = list_registration_links.workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if status_filter is null or status_filter not in ('all','valid','opened','consumed','expired')
    or sort_order is null or sort_order not in ('newest','oldest','expiry')
    or length(coalesce(search, '')) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  see_commission := app_private.is_platform_owner()
    or app_private.current_staff_role() = 'workspace_owner'::public.staff_role;
  needle := nullif(btrim(coalesce(search, '')), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with links as (
    select l.id, l.package_version_id, l.created_at, l.expires_at, l.opened_at, l.consumed_at,
      l.price_minor, l.currency, l.duration_days, l.commission_rate_bp,
      v.name_en, v.name_ar, v.market, o.tier_rank,
      case when l.opened_at < l.expires_at
        then greatest(l.expires_at, l.opened_at + interval '30 minutes')
        else l.expires_at end as valid_until,
      case
        when l.consumed_at is not null then 'consumed'
        when not app_private.registration_link_is_valid(l.expires_at, l.opened_at, l.consumed_at, now()) then 'expired'
        when l.opened_at is null then 'valid'
        else 'opened' end as status
    from public.registration_links l
    join public.package_versions v on v.workspace_id = l.workspace_id and v.id = l.package_version_id
    join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id
    where l.workspace_id = list_registration_links.workspace_id
  ), filtered as (
    select * from links k
    where (status_filter = 'all' or k.status = status_filter)
      and (needle is null or k.name_en ilike needle or k.name_ar ilike needle
        or k.market = any(coalesce(search_markets, '{}')))
      and (currency_filter is null or k.currency = currency_filter)
      and (duration_filter is null or k.duration_days = duration_filter)
      and (created_on is null or (k.created_at at time zone 'Africa/Cairo')::date = created_on)
  ), paging as (
    select count(*)::int as total,
      least(greatest(coalesce(page_number, 1), 1),
        greatest(ceil(count(*)::numeric / size)::int, 1)) as page
    from filtered
  ), ordered as (
    select f.*, row_number() over (order by
      case when sort_order = 'expiry' then f.valid_until end asc,
      case when sort_order = 'oldest' then f.created_at end asc,
      case when sort_order = 'newest' then f.created_at end desc,
      f.id desc) as position
    from filtered f
  ), page_rows as (
    select r.* from ordered r, paging p
    where r.position > (p.page - 1) * size and r.position <= p.page * size
  )
  select jsonb_build_object(
    'now', now(),
    'total', p.total,
    'page', p.page,
    'page_size', size,
    'counts', (select jsonb_build_object(
      'all', count(*),
      'valid', count(*) filter (where status = 'valid'),
      'opened', count(*) filter (where status = 'opened'),
      'consumed', count(*) filter (where status = 'consumed'),
      'expired', count(*) filter (where status = 'expired')) from links),
    'currencies', coalesce((select jsonb_agg(currency order by currency)
      from (select distinct currency from links) c), '[]'::jsonb),
    'durations', coalesce((select jsonb_agg(duration_days order by duration_days)
      from (select distinct duration_days from links) d), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'package_version_id', r.package_version_id,
        'name_en', r.name_en,
        'name_ar', r.name_ar,
        'market', r.market,
        'tier_rank', r.tier_rank,
        'duration_days', r.duration_days,
        'price_minor', r.price_minor::text,
        'currency', r.currency,
        'created_at', r.created_at,
        'expires_at', r.expires_at,
        'valid_until', r.valid_until,
        'opened_at', r.opened_at,
        'consumed_at', r.consumed_at,
        'status', r.status,
        'commission_rate_bp', case when see_commission then r.commission_rate_bp end,
        'installments', coalesce((select jsonb_agg(jsonb_build_object(
            'seq', i.seq, 'amount_minor', i.amount_minor::text, 'due_offset_days', i.due_offset_days)
            order by i.seq)
          from public.registration_link_installments i
          where i.workspace_id = list_registration_links.workspace_id and i.link_id = r.id), '[]'::jsonb)
      ) order by r.position) from page_rows r), '[]'::jsonb)
  ) into result from paging p;
  return result;
end $$;

alter function public.issue_registration_link_once(uuid,uuid,text,jsonb,text,integer,uuid) owner to postgres;
alter function public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer) owner to postgres;
revoke all on function
  public.issue_registration_link_once(uuid,uuid,text,jsonb,text,integer,uuid),
  public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer)
  from public, anon, authenticated, service_role;
grant execute on function
  public.issue_registration_link_once(uuid,uuid,text,jsonb,text,integer,uuid),
  public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer)
  to authenticated;
