-- Back to 20270330014000. Files first: the pages of the gym owner ask these functions.
begin;
create or replace function app_private.po_registration_link_rows(p_workspace_id uuid)
returns table (id uuid, offer_id uuid, name_en text, name_ar text, market text, currency text, duration_days integer,
  created_at timestamptz, created_on date, valid_until timestamptz, consumed_at timestamptz, status text, split boolean,
  note text, client_name text, client_state text)
language sql stable set search_path = '' as $$
  select l.id, v.offer_id, v.name_en, v.name_ar, v.market, l.currency::text, l.duration_days, l.created_at,
    (l.created_at at time zone 'Africa/Cairo')::date,
    case when l.opened_at < l.expires_at then greatest(l.expires_at, l.opened_at + interval '30 minutes')
      else l.expires_at end,
    l.consumed_at,
    case when l.consumed_at is not null then 'consumed'
      when not app_private.registration_link_is_valid(l.expires_at, l.opened_at, l.consumed_at, now()) then 'expired'
      when l.opened_at is null then 'valid' else 'opened' end,
    exists (select 1 from public.registration_link_installments i
      where i.workspace_id = l.workspace_id and i.link_id = l.id and i.seq > 1),
    n.note, c.name, c.approval_state
  from public.registration_links l
  join public.package_versions v on v.workspace_id = l.workspace_id and v.id = l.package_version_id
  left join app_private.registration_link_notes n on n.link_id = l.id
  left join public.clients c on c.registration_link_id = l.id and c.workspace_id = l.workspace_id
  where l.workspace_id = p_workspace_id
$$;

create or replace function app_private.po_registration_link_items(p_workspace_id uuid, p_ids uuid[])
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'package_version_id', l.package_version_id, 'name_en', v.name_en, 'name_ar', v.name_ar,
      'market', v.market, 'tier_rank', o.tier_rank, 'duration_days', l.duration_days,
      'price_minor', l.price_minor::text, 'currency', l.currency, 'commission_rate_bp', l.commission_rate_bp,
      'created_at', l.created_at, 'expires_at', l.expires_at,
      'valid_until', case when l.opened_at < l.expires_at then greatest(l.expires_at, l.opened_at + interval '30 minutes')
        else l.expires_at end,
      'opened_at', l.opened_at, 'consumed_at', l.consumed_at,
      'status', case when l.consumed_at is not null then 'consumed'
        when not app_private.registration_link_is_valid(l.expires_at, l.opened_at, l.consumed_at, now()) then 'expired'
        when l.opened_at is null then 'valid' else 'opened' end,
      'note', n.note, 'by', nullif(btrim(s.display_name), ''),
      -- Someone whose personal data was released has no name left: the link then only says that it was used.
      'client', case when c.name is not null then jsonb_build_object('id', c.id, 'name', c.name, 'approval',
        case c.approval_state when 'pending-approval' then 'waiting' else c.approval_state end) end,
      'installments', (select coalesce(jsonb_agg(jsonb_build_object('seq', i.seq, 'amount_minor', i.amount_minor::text,
          'due_offset_days', i.due_offset_days) order by i.seq), '[]'::jsonb)
        from public.registration_link_installments i where i.workspace_id = l.workspace_id and i.link_id = l.id)
    ) order by a.place), '[]'::jsonb)
  from unnest(p_ids) with ordinality a(id, place)
  join public.registration_links l on l.workspace_id = p_workspace_id and l.id = a.id
  join public.package_versions v on v.workspace_id = l.workspace_id and v.id = l.package_version_id
  join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id
  left join app_private.registration_link_notes n on n.link_id = l.id
  left join public.staff_profiles s on s.user_id = l.created_by
  left join public.clients c on c.registration_link_id = l.id and c.workspace_id = l.workspace_id
$$;

