-- Apply the directory filters before counting status tabs and paging results.
drop function public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer);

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
  page_size integer default 12,
  market_filter text default null,
  payment_filter text default null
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
    or length(coalesce(search, '')) > 100
    or market_filter not in ('Egypt', 'International')
    or payment_filter not in ('single', 'installments') then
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
  ), scoped as (
    select * from links k
    where (needle is null or k.name_en ilike needle or k.name_ar ilike needle
        or k.currency ilike needle or k.market = any(coalesce(search_markets, '{}')))
      and (currency_filter is null or k.currency = currency_filter)
      and (duration_filter is null or k.duration_days = duration_filter)
      and (created_on is null or (k.created_at at time zone 'Africa/Cairo')::date = created_on)
      and (market_filter is null or k.market = market_filter)
      and (payment_filter is null or (payment_filter = 'installments') = exists (
        select 1 from public.registration_link_installments i
        where i.workspace_id = list_registration_links.workspace_id
          and i.link_id = k.id and i.seq > 1
      ))
  ), filtered as (
    select * from scoped
    where status_filter = 'all' or status = status_filter
  ), paging as (
    select count(*)::int as total,
      least(greatest(coalesce(page_number, 1), 1),
        greatest(ceil(count(*)::numeric / size)::int, 1)) as page
    from filtered
  ), ordered as (
    select f.*, row_number() over (order by
      case when sort_order = 'expiry' then f.expires_at end asc,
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
      'expired', count(*) filter (where status = 'expired')) from scoped),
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

alter function public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer,text,text) owner to postgres;
revoke all on function public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer,text,text) from public, anon, authenticated, service_role;
grant execute on function public.list_registration_links(uuid,text,text,text[],text,integer,date,text,integer,integer,text,text) to authenticated;
