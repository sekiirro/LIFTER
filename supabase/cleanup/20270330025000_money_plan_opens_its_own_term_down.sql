-- Undo of 20270330025000: both functions as 20270330002000 made them.
begin;
create or replace function public.wo_money_plan(p_workspace uuid, p_id uuid)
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

drop function if exists app_private.wo_money_upgrade_terms(uuid, uuid);
delete from supabase_migrations.schema_migrations where version = '20270330025000';
notify pgrst, 'reload schema';
commit;