create or replace function public.po_registration_links_page(p_workspace_id uuid, p_tab text default 'all', p_search text default '',
  p_markets text[] default '{}', p_payment text default null, p_market text default null, p_currency text default null,
  p_duration integer default null, p_created_on date default null, p_sort text default 'newest',
  p_page integer default 1, p_page_size integer default 10)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  size integer := least(greatest(coalesce(p_page_size, 10), 1), 50);
  needle text := nullif(btrim(coalesce(p_search, '')), '');
  links_on boolean;
  listed jsonb;
  allowed record;
  used integer;
  free_at timestamptz;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_tab is null or p_tab not in ('all', 'open', 'consumed', 'expired')
    or p_sort is null or p_sort not in ('newest', 'oldest', 'expiry')
    or char_length(coalesce(p_search, '')) > 100
    or p_market not in ('Egypt', 'International') or p_payment not in ('single', 'installments') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with links as materialized (
    select r.*, r.status in ('valid', 'opened') as open from app_private.po_registration_link_rows(p_workspace_id) r
  ), tab as (
    select * from links k where p_tab = 'all' or (p_tab = 'open' and k.open) or k.status = p_tab
  ), pool as (
    select k.*,
      p_payment is null or k.split = (p_payment = 'installments') as by_payment,
      p_market is null or k.market is not distinct from p_market as by_market,
      p_currency is null or k.currency = p_currency as by_currency,
      p_duration is null or k.duration_days = p_duration as by_duration,
      p_created_on is null or k.created_on = p_created_on as by_day
    from tab k
    where needle is null or k.name_en ilike needle or k.name_ar ilike needle or k.currency ilike needle
      or k.note ilike needle or k.client_name ilike needle or k.market = any(coalesce(p_markets, '{}'))
  ), found as (
    select * from pool where by_payment and by_market and by_currency and by_duration and by_day
  ), paging as (
    select count(*)::integer as total,
      least(greatest(coalesce(p_page, 1), 1), greatest(ceil(count(*)::numeric / size)::integer, 1)) as page from found
  ), placed as (
    select f.id, row_number() over (order by
      -- What ends next comes first; what has ended follows, the latest first.
      case when p_sort = 'expiry' then not f.open end,
      case when p_sort = 'expiry' and f.open then f.valid_until end,
      case when p_sort = 'expiry' then coalesce(f.consumed_at, f.valid_until) end desc,
      case when p_sort = 'oldest' then f.created_at end,
      f.created_at desc, f.id desc) as place
    from found f
  )
  select jsonb_build_object(
    'total', p.total, 'page', p.page, 'page_size', size,
    'pool', (select count(*) from pool),
    'first_day', (select min(created_on) from pool),
    'counts', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where open),
      'consumed', count(*) filter (where status = 'consumed'), 'expired', count(*) filter (where status = 'expired')) from links),
    'currencies', (select coalesce(jsonb_agg(x.currency order by x.currency), '[]'::jsonb)
      from (select distinct currency from tab) x),
    'durations', (select coalesce(jsonb_agg(x.duration_days order by x.duration_days), '[]'::jsonb)
      from (select distinct duration_days from tab) x),
    'facets', jsonb_build_object(
      'payment', (select jsonb_build_object('single', count(*) filter (where not split), 'installments', count(*) filter (where split))
        from pool where by_market and by_currency and by_duration and by_day),
      'market', (select coalesce(jsonb_object_agg(x.market, x.n), '{}'::jsonb) from (select market, count(*) n from pool
        where market is not null and by_payment and by_currency and by_duration and by_day group by market) x),
      'currency', (select coalesce(jsonb_object_agg(x.currency, x.n), '{}'::jsonb) from (select currency, count(*) n from pool
        where by_payment and by_market and by_duration and by_day group by currency) x),
      'duration', (select coalesce(jsonb_object_agg(x.duration_days, x.n), '{}'::jsonb) from (select duration_days, count(*) n
        from pool where by_payment and by_market and by_currency and by_day group by duration_days) x)),
    'days', (select coalesce(jsonb_object_agg(x.created_on, x.n), '{}'::jsonb) from (select created_on, count(*) n from pool
      where by_payment and by_market and by_currency and by_duration group by created_on) x),
    'items', app_private.po_registration_link_items(p_workspace_id, (select array_agg(q.id order by q.place)
      from placed q where q.place > (p.page - 1) * size and q.place <= p.page * size)),
    'next', app_private.po_registration_link_items(p_workspace_id,
      (select array[k.id] from links k where k.open order by k.valid_until, k.id limit 1)) -> 0,
    'waiting', (select count(*) from links where client_state = 'pending-approval'),
    -- The package most links sell, when that is a clear habit and not an accident.
    'most', (select o.current_version_id from (
        select m.offer_id, m.n, lead(m.n) over (order by m.n desc, m.offer_id) as second, row_number() over (order by m.n desc, m.offer_id) as place
        from (select offer_id, count(*) n from links group by offer_id) m) m
      join public.package_offers o on o.workspace_id = p_workspace_id and o.id = m.offer_id
      where m.place = 1 and m.n >= 3 and m.n > coalesce(m.second, 0) and o.available)
  ) into listed from paging p;

  links_on := app_private.workspace_feature_enabled(p_workspace_id, 'registration_links');
  select * into allowed from app_private.registration_link_limits();
  select count(*)::integer, min(l.created_at) + allowed.win into used, free_at from public.registration_links l
    where l.created_by = auth.uid() and l.created_at > now() - allowed.win;
  return listed || jsonb_build_object(
    'status', 'ok', 'now', now(),
    'can', jsonb_build_object('links', links_on, 'split', app_private.workspace_feature_enabled(p_workspace_id, 'installments')),
    'room', case when links_on then public.workspace_client_room(p_workspace_id) end,
    'allowance', jsonb_build_object('used', used, 'limit', allowed.per_actor, 'free_at', free_at));
