-- One gym's money for its owner: the month by day and package, the payments behind it, what is still open, and one client's plan.
-- Every amount comes from app_private.money_lines and app_private.po_plan_steps, the same lines and the same instalments the Platform
-- Owner's Finance reads, so both owners and Home (wo_home_month) say the same.
-- One function is replaced: app_private.po_money_lines keeps its name, arguments and answer, and its text moves into money_lines, which can
-- also be asked for one gym. Read for one gym out of all of them it took a scan of every gym's payments.
-- Not here for a gym owner: salaries, points, refund reasons, exchange-rate entry, other gyms.

create function app_private.wo_money_allowed(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() is not null and p_workspace is not null
    and app_private.current_staff_role() in ('workspace_owner'::public.staff_role, 'platform_owner'::public.staff_role)
    and app_private.f12_u5_authorized(p_workspace, 'record_payment'), false)
$$;

-- Two offers may carry one name and differ only in length. The length is said unless the name says it already.
create function app_private.wo_pack_label(p_name text, p_days integer)
returns text language sql immutable set search_path = '' as $$
  select case when p_days is null or p_name ~* ('(^|[^0-9])' || p_days || '\s*(d|day|days)([^a-z]|$)') then p_name
    else p_name || ' · ' || p_days || case when p_days = 1 then ' day' else ' days' end end
$$;

-- Neither of the two definitions here uses parallel workers: a page asks several of these at once, and they share a small memory.
-- What money is, once: a payment on the day it was recorded, a refund on its effective day, a payment taken back in its own month not at
-- all. The gym's condition is written into the statement, so that the plan for one gym uses that gym's index.
create function app_private.money_lines(p_workspace uuid, p_from date, p_to date)
returns table (id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid,
  day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
language plpgsql stable security definer set search_path = '' set jit = off set max_parallel_workers_per_gather = 0 as $$
begin
  return query execute replace(replace($q$
  with events as materialized (
    select e.id, e.kind, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.collected_on, e.amount_minor, e.commission_minor,
      e.currency::text as currency, fx.status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.income_rates fx on e.currency <> 'EGP' and fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= $1::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < $2::timestamp at time zone 'Africa/Cairo' /*gym e*/
  ), nothing as materialized (
    select c.id as a, r.id as b from events r
    join events c on c.workspace_id = r.workspace_id and c.id = r.reverses_event_id
    where r.reverses_event_id is not null
      and date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.status is not distinct from r.status and c.rate is not distinct from r.rate))
  ), dropped as materialized (
    select a as id from nothing
    union
    select b as id from nothing
  )
  select e.id, case e.kind when 'collection' then 'in' else 'undo' end, e.workspace_id, e.subscription_id, e.obligation_id,
    e.revision, e.reverses_event_id, e.day, e.collected_on, e.amount_minor, e.commission_minor, e.currency, e.rate::numeric, e.egp,
    e.commission_minor * e.rate
  from events e
  where not exists (select 1 from dropped d where d.id = e.id)
  union all
  -- A refund uses the rate of the payment it gives back, as the report does.
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null::integer, coalesce(a.source_collection_event_id, a.source_upgrade_id),
    a.effective_on, null::date, a.amount_minor, a.commission_minor, a.currency::text, r.rate::numeric, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.income_rates fx
    on a.currency <> 'EGP' and fx.workspace_id = a.workspace_id and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= $1 and a.effective_on < $2 /*gym a*/
  $q$, '/*gym e*/', case when p_workspace is null then '' else format('and e.workspace_id = %L', p_workspace) end),
    '/*gym a*/', case when p_workspace is null then '' else format('and a.workspace_id = %L', p_workspace) end)
  using p_from, p_to;
end $$;

