-- The platform owner's Workspaces page in one read: found, filtered, ordered and paged here, with one scale for all of them.
--
-- No number is worked out a second time. Money and LIFTER's part come from `po_reporting_aggregate`, seats from
-- `workspace_seat_states`, what waits for the owner from `po_priority_source`, as on Reports, Studio and Priorities.

/* ------------------------------------------------------------------ percentage */

-- What a new package of this workspace gives LIFTER. Every published package keeps its own rate for ever.
create table app_private.workspace_terms (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  commission_rate_bp integer not null check (commission_rate_bp between 0 and 10000),
  updated_by uuid references public.staff_profiles(user_id) on delete restrict,
  updated_at timestamptz not null default now()
);
alter table app_private.workspace_terms owner to postgres;
alter table app_private.workspace_terms enable row level security;
alter table app_private.workspace_terms force row level security;
create policy workspace_terms_postgres_only on app_private.workspace_terms to postgres using (true) with check (true);
revoke all on app_private.workspace_terms from public, anon, authenticated, service_role;

-- What its packages say when they all say the same, or else what was agreed for the workspace, or else 5%.
create function app_private.workspace_rate(p_workspace_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select case when min(v.commission_rate_bp) = max(v.commission_rate_bp) then min(v.commission_rate_bp) end
      from public.package_offers o join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
      where o.workspace_id = p_workspace_id and o.available),
    (select t.commission_rate_bp from app_private.workspace_terms t where t.workspace_id = p_workspace_id),
    500)
$$;
alter function app_private.workspace_rate(uuid) owner to postgres;
revoke all on function app_private.workspace_rate(uuid) from public, anon, authenticated, service_role;

/* ------------------------------------------------------------------ finding */