end $$;

create or replace function public.po_issue_registration_link(p_workspace_id uuid, p_package_version_id uuid, p_token_hash text,
  p_installments jsonb, p_note text, p_request_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  written text := nullif(btrim(coalesce(p_note, '')), '');
  allowed record;
  made uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_request_key is null or char_length(written) > 120 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_installments is not null then
    if jsonb_typeof(p_installments) is distinct from 'array' then raise exception 'invalid_input' using errcode = '22023'; end if;
    if jsonb_array_length(p_installments) < 2 or p_installments->0->>'due_offset_days' is distinct from '0' then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
  end if;
  -- The lock every maker of links takes, so nothing changes between this answer and the one below.
  perform pg_advisory_xact_lock(hashtextextended('registration-links:' || auth.uid()::text, 0));
  if not exists (select 1 from app_private.registration_link_requests r
      where r.actor_id = auth.uid() and r.request_key = p_request_key) then
    select * into allowed from app_private.registration_link_limits();
    if (select count(*) from public.registration_links l
        where l.created_by = auth.uid() and l.created_at > now() - allowed.win) >= allowed.per_actor then
      raise exception 'daily_limit' using errcode = 'P0001';
    end if;
  end if;
  made := public.issue_registration_link_once(p_workspace_id, p_package_version_id, p_token_hash, p_installments,
    p_installments->0->>'amount_minor', jsonb_array_length(p_installments), p_request_key);
  if written is not null then
    insert into app_private.registration_link_notes (link_id, workspace_id, note) values (made, p_workspace_id, written);
  end if;
  return app_private.po_registration_link_items(p_workspace_id, array[made]) -> 0;
end $$;

create or replace function public.po_link_messages()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object(
    'chosen', (select c.message_id from app_private.registration_link_message_choice c where c.user_id = auth.uid()),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'ar', m.body_ar, 'en', m.body_en)
      order by m.created_at, m.id), '[]'::jsonb) from app_private.registration_link_messages m where m.user_id = auth.uid()));
end $$;

create or replace function public.po_save_link_message(p_id uuid, p_name text, p_ar jsonb, p_en jsonb)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_id is null or p_name is null or char_length(btrim(p_name)) not between 1 and 40
    or not app_private.registration_link_message_ok(p_ar) or not app_private.registration_link_message_ok(p_en) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('registration-link-messages:' || auth.uid()::text, 0));
  if not exists (select 1 from app_private.registration_link_messages m where m.id = p_id)
    and (select count(*) from app_private.registration_link_messages m where m.user_id = auth.uid()) >= 20 then
    return 'too_many';
  end if;
  insert into app_private.registration_link_messages as m (id, user_id, name, body_ar, body_en)
    values (p_id, auth.uid(), btrim(p_name), p_ar, p_en)
    on conflict (id) do update set name = excluded.name, body_ar = excluded.body_ar, body_en = excluded.body_en, updated_at = now()
      where m.user_id = auth.uid();
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  insert into app_private.registration_link_message_choice (user_id, message_id) values (auth.uid(), p_id)
    on conflict (user_id) do update set message_id = excluded.message_id;
  return 'ok';
end $$;

create or replace function public.po_choose_link_message(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
  delete from app_private.registration_link_message_choice c where c.user_id = auth.uid() and p_id is null;
  insert into app_private.registration_link_message_choice (user_id, message_id)
    select auth.uid(), m.id from app_private.registration_link_messages m where m.user_id = auth.uid() and m.id = p_id
    on conflict (user_id) do update set message_id = excluded.message_id;
end $$;

create or replace function public.po_drop_link_message(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
  delete from app_private.registration_link_messages m where m.user_id = auth.uid() and m.id = p_id;
end $$;

drop function public.owner_offers(uuid);
drop function app_private.opens_registration_links(uuid);
drop function app_private.keeps_link_messages();
drop function app_private.registration_link_makers(uuid);
delete from supabase_migrations.schema_migrations where version = '20270330015000';
notify pgrst, 'reload schema';
commit;