create or replace function app_private.po_money_lines(p_from date, p_to date)
returns table (id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid,
  day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
language sql stable security definer set search_path = '' set jit = off as $$
  select * from app_private.money_lines(null, p_from, p_to)
$$;

-- The gym's lines with the package each of them belongs to: an upgrade counts for the package it moved to, a renewal for its own.
create function app_private.wo_money_rows(p_workspace uuid, p_from date, p_to date)
returns table (id uuid, kind text, subscription_id uuid, obligation_id uuid, source_id uuid, day date, paid_on date, amount_minor bigint,
  commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric, upgrade_id uuid, pack uuid, pack_name text)
language sql stable security definer set search_path = '' set jit = off as $$
  -- A gym has a few packages and thousands of payments: the names are made once each.
  with named as materialized (
    select v.id, app_private.wo_pack_label(v.name_en, v.duration_days) as label from public.package_versions v where v.workspace_id = p_workspace
  )
  select l.id, l.kind, l.subscription_id, l.obligation_id, l.source_id, l.day, l.paid_on, l.amount_minor, l.commission_minor, l.currency,
    l.rate, l.egp, l.share_egp, u.id, v.offer_id,
    n.label
  from app_private.money_lines(p_workspace, p_from, p_to) l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
    and u.id = case when l.kind = 'back' then l.source_id else l.id end
  left join public.subscription_installments i on i.workspace_id = l.workspace_id and i.id = l.obligation_id
  left join public.subscription_renewals r on r.workspace_id = l.workspace_id and r.id = i.renewal_id
  left join public.package_versions v on v.workspace_id = l.workspace_id
    and v.id = coalesce(u.package_version_id, r.package_version_id, s.package_version_id)
  left join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id
  left join named n on n.id = coalesce(o.current_version_id, v.id)
$$;

-- A name as people type it: without marks, one kind of ya and ta marbuta.
create function app_private.wo_money_needle(p_text text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(
    replace(replace(replace(replace(replace(lower(normalize(coalesce(p_text, ''), NFKC)), 'ى', 'ي'), 'ة', 'ه'), 'أ', 'ا'), 'إ', 'ا'), 'آ', 'ا'),
    '\s+', ' ', 'g')), '')
$$;