-- Letters that look or sound alike to somebody typing fast. `lib/platform-owner/directory.ts` folds in the same way.
create function app_private.fold_name(p_text text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(translate(
    regexp_replace(normalize(lower(coalesce(p_text, '')), nfkd), '[' || U&'\0300' || '-' || U&'\036F' || U&'\064B' || '-' || U&'\065F' || U&'\0640' || ']', '', 'g'),
    'أإآىة', 'ااايه'))
$$;
alter function app_private.fold_name(text) owner to postgres;
revoke all on function app_private.fold_name(text) from public, anon, authenticated, service_role;

/* ------------------------------------------------------------------ facts */

create type app_private.po_workspace_fact as (
  id uuid, name text, slug text, created_at timestamptz, life text, stopped_at timestamptz,
  used integer, max_clients integer, clients integer, egp_minor bigint, commission_minor bigint, pending_fx integer,
  offers integer, rate integer, rate_low integer, rate_high integer, low_minor bigint, low_currency text,
  owner_id uuid, owner_name text, owner_joined boolean, waiting jsonb, waits integer
);
-- One line for each workspace. `p_ids` null: all of them.
-- `p_money` false leaves the amounts out, so one figure that cannot be worked out does not take the whole page with it.
create function app_private.po_workspace_facts(p_ids uuid[], p_month date, p_money boolean default true)
returns setof app_private.po_workspace_fact language sql stable security definer set search_path = '' as $$
  with spaces as (
    select w.id, w.name, w.slug, w.created_at,
      case when w.archived_at is not null then 'archived' when w.suspended_at is not null then 'suspended' else 'live' end as life,
      coalesce(w.archived_at, w.suspended_at) as stopped_at
    from public.workspaces w where p_ids is null or w.id = any (p_ids)
  ), money as (
    -- Rounded per currency and then added, exactly as the reports do it.
    select (x->>'workspace_id')::uuid as workspace_id,
      sum(coalesce((x->>'converted_egp_minor')::bigint, 0))::bigint as egp_minor,
      sum(coalesce((x->>'converted_commission_egp_minor')::bigint, 0))::bigint as commission_minor,
      sum(coalesce((x->>'pending_fx_count')::integer, 0))::integer as pending_fx
    from jsonb_array_elements(case when p_money then public.po_reporting_aggregate(
      case when cardinality(p_ids) = 1 then p_ids[1] end, p_month, null)->'workspaces' else '[]'::jsonb end) x
    group by 1
  ), people as (
    select c.workspace_id, count(*)::integer as clients from public.clients c
    where c.deletion_state = 'active' and (p_ids is null or c.workspace_id = any (p_ids)) group by c.workspace_id
  ), sold as (
    select o.workspace_id, count(*)::integer as offers, min(v.commission_rate_bp) as rate_low, max(v.commission_rate_bp) as rate_high,
      -- "From": the lowest in pounds when there is one.
      (array_agg(v.price_minor order by (v.currency = 'EGP') desc, v.price_minor))[1] as low_minor,
      (array_agg(v.currency::text order by (v.currency = 'EGP') desc, v.price_minor))[1] as low_currency
    from public.package_offers o join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
    where o.available and (p_ids is null or o.workspace_id = any (p_ids)) group by o.workspace_id
  ), owners as (
    -- The one who has been there longest.
    select distinct on (m.workspace_id) m.workspace_id, m.user_id, s.display_name, u.email_confirmed_at is not null as joined
    from public.workspace_memberships m join public.staff_profiles s on s.user_id = m.user_id join auth.users u on u.id = m.user_id
    where m.revoked_at is null and s.role = 'workspace_owner' and (p_ids is null or m.workspace_id = any (p_ids))
      and not app_private.staff_is_leaving(m.user_id)
    order by m.workspace_id, m.granted_at, m.user_id
  ), asks as (
    select p.workspace_id, jsonb_agg(jsonb_build_object('kind', p.kind, 'n', p.n, 'since', p.since) order by p.place) as list, sum(p.n)::integer as n
    from (
      select s.workspace_id, k.name as kind, k.place, sum(s.quantity)::integer as n, min(s.waiting_since) as since
      from app_private.po_priority_source() s
      join (values ('registration', 'registration', 1), ('overdue', 'overdue', 2), ('fx_pending', 'fx', 3)) k(kind, name, place) on k.kind = s.kind
      where s.workspace_id is not null group by 1, 2, 3
    ) p group by p.workspace_id
  )
  select w.id, w.name, w.slug, w.created_at, w.life, w.stopped_at,
    seats.used, l.max_clients, coalesce(p.clients, 0), coalesce(m.egp_minor, 0), coalesce(m.commission_minor, 0), coalesce(m.pending_fx, 0),
    coalesce(s.offers, 0), app_private.workspace_rate(w.id), s.rate_low, s.rate_high, s.low_minor, s.low_currency,
    o.user_id, o.display_name, o.joined, coalesce(a.list, '[]'::jsonb), case when w.life = 'live' then coalesce(a.n, 0) else 0 end
  from spaces w
  cross join lateral (select count(*) filter (where x.holds)::integer as used from app_private.workspace_seat_states(w.id) x) seats
  left join public.workspace_limits l on l.workspace_id = w.id
  left join money m on m.workspace_id = w.id
  left join people p on p.workspace_id = w.id
  left join sold s on s.workspace_id = w.id
  left join owners o on o.workspace_id = w.id
  left join asks a on a.workspace_id = w.id
$$;
alter function app_private.po_workspace_facts(uuid[], date, boolean) owner to postgres;
revoke all on function app_private.po_workspace_facts(uuid[], date, boolean) from public, anon, authenticated, service_role;

-- Its colour, corners and the stamp of its logo, as they are published.
create function app_private.po_workspace_mark(p_workspace_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'color', coalesce(t.color, b.fields->>'color'), 'corner', t.corner_style, 'tone', t.background_tone,
    'logo', (select left(md5(a.object_name), 12) from app_private.branding_published_assets a
      where a.workspace_id = p_workspace_id and a.version_id = b.id and a.slot = 'logo'))
  from (select 1) one
  left join app_private.po_theme_publications t on t.workspace_id = p_workspace_id
  left join app_private.branding_current_publications c on c.workspace_id = p_workspace_id
  left join app_private.branding_published_versions b on b.workspace_id = c.workspace_id and b.id = c.version_id
$$;
alter function app_private.po_workspace_mark(uuid) owner to postgres;
revoke all on function app_private.po_workspace_mark(uuid) from public, anon, authenticated, service_role;

-- How one of them is told to the page, wherever it is asked for.
create function app_private.po_workspace_row(f app_private.po_workspace_fact) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', f.id, 'name', f.name, 'slug', f.slug, 'created_at', f.created_at, 'life', f.life, 'stopped_at', f.stopped_at,
    'used', f.used, 'limit', f.max_clients, 'clients', f.clients, 'egp_minor', f.egp_minor::text, 'commission_minor', f.commission_minor::text,
    'pending_fx', f.pending_fx, 'offers', f.offers, 'rate', f.rate, 'rate_low', f.rate_low, 'rate_high', f.rate_high,
    'low_minor', f.low_minor::text, 'low_currency', f.low_currency,
    'owner', case when f.owner_id is null then null else jsonb_build_object('id', f.owner_id, 'name', f.owner_name, 'joined', f.owner_joined) end,
    'waiting', f.waiting, 'mark', app_private.po_workspace_mark(f.id))
