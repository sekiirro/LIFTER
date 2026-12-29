-- One client's file for both owners, and a long history that is read in pieces.
-- 1. app_private.client_term_facts and client_terms_from: the text of client_terms in two parts. The first finds the terms and their dates, the
--    second writes some of them out with their payments and freezes. The payment plan and the freezes are read once instead of once for
--    every term: ten years of monthly renewals took 825 ms. client_terms puts both together and gives the same answer as before.
-- 2. app_private.client_file_core: the file itself. The newest twelve terms, further back only while something in them is still open (a payment
--    nobody received, a check-in nobody reviewed), sixty at most; the newest readings; and what all of it comes to, worked out over everything.
-- 3. owner_client_file, owner_client_terms, owner_client_readings, owner_client_answers: the doors. A Workspace Owner in a gym of their own, or
--    the Platform Owner. A trainer and Sales have no door here. What is the Platform Owner's alone is never put into an owner's answer: the
--    reason a review was refused, an objection to one, and a namesake in a gym that is not theirs.
-- No rule about dates, money, reviews or rights changes. po_client_file and po_client_answers stay as they are.

-- `core`: f22_subscription_core of this client, when the caller has it already. It is what takes longest with many renewals.
create function app_private.client_term_facts(ws uuid, cid uuid, today date, core jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sid uuid; family uuid[]; sub public.subscriptions%rowtype; activated timestamptz; terms jsonb[]; t jsonb; e record;
  anchor timestamptz; n integer; i integer; start_on date; end_on date; base date; was date; more integer; floor_on date; prev date;
  ice jsonb; ice_on date[]; ice_held integer[]; ice_at timestamptz[]; undo_on date[]; undo_at timestamptz[]; undo_day date[];
begin
  sid := (core->>'subscription_id')::uuid;
  if sid is null then
    select s.id into sid from public.subscriptions s where s.workspace_id = ws and s.client_id = cid and s.kind = 'initial'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id order by s.created_at desc, s.id desc limit 1;
  end if;
  select * into sub from public.subscriptions s where s.workspace_id = ws and s.id = sid;
  if not found then return null; end if;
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

  -- Every freeze once, with the days it gave.
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'on', f.applied_on, 'days', f.duration_days, 'held', f.held, 'stopped', f.stopped, 'removed', f.removed) order by f.applied_on, f.recorded_at, f.id), '[]'::jsonb),
      array_agg(f.applied_on), array_agg(f.held), array_agg(f.recorded_at)
    into ice, ice_on, ice_held, ice_at
  from (select z.*, app_private.f13_freeze_contribution(ws, sid, z.id) as held,
      (select min(x.effective_on) from public.subscription_freeze_events x where x.workspace_id = ws and x.freeze_id = z.id and x.kind = 'stop') as stopped,
      exists (select 1 from public.subscription_freeze_events x where x.workspace_id = ws and x.freeze_id = z.id and x.kind = 'remove') as removed
    from public.subscription_freezes z where z.workspace_id = ws and z.subscription_id = any(family)) f;
  select array_agg(f.applied_on), array_agg(x.recorded_at), array_agg((x.recorded_at at time zone 'Africa/Cairo')::date) into undo_on, undo_at, undo_day
  from public.subscription_freeze_events x join public.subscription_freezes f on f.workspace_id = x.workspace_id and f.id = x.freeze_id
  where x.workspace_id = ws and x.subscription_id = any(family) and x.kind = 'remove';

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
        was := end_on; more := 0; floor_on := null;
        if ice_on is not null then
          select coalesce(sum(f.held), 0)::integer into more from unnest(ice_on, ice_held, ice_at) f(applied_on, held, at)
            where f.at > (t->>'since')::timestamptz and f.applied_on >= start_on and f.applied_on < end_on;
        end if;
        -- Days that had already gone by when a freeze was undone stay given.
        if undo_on is not null then
          select max(x.day + 1) into floor_on from unnest(undo_on, undo_at, undo_day) x(applied_on, at, day)
            where x.at > (t->>'since')::timestamptz and x.applied_on >= start_on and x.applied_on < end_on and x.day >= start_on
              and (i = n or x.day < (terms[i + 1]->>'start')::date);
        end if;
        end_on := greatest(base + more, coalesce(floor_on, base));
        exit when end_on = was;
      end loop;
      if t ? 'cut' then end_on := least(end_on, (t->>'cut')::date); base := least(base, end_on); end if;
      if i < n and coalesce((terms[i + 1]->>'fixed')::boolean, false) then end_on := least(end_on, greatest((terms[i + 1]->>'start')::date, start_on)); base := least(base, end_on); end if;
      if i = n and core->>'effective_end_exclusive' is not null then end_on := (core->>'effective_end_exclusive')::date; end if;
      prev := end_on;
    end if;
    terms[i] := t || jsonb_build_object('from', start_on, 'until', end_on, 'contract', base);
  end loop;
  return jsonb_build_object('family', to_jsonb(family), 'terms', to_jsonb(terms), 'ice', ice);
