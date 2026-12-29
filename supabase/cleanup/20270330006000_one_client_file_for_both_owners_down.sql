-- Undo of 20270330006000. The page must be the one before it.
begin;
drop function if exists public.owner_client_answers(uuid, uuid, uuid[]);
drop function if exists public.owner_client_readings(uuid, uuid, date, date);
drop function if exists public.owner_client_terms(uuid, uuid, uuid, uuid);
drop function if exists public.owner_client_file(uuid, uuid);
drop function if exists app_private.client_file_core(uuid, uuid, boolean);
drop function if exists app_private.client_weeks_for(uuid, uuid, date, date, boolean);
drop function if exists app_private.client_readings_start(uuid, uuid, date, integer);
drop function if exists app_private.client_readings(uuid, uuid, date, date, boolean);
CREATE OR REPLACE FUNCTION app_private.client_terms(ws uuid, cid uuid, today date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  core jsonb := app_private.f22_subscription_core(ws, cid); sid uuid; family uuid[]; sub public.subscriptions%rowtype; activated timestamptz; terms jsonb[]; t jsonb; e record;
  anchor timestamptz; n integer; i integer; start_on date; end_on date; base date; was date; more integer; floor_on date; prev date; result jsonb := '[]'::jsonb; ices jsonb; pays jsonb;
begin
  sid := (core->>'subscription_id')::uuid;
  if sid is null then
    select s.id into sid from public.subscriptions s where s.workspace_id = ws and s.client_id = cid and s.kind = 'initial'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id order by s.created_at desc, s.id desc limit 1;
  end if;
  select * into sub from public.subscriptions s where s.workspace_id = ws and s.id = sid;
  if not found then return result; end if;
  family := app_private.subscription_family(ws, sid);
  select a.activated_at into activated from public.subscription_activations a where a.workspace_id = ws and a.subscription_id = any(family) order by a.activated_at limit 1;
  anchor := activated;
  terms := array[jsonb_build_object('id', sid, 'how', 'first', 'version', sub.package_version_id, 'price', sub.price_minor, 'cur', sub.currency, 'since', activated,
    'start', (activated at time zone 'Africa/Cairo')::date, 'end', (activated at time zone 'Africa/Cairo')::date + sub.duration_days, 'parts', to_jsonb(family), 'was', '[]'::jsonb, 'extra', '[]'::jsonb)];
  for e in
    select 'renewal' as how, r.id, r.package_version_id as version, v.price_minor as price, v.currency::text as cur, coalesce(d.service_start_date, r.service_start_date) as start_on,
      coalesce(d.service_end_exclusive, r.service_end_exclusive) as end_on, r.recording_date as floor_on, r.recorded_at, null::bigint as pay
    from public.subscription_renewals r join public.package_versions v on v.workspace_id = r.workspace_id and v.id = r.package_version_id
    left join lateral (select x.service_start_date, x.service_end_exclusive from public.subscription_renewal_date_revisions x
      where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id order by x.revision desc limit 1) d on true
    where r.workspace_id = ws and r.subscription_id = any(family)
    union all
    select 'upgrade', u.id, u.package_version_id, u.package_price_minor, u.currency, u.service_start_date, u.service_end_exclusive, null, u.recorded_at, u.additional_payment_minor
    from public.subscription_upgrades u where u.workspace_id = ws and u.subscription_id = any(family)
    union all
    select 'dates', m.id, null, null, null, m.new_service_start_date, m.new_service_end_exclusive, null, m.recorded_at, null
    from public.subscription_manual_date_adjustments m where m.workspace_id = ws and m.subscription_id = any(family) and activated is not null
    union all
    select 'smaller', x.id, x.package_version_id, x.price_minor, x.currency, x.effective_on, null, null, x.recorded_at, null
    from public.subscription_package_changes x where x.workspace_id = ws and x.subscription_id = any(family)
    order by recorded_at, how, id
  loop
    n := cardinality(terms); t := terms[n];
    if e.how = 'renewal' then
      terms := terms || jsonb_build_object('id', e.id, 'how', 'renewal', 'version', e.version, 'price', e.price, 'cur', e.cur, 'since', anchor, 'start', e.start_on, 'end', e.end_on,
        'floor', e.floor_on, 'parts', jsonb_build_array(e.id), 'was', '[]'::jsonb, 'extra', '[]'::jsonb);
      continue;
    end if;
    -- A smaller package inside a paid term: the package and its price are others from that day on. The days stay as they are.
    if e.how = 'smaller' then
      terms[n] := t || jsonb_build_object('version', e.version, 'price', e.price, 'was', (t->'was') || jsonb_build_object('version', t->'version', 'on', e.start_on, 'smaller', true));
      continue;
    end if;
    -- From here on the dates start again from this one, as they do in the rules.
    if e.start_on is not null then anchor := e.recorded_at; end if;
    while n > 1 and (terms[n - 1]->>'start')::date >= e.start_on loop
      t := t || jsonb_build_object('parts', (terms[n - 1]->'parts') || (t->'parts'), 'was', (terms[n - 1]->'was') || (t->'was'), 'extra', (terms[n - 1]->'extra') || (t->'extra'), 'how', terms[n - 1]->'how');
      terms := terms[1:n - 2] || t; n := n - 1;
    end loop;
    if e.how = 'dates' then
      terms[n] := t || jsonb_build_object('start', e.start_on, 'end', e.end_on, 'since', anchor, 'fixed', true);
    elsif e.start_on is null or (t->>'start')::date >= e.start_on then
      terms[n] := t || jsonb_build_object('how', 'upgrade', 'version', e.version, 'price', e.price, 'cur', e.cur, 'fixed', true,
        'was', (t->'was') || jsonb_build_object('version', t->'version', 'on', (e.recorded_at at time zone 'Africa/Cairo')::date),
        'extra', (t->'extra') || jsonb_build_object('id', e.id, 'on', (e.recorded_at at time zone 'Africa/Cairo')::date, 'minor', e.pay))
        || case when e.start_on is null then '{}'::jsonb else jsonb_build_object('start', e.start_on, 'end', e.end_on, 'since', anchor) end;
    else
      terms[n] := t || jsonb_build_object('cut', e.start_on);
      terms := terms || jsonb_build_object('id', e.id, 'how', 'upgrade', 'version', e.version, 'price', e.price, 'cur', e.cur, 'since', anchor, 'start', e.start_on, 'end', e.end_on, 'fixed', true,
        'parts', '[]'::jsonb, 'was', jsonb_build_array(jsonb_build_object('version', t->'version', 'on', (e.recorded_at at time zone 'Africa/Cairo')::date)),
        'extra', jsonb_build_array(jsonb_build_object('id', e.id, 'on', (e.recorded_at at time zone 'Africa/Cairo')::date, 'minor', e.pay)));
    end if;
  end loop;

  n := cardinality(terms);
  for i in 1..n loop
    t := terms[i]; start_on := (t->>'start')::date; base := null; end_on := null;
    if start_on is not null then
      base := (t->>'end')::date;
      if not coalesce((t->>'fixed')::boolean, false) and i > 1 and greatest(start_on, prev, (t->>'floor')::date) > start_on then
        base := base + (greatest(start_on, prev, (t->>'floor')::date) - start_on); start_on := greatest(start_on, prev, (t->>'floor')::date);
      end if;
      end_on := base;
      loop
        was := end_on;
        select coalesce(sum(app_private.f13_freeze_contribution(ws, sid, f.id)), 0)::integer into more from public.subscription_freezes f
          where f.workspace_id = ws and f.subscription_id = any(family) and f.recorded_at > (t->>'since')::timestamptz and f.applied_on >= start_on and f.applied_on < end_on;
        -- Days that had already gone by when a freeze was undone stay given.
        select max((x.recorded_at at time zone 'Africa/Cairo')::date + 1) into floor_on from public.subscription_freeze_events x
          join public.subscription_freezes f on f.workspace_id = x.workspace_id and f.id = x.freeze_id
          where x.workspace_id = ws and x.subscription_id = any(family) and x.kind = 'remove' and x.recorded_at > (t->>'since')::timestamptz
            and f.applied_on >= start_on and f.applied_on < end_on and (x.recorded_at at time zone 'Africa/Cairo')::date >= start_on
            and (i = n or (x.recorded_at at time zone 'Africa/Cairo')::date < (terms[i + 1]->>'start')::date);
        end_on := greatest(base + more, coalesce(floor_on, base));
        exit when end_on = was;
      end loop;
      if t ? 'cut' then end_on := least(end_on, (t->>'cut')::date); base := least(base, end_on); end if;
      if i < n and coalesce((terms[i + 1]->>'fixed')::boolean, false) then end_on := least(end_on, greatest((terms[i + 1]->>'start')::date, start_on)); base := least(base, end_on); end if;
      if i = n and core->>'effective_end_exclusive' is not null then end_on := (core->>'effective_end_exclusive')::date; end if;
      prev := end_on;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'on', f.applied_on, 'days', f.duration_days, 'held', app_private.f13_freeze_contribution(ws, sid, f.id),
        'stopped', (select min(x.effective_on) from public.subscription_freeze_events x where x.workspace_id = ws and x.freeze_id = f.id and x.kind = 'stop'),
        'removed', exists (select 1 from public.subscription_freeze_events x where x.workspace_id = ws and x.freeze_id = f.id and x.kind = 'remove')) order by f.applied_on, f.recorded_at, f.id), '[]'::jsonb)
      into ices from public.subscription_freezes f where f.workspace_id = ws and f.subscription_id = any(family) and f.applied_on >= start_on and f.applied_on < end_on;
    select coalesce(jsonb_agg(p.j order by p.place, p.j->>'id'), '[]'::jsonb) into pays from (
      select s.seq as place, jsonb_build_object('id', s.id, 'n', s.place, 'of', s.many, 'minor', s.amount_minor, 'due', s.due_on, 'paid', s.paid_on, 'seq', s.seq,
        'booked', case when s.paid then (select (z.recorded_at at time zone 'Africa/Cairo')::date from public.payment_events z where z.id = s.tail_id) end,
        'back', coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.obligation_id = s.id), 0)) as j
      from app_private.po_plan_steps(family) s where t->'parts' ? s.plan::text
      union all
      select 1000000, jsonb_build_object('id', x->>'id', 'n', 1, 'of', 1, 'minor', (x->>'minor')::bigint, 'due', x->>'on', 'paid', x->>'on', 'seq', 0, 'booked', x->>'on', 'upgrade', true,
        'back', coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.source_upgrade_id = (x->>'id')::uuid), 0))
      from jsonb_array_elements(t->'extra') x where (x->>'minor')::bigint > 0) p;
    result := result || jsonb_build_object('id', t->'id', 'how', t->'how', 'start', start_on, 'end', end_on, 'contract', base, 'price', t->'price', 'cur', t->'cur', 'freezes', ices, 'payments', pays,
      'pack', (select jsonb_build_object('id', o.id, 'version', v.id, 'name', v.name_en, 'days', v.duration_days, 'tier', o.tier_rank) from public.package_versions v
        join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id where v.workspace_id = ws and v.id = (t->>'version')::uuid),
      'was', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', v.name_en, 'on', x->'on', 'smaller', x->'smaller'))) from jsonb_array_elements(t->'was') x
        join public.package_versions v on v.workspace_id = ws and v.id = (x->>'version')::uuid), '[]'::jsonb));
  end loop;
  return result;
end $function$;
drop function if exists app_private.client_terms_from(uuid, jsonb, integer, integer);
drop function if exists app_private.client_term_facts(uuid, uuid, date, jsonb);
delete from supabase_migrations.schema_migrations where version = '20270330006000';
commit;
