-- A client's plan on the Money pages, three repairs found in the review of wo-final-1:
-- 1. An upgrade, or money returned from one, opened the client's last term instead of the one it was added to.
-- 2. Every term carried the name of the package they are on today. `term` is what it was sold as.
-- 3. The upgrade window counted the renewal that was paid ahead as what they paid for today's package. `had` is that sum.
-- And the list of received payments says what came in another currency and has no rate yet (`paid_waiting`).
-- Both functions keep their arguments, rights and every key they had; nothing stored changes.

-- The term an upgrade was added to: the renewal running that day, recorded before it; else the first purchase.
-- The same rule as app_private.renewed_term_money.
create or replace function app_private.wo_money_upgrade_terms(p_workspace uuid, p_subscription uuid)
returns table (id uuid, plan uuid) language sql stable security definer set search_path = '' as $$
  select u.id, coalesce((select r.id from public.subscription_renewals r
      where r.workspace_id = u.workspace_id and r.subscription_id = u.subscription_id and r.recorded_at < u.recorded_at
        and coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
          and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date)
          <= (u.recorded_at at time zone 'Africa/Cairo')::date
      order by r.expected_revision desc, r.recorded_at desc limit 1), u.subscription_id)
  from public.subscription_upgrades u where u.workspace_id = p_workspace and u.subscription_id = p_subscription