$$;
alter function app_private.po_workspace_row(app_private.po_workspace_fact) owner to postgres;
revoke all on function app_private.po_workspace_row(app_private.po_workspace_fact) from public, anon, authenticated, service_role;

/* ------------------------------------------------------------------ the page */

-- `p_by`: brought (LIFTER's part this month), seats, clients or age. `p_only`: waiting, full, closed, suspended, archived.
-- Every row says its place in each of the four orders, so the page can turn from one to another without asking again.
-- When there are no more than `p_all_below` altogether, all of them come, whatever was asked for: such a page never has to ask again.
create function app_private.po_workspace_list(p_by text, p_query text, p_only text, p_offset integer, p_limit integer, p_all_below integer, p_find uuid, p_money boolean) returns jsonb
-- A read this short is over before a compiled plan would be ready.
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  v_month date := date_trunc('month', statement_timestamp() at time zone 'Africa/Cairo')::date;
  v_words text[] := regexp_split_to_array(app_private.fold_name(left(coalesce(p_query, ''), 120)), '\s+');
  result jsonb;
begin
  with facts as materialized (
    select f as fact, f.*, app_private.fold_name(f.name || ' ' || f.slug || ' ' || coalesce(f.owner_name, '')) as hay,
      f.life = 'live' and f.offers = 0 as closed, f.life = 'live' and f.max_clients is not null and f.used >= f.max_clients as is_full
    from app_private.po_workspace_facts(null, v_month, p_money) f
  ), placed as materialized (
    select f.*,
      row_number() over (order by f.commission_minor desc, lower(f.name) collate "und-x-icu", f.id) as by_brought,
      row_number() over (order by (f.max_clients is null) desc, f.max_clients desc, f.used desc, lower(f.name) collate "und-x-icu", f.id) as by_seats,
      row_number() over (order by f.clients desc, lower(f.name) collate "und-x-icu", f.id) as by_clients,
      row_number() over (order by f.created_at, f.id) as by_age
    from facts f
  ), size as (select count(*) <= p_all_below as small from facts
  ), matching as (
    select p.*, case p_by when 'brought' then p.by_brought when 'seats' then p.by_seats when 'clients' then p.by_clients else p.by_age end as place,
      row_number() over (order by case p_by when 'brought' then p.by_brought when 'seats' then p.by_seats when 'clients' then p.by_clients else p.by_age end) as nth
    from placed p, size
    where size.small or case coalesce(p_only, 'live') when 'live' then p.life = 'live' when 'waiting' then p.waits > 0 when 'full' then p.is_full
        when 'closed' then p.closed else p.life = p_only end
      and not exists (select 1 from unnest(v_words) x where x <> '' and strpos(p.hay, x) = 0)
  ), start as (
    -- Where this page begins. Looking for one of them begins at the page it stands on.
    select case when size.small then 0 else coalesce((select (m.nth - 1) / p_limit * p_limit from matching m where m.id = p_find), p_offset) end as at from size
  ), page as (select m.* from matching m, size, start where size.small or m.nth > start.at and m.nth <= start.at + p_limit)
  select jsonb_build_object('status', 'ok', 'as_of', statement_timestamp(), 'today', (statement_timestamp() at time zone 'Africa/Cairo')::date,
    'month', to_char(v_month, 'YYYY-MM'), 'total', (select count(*) from matching), 'everything', (select count(*) from facts),
    'complete', (select small from size), 'offset', (select at from start), 'money', p_money,
    'counts', (select jsonb_build_object('live', count(*) filter (where life = 'live'), 'waiting', count(*) filter (where waits > 0),
        'full', count(*) filter (where is_full), 'closed', count(*) filter (where closed),
        'suspended', count(*) filter (where life = 'suspended'), 'archived', count(*) filter (where life = 'archived')) from facts),
    'commission_minor', (select coalesce(sum(commission_minor), 0)::text from facts where life = 'live'),
    -- The four largest of all live ones in each measure: one scale, whatever part of the list is being read.
    'top', (select jsonb_build_object(
        'brought', (array_agg(commission_minor order by commission_minor desc))[1:4],
        'seats', (array_agg(greatest(coalesce(max_clients, 0), used) order by greatest(coalesce(max_clients, 0), used) desc))[1:4],
        'clients', (array_agg(clients order by clients desc))[1:4],
        'since', min(created_at)) from facts where life = 'live'),
    -- The ones with the most packages: worth starting from.
    'likes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'mark', app_private.po_workspace_mark(x.id)) order by x.offers desc, x.name, x.id)
      from (select f.id, f.name, f.offers from facts f where f.life = 'live' and f.offers > 0 order by f.offers desc, f.name, f.id limit 7) x), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(app_private.po_workspace_row(p.fact) || jsonb_build_object('hay', p.hay,
        'place', jsonb_build_object('brought', p.by_brought, 'seats', p.by_seats, 'clients', p.by_clients, 'age', p.by_age)) order by p.place)
      from page p), '[]'::jsonb)) into result;
  return result;