end $$;
revoke all on function app_private.client_term_facts(uuid, uuid, date, jsonb) from public, anon, authenticated, service_role;

-- The terms from `lo` to `hi` as the page draws them. The plan is read once for all of them.
create function app_private.client_terms_from(ws uuid, facts jsonb, lo integer, hi integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with family as materialized (select array(select x::uuid from jsonb_array_elements_text(facts->'family') x) as ids
  ), steps as materialized (
    select s.plan::text as plan, s.seq as place, jsonb_build_object('id', s.id, 'n', s.place, 'of', s.many, 'minor', s.amount_minor, 'due', s.due_on, 'paid', s.paid_on, 'seq', s.seq,
      'booked', case when s.paid then (select (z.recorded_at at time zone 'Africa/Cairo')::date from public.payment_events z where z.id = s.tail_id) end,
      'back', coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.obligation_id = s.id), 0)) as j
    from family, app_private.po_plan_steps(family.ids) s
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t->'id', 'how', t->'how', 'start', t->'from', 'end', t->'until', 'contract', t->'contract', 'price', t->'price', 'cur', t->'cur',
    'freezes', coalesce((select jsonb_agg(f order by m) from jsonb_array_elements(facts->'ice') with ordinality z(f, m) where f->>'on' >= t->>'from' and f->>'on' < t->>'until'), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(p.j order by p.place, p.j->>'id') from (
      select s.place, s.j from steps s where t->'parts' ? s.plan
      union all
      select 1000000, jsonb_build_object('id', x->>'id', 'n', 1, 'of', 1, 'minor', (x->>'minor')::bigint, 'due', x->>'on', 'paid', x->>'on', 'seq', 0, 'booked', x->>'on', 'upgrade', true,
        'back', coalesce((select sum(-a.amount_minor) from public.refund_allocation_events a where a.workspace_id = ws and a.source_upgrade_id = (x->>'id')::uuid), 0))
      from jsonb_array_elements(t->'extra') x where (x->>'minor')::bigint > 0) p), '[]'::jsonb),
    'pack', (select jsonb_build_object('id', o.id, 'version', v.id, 'name', v.name_en, 'days', v.duration_days, 'tier', o.tier_rank) from public.package_versions v
      join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id where v.workspace_id = ws and v.id = (t->>'version')::uuid),
    'was', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', v.name_en, 'on', x->'on', 'smaller', x->'smaller'))) from jsonb_array_elements(t->'was') x
      join public.package_versions v on v.workspace_id = ws and v.id = (x->>'version')::uuid), '[]'::jsonb)) order by n), '[]'::jsonb)
  from jsonb_array_elements(facts->'terms') with ordinality e(t, n) where n between lo and hi
$$;
revoke all on function app_private.client_terms_from(uuid, jsonb, integer, integer) from public, anon, authenticated, service_role;