-- ---------------------------------------------------------------- the month
-- Pounds are rounded on the running total, day after day and package after package, so that every sum on the page (a day, a package,
-- the month) is made of the same whole piastres and the month is exactly the one Home shows.
create function public.wo_money_month(p_workspace uuid, p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  this_month date := date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date;
  m date := coalesce(p_month, date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date);
  oldest date;
  earlier boolean;
  answer jsonb;
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  oldest := (this_month - interval '24 months')::date;
  if not isfinite(m) or extract(day from m) <> 1 or m > this_month or m < oldest then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  -- Nothing before it: no earlier month. Something: a quiet month before is 0.
  earlier := exists (select 1 from app_private.income_events e where e.workspace_id = p_workspace and e.kind in ('collection', 'correction_reversal')
      and e.recorded_at < m::timestamp at time zone 'Africa/Cairo')
    or exists (select 1 from public.refund_allocation_events a where a.workspace_id = p_workspace and a.effective_on < m);

  with rows as materialized (
    select l.*, date_trunc('month', l.day::timestamp)::date as mon
    from app_private.wo_money_rows(p_workspace, (m - interval '1 month')::date, (m + interval '1 month')::date) l
    where l.day <= today
  ), sums as materialized (
    select r.day, r.pack,
      coalesce(sum(r.egp), 0) as net, coalesce(sum(-r.egp) filter (where r.kind = 'back'), 0) as back,
      coalesce(sum(r.share_egp), 0) as share, coalesce(sum(-r.share_egp) filter (where r.kind = 'back'), 0) as share_back
    from rows r where r.mon = m group by r.day, r.pack
  ), running as (
    select s.day, s.pack,
      round(sum(s.net) over w)::bigint as net, round(sum(s.back) over w)::bigint as back,
      round(sum(s.share) over w)::bigint as share, round(sum(s.share_back) over w)::bigint as share_back
    from sums s window w as (order by s.day, s.pack rows unbounded preceding)
  ), cells as materialized (
    select r.day, r.pack,
      r.net - coalesce(lag(r.net) over w, 0) as net, r.back - coalesce(lag(r.back) over w, 0) as back,
      r.share - coalesce(lag(r.share) over w, 0) as share, r.share_back - coalesce(lag(r.share_back) over w, 0) as share_back
    from running r window w as (order by r.day, r.pack)
  ), before_packs as (
    select q.pack, round(sum(q.net) over w)::bigint - coalesce(round(sum(q.net) over w - q.net)::bigint, 0) as minor
    from (select r.pack, coalesce(sum(r.egp), 0) as net from rows r where r.mon = (m - interval '1 month')::date group by r.pack) q
    window w as (order by q.pack rows unbounded preceding)
  ), before_days as (
    select d.day, round(sum(d.net) over w)::bigint - round(sum(d.net) over w - d.net)::bigint as minor
    from (select g.d::date as day, coalesce(sum(r.egp), 0) as net
      from generate_series((m - interval '1 month')::date, (m - interval '1 day')::date, interval '1 day') g(d)
      left join rows r on r.day = g.d::date group by g.d::date) d
    window w as (order by d.day rows unbounded preceding)
  ), packs as (
    select r.pack as id, max(r.pack_name) as name from rows r
    where r.mon in (m, (m - interval '1 month')::date) and r.pack is not null group by r.pack
  )
  select jsonb_build_object(
    'status', 'ok', 'today', today, 'month', to_char(m, 'YYYY-MM'),
    'up_to', case when m = this_month then extract(day from today)::integer else extract(day from (m + interval '1 month - 1 day'))::integer end,
    'length', extract(day from (m + interval '1 month - 1 day'))::integer,
    'packs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name, p.id) from packs p), '[]'::jsonb),
    -- day, package, what clients paid, LIFTER's share of it
    'cells', coalesce((select jsonb_agg(jsonb_build_array(extract(day from c.day)::integer, c.pack, (c.net + c.back)::text, (c.share + c.share_back)::text)
      order by c.day, c.pack) from cells c where c.net + c.back <> 0 or c.share + c.share_back <> 0), '[]'::jsonb),
    -- day, package, what went back, what LIFTER gave back with it
    'backs', coalesce((select jsonb_agg(jsonb_build_array(extract(day from c.day)::integer, c.pack, c.back::text, c.share_back::text)
      order by c.day, c.pack) from cells c where c.back <> 0 or c.share_back <> 0), '[]'::jsonb),
    'unrated', coalesce((select jsonb_agg(jsonb_build_object('currency', u.currency, 'amount_minor', u.minor::text, 'count', u.many) order by u.currency)
      from (select r.currency, sum(r.amount_minor)::bigint as minor, count(*)::integer as many from rows r where r.mon = m and r.rate is null group by r.currency) u), '[]'::jsonb),
    'before', case when earlier then jsonb_build_object(
      'month', to_char(m - interval '1 month', 'YYYY-MM'),
      'total', (select coalesce(sum(d.minor), 0)::bigint::text from before_days d),
      'packs', coalesce((select jsonb_object_agg(p.pack, p.minor::text) from before_packs p where p.pack is not null), '{}'::jsonb),
      'paid', (select (coalesce(round(sum(r.egp)), 0) + coalesce(round(sum(-r.egp) filter (where r.kind = 'back')), 0))::bigint::text from rows r where r.mon < m),
      'days', (select jsonb_agg(d.minor::text order by d.day) from before_days d)) end
  ) into answer;
  return answer;
end $$;

-- The months somebody can go to, 24 back, with what was collected in each and what clients paid before refunds. Asked after the page is there.
create function public.wo_money_months(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  this_month date := date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date;
  answer jsonb;
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  with sums as materialized (
    select date_trunc('month', l.day::timestamp)::date as mon, sum(l.egp) as net, sum(-l.egp) filter (where l.kind = 'back') as back
    from app_private.money_lines(p_workspace, (this_month - interval '24 months')::date, (this_month + interval '1 month')::date) l
    where l.day <= today group by 1
  )
  select jsonb_build_object('status', 'ok', 'months', jsonb_agg(jsonb_build_array(to_char(g.d, 'YYYY-MM'), coalesce(round(x.net), 0)::bigint::text,
      (coalesce(round(x.net), 0) + coalesce(round(x.back), 0))::bigint::text) order by g.d desc)) into answer
  from generate_series(coalesce((select min(mon) from sums), this_month), this_month, interval '1 month') g(d)
  left join sums x on x.mon = g.d::date;
  return answer;
end $$;

-- ---------------------------------------------------- the payments behind it
create function public.wo_money_lines(p_workspace uuid, p_month date, p_day integer default null, p_pack uuid default null,
  p_search text default null, p_page integer default 1, p_size integer default 20, p_asked uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  needle text := app_private.wo_money_needle(left(p_search, 80));
  answer jsonb;
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 or (p_day is not null and p_day not between 1 and 31)
    or p_page is null or p_page not between 1 and 10000 or p_size is null or p_size not between 1 and 50 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  with matched as materialized (
    select l.*, s.client_id, coalesce(nullif(btrim(c.name), ''), c.client_code) as client, c.username_normalized as username,
      coalesce(u.recorded_at, e.recorded_at) as recorded_at
    from app_private.wo_money_rows(p_workspace, p_month, (p_month + interval '1 month')::date) l
    join public.subscriptions s on s.workspace_id = p_workspace and s.id = l.subscription_id
    join public.clients c on c.workspace_id = p_workspace and c.id = s.client_id
    left join public.subscription_upgrades u on l.kind <> 'back' and u.workspace_id = p_workspace and u.id = l.upgrade_id
    left join public.payment_events e on l.kind <> 'back' and e.workspace_id = p_workspace and e.id = l.id
    where l.day <= today and (p_day is null or extract(day from l.day) = p_day) and (p_pack is null or l.pack = p_pack)
      and (needle is null or position(needle in app_private.wo_money_needle(c.name || ' ' || coalesce(c.username_normalized, '') || ' ' || c.client_code)) > 0)
  ), numbered as materialized (
    -- The newest first; within one day the money that went back first, for it is what surprises.
    select x.*, row_number() over (order by x.day desc, (x.kind = 'in'), x.recorded_at desc nulls last, x.id) as rn from matched x
  ), shown as materialized (
    select n.* from numbered n
    where n.rn > (p_page - 1) * p_size and n.rn <= p_page * p_size or (p_asked is not null and p_page = 1 and p_asked in (n.id, n.obligation_id))
  ), steps as materialized (
    select x.* from app_private.po_plan_steps(coalesce((select array_agg(distinct w.subscription_id) from shown w), '{}'::uuid[])) x
  )
  select jsonb_build_object('status', 'ok', 'page', p_page, 'size', p_size,
    'count', (select count(*) from matched), 'paid_count', (select count(*) from matched x where x.kind = 'in'),
    'paid_minor', (select coalesce(round(sum(x.egp)), 0)::bigint::text from matched x where x.kind = 'in'),
    'rows', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', w.id, 'kind', w.kind, 'who', coalesce(w.obligation_id, w.upgrade_id, w.id), 'client', w.client, 'username', w.username,
        'day', extract(day from w.day)::integer, 'pack', w.pack, 'pack_name', w.pack_name,
        'minor', abs(w.amount_minor)::text, 'fee', abs(w.commission_minor)::text, 'currency', w.currency,
        'unrated', case when w.rate is null then true end,
        'up', case when w.upgrade_id is not null then true end,
        'part', case when w.kind = 'in' and p.id is not null then jsonb_build_array(p.place, p.many) end,
        'received', case when w.kind = 'in' and w.paid_on <> w.day then w.paid_on end)) order by w.rn)
      from shown w left join steps p on p.id = w.obligation_id), '[]'::jsonb)) into answer;
  return answer;