end $$;
alter function app_private.po_workspace_list(text, text, text, integer, integer, integer, uuid, boolean) owner to postgres;
revoke all on function app_private.po_workspace_list(text, text, text, integer, integer, integer, uuid, boolean) from public, anon, authenticated, service_role;

create function public.po_workspace_directory(p_by text default 'brought', p_query text default '', p_only text default null,
  p_offset integer default 0, p_limit integer default 60, p_all_below integer default 0, p_find uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_by is null or p_by not in ('brought', 'seats', 'clients', 'age')
    or (p_only is not null and p_only not in ('waiting', 'full', 'closed', 'suspended', 'archived'))
    or p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 200
    or p_all_below is null or p_all_below not between 0 and 200 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  begin
    return app_private.po_workspace_list(p_by, p_query, p_only, p_offset, p_limit, p_all_below, p_find, true);
  exception when others then
    -- The money could not be worked out. Everything else is still true, and the page says what is missing.
    return app_private.po_workspace_list(p_by, p_query, p_only, p_offset, p_limit, p_all_below, p_find, false);
  end;
end $$;
alter function public.po_workspace_directory(text, text, text, integer, integer, integer, uuid) owner to postgres;
revoke all on function public.po_workspace_directory(text, text, text, integer, integer, integer, uuid) from public, anon, service_role;
grant execute on function public.po_workspace_directory(text, text, text, integer, integer, integer, uuid) to authenticated;