create or replace function app_private.client_terms(ws uuid, cid uuid, today date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare facts jsonb := app_private.client_term_facts(ws, cid, today, app_private.f22_subscription_core(ws, cid));
begin
  return case when facts is null then '[]'::jsonb else app_private.client_terms_from(ws, facts, 1, jsonb_array_length(facts->'terms')) end;
end $$;

-- One client's readings of some days, oldest first. What is the same for every reading of a kind is said once, in `kinds`.
create function app_private.client_readings(ws uuid, cid uuid, p_from date, p_until date, p_last boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.id, 'type', m.measurement_type, 'value', m.value, 'on', m.recorded_on, 'from', m.source_kind,
      'by', case when m.source_kind = 'manual' then m.entered_by end, 'week', m.source_assignment_id, 'stamp', m.updated_at,
      'was', (select jsonb_agg(jsonb_build_object('value', k.previous_value, 'at', k.recorded_at, 'by', k.actor_user_id) order by k.recorded_at, k.id) from app_private.progress_measurement_corrections k
        where k.workspace_id = m.workspace_id and k.measurement_id = m.id and k.previous_value is distinct from k.new_value))) order by m.recorded_on, m.id), '[]'::jsonb)
  from public.progress_measurements m
  where m.workspace_id = ws and m.client_id = cid and m.recorded_on <= p_until
    and (m.recorded_on >= p_from
      -- The newest of every kind is always there, so a measurement nobody takes any more keeps its place.
      or p_last and m.id = (select l.id from public.progress_measurements l where l.workspace_id = ws and l.client_id = cid and l.measurement_type = m.measurement_type and l.recorded_on <= p_until
        order by l.recorded_on desc, l.id desc limit 1))
$$;
revoke all on function app_private.client_readings(uuid, uuid, date, date, boolean) from public, anon, authenticated, service_role;

-- The day from which the newest `many` readings before `p_until` start, whole days only. Null: all of them fit.
create function app_private.client_readings_start(ws uuid, cid uuid, p_until date, many integer) returns date
language sql stable security definer set search_path = '' as $$
  select x.recorded_on + 1 from public.progress_measurements x where x.workspace_id = ws and x.client_id = cid and x.recorded_on <= p_until order by x.recorded_on desc offset many limit 1
$$;
revoke all on function app_private.client_readings_start(uuid, uuid, date, integer) from public, anon, authenticated, service_role;