end $$;

-- --------------------------------------------------------- what is still open
-- What is still open, once, for both owners: the instalments nobody has paid yet and the day each is due. Only what sorting and adding
-- need; which payment of how many it is, and whether it can be recorded, app_private.po_plan_steps says for the rows that are shown.
create function app_private.money_open(p_workspace uuid, p_ids uuid[] default null)
returns table (id uuid, workspace_id uuid, client_id uuid, subscription_id uuid, amount_minor bigint, currency text, due_on date, began date,
  package_version_id uuid, rate_bp integer)
language plpgsql stable security definer set search_path = '' set jit = off set max_parallel_workers_per_gather = 0 as $$
begin
  return query execute replace($q$
  select x.id, x.workspace_id, s.client_id, x.subscription_id, x.amount_minor::bigint, x.currency::text,
    -- The day is the one po_plan_steps says: a renewal's own, else counted from the first day of the subscription.
    case when x.renewal_id is not null or s.kind = 'renewal' then x.due_on
      when x.seq = 1 or a.activated_at is null then null
      else (a.activated_at at time zone 'Africa/Cairo')::date + x.issued_day_offset end,
    (s.created_at at time zone 'Africa/Cairo')::date, coalesce(r.package_version_id, s.package_version_id),
    case when x.renewal_id is null then s.commission_rate_bp else x.renewal_commission_rate_bp end
  from public.subscription_installments x
  join public.subscriptions s on s.workspace_id = x.workspace_id and s.id = x.subscription_id
  left join public.subscription_activations a on a.workspace_id = x.workspace_id and a.subscription_id = x.subscription_id
  left join public.subscription_renewals r on x.renewal_id is not null and r.workspace_id = x.workspace_id and r.id = x.renewal_id
  -- Not paid: no payment that wasn't taken back again.
  where ($1 is null or x.id = any($1)) /*gym*/ and not exists (select 1 from public.payment_events e
      where e.workspace_id = x.workspace_id and e.obligation_id = x.id and e.kind = 'collection'
        and not exists (select 1 from public.payment_events u where u.workspace_id = e.workspace_id and u.reverses_event_id = e.id))
    and not exists (select 1 from public.subscription_obligation_cancellations q where q.workspace_id = x.workspace_id and q.obligation_id = x.id)
  $q$, '/*gym*/', case when p_workspace is null then '' else format('and x.workspace_id = %L', p_workspace) end) using p_ids;