$$;
alter function app_private.wo_money_upgrade_terms(uuid, uuid) owner to postgres;
revoke all on function app_private.wo_money_upgrade_terms(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.wo_money_plan(p_workspace uuid, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  sub uuid; ob uuid; up uuid; the_plan uuid; now_plan uuid; running uuid; had bigint; s public.subscriptions%rowtype; c public.clients%rowtype; state jsonb; steps jsonb; ups jsonb;
begin
  if not app_private.wo_money_allowed(p_workspace) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select i.subscription_id, i.id into sub, ob from public.subscription_installments i where i.workspace_id = p_workspace and i.id = p_id;
  if sub is null then select e.subscription_id, e.obligation_id into sub, ob from public.payment_events e where e.workspace_id = p_workspace and e.id = p_id; end if;
  if sub is null then select a.subscription_id, a.obligation_id, a.source_upgrade_id into sub, ob, up from public.refund_allocation_events a where a.workspace_id = p_workspace and a.id = p_id; end if;
  if sub is null then select u.subscription_id, u.id into sub, up from public.subscription_upgrades u where u.workspace_id = p_workspace and u.id = p_id; end if;
  if sub is null then select x.id into sub from public.subscriptions x where x.workspace_id = p_workspace and x.id = p_id; end if;
  if sub is null then return jsonb_build_object('status', 'not_found'); end if;
  select * into strict s from public.subscriptions x where x.workspace_id = p_workspace and x.id = sub;
  select * into strict c from public.clients x where x.workspace_id = p_workspace and x.id = s.client_id;
  -- The term that is open when nobody asks for another: the first that isn't paid, else the last.
  select x.plan into now_plan from app_private.po_plan_steps(array[sub]) x order by x.paid, case when x.paid then -x.seq else x.seq end limit 1;
  -- The term the asked instalment belongs to, or the asked upgrade: that has no instalment of its own.
  select x.plan into the_plan from app_private.po_plan_steps(array[sub]) x where x.id = ob;
  the_plan := coalesce(the_plan, (select t.plan from app_private.wo_money_upgrade_terms(p_workspace, sub) t where t.id = up), now_plan);
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'seq', x.seq, 'n', x.place, 'of', x.many, 'minor', x.amount_minor::text,
      'fee', coalesce(case when x.paid then (select e.commission_minor from public.payment_events e where e.workspace_id = p_workspace and e.id = x.tail_id) end, x.commission_minor)::text,
      'currency', x.currency, 'due', x.due_on, 'received', x.paid_on,
      'on', case when x.paid then (select (e.recorded_at at time zone 'Africa/Cairo')::date from public.payment_events e where e.workspace_id = p_workspace and e.id = x.tail_id) end,
      'back', (select nullif(sum(-a.amount_minor), 0)::text from public.refund_allocation_events a where a.workspace_id = p_workspace and a.source_collection_event_id = x.tail_id),
      'payable', case when x.payable then true end, 'revision', x.revision, 'tail', x.tail_id)) order by x.place), '[]'::jsonb)
    into steps from app_private.po_plan_steps(array[sub]) x where x.plan = the_plan;
  -- What was added to move to a bigger package stands with the term it was added to.
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', u.id, 'name', app_private.wo_pack_label(v.name_en, v.duration_days), 'minor', u.additional_payment_minor::text, 'fee', u.commission_minor::text,
      'currency', u.currency, 'on', (u.recorded_at at time zone 'Africa/Cairo')::date,
      'back', (select nullif(sum(-a.amount_minor), 0)::text from public.refund_allocation_events a where a.workspace_id = p_workspace and a.source_upgrade_id = u.id)))
      order by u.expected_revision), '[]'::jsonb)
    into ups from public.subscription_upgrades u join public.package_versions v on v.workspace_id = u.workspace_id and v.id = u.package_version_id
    where u.workspace_id = p_workspace and u.subscription_id = sub
      and u.id in (select t.id from app_private.wo_money_upgrade_terms(p_workspace, sub) t where t.plan is not distinct from the_plan);
  -- What they paid for the term that runs today, less what went back: a renewal paid ahead has not begun. The same rule as app_private.renewed_term_money.
  -- It is what the client has, not what an upgrade credits: after a renewal that is the first purchase alone (013 FR-038), and the offers say it.
  running := coalesce((select r.id from public.subscription_renewals r where r.workspace_id = p_workspace and r.subscription_id = sub
      and coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
        and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) <= today
    order by r.expected_revision desc, r.recorded_at desc limit 1), sub);
  select coalesce((select sum(e.amount_minor + coalesce((select sum(a.amount_minor) from public.refund_allocation_events a
        where a.workspace_id = p_workspace and a.source_collection_event_id = e.id), 0))
      from app_private.po_plan_steps(array[sub]) x join public.payment_events e on e.workspace_id = p_workspace and e.id = x.tail_id
      where x.plan = running and x.paid), 0)
    + coalesce((select sum(u.additional_payment_minor + coalesce((select sum(a.amount_minor) from public.refund_allocation_events a
        where a.workspace_id = p_workspace and a.source_upgrade_id = u.id), 0))
      from public.subscription_upgrades u join app_private.wo_money_upgrade_terms(p_workspace, sub) t on t.id = u.id
      where u.workspace_id = p_workspace and t.plan = running), 0) into had;
  state := app_private.f13_project_entitlement(p_workspace, sub, today);
  return jsonb_strip_nulls(jsonb_build_object('status', 'ok', 'today', today, 'sub', sub, 'client_id', c.id,
    'client', coalesce(nullif(btrim(c.name), ''), c.client_code), 'username', c.username_normalized,
    'pack', coalesce((select app_private.wo_pack_label(v.name_en, v.duration_days) from public.package_versions v where v.workspace_id = p_workspace and v.id = app_private.subscription_current_version(p_workspace, sub, today)),
      (select app_private.wo_pack_label(v.name_en, v.duration_days) from public.package_versions v where v.workspace_id = p_workspace and v.id = s.package_version_id)),
    -- What this term was sold as. `pack` is what they are on today.
    'term', (select app_private.wo_pack_label(v.name_en, v.duration_days) from public.package_versions v where v.workspace_id = p_workspace
      and v.id = coalesce((select r.package_version_id from public.subscription_renewals r where r.workspace_id = p_workspace and r.id = the_plan), s.package_version_id)),
    'had', had::text,
    'state', state ->> 'status', 'until', (state ->> 'effective_end_exclusive')::date - 1,
    'began', (s.created_at at time zone 'Africa/Cairo')::date, 'steps', steps, 'ups', ups));
end $$;

create or replace function public.wo_money_lines(p_workspace uuid, p_month date, p_day integer default null, p_pack uuid default null,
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
    -- Paid in another currency and without a rate yet: counted above, but in no pound.
    'paid_waiting', (select coalesce(jsonb_object_agg(q.currency, q.minor::text), '{}'::jsonb) from (select x.currency, sum(x.amount_minor)::bigint as minor
      from matched x where x.kind = 'in' and x.rate is null group by x.currency) q),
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

notify pgrst, 'reload schema';