-- Weeks as this reader may see them: why a review was refused, and an objection to one, are between LIFTER and the coach.
create function app_private.client_weeks_for(ws uuid, cid uuid, p_from date, p_until date, everything boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when everything then w.v else coalesce((select jsonb_agg(x - 'why' - 'open' order by n) from jsonb_array_elements(w.v) with ordinality e(x, n)), '[]'::jsonb) end
  from (select app_private.client_weeks(ws, cid, p_from, p_until) as v) w
$$;
revoke all on function app_private.client_weeks_for(uuid, uuid, date, date, boolean) from public, anon, authenticated, service_role;

create function app_private.client_file_core(p_workspace_id uuid, p_client_id uuid, everything boolean) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  c public.clients%rowtype; now_at timestamptz := statement_timestamp(); today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; core jsonb; life text; form jsonb; coach uuid;
  facts jsonb; n integer := 0; lo integer := 1; since date; weeks jsonb; money jsonb; readings_from date; waits_pay integer := 0; waits_review integer := 0;
begin
  select * into c from public.clients x where x.workspace_id = p_workspace_id and x.id = p_client_id and x.deletion_state = 'active';
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  core := app_private.f22_subscription_core(p_workspace_id, p_client_id);
  life := case when c.approval_state = 'pending-approval' then 'pending_approval' when c.approval_state = 'rejected' then 'rejected'
    when core->>'status' = 'active' and app_private.f23_cairo_date_start((core->>'effective_end_exclusive')::date) <= now_at + interval '72 hours' then 'expiring' else coalesce(core->>'status', 'other') end;
  facts := app_private.client_term_facts(p_workspace_id, p_client_id, today, core);
  if facts is not null then
    n := jsonb_array_length(facts->'terms');
    with family as materialized (select array(select x::uuid from jsonb_array_elements_text(facts->'family') x) as ids
    ), steps as materialized (select s.* from family, app_private.po_plan_steps(family.ids) s
    ), t as materialized (select e.t, e.n, (e.t->>'from')::date as start_on, lead((e.t->>'from')::date) over (order by e.n) as next_on from jsonb_array_elements(facts->'terms') with ordinality e(t, n)
    ), owed as (select min(t.n) as at from t join steps s on t.t->'parts' ? s.plan::text where not s.paid
    ), unseen as (
      select min(t.n) as at from public.form_assignments a
      join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
      join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
      join t on substring(a.occurrence_key from 16)::date >= t.start_on and (t.next_on is null or substring(a.occurrence_key from 16)::date < t.next_on)
      where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and not exists (select 1 from app_private.workforce_checkin_transitions x where x.workspace_id = a.workspace_id and x.assignment_id = a.id and x.status = 'Followed Up')
    ), paid as (
      -- What was received and not given back, in the currency it was paid in: the payments of every term, and what upgrades added.
      select q.cur, sum(q.minor)::bigint as minor from (
        select s.currency as cur, s.amount_minor + coalesce((select sum(a.amount_minor) from public.refund_allocation_events a where a.workspace_id = p_workspace_id and a.obligation_id = s.id), 0) as minor from steps s where s.paid
        union all
        select t.t->>'cur', (x->>'minor')::bigint + coalesce((select sum(a.amount_minor) from public.refund_allocation_events a where a.workspace_id = p_workspace_id and a.source_upgrade_id = (x->>'id')::uuid), 0)
        from t, jsonb_array_elements(t.t->'extra') x where (x->>'minor')::bigint > 0) q group by q.cur
    )
    select greatest(1, least(n - 11, coalesce((select at from owed), n), coalesce((select at from unseen), n)), n - 59)::integer,
      coalesce((select jsonb_agg(jsonb_build_object('cur', paid.cur, 'minor', paid.minor) order by paid.minor desc, paid.cur) from paid), '[]'::jsonb) into lo, money;
    since := case when lo > 1 then (facts->'terms'->(lo - 1)->>'from')::date end;
    if lo = n - 59 and lo > 1 then
      -- Sixty terms are there and something older is still open: how much, so the page can say it.
      select count(*) into waits_pay from jsonb_array_elements(facts->'terms') with ordinality e(t, m), app_private.po_plan_steps(array(select x::uuid from jsonb_array_elements_text(facts->'family') x)) s
        where e.m < lo and e.t->'parts' ? s.plan::text and not s.paid;
      select count(*) into waits_review from jsonb_array_elements(app_private.client_weeks(p_workspace_id, p_client_id, null, since - 1)) w where w->>'sent' is not null and w->>'seen' is null;
    end if;
  end if;
  weeks := app_private.client_weeks_for(p_workspace_id, p_client_id, since, null, everything);
  coach := app_private.current_assigned_trainer(p_workspace_id, p_client_id);
  readings_from := app_private.client_readings_start(p_workspace_id, p_client_id, today, 300);
  select v.definition into form from app_private.form_assignment_policies p join public.form_versions v on v.workspace_id = p.workspace_id and v.form_id = p.form_id and v.version_number = p.version_number and v.status = 'published'
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' order by p.active desc limit 1;
  return jsonb_build_object('status', 'ok', 'now', now_at, 'today', today, 'life', life, 'from', app_private.f23_client_checkin_anchor(p_workspace_id, p_client_id),
    'client', jsonb_build_object('id', c.id, 'ws', c.workspace_id, 'ws_name', (select w.name from public.workspaces w where w.id = c.workspace_id), 'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
      'username', c.username_normalized, 'telegram', c.telegram_username, 'code', c.client_code, 'joined', (c.created_at at time zone 'Africa/Cairo')::date, 'approval', c.approval_state, 'closed', c.deactivated_at is not null),
    'coach', coach, 'terms', case when facts is null then '[]'::jsonb else app_private.client_terms_from(p_workspace_id, facts, lo, n) end, 'weeks', weeks,
    -- What is older than all this, and what everything together comes to. The page never adds up only what it holds.
    'past', jsonb_build_object('terms', lo - 1, 'count', n, 'since', facts->'terms'->0->'from', 'money', coalesce(money, '[]'::jsonb), 'pays', waits_pay, 'reviews', waits_review,
      'ice', coalesce((select jsonb_agg(jsonb_build_array(f->'on', f->'held') order by m) from jsonb_array_elements(facts->'ice') with ordinality z(f, m) where (f->>'on')::date < since and (f->>'held')::integer > 0), '[]'::jsonb),
      'readings', readings_from),
    'refund', (select jsonb_build_object('on', max(r.effective_on), 'minor', sum(r.amount_minor), 'cur', max(r.currency)) from public.refund_operations r
      join public.subscriptions s on s.workspace_id = r.workspace_id and s.id = r.subscription_id where r.workspace_id = p_workspace_id and s.client_id = p_client_id having count(*) > 0),
    'readings', app_private.client_readings(p_workspace_id, p_client_id, coalesce(readings_from, '-infinity'::date), today, true),
    'kinds', coalesce((select jsonb_object_agg(k.measurement_type, jsonb_build_object('unit_en', k.unit_en, 'unit_ar', k.unit_ar, 'label', k.label)) from (
      select distinct on (m.measurement_type) m.measurement_type, m.unit_en, m.unit_ar, (select q->'label' from public.form_assignments a, jsonb_array_elements(a.version_snapshot->'questions') q
          where a.workspace_id = m.workspace_id and a.id = m.source_assignment_id and q->>'id' = m.measurement_type limit 1) as label
      from public.progress_measurements m where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.recorded_on <= today order by m.measurement_type, m.recorded_on desc, m.id desc) k), '{}'::jsonb),
    -- What staff may add: the measurements this workspace asks for now, with the limits the client has.
    'asked', case when c.approval_state <> 'approved' or c.deactivated_at is not null or not app_private.workspace_feature_enabled(p_workspace_id, 'progress_tracking') then '[]'::jsonb
      else coalesce((select jsonb_agg(jsonb_build_object('type', q->>'id', 'label', q->'label', 'unit_en', app_private.f23_unit_text(q, 'en'), 'unit_ar', app_private.f23_unit_text(q, 'ar'),
        'min', q->'validation'->'min', 'max', q->'validation'->'max') order by x.n) from jsonb_array_elements(case when jsonb_typeof(form->'questions') = 'array' then form->'questions' else '[]'::jsonb end) with ordinality x(q, n)
        where app_private.f23_measurement_question(form, q->>'id') is not null), '[]'::jsonb) end,
    'intake', (select jsonb_build_object('title', coalesce(a.version_snapshot->'title', v.definition->'title'), 'sent', s.submitted_at, 'given', a.id is not null) from (select 1) one
      left join app_private.form_assignment_selections k on k.workspace_id = p_workspace_id and k.client_id = p_client_id
      left join lateral (select x.id, x.version_snapshot from public.form_assignments x where x.workspace_id = p_workspace_id and x.client_id = p_client_id
        and x.occurrence_key in ('initial', 'initial:' || p_client_id::text) order by x.created_at desc, x.id desc limit 1) a on true
      left join app_private.form_submissions s on s.workspace_id = p_workspace_id and s.assignment_id = a.id
      left join public.form_versions v on v.workspace_id = p_workspace_id and v.form_id = k.form_id and v.version_number = k.version_number
      where a.id is not null or k.form_id is not null),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', x.form_id, 'version', x.version_number, 'title', x.definition->'title') order by x.form_id) from (
      select distinct on (v.form_id) v.* from public.form_versions v where v.workspace_id = p_workspace_id and v.status = 'published' and app_private.f15_current_terms_policy(v.terms_policy_version)
        and not exists (select 1 from app_private.form_assignment_policies w where w.workspace_id = v.workspace_id and w.form_id = v.form_id and w.trigger_kind = 'weekly_checkin')
      order by v.form_id, v.version_number desc) x
      where not exists (select 1 from public.form_versions z where z.workspace_id = x.workspace_id and z.form_id = x.form_id and z.version_number > x.version_number and z.status = 'retired')), '[]'::jsonb),
    'people', coalesce((select jsonb_object_agg(p.user_id, jsonb_build_object('name', p.display_name, 'role', p.role, 'look', p.look, 'here', p.role = 'trainer' and exists (select 1 from public.workspace_memberships m
          where m.workspace_id = p_workspace_id and m.user_id = p.user_id and m.revoked_at is null))) from public.staff_profiles p
      where p.user_id = auth.uid() or p.user_id = coach or exists (select 1 from public.workspace_memberships m where m.workspace_id = p_workspace_id and m.user_id = p.user_id)
        or exists (select 1 from public.client_notes z where z.workspace_id = p_workspace_id and z.client_id = p_client_id and z.author_user_id = p.user_id)
        or exists (select 1 from jsonb_array_elements(weeks) w where w->>'by' = p.user_id::text)), '{}'::jsonb),
    -- Somebody with the same name. An owner hears of one only in a gym that is theirs today; that is asked once for each gym, never for each client.
    'twins', case when c.name is null then '[]'::jsonb else coalesce((with theirs as materialized (
      select w.id, w.name from public.workspaces w where everything or app_private.has_workspace_access(w.id, 'coaching_work')
    ), same as materialized (select app_private.registration_name_key(c.name) as key)
    select jsonb_agg(jsonb_build_object('id', x.id, 'ws', x.workspace_id, 'ws_name', x.ws_name, 'username', x.username_normalized)) from (
      select o.id, o.workspace_id, w.name as ws_name, o.username_normalized from public.clients o join theirs w on w.id = o.workspace_id
      where o.id <> c.id and o.deletion_state = 'active' and app_private.registration_name_key(o.name) = (select key from same)
      order by o.workspace_id = c.workspace_id desc, o.created_at desc, o.id limit 5) x), '[]'::jsonb) end);