end $$;
-- One gym's, sorted into late (every one whose day has come: the number Home and Priorities say), coming and without a day.
create function app_private.wo_money_open_rows(p_workspace uuid, p_ids uuid[] default null)
returns table (id uuid, client_id uuid, subscription_id uuid, amount_minor bigint, currency text, due_on date, kind text, began date,
  package_version_id uuid)
language sql stable security definer set search_path = '' set jit = off as $$
  select i.id, i.client_id, i.subscription_id, i.amount_minor, i.currency, i.due_on,
    case when i.due_on is null then 'undated' when i.due_on <= (statement_timestamp() at time zone 'Africa/Cairo')::date then 'late' else 'coming' end,
    i.began, i.package_version_id
  from app_private.money_open(p_workspace, p_ids) i
$$;
-- The rows of a page as the page draws them, in the order they were asked in.
create function app_private.wo_money_open_shown(p_workspace uuid, p_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' set jit = off as $$
  with asked as materialized (
    select o.*, w.at from unnest(p_ids) with ordinality w(id, at) join app_private.wo_money_open_rows(p_workspace, p_ids) o on o.id = w.id
  ), steps as materialized (
    select x.id, x.place, x.many from app_private.po_plan_steps(coalesce((select array_agg(distinct k.subscription_id) from asked k), '{}'::uuid[])) x
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('kind', k.kind, 'id', k.id,
      'client', coalesce(nullif(btrim(c.name), ''), c.client_code), 'username', c.username_normalized,
      'pack_name', app_private.wo_pack_label(v.name_en, v.duration_days), 'minor', k.amount_minor::text, 'currency', k.currency, 'due', k.due_on,
      'part', jsonb_build_array(x.place, x.many))) order by k.at), '[]'::jsonb)
  from asked k join steps x on x.id = k.id
  join public.clients c on c.workspace_id = p_workspace and c.id = k.client_id
  left join public.package_versions v on v.workspace_id = p_workspace and v.id = k.package_version_id
$$;