end $$;
revoke all on function app_private.client_file_core(uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- ---- the doors. app_private.owns_client_list: a Workspace Owner of this gym, or the Platform Owner.
-- Measurements are personal, so every reading of them is recorded, as it already was.
create function public.owner_client_file(p_workspace_id uuid, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' set jit = off as $$
declare answer jsonb;
begin
  if p_client_id is null or not app_private.owns_client_list(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  answer := app_private.client_file_core(p_workspace_id, p_client_id, coalesce(app_private.is_platform_owner(), false));
  if answer->>'status' = 'ok' then
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details) values (auth.uid(), 'progress.measurements_read', 'clients', p_client_id, p_workspace_id, '{}'::jsonb);
  end if;
  return answer;
end $$;

-- Older terms with their check-ins: two years and a bit of monthly ones, or as far back as the term, payment or check-in in `p_at`.
create function public.owner_client_terms(p_workspace_id uuid, p_client_id uuid, p_before uuid, p_at uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; facts jsonb; hi integer; lo integer; at integer; day date;
begin
  if p_client_id is null or not app_private.owns_client_list(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id and c.deletion_state = 'active') then return jsonb_build_object('status', 'not_found'); end if;
  facts := app_private.client_term_facts(p_workspace_id, p_client_id, today, app_private.f22_subscription_core(p_workspace_id, p_client_id));
  select e.n - 1 into hi from jsonb_array_elements(facts->'terms') with ordinality e(t, n) where e.t->>'id' = p_before::text;
  -- The page holds a term that is gone by now: it reads its file again.
  if hi is null then return jsonb_build_object('status', 'changed'); end if;
  lo := greatest(1, hi - 23);
  if p_at is not null then
    select substring(a.occurrence_key from 16)::date into day from public.form_assignments a where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = p_at and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$';
    select max(e.n) into at from jsonb_array_elements(facts->'terms') with ordinality e(t, n) where e.n <= hi and (e.t->>'id' = p_at::text or e.t->'parts' ? p_at::text or (e.t->>'from')::date <= day
      or exists (select 1 from jsonb_array_elements(e.t->'extra') x where x->>'id' = p_at::text)
      or exists (select 1 from public.subscription_installments i where i.workspace_id = p_workspace_id and i.id = p_at and e.t->'parts' ? coalesce(i.renewal_id, i.subscription_id)::text));
    lo := greatest(1, least(lo, at), hi - 239);
  end if;
  return jsonb_build_object('status', 'ok', 'terms', case when hi < 1 then '[]'::jsonb else app_private.client_terms_from(p_workspace_id, facts, lo, hi) end, 'more', greatest(lo - 1, 0), 'at', facts->'terms'->(at - 1)->'id',
    'weeks', case when hi < 1 then '[]'::jsonb else app_private.client_weeks_for(p_workspace_id, p_client_id, case when lo > 1 then (facts->'terms'->(lo - 1)->>'from')::date end, (facts->'terms'->hi->>'from')::date - 1, coalesce(app_private.is_platform_owner(), false)) end);
end $$;

-- Older readings, back to `p_from` or as far as four thousand go.
create function public.owner_client_readings(p_workspace_id uuid, p_client_id uuid, p_before date, p_from date default null) returns jsonb
language plpgsql security definer set search_path = '' set jit = off as $$
declare since date;
begin
  if p_client_id is null or not app_private.owns_client_list(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_before is null then return jsonb_build_object('status', 'invalid_input'); end if;
  if not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id and c.deletion_state = 'active') then return jsonb_build_object('status', 'not_found'); end if;
  since := greatest(p_from, app_private.client_readings_start(p_workspace_id, p_client_id, p_before - 1, 4000));
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details) values (auth.uid(), 'progress.measurements_read', 'clients', p_client_id, p_workspace_id, '{}'::jsonb);
  return jsonb_build_object('status', 'ok', 'readings', app_private.client_readings(p_workspace_id, p_client_id, coalesce(since, '-infinity'::date), p_before - 1, false),
    'from', case when exists (select 1 from public.progress_measurements m where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.recorded_on < since) then since end);
end $$;

-- The answers of one client's check-ins, read through read_form_answer so each one is recorded.
create function public.owner_client_answers(p_workspace_id uuid, p_client_id uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_client_id is null or not app_private.owns_client_list(p_workspace_id) or not coalesce(app_private.has_workspace_access(p_workspace_id, 'read_form_answers'), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 60 then return jsonb_build_object('status', 'invalid_input'); end if;
  with mine as materialized (
    select a.id, a.form_id, a.version_number, a.version_snapshot from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = any(p_ids))
  select jsonb_build_object('status', 'ok',
    'answers', coalesce((select jsonb_object_agg(m.id, jsonb_build_object('form', m.form_id || ':' || m.version_number, 'said', public.read_form_answer(p_workspace_id, m.id))) from mine m), '{}'::jsonb),
    'forms', coalesce((select jsonb_object_agg(f.k, f.q) from (select distinct on (m.form_id, m.version_number) m.form_id || ':' || m.version_number as k, jsonb_build_object('questions', m.version_snapshot->'questions') as q
      from mine m order by m.form_id, m.version_number, m.id) f), '{}'::jsonb)) into result;
  return result;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.owner_client_file(uuid, uuid)', 'public.owner_client_terms(uuid, uuid, uuid, uuid)', 'public.owner_client_readings(uuid, uuid, date, date)', 'public.owner_client_answers(uuid, uuid, uuid[])'] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