create function public.wo_money_open(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; answer jsonb; shown uuid[];
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  with open_rows as materialized (
    select o.*, row_number() over (partition by o.kind order by case when o.kind = 'undated' then null else o.due_on end, o.began desc, o.id) as rn
    from app_private.wo_money_open_rows(p_workspace) o
  )
  select jsonb_build_object('status', 'ok', 'today', today,
    'kinds', coalesce((select jsonb_object_agg(k.kind, k.v) from (
      select o.kind, jsonb_build_object('count', count(*), 'today', count(*) filter (where o.due_on = today),
        'sums', (select jsonb_object_agg(q.currency, q.minor::text) from (select z.currency, sum(z.amount_minor)::bigint as minor
          from open_rows z where z.kind = o.kind group by z.currency) q)) as v
      from open_rows o group by o.kind) k), '{}'::jsonb),
    'week', coalesce((select jsonb_agg(jsonb_build_array(d.due_on, d.minor::text) order by d.due_on) from (
      select o.due_on, sum(o.amount_minor)::bigint as minor from open_rows o
      where o.kind = 'coming' and o.due_on <= today + 7 and o.currency = 'EGP' group by o.due_on) d), '[]'::jsonb)),
    (select array_agg(o.id order by o.kind, o.rn) from open_rows o where o.rn <= 6) into answer, shown;
  return answer || jsonb_build_object('rows', app_private.wo_money_open_shown(p_workspace, coalesce(shown, '{}')));
end $$;

create function public.wo_money_open_page(p_workspace uuid, p_kind text, p_search text default null, p_page integer default 1, p_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare needle text := app_private.wo_money_needle(left(p_search, 80)); answer jsonb; shown uuid[];
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('late', 'coming', 'undated') or p_page is null or p_page not between 1 and 10000
    or p_size is null or p_size not between 1 and 50 then return jsonb_build_object('status', 'invalid_input'); end if;
  with matched as materialized (
    select o.*, row_number() over (order by case when o.kind = 'undated' then null else o.due_on end, o.began desc, o.id) as rn
    from app_private.wo_money_open_rows(p_workspace) o
    where o.kind = p_kind and (needle is null or exists (select 1 from public.clients c where c.workspace_id = p_workspace and c.id = o.client_id
      and position(needle in app_private.wo_money_needle(coalesce(nullif(btrim(c.name), ''), c.client_code) || ' ' || coalesce(c.username_normalized, '') || ' ' || c.client_code)) > 0))
  )
  select jsonb_build_object('status', 'ok', 'page', p_page, 'size', p_size, 'count', (select count(*) from matched),
    'sums', coalesce((select jsonb_object_agg(q.currency, q.minor::text) from (select z.currency, sum(z.amount_minor)::bigint as minor
      from matched z group by z.currency) q), '{}'::jsonb)),
    (select array_agg(o.id order by o.rn) from matched o where o.rn > (p_page - 1) * p_size and o.rn <= p_page * p_size) into answer, shown;
  return answer || jsonb_build_object('rows', app_private.wo_money_open_shown(p_workspace, coalesce(shown, '{}')));
end $$;

-- -------------------------------------------------------- one client's plan
-- p_id: an instalment, a payment, a refund line, an upgrade or the subscription itself. What belongs to another gym is not found.
create function public.wo_money_plan(p_workspace uuid, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  sub uuid; ob uuid; the_plan uuid; s public.subscriptions%rowtype; c public.clients%rowtype; state jsonb; steps jsonb; ups jsonb;
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select i.subscription_id, i.id into sub, ob from public.subscription_installments i where i.workspace_id = p_workspace and i.id = p_id;
  if sub is null then select e.subscription_id, e.obligation_id into sub, ob from public.payment_events e where e.workspace_id = p_workspace and e.id = p_id; end if;
  if sub is null then select a.subscription_id, a.obligation_id into sub, ob from public.refund_allocation_events a where a.workspace_id = p_workspace and a.id = p_id; end if;
  if sub is null then select u.subscription_id into sub from public.subscription_upgrades u where u.workspace_id = p_workspace and u.id = p_id; end if;
  if sub is null then select x.id into sub from public.subscriptions x where x.workspace_id = p_workspace and x.id = p_id; end if;
  if sub is null then return jsonb_build_object('status', 'not_found'); end if;
  select * into strict s from public.subscriptions x where x.workspace_id = p_workspace and x.id = sub;
  select * into strict c from public.clients x where x.workspace_id = p_workspace and x.id = s.client_id;
  -- The term the asked instalment belongs to; without one, the first that isn't paid, else the last.
  select x.plan into the_plan from app_private.po_plan_steps(array[sub]) x where x.id = ob;
  if the_plan is null then
    select x.plan into the_plan from app_private.po_plan_steps(array[sub]) x order by x.paid, case when x.paid then -x.seq else x.seq end limit 1;
  end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'seq', x.seq, 'n', x.place, 'of', x.many, 'minor', x.amount_minor::text,
      'fee', coalesce(case when x.paid then (select e.commission_minor from public.payment_events e where e.workspace_id = p_workspace and e.id = x.tail_id) end, x.commission_minor)::text,
      'currency', x.currency, 'due', x.due_on, 'received', x.paid_on,
      'on', case when x.paid then (select (e.recorded_at at time zone 'Africa/Cairo')::date from public.payment_events e where e.workspace_id = p_workspace and e.id = x.tail_id) end,
      'back', (select nullif(sum(-a.amount_minor), 0)::text from public.refund_allocation_events a where a.workspace_id = p_workspace and a.source_collection_event_id = x.tail_id),
      'payable', case when x.payable then true end, 'revision', x.revision, 'tail', x.tail_id)) order by x.place), '[]'::jsonb)
    into steps from app_private.po_plan_steps(array[sub]) x where x.plan = the_plan;
  -- What was added to move to a bigger package belongs to the first purchase.
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', u.id, 'name', app_private.wo_pack_label(v.name_en, v.duration_days), 'minor', u.additional_payment_minor::text, 'fee', u.commission_minor::text,
      'currency', u.currency, 'on', (u.recorded_at at time zone 'Africa/Cairo')::date,
      'back', (select nullif(sum(-a.amount_minor), 0)::text from public.refund_allocation_events a where a.workspace_id = p_workspace and a.source_upgrade_id = u.id)))
      order by u.expected_revision), '[]'::jsonb)
    into ups from public.subscription_upgrades u join public.package_versions v on v.workspace_id = u.workspace_id and v.id = u.package_version_id
    where u.workspace_id = p_workspace and u.subscription_id = sub and the_plan is not distinct from sub;
  state := app_private.f13_project_entitlement(p_workspace, sub, today);
  return jsonb_strip_nulls(jsonb_build_object('status', 'ok', 'today', today, 'sub', sub, 'client_id', c.id,
    'client', coalesce(nullif(btrim(c.name), ''), c.client_code), 'username', c.username_normalized,
    'pack', coalesce((select app_private.wo_pack_label(v.name_en, v.duration_days) from public.package_versions v where v.workspace_id = p_workspace and v.id = app_private.subscription_current_version(p_workspace, sub, today)),
      (select app_private.wo_pack_label(v.name_en, v.duration_days) from public.package_versions v where v.workspace_id = p_workspace and v.id = s.package_version_id)),
    'state', state ->> 'status', 'until', (state ->> 'effective_end_exclusive')::date - 1,
    'began', (s.created_at at time zone 'Africa/Cairo')::date, 'steps', steps, 'ups', ups));
end $$;

do $$ declare f text; begin
  foreach f in array array['public.wo_money_month(uuid, date)', 'public.wo_money_months(uuid)', 'public.wo_money_lines(uuid, date, integer, uuid, text, integer, integer, uuid)',
    'public.wo_money_open(uuid)', 'public.wo_money_open_page(uuid, text, text, integer, integer)', 'public.wo_money_plan(uuid, uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['app_private.wo_money_allowed(uuid)', 'app_private.money_lines(uuid, date, date)', 'app_private.po_money_lines(date, date)', 'app_private.wo_money_rows(uuid, date, date)', 'app_private.wo_money_needle(text)', 'app_private.wo_pack_label(text, integer)',
    'app_private.money_open(uuid, uuid[])', 'app_private.wo_money_open_rows(uuid, uuid[])', 'app_private.wo_money_open_shown(uuid, uuid[])'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
