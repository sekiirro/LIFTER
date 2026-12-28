-- Takes 20270328010400 out: only "at the next renewal" is left. A change that was made is a record of money and of what a client is on, so this
-- refuses once there is one, and while one is agreed for a day.
do $$ begin
  if exists (select 1 from public.subscription_package_changes) then raise exception 'package_changes_exist' using errcode = '55000'; end if;
  if exists (select 1 from app_private.subscription_downgrades where on_date is not null) then raise exception 'downgrades_for_a_day_exist' using errcode = '55000'; end if;
end $$;
CREATE OR REPLACE FUNCTION public.staff_subscription_state(p_workspace_id uuid, p_client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.clients%rowtype;
  sub public.subscriptions%rowtype;
  version public.package_versions%rowtype;
  offer public.package_offers%rowtype;
  current_version public.package_versions%rowtype;
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  projected jsonb;
  freezes jsonb;
  renewal jsonb;
  renewal_options jsonb := '[]'::jsonb;
  planned jsonb;
  activated boolean;
  freeze_revision integer;
  renewal_revision integer;
  extension integer;
  effective_end date;
begin
  -- Coaching wall and freeze capability (platform owner, workspace owner, trainer).
  if p_workspace_id is null or p_client_id is null
    or not app_private.f13_actor_preflight(p_workspace_id, 'coaching_work', false)
    or not app_private.f13_actor_preflight(p_workspace_id, 'manage_freeze', false) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select * into c from public.clients
    where workspace_id = p_workspace_id and id = p_client_id and deletion_state = 'active';
  if not found then return jsonb_build_object('status', 'not_permitted'); end if;
  select s.* into sub from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.client_id = p_client_id and s.kind = 'initial'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id
    order by s.created_at desc, s.id desc limit 1;
  if not found then return jsonb_build_object('status', 'ok', 'subscription', null); end if;

  activated := exists(select 1 from public.subscription_activations a
    where a.workspace_id = p_workspace_id and a.subscription_id = sub.id);
  projected := app_private.f13_project_entitlement(p_workspace_id, sub.id, today);
  effective_end := (projected->>'effective_end_exclusive')::date;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'applied_on', f.applied_on, 'duration_days', f.duration_days,
      'stopped_on', (select min(e.effective_on) from public.subscription_freeze_events e
        where e.workspace_id = f.workspace_id and e.subscription_id = f.subscription_id
          and e.freeze_id = f.id and e.kind = 'stop'),
      'removed', exists(select 1 from public.subscription_freeze_events e
        where e.workspace_id = f.workspace_id and e.subscription_id = f.subscription_id
          and e.freeze_id = f.id and e.kind = 'remove')
    ) order by f.recorded_at, f.id), '[]'::jsonb),
    coalesce(sum(app_private.f13_freeze_contribution(p_workspace_id, sub.id, f.id)), 0)::integer
    into freezes, extension
    from public.subscription_freezes f
    where f.workspace_id = p_workspace_id and f.subscription_id = sub.id;

  -- Same counts as subscription_freeze_operation / record_renewal expected_revision.
  select (select count(*) from public.subscription_freezes f
            where f.workspace_id = p_workspace_id and f.subscription_id = sub.id)
       + (select count(*) from public.subscription_freeze_events e
            where e.workspace_id = p_workspace_id and e.subscription_id = sub.id)
    into freeze_revision;
  select (select count(*) from public.subscription_renewals r
            where r.workspace_id = p_workspace_id and r.client_id = p_client_id
              and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = sub.id
              and app_private.f19_resolve_subscription_id(r.workspace_id, r.predecessor_subscription_id) = sub.id)
       + (select count(*) from public.subscription_upgrades u
            where u.workspace_id = p_workspace_id and u.client_id = p_client_id
              and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = sub.id)
    into renewal_revision;

  -- Renewal offer: the client's current package, at the offer's current approved version.
  select v.* into version from public.package_versions v
    where v.workspace_id = p_workspace_id and v.id = coalesce((
      select x.package_version_id from (
        select r.package_version_id, r.recorded_at from public.subscription_renewals r
          where r.workspace_id = p_workspace_id
            and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = sub.id
        union all
        select u.package_version_id, u.recorded_at from public.subscription_upgrades u
          where u.workspace_id = p_workspace_id
            and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = sub.id
      ) x order by x.recorded_at desc limit 1), sub.package_version_id);
  if activated and c.approval_state = 'approved' and c.deactivated_at is null
    and projected->>'status' <> 'refunded' then
    select * into offer from public.package_offers o
      where o.workspace_id = p_workspace_id and o.id = version.offer_id and o.available;
    if found then
      select * into current_version from public.package_versions v
        where v.workspace_id = p_workspace_id and v.id = offer.current_version_id
          and v.offer_id = offer.id;
      if found then
        renewal := jsonb_build_object(
          'offer_id', offer.id, 'name_en', current_version.name_en, 'name_ar', current_version.name_ar,
          'amount_minor', current_version.price_minor::text, 'currency', current_version.currency,
          'duration_days', current_version.duration_days,
          'installments_allowed', app_private.f13_actor_preflight(p_workspace_id, 'configure_installment_schedule', false));
      end if;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
        'offer_id', o.id,
        'name_en', cv.name_en,
        'name_ar', cv.name_ar,
        'amount_minor', cv.price_minor::text,
        'currency', cv.currency,
        'duration_days', cv.duration_days
      ) order by o.tier_rank, cv.duration_days, cv.name_en, o.id), '[]'::jsonb)
      into renewal_options
      from public.package_offers o
      join public.package_versions cv
        on cv.workspace_id = o.workspace_id
       and cv.id = o.current_version_id
       and cv.offer_id = o.id
      where o.workspace_id = p_workspace_id
        and o.available = true;

    -- The next renewal was agreed to be on a smaller package: whoever records it starts from that one, at the price it has now.
    planned := app_private.subscription_downgrade_now(p_workspace_id, sub.id);
    if planned ->> 'state' in ('ready', 'price') then
      renewal := jsonb_build_object('offer_id', planned -> 'offer_id', 'name_en', planned -> 'name_en', 'name_ar', planned -> 'name_ar',
        'amount_minor', planned -> 'amount_minor', 'currency', planned -> 'currency', 'duration_days', planned -> 'duration_days',
        'installments_allowed', app_private.f13_actor_preflight(p_workspace_id, 'configure_installment_schedule', false), 'planned', true);
    end if;
  end if;

  return jsonb_build_object('status', 'ok', 'subscription', jsonb_build_object(
    'subscription_id', sub.id,
    'revision', freeze_revision,
    'renewal_revision', renewal_revision,
    'activated', activated,
    'status', projected->>'status',
    'today', today,
    'base_end_exclusive', effective_end - extension,
    'effective_end_exclusive', effective_end,
    'freezes', freezes,
    'renewal', renewal,
    'renewal_options', renewal_options, 'planned', planned));
end $function$;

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
    order by recorded_at, how, id
  loop
    n := cardinality(terms); t := terms[n];
    if e.how = 'renewal' then
      terms := terms || jsonb_build_object('id', e.id, 'how', 'renewal', 'version', e.version, 'price', e.price, 'cur', e.cur, 'since', anchor, 'start', e.start_on, 'end', e.end_on,
        'floor', e.floor_on, 'parts', jsonb_build_array(e.id), 'was', '[]'::jsonb, 'extra', '[]'::jsonb);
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
      'was', coalesce((select jsonb_agg(jsonb_build_object('name', v.name_en, 'on', x->'on')) from jsonb_array_elements(t->'was') x
        join public.package_versions v on v.workspace_id = ws and v.id = (x->>'version')::uuid), '[]'::jsonb));
  end loop;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION app_private.po_client_list(p_query jsonb)
 RETURNS TABLE(id uuid, workspace_id uuid, workspace_name text, name text, first_name text, last_name text, approval_state text, created_at timestamp with time zone, username_normalized text, telegram_username text, lifecycle_state text, end_exclusive date, expiry_seconds bigint, elapsed_seconds bigint, resumption_date date, version_id uuid, package_name text, tier_rank smallint, purchased_duration integer, trainer_user_id uuid, trainer_name text, initial_workout_delivered_at timestamp with time zone, initial_nutrition_delivered_at timestamp with time zone, urgency text, pending_activation boolean, urgency_kind text, urgency_due_at timestamp with time zone, urgency_remaining_seconds bigint, urgency_source_assignment_id uuid, urgency_revision integer, sort_key text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  query_filters jsonb := p_query->'filters';
  words text[] := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(p_query->'search_tokens'));
  sort_field text := p_query->'sort'->>'field';
  include_unassigned boolean := coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false);
  expiring_hours integer := coalesce((p_query->'filters'->>'expiringHours')::integer, 72);
  requested_workspaces uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'workspaceIds', '[]'))::uuid);
  requested_status text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'status', '[]')));
  requested_packages uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'packageVersionIds', '[]'))::uuid);
  requested_trainers uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'trainerIds', '[]'))::uuid);
  requested_expiry text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'expiryBuckets', '[]')));
  requested_urgency text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'urgency', '[]')));
begin
  return query
  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.deletion_state = 'active' and (cardinality(requested_workspaces) = 0 or c.workspace_id = any(requested_workspaces))
      and not exists (select 1 from unnest(words) word where position(word in lower(normalize(concat_ws(chr(1), c.name, c.username_normalized, c.telegram_username), NFKC))) = 0)
  ), stands as materialized (
    select * from app_private.client_entitlements(requested_workspaces, today)
  ), written as materialized (
    -- The package in force: the last terms that have begun, not the first ones ever bought.
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id, case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid, r.package_version_id, r.recorded_at, r.id, coalesce((
          select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
            and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) as start_on
        from public.subscription_renewals r left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
        where cardinality(requested_workspaces) = 0 or r.workspace_id = any(requested_workspaces)
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id), u.package_version_id, u.recorded_at, u.id, u.service_start_date
        from public.subscription_upgrades u where cardinality(requested_workspaces) = 0 or u.workspace_id = any(requested_workspaces)) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
    join app_private.form_submission_slas sla on sla.workspace_id=a.workspace_id and sla.assignment_id=a.id
    where a.occurrence_key in ('initial:'||a.client_id::text,'initial')
      and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id=a.workspace_id and delivery.client_id=a.client_id
          and delivery.plan_kind='workout' and delivery.delivered_at>=submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id=a.workspace_id and delivery.client_id=a.client_id
          and delivery.plan_kind='nutrition' and delivery.delivered_at>=submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key='initial:'||a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, a.occurrence_key, submission.revision, submission.submitted_at,
      row_number() over (partition by a.workspace_id, a.client_id order by a.occurrence_key desc) as back
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id=policy.workspace_id and a.policy_id=policy.id
    left join app_private.form_submissions submission on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
    where policy.trigger_kind='weekly_checkin' and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.* from (
      -- Still to be sent by the client: the newest one only, and only while the subscription runs. A week that went by is history, not work.
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.back = 1 and w.submitted_at is null and w.client_deadline_at > sampled
        and (w.workspace_id, w.client_id) in (select s.workspace_id, s.client_id from stands s where s.status = 'active')
      union all
      select w.workspace_id, w.client_id, w.submitted_at + interval '24 hours', w.id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions transition
          where transition.workspace_id=w.workspace_id and transition.assignment_id=w.id and transition.status='Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions resolution
            on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
          where dispute.workspace_id=w.workspace_id and dispute.assignment_id=w.id and resolution.id is null)
    ) d order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.ended_at is null and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id, min(d.delivered_at) filter (where d.plan_kind='workout') as workout_at, min(d.delivered_at) filter (where d.plan_kind='nutrition') as nutrition_at
    from public.plan_deliveries d where cardinality(requested_workspaces) = 0 or d.workspace_id = any(requested_workspaces) group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, w.name as workspace_name, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state='pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive, coalesce(s.status,'')='awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name, version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date, v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    join public.workspaces w on w.id = c.workspace_id
    left join stands s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.subscriptions sub on sub.workspace_id=c.workspace_id and sub.id=s.subscription_id
    left join written y on y.workspace_id=c.workspace_id and y.sid=s.subscription_id
    left join public.package_versions version on version.workspace_id=c.workspace_id and version.id=coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id=version.workspace_id and offer.id=version.offer_id
    left join coached t on t.workspace_id=c.workspace_id and t.client_id=c.id
    left join plan_due p on p.workspace_id=c.workspace_id and p.client_id=c.id
    left join checkin k on k.workspace_id=c.workspace_id and k.client_id=c.id
    left join delivered v on v.workspace_id=c.workspace_id and v.client_id=c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status='frozen' and f.workspace_id=c.workspace_id and f.subscription_id=any(app_private.subscription_family(c.workspace_id, s.subscription_id))
        and app_private.f13_freeze_contribution(c.workspace_id,s.subscription_id,f.id)>0 and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id,s.subscription_id,f.id)
      order by f.applied_on desc,f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state='pending-approval' then 'pending_approval'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status='active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state='pending-approval' then 'other'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null
          and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive)-sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status='expired' and source.end_exclusive is not null
        then greatest(0,(extract(epoch from (sampled-app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status='frozen' and source.freeze_started_at is not null
        then greatest(0,(extract(epoch from (sampled-source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))='infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))-sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state='pending-approval' then '0' else '1' end)||':'||lifecycle_state
        when 'package' then lpad((4-coalesce(tier_rank,0))::text,2,'0')||':'||coalesce(package_name,'')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:'||to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC','YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end)||':'||
          coalesce(lpad((extract(epoch from urgency_due_at)*1000000)::numeric(20,0)::text,20,'0'),repeat('9',20))
      end as sort_key,
      case when name ~ '\s' then split_part(name,' ',1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name,'^\S+\s*','') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status)=0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value='pending-approval' and lifecycle_state='pending_approval')
          or (wanted.value='active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value=lifecycle_state)
          or (wanted.value='other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages)=0 or version_id=any(requested_packages))
      and ((cardinality(requested_trainers)=0 and not include_unassigned) or trainer_user_id=any(requested_trainers) or (include_unassigned and trainer_user_id is null and approval_state='approved'))
      and (cardinality(requested_expiry)=0 or expiry_bucket=any(requested_expiry))
      and (cardinality(requested_urgency)=0 or urgency=any(requested_urgency))
  )
  select f.id, f.workspace_id, f.workspace_name, f.name, f.first_name, f.last_name, f.approval_state, f.created_at, f.username_normalized, f.telegram_username,
    f.lifecycle_state, f.end_exclusive, f.expiry_seconds, f.elapsed_seconds, f.resumption_date, f.version_id, f.package_name, f.tier_rank, f.purchased_duration,
    f.trainer_user_id, f.trainer_name, f.initial_workout_delivered_at, f.initial_nutrition_delivered_at, f.urgency, f.pending_activation, f.urgency_kind,
    f.urgency_due_at, f.urgency_remaining_seconds, f.urgency_source_assignment_id, f.urgency_revision, f.sort_key
  from filtered f;
end $function$;

CREATE OR REPLACE FUNCTION app_private.po_package_people(p_workspace_id uuid)
 RETURNS TABLE(id uuid, name text, state text, version_id uuid, last_day date, ends_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with today as (select (statement_timestamp() at time zone 'Africa/Cairo')::date as d),
  held as (
    select c.id, c.name, s.id as sid, coalesce(t.package_version_id, s.package_version_id) as version_id,
      app_private.f13_project_entitlement(p_workspace_id, s.id, today.d) as e
    from public.subscriptions s cross join today
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
    left join lateral (
      select x.package_version_id from (
        select r.package_version_id, r.expected_revision, r.recorded_at, r.id from public.subscription_renewals r
          where r.workspace_id = s.workspace_id and r.client_id = s.client_id and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = s.id
        union all
        select u.package_version_id, u.expected_revision, u.recorded_at, u.id from public.subscription_upgrades u
          where u.workspace_id = s.workspace_id and u.client_id = s.client_id and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = s.id
      ) x order by x.expected_revision desc, x.recorded_at desc, x.id desc limit 1) t on true
    where s.workspace_id = p_workspace_id and s.kind = 'initial'
      and c.approval_state = 'approved' and c.deactivated_at is null and c.deletion_state = 'active'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id
  )
  select h.id, coalesce(h.name, ''), case h.e->>'status' when 'expired' then 'ended' when 'awaiting_activation' then 'ready' when 'future' then 'ready' when 'frozen' then 'frozen' else 'on' end,
    h.version_id, (h.e->>'effective_end_exclusive')::date - 1, null::timestamptz
  from held h where h.e->>'status' in ('active', 'frozen', 'future', 'expired', 'awaiting_activation')
  union all
  select c.id, coalesce(c.name, ''), 'waiting', c.package_version_id, null, null
  from public.clients c where c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval' and c.deactivated_at is null and c.deletion_state = 'active'
  union all
  -- A link has nobody's name yet: it carries the name of whoever sent it.
  select l.id, coalesce(sp.display_name, ''), 'link', l.package_version_id, null,
    case when l.opened_at < l.expires_at then greatest(l.expires_at, l.opened_at + interval '30 minutes') else l.expires_at end
  from public.registration_links l left join public.staff_profiles sp on sp.user_id = l.created_by
  where l.workspace_id = p_workspace_id and app_private.registration_link_is_valid(l.expires_at, l.opened_at, l.consumed_at, statement_timestamp())
$function$;

CREATE OR REPLACE FUNCTION public.record_subscription_upgrade(request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ws uuid; cid uuid; sid uuid; requested_offer_id uuid; key uuid; expected integer;
  c public.clients%rowtype; s public.subscriptions%rowtype; offer public.package_offers%rowtype;
  target_version public.package_versions%rowtype; base_version public.package_versions%rowtype; base_offer public.package_offers%rowtype;
  latest_renewal public.subscription_renewals%rowtype;
  previous_op app_private.subscription_upgrade_operations%rowtype; previous_upgrade public.subscription_upgrades%rowtype;
  activation public.subscription_activations%rowtype; manual_adjustment public.subscription_manual_date_adjustments%rowtype;
  projected jsonb; canonical jsonb; binding bytea; sampled timestamptz; today date; revision integer;
  credit bigint; additional bigint; commission bigint; start_on date; end_on date; base_end date; extension_days integer;
  operation_id uuid; upgrade_id uuid; receipt jsonb; result jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('status','not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object'
    or coalesce((request->>'workspace_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true) then
    return jsonb_build_object('status','not_permitted'); end if;
  ws:=(request->>'workspace_id')::uuid;
  if not app_private.f13_actor_preflight(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  if (select count(*) from jsonb_object_keys(request))<>7
    or exists(select 1 from jsonb_object_keys(request) k where k not in
      ('workspace_id','client_id','subscription_id','package_offer_id','request_key','expected_revision','upgrade_confirmed'))
    or coalesce((request->>'client_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true)
    or coalesce((request->>'subscription_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[4][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',true)
    or coalesce((request->>'package_offer_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true)
    or coalesce((request->>'request_key')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',true)
    or coalesce((request->>'expected_revision')!~'^(0|[1-9][0-9]{0,8})$',true)
    or request->'upgrade_confirmed' is distinct from 'true'::jsonb then return jsonb_build_object('status','invalid_input'); end if;
  cid:=(request->>'client_id')::uuid; sid:=(request->>'subscription_id')::uuid;
  requested_offer_id:=(request->>'package_offer_id')::uuid; key:=(request->>'request_key')::uuid; expected:=(request->>'expected_revision')::integer;
  if not app_private.f12_actor_allowed(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  canonical:=jsonb_build_array(1,ws::text,cid::text,sid::text,requested_offer_id::text,expected,true);
  binding:=extensions.digest(convert_to(canonical::text,'UTF8'),'sha256');
  select * into c from public.clients x where x.workspace_id=ws and x.id=cid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select * into s from public.subscriptions x where x.workspace_id=ws and x.client_id=cid and x.id=sid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  perform i.id from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid order by i.seq,i.id for update;
  if not app_private.f12_actor_allowed(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f13.upgrade:'||auth.uid()::text||':'||key::text,0));
  if not app_private.f12_actor_allowed(ws,'record_payment',false) then return jsonb_build_object('status','not_permitted'); end if;
  select * into previous_op from app_private.subscription_upgrade_operations o where o.actor_user_id=auth.uid() and o.request_key=key;
  if found then
    if previous_op.workspace_id<>ws or previous_op.client_id<>cid or previous_op.subscription_id<>sid
      or previous_op.canonical_args_hash is distinct from binding then return jsonb_build_object('status','conflict'); end if;
    return previous_op.result_receipt;
  end if;
  select count(*)::integer into revision from public.subscription_renewals r
    where r.workspace_id=ws and r.subscription_id=sid;
  revision:=revision+(select count(*)::integer from public.subscription_upgrades u where u.workspace_id=ws and u.subscription_id=sid);
  sampled:=clock_timestamp(); today:=(sampled at time zone 'Africa/Cairo')::date;
  if c.deactivated_at is not null or c.approval_state<>'approved' or s.kind<>'initial'
    or exists(select 1 from app_private.ending_refunds r where r.workspace_id=ws and r.subscription_id=sid)
    or expected<>revision then return jsonb_build_object('status','stale_state'); end if;
  select * into offer from public.package_offers o where o.workspace_id=ws and o.id=requested_offer_id and o.available is true;
  if not found then return jsonb_build_object('status','stale_state'); end if;
  select * into target_version from public.package_versions v where v.workspace_id=ws and v.id=offer.current_version_id and v.offer_id=requested_offer_id;
  if not found then return jsonb_build_object('status','stale_state'); end if;
  select * into previous_upgrade from public.subscription_upgrades u where u.workspace_id=ws and u.subscription_id=sid
    order by u.expected_revision desc,u.id desc limit 1;
  if previous_upgrade.id is not null then
    select * into base_version from public.package_versions v where v.workspace_id=ws and v.id=previous_upgrade.package_version_id;
    select * into base_offer from public.package_offers o where o.workspace_id=ws and o.id=previous_upgrade.package_offer_id;
  else
    select * into base_version from public.package_versions v where v.workspace_id=ws and v.id=s.package_version_id;
    select * into base_offer from public.package_offers o where o.workspace_id=ws and o.id=base_version.offer_id;
  end if;
  if target_version.price_minor<base_version.price_minor then return jsonb_build_object('status','invalid_input'); end if;
  if target_version.currency<>s.currency then return jsonb_build_object('status','invalid_input'); end if;
  if offer.tier_rank<base_offer.tier_rank
    or (offer.tier_rank=base_offer.tier_rank and target_version.duration_days<=base_version.duration_days)
    then return jsonb_build_object('status','invalid_input'); end if;
  projected:=app_private.f13_project_entitlement(ws,sid,today);
  if projected->>'status' in ('frozen','expired','refunded') then return jsonb_build_object('status','stale_state'); end if;
  -- F12 payment writers serialize through the client, subscription, and installment locks above.
  -- Revalidate the net immutable event stream after those locks: every issued installment must be settled.
  if exists(
    select 1 from public.subscription_installments i
    left join lateral (
      select coalesce(sum(e.amount_minor),0)::bigint as collected_minor
      from public.payment_events e
      where e.workspace_id=i.workspace_id and e.subscription_id=i.subscription_id and e.obligation_id=i.id
    ) settled on true
    where i.workspace_id=ws and i.subscription_id=sid and settled.collected_minor<>i.amount_minor
  ) then return jsonb_build_object('status','invalid_input'); end if;
  select * into activation from public.subscription_activations a where a.workspace_id=ws and a.subscription_id=sid;
  if not found then start_on:=null; end_on:=null;
  else
    select * into manual_adjustment from public.subscription_manual_date_adjustments d where d.workspace_id=ws and d.subscription_id=sid
      order by d.recorded_at desc,d.id desc limit 1;
    if manual_adjustment.id is not null and (previous_upgrade.id is null or manual_adjustment.recorded_at>previous_upgrade.recorded_at) then
      start_on:=manual_adjustment.new_service_start_date;
      base_end:=manual_adjustment.new_service_end_exclusive;
    elsif previous_upgrade.id is not null then
      start_on:=(activation.activated_at at time zone 'Africa/Cairo')::date;
      base_end:=coalesce(previous_upgrade.service_start_date,start_on)+previous_upgrade.duration_days;
    else
      start_on:=(activation.activated_at at time zone 'Africa/Cairo')::date;
      base_end:=start_on+s.duration_days;
    end if;
    select * into latest_renewal from public.subscription_renewals r where r.workspace_id=ws and r.subscription_id=sid
      and r.service_start_date=r.recording_date
      and (manual_adjustment.id is null or r.recorded_at>manual_adjustment.recorded_at)
      order by r.expected_revision desc limit 1;
    if latest_renewal.id is not null then start_on:=latest_renewal.service_start_date; end if;
    if projected->>'status'='expired' then
      select r.service_start_date into start_on from public.subscription_renewals r where r.workspace_id=ws and r.subscription_id=sid
        order by r.expected_revision desc limit 1;
      start_on:=coalesce(start_on,today);
    elsif offer.tier_rank>base_offer.tier_rank and target_version.duration_days<base_version.duration_days then start_on:=today; end if;
    end_on:=start_on+target_version.duration_days;
    extension_days:=greatest(0,coalesce((projected->>'effective_end_exclusive')::date-greatest(today,base_end),0));
    end_on:=greatest(end_on+extension_days,
      coalesce((projected->>'effective_end_exclusive')::date,end_on));
  end if;
  credit:=app_private.subscription_upgrade_credit(ws,sid);
  if target_version.price_minor<credit then return jsonb_build_object('status','invalid_input'); end if;
  additional:=target_version.price_minor-credit;
  commission:=case when additional=0 then 0
    else app_private.f12_commission_minor(additional,s.commission_rate_bp) end;
  operation_id:=gen_random_uuid(); upgrade_id:=gen_random_uuid();
  receipt:=jsonb_build_object('operation_id',operation_id,'upgrade_id',upgrade_id,'workspace_id',ws,'client_id',cid,
    'subscription_id',sid,'package_offer_id',requested_offer_id,'package_version_id',target_version.id,
    'tier_rank',offer.tier_rank,'package_price_minor',target_version.price_minor::text,
    'credit_minor',credit::text,'additional_payment_minor',additional::text,'currency',target_version.currency,
    'service_start_date',start_on,'service_end_exclusive',end_on);
  result:=jsonb_build_object('status','ok','receipt',receipt);
  insert into app_private.subscription_upgrade_operations(id,workspace_id,client_id,subscription_id,actor_user_id,request_key,
    expected_revision,canonical_args_hash,result_receipt,recorded_at,transaction_id)
    values(operation_id,ws,cid,sid,auth.uid(),key,expected,binding,result,sampled,pg_current_xact_id());
  insert into public.subscription_upgrades(id,workspace_id,client_id,subscription_id,operation_id,package_offer_id,package_version_id,
    tier_rank,package_price_minor,currency,commission_rate_bp,duration_days,credit_minor,additional_payment_minor,commission_minor,
    service_start_date,service_end_exclusive,expected_revision,recorded_by,recorded_at)
    values(upgrade_id,ws,cid,sid,operation_id,requested_offer_id,target_version.id,offer.tier_rank,target_version.price_minor,
      target_version.currency,s.commission_rate_bp,target_version.duration_days,credit,additional,commission,
      start_on,end_on,revision,auth.uid(),sampled);
  return result;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format
  then return jsonb_build_object('status','invalid_input');
when others then return jsonb_build_object('status','unavailable');
end $function$;

CREATE OR REPLACE FUNCTION public.po_finance_purchase(p_subscription uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.subscriptions%rowtype; c public.clients%rowtype; r record; o record; tried jsonb; offers jsonb := '[]'::jsonb;
  rev integer; state text; owes bigint; owes_all bigint; unpaid integer; renewed bigint; upgrade jsonb; pack text; pack_days integer; today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into s from public.subscriptions x where x.id = p_subscription;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into strict c from public.clients x where x.workspace_id = s.workspace_id and x.id = s.client_id;
  select * into strict r from app_private.po_refund_state(s.workspace_id, s.id);
  -- What is not paid yet on the original package: a refund cancels it, an upgrade waits for it.
  select coalesce(sum(i.amount_minor), 0)::bigint, count(*)::integer into owes, unpaid from public.subscription_installments i
    where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.renewal_id is null
      and not exists (select 1 from public.subscription_obligation_cancellations q where q.workspace_id = i.workspace_id and q.obligation_id = i.id)
      and (select e.kind from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id
        order by e.revision desc limit 1) is distinct from 'collection';
  -- A renewal that is not paid yet is no part of a refund, and still has to come before an upgrade.
  select coalesce(sum(i.amount_minor - i.paid), 0)::bigint into owes_all from (
    select x.amount_minor, coalesce((select sum(e.amount_minor) from public.payment_events e
      where e.workspace_id = x.workspace_id and e.obligation_id = x.id), 0) as paid
    from public.subscription_installments x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) i;
  select coalesce(sum(e.amount_minor), 0)::bigint into renewed from public.payment_events e
    join public.subscription_installments i on i.workspace_id = e.workspace_id and i.id = e.obligation_id and i.renewal_id is not null
    where e.workspace_id = s.workspace_id and e.subscription_id = s.id;
  select (select count(*) from public.subscription_renewals x where x.workspace_id = s.workspace_id and x.subscription_id = s.id)
    + (select count(*) from public.subscription_upgrades x where x.workspace_id = s.workspace_id and x.subscription_id = s.id) into rev;
  select v.name_en, v.duration_days into pack, pack_days from public.package_versions v where v.workspace_id = s.workspace_id and v.id = coalesce(
    (select u.package_version_id from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id
      order by u.expected_revision desc limit 1), s.package_version_id);
  state := case when c.deactivated_at is not null or c.approval_state <> 'approved' or s.kind <> 'initial' then 'closed'
    when exists (select 1 from public.subscription_installments i
      where i.workspace_id = s.workspace_id and i.subscription_id = s.id and i.amount_minor <> coalesce((select sum(e.amount_minor)
        from public.payment_events e where e.workspace_id = i.workspace_id and e.obligation_id = i.id), 0)) then 'owes'
    else app_private.f13_project_entitlement(s.workspace_id, s.id, today) ->> 'status' end;
  if state not in ('closed', 'owes', 'frozen', 'expired', 'refunded') then
    for o in select x.id, x.tier_rank, v.name_en, v.duration_days from public.package_offers x
      join public.package_versions v on v.workspace_id = x.workspace_id and v.id = x.current_version_id
      where x.workspace_id = s.workspace_id and x.available and v.currency = s.currency
      order by v.price_minor, x.tier_rank, v.duration_days, x.id
    loop
      tried := null;
      begin
        tried := public.record_subscription_upgrade(jsonb_build_object('workspace_id', s.workspace_id, 'client_id', s.client_id,
          'subscription_id', s.id, 'package_offer_id', o.id, 'request_key', gen_random_uuid(), 'expected_revision', rev, 'upgrade_confirmed', true));
        raise exception 'only_tried' using errcode = 'LFTRY';
      exception when sqlstate 'LFTRY' then null;
      end;
      if tried ->> 'status' = 'ok' then
        upgrade := tried -> 'receipt';
        offers := offers || jsonb_build_object('id', o.id, 'name', o.name_en, 'days', o.duration_days, 'tier', o.tier_rank,
          'price', (upgrade ->> 'package_price_minor')::bigint, 'credit', (upgrade ->> 'credit_minor')::bigint,
          'add', (upgrade ->> 'additional_payment_minor')::bigint,
          'share', app_private.f12_commission_minor((upgrade ->> 'additional_payment_minor')::bigint, s.commission_rate_bp),
          'until', (upgrade ->> 'service_end_exclusive')::date - 1);
      end if;
    end loop;
    state := case when jsonb_array_length(offers) = 0 then 'none' end;
  end if;
  return jsonb_build_object('status', 'ok', 'cur', s.currency, 'pack', pack, 'days', pack_days,
    'refund', jsonb_build_object('left', r.available, 'back', r.returned, 'rev', r.revision, 'owes', owes, 'unpaid', unpaid, 'renewed', renewed,
      'ended', exists (select 1 from app_private.ending_refunds e where e.workspace_id = s.workspace_id and e.subscription_id = s.id) or c.deactivated_at is not null,
      -- Whose points a refund may cost: the coaches who work in this workspace now, the client's own marked.
      'coaches', coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.display_name,
          'own', p.user_id = app_private.current_assigned_trainer(s.workspace_id, s.client_id)) order by p.display_name, p.user_id)
        from public.staff_profiles p join public.workspace_memberships m on m.user_id = p.user_id and m.workspace_id = s.workspace_id and m.revoked_at is null
        where p.role = 'trainer'), '[]'::jsonb)),
    'upgrade', jsonb_strip_nulls(jsonb_build_object('rev', rev, 'owes', owes_all, 'why', state, 'offers', offers)));
end $function$;

CREATE OR REPLACE FUNCTION public.client_portal_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  client_row record;
  summary jsonb;
  plans jsonb;
  milestones jsonb;
  subscription_details jsonb;
  v_subscription_id uuid;
begin
  select c.workspace_id, c.client_id, cl.name
    into client_row
  from app_private.f22_portal_client() c
  join public.clients cl on cl.workspace_id=c.workspace_id and cl.id=c.client_id;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  summary := app_private.f22_subscription_summary(client_row.workspace_id, client_row.client_id);
  if summary is null then return jsonb_build_object('status', 'invalid'); end if;
  v_subscription_id := (summary->>'subscription_id')::uuid;

  select jsonb_build_object(
      'startDate', (a.activated_at at time zone 'Africa/Cairo')::date,
      'packageName', pv.name_en,
      'freezeUntil', (
        select max(f.applied_on + app_private.f13_freeze_contribution(
          s.workspace_id, s.id, f.id) - 1)
        from public.subscription_freezes f
        where f.workspace_id=s.workspace_id and f.subscription_id=s.id
          and app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id) > 0
          and (statement_timestamp() at time zone 'Africa/Cairo')::date >= f.applied_on
          and (statement_timestamp() at time zone 'Africa/Cairo')::date <
            f.applied_on + app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id)
      ))
    into subscription_details
  from public.subscriptions s
  left join public.subscription_activations a
    on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  join public.package_versions pv
    on pv.workspace_id=s.workspace_id and pv.id=s.package_version_id
  where s.workspace_id=client_row.workspace_id
    and s.id=(summary->>'subscription_id')::uuid;

  summary := (summary - 'subscription_id') || coalesce(subscription_details, '{}'::jsonb);
  if summary->>'status' is distinct from 'active' or coalesce((summary->>'overdue')::boolean, true) then
    return jsonb_build_object('status', 'restricted',
      'subscription', jsonb_build_object('status', summary->'status',
        'effective_end_exclusive', summary->'effective_end_exclusive',
        'overdue', summary->'overdue') || case when summary->>'status' = 'frozen'
          then jsonb_build_object('freezeUntil', summary->'freezeUntil') else '{}'::jsonb end);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'plan_id', x.plan_id, 'plan_kind', x.plan_kind,
      'revision_number', x.revision_number, 'published_at', x.published_at)
      order by x.plan_kind, x.published_at desc, x.plan_id), '[]'::jsonb)
    into plans
  from (
    select distinct on (d.plan_id) d.plan_id, d.plan_kind, r.revision_number, r.published_at
    from public.plan_deliveries d
    join public.plan_revisions r
      on r.workspace_id = d.workspace_id and r.plan_id = d.plan_id and r.id = d.revision_id
    where d.workspace_id = client_row.workspace_id
      and d.client_id = client_row.client_id
      and app_private.f19_resolve_subscription_id(d.workspace_id, d.subscription_id)
        = v_subscription_id
    order by d.plan_id, r.revision_number desc
  ) x;
  select coalesce(jsonb_object_agg(m.kind, jsonb_build_object('value', m.value, 'seenAt', m.seen_at)), '{}'::jsonb)
    into milestones from app_private.client_milestones m where m.client_id = client_row.client_id;
  return jsonb_build_object('status', 'ok', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
    'subscription', summary, 'plans', plans, 'milestones', milestones);
end $function$;

CREATE OR REPLACE FUNCTION public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  hide_trainers boolean := true;
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  requested_expiry text[];
  requested_urgency text[];
  sort_field text;
  sort_direction text;
  page_limit integer;
  cursor_value jsonb;
  cursor_key text;
  cursor_id uuid;
  next_cursor text;
  result_clients jsonb;
  sampled timestamptz := statement_timestamp();
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  -- TP-PO-1 (TP-BG-02): only owners see other trainers' identities.
  hide_trainers := coalesce(app_private.current_staff_role() not in
    ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role), true);
  if jsonb_typeof(p_query) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_query)) <> 4
    or not p_query ?& array['search_tokens','filters','sort','page']
    or jsonb_typeof(p_query->'search_tokens') is distinct from 'array'
    or jsonb_typeof(p_query->'filters') is distinct from 'object'
    or jsonb_typeof(p_query->'sort') is distinct from 'object'
    or jsonb_typeof(p_query->'page') is distinct from 'object' then
    return jsonb_build_object('status','invalid_input');
  end if;

  query_filters := p_query->'filters';
  query_sort := p_query->'sort';
  query_page := p_query->'page';
  search_tokens := p_query->'search_tokens';
  if (select count(*) from jsonb_object_keys(query_filters)) > 6
    or (query_filters - array['status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (select count(*) from jsonb_object_keys(query_sort)) <> 2
    or not query_sort ?& array['field','direction']
    or (select count(*) from jsonb_object_keys(query_page)) <> 2
    or not query_page ?& array['limit','cursor']
    or jsonb_array_length(search_tokens) > 10 then
    return jsonb_build_object('status','invalid_input');
  end if;

  if exists (select 1 from jsonb_array_elements(search_tokens) t(value)
    where jsonb_typeof(t.value) is distinct from 'string'
      or char_length(btrim(t.value#>>'{}')) not between 1 and 100)
    or exists (select 1 from jsonb_object_keys(query_filters) k
      where k <> 'includeUnassigned' and jsonb_typeof(query_filters->k) is distinct from 'array')
    or exists (select 1 from jsonb_each(query_sort) x where jsonb_typeof(x.value) is distinct from 'string')
    or jsonb_typeof(query_page->'limit') is distinct from 'number'
    or query_page->>'limit' !~ '^[0-9]{1,4}$'
    or jsonb_typeof(query_page->'cursor') not in ('null','string') then
    return jsonb_build_object('status','invalid_input');
  end if;

  page_limit := (query_page->>'limit')::integer;
  sort_field := query_sort->>'field';
  sort_direction := query_sort->>'direction';
  if page_limit not between 1 and 1000
    or (page_limit > 100 and current_setting('app.wo_priority_internal',true) is distinct from 'on')
    or sort_field not in ('status','package','expiry','urgency')
    or sort_direction not in ('asc','desc') then
    return jsonb_build_object('status','invalid_input');
  end if;

  if jsonb_typeof(query_filters->'status') = 'array' then
    if jsonb_array_length(query_filters->'status') > 20 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'status') x
      where x not in ('pending-approval','active','future','expiring',
        'expired','frozen','awaiting_activation','refunded','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_status
      from jsonb_array_elements_text(query_filters->'status') x(value);
  else requested_status := '{}'; end if;

  if jsonb_typeof(query_filters->'packageVersionIds') = 'array' then
    if jsonb_array_length(query_filters->'packageVersionIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'packageVersionIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_packages
      from jsonb_array_elements_text(query_filters->'packageVersionIds') x(value);
  else requested_packages := '{}'; end if;

  if jsonb_typeof(query_filters->'trainerIds') = 'array' then
    if jsonb_array_length(query_filters->'trainerIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'trainerIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_trainers
      from jsonb_array_elements_text(query_filters->'trainerIds') x(value);
  else requested_trainers := '{}'; end if;

  if jsonb_typeof(query_filters->'expiryBuckets') = 'array' then
    if jsonb_array_length(query_filters->'expiryBuckets') > 10 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'expiryBuckets') x
      where x not in ('awaiting_activation','active_over_72h','expiring_72h','expired','frozen','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_expiry
      from jsonb_array_elements_text(query_filters->'expiryBuckets') x(value);
  else requested_expiry := '{}'; end if;

  if jsonb_typeof(query_filters->'urgency') = 'array' then
    if jsonb_array_length(query_filters->'urgency') > 3 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'urgency') x
      where x not in ('HIGH','MID','LOW')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_urgency
      from jsonb_array_elements_text(query_filters->'urgency') x(value);
  else requested_urgency := '{}'; end if;

  include_unassigned := coalesce((query_filters->>'includeUnassigned')::boolean,false);

  if query_page->>'cursor' is not null then
    begin
      cursor_value := convert_from(decode(
        replace(replace(query_page->>'cursor','-','+'),'_','/') ||
          repeat('=',(4-length(query_page->>'cursor')%4)%4), 'base64'), 'UTF8')::jsonb;
      if jsonb_typeof(cursor_value) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(cursor_value)) <> 2
        or not cursor_value ?& array['id','key']
        or jsonb_typeof(cursor_value->'id') is distinct from 'string'
        or jsonb_typeof(cursor_value->'key') is distinct from 'string'
        or cursor_value->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or char_length(cursor_value->>'key') > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
      cursor_id := (cursor_value->>'id')::uuid;
      cursor_key := cursor_value->>'key';
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  with client_source as (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username,
      coalesce(projected.summary->>'status', case when c.approval_state='pending-approval' then 'pending_approval' else 'other' end) as source_status,
      (projected.summary->>'subscription_id')::uuid as subscription_id,
      nullif(projected.summary->>'effective_end_exclusive','')::date as end_exclusive,
      coalesce(projected.summary->>'status','')='awaiting_activation' as pending_activation,
      current_trainer.trainer_user_id, trainer.display_name as trainer_name,
      sub.package_version_id as subscription_package_version_id,
      version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      plan_due.due_at as next_plan_due_at,
      plan_due.assignment_id as plan_assignment_id,
      plan_due.submission_id as plan_submission_id,
      checkin.due_at as next_checkin_due_at,
      review_source.assignment_id as review_assignment_id,
      review_source.submission_id as review_submission_id,
      freeze_data.started_at as freeze_started_at,
      freeze_data.resumption_date,
      delivered.initial_workout_delivered_at,
      delivered.initial_nutrition_delivered_at
    from public.clients c
    cross join lateral (select app_private.f22_subscription_core(c.workspace_id,c.id) as summary) projected
    left join public.subscriptions sub
      on sub.workspace_id=c.workspace_id and sub.id=(projected.summary->>'subscription_id')::uuid
    left join public.package_versions version
      on version.workspace_id=c.workspace_id and version.id=coalesce(sub.package_version_id,c.package_version_id)
    left join public.package_offers offer
      on offer.workspace_id=version.workspace_id and offer.id=version.offer_id
    left join lateral (select app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_user_id) current_trainer on true
    left join public.staff_profiles trainer on trainer.user_id=current_trainer.trainer_user_id
    left join lateral (
      select sla.deadline_at as due_at, assignment.id as assignment_id, app_private.po_submission_revision_identifier(submission.workspace_id,submission.assignment_id,submission.revision) as submission_id
      from public.form_assignments assignment
      join app_private.form_submissions submission
        on submission.workspace_id=assignment.workspace_id and submission.assignment_id=assignment.id
      
      join app_private.form_submission_slas sla
        on sla.workspace_id=assignment.workspace_id and sla.assignment_id=assignment.id
      where assignment.workspace_id=c.workspace_id and assignment.client_id=c.id
        and assignment.occurrence_key in ('initial:'||c.id::text,'initial')
        and not (
          exists (select 1 from public.plan_deliveries delivery
            where delivery.workspace_id=c.workspace_id and delivery.client_id=c.id
              and delivery.plan_kind='workout' and delivery.delivered_at>=submission.submitted_at)
          and exists (select 1 from public.plan_deliveries delivery
            where delivery.workspace_id=c.workspace_id and delivery.client_id=c.id
              and delivery.plan_kind='nutrition' and delivery.delivered_at>=submission.submitted_at)
        )
      order by case when assignment.occurrence_key='initial:'||c.id::text then 0 else 1 end,
        submission.submitted_at, assignment.id limit 1
    ) plan_due on true
    left join lateral (
      select min(due_at) as due_at from (
        select a.client_deadline_at as due_at
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and a.client_deadline_at is not null
          and not exists (select 1 from app_private.form_submissions submission
            where submission.workspace_id=a.workspace_id and submission.assignment_id=a.id)
        union all
        select submission.submitted_at + interval '24 hours' as due_at
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        join app_private.form_submissions submission
          on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and not exists (select 1 from app_private.workforce_checkin_transitions transition
            where transition.workspace_id=a.workspace_id and transition.assignment_id=a.id
              and transition.status='Followed Up')
          and not exists (select 1 from app_private.workforce_checkin_disputes dispute
            left join app_private.workforce_checkin_dispute_resolutions resolution
              on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
            where dispute.workspace_id=a.workspace_id and dispute.assignment_id=a.id and resolution.id is null)
      ) due_values
    ) checkin on true
    left join lateral (
      select candidate.assignment_id, candidate.submission_id
      from (
        select a.id as assignment_id, null::uuid as submission_id, a.client_deadline_at as due_at
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and a.client_deadline_at is not null
          and not exists (select 1 from app_private.form_submissions submission
            where submission.workspace_id=a.workspace_id and submission.assignment_id=a.id)
        union all
        select a.id, app_private.po_submission_revision_identifier(submission.workspace_id,submission.assignment_id,submission.revision), submission.submitted_at + interval '24 hours'
        from public.form_assignments a
        join app_private.form_assignment_policies policy
          on policy.workspace_id=a.workspace_id and policy.id=a.policy_id and policy.trigger_kind='weekly_checkin'
        join app_private.form_submissions submission
          on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
        
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and not exists (select 1 from app_private.workforce_checkin_transitions transition
            where transition.workspace_id=a.workspace_id and transition.assignment_id=a.id
              and transition.status='Followed Up')
          and not exists (select 1 from app_private.workforce_checkin_disputes dispute
            left join app_private.workforce_checkin_dispute_resolutions resolution
              on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
            where dispute.workspace_id=a.workspace_id and dispute.assignment_id=a.id and resolution.id is null)
      ) candidate
      order by candidate.due_at, candidate.assignment_id limit 1
    ) review_source on review_source.assignment_id is not null
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, sub.id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where sub.id is not null and f.workspace_id=c.workspace_id and f.subscription_id=sub.id
        and app_private.f13_freeze_contribution(c.workspace_id,sub.id,f.id)>0
        and (statement_timestamp() at time zone 'Africa/Cairo')::date >= f.applied_on
        and (statement_timestamp() at time zone 'Africa/Cairo')::date <
          f.applied_on + app_private.f13_freeze_contribution(c.workspace_id,sub.id,f.id)
      order by f.applied_on desc,f.id desc limit 1
    ) freeze_data on true
    left join lateral (
      select min(d.delivered_at) filter (where d.plan_kind='workout') as initial_workout_delivered_at,
        min(d.delivered_at) filter (where d.plan_kind='nutrition') as initial_nutrition_delivered_at
      from public.plan_deliveries d
      where d.workspace_id=c.workspace_id and d.client_id=c.id
    ) delivered on true
    where c.workspace_id=p_workspace_id
  ), projected as (
    select source.*,
      case
        when source.approval_state='pending-approval' then 'pending_approval'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status='active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + interval '72 hours' then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state='pending-approval' then 'other'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null
          and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive)-sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status='expired' and source.end_exclusive is not null
        then greatest(0,(extract(epoch from (sampled-app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status='frozen' and source.freeze_started_at is not null
        then greatest(0,(extract(epoch from (sampled-source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))='infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))-sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_submission_id
        else source.review_submission_id end as urgency_source_submission_id
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state='pending-approval' then '0' else '1' end)||':'||lifecycle_state
        when 'package' then lpad((4-coalesce(tier_rank,0))::text,2,'0')||':'||coalesce(package_name,'')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:'||to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC','YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end)||':'||
          lpad((least(greatest(coalesce(urgency_remaining_seconds,100000000000000),-100000000000000)+100000000000000,199999999999999))::numeric(15,0)::text,15,'0')
      end as sort_key,
      case when name ~ '\s' then split_part(name,' ',1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name,'^\S+\s*','') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status)=0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value='pending-approval' and lifecycle_state='pending_approval')
          or (wanted.value='active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value=lifecycle_state)
          or (wanted.value='other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages)=0 or version_id=any(requested_packages))
      and ((cardinality(requested_trainers)=0 and not include_unassigned) or (trainer_user_id=any(requested_trainers) and (not hide_trainers or trainer_user_id=actor))
        or (include_unassigned and trainer_user_id is null and approval_state='approved' and deletion_state='active'))
      and (cardinality(requested_expiry)=0 or expiry_bucket=any(requested_expiry))
      and (cardinality(requested_urgency)=0 or urgency=any(requested_urgency))
      and (jsonb_array_length(search_tokens)=0 or not exists (
        select 1 from jsonb_array_elements_text(search_tokens) token(value)
        where position(lower(normalize(token.value,NFKC)) in lower(normalize(name,NFKC)))=0
          and position(lower(normalize(token.value,NFKC)) in lower(normalize(coalesce(username_normalized,''),NFKC)))=0
          and position(lower(normalize(token.value,NFKC)) in lower(normalize(coalesce(telegram_username,''),NFKC)))=0))
      and (cursor_id is null or
        (sort_direction='asc' and (sort_key>cursor_key or (sort_key=cursor_key and id>cursor_id))) or
        (sort_direction='desc' and (sort_key<cursor_key or (sort_key=cursor_key and id>cursor_id))))
  ), ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction='asc' then sort_key end asc,
        case when sort_direction='desc' then sort_key end desc, id asc
    ) as row_number
    from filtered
    order by case when sort_direction='asc' then sort_key end asc,
      case when sort_direction='desc' then sort_key end desc, id asc
    limit page_limit+1
  ), visible as (
    select * from ordered where row_number<=page_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'clientId',id,
      'platformUsername',username_normalized,
      'telegramUsername',telegram_username,
      'firstName',first_name,
      'lastName',last_name,
      'lifecycleState',lifecycle_state,
      'effectiveExpiry',case when end_exclusive is null then null else app_private.f23_cairo_date_start(end_exclusive) end,
      'remainingSeconds',case when urgency is not null and lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then expiry_seconds else null end,
      'elapsedSeconds',elapsed_seconds,
      'resumptionDate',resumption_date,
      'packageVersionId',version_id,
      'packageName',package_name,
      'packageTierRank',tier_rank,
      'purchasedDuration',purchased_duration,
      'responsibleTrainerName',case when hide_trainers and trainer_user_id is distinct from actor
        then null else trainer_name end,
      'isAssignedToMe',coalesce(trainer_user_id=actor,false),
      'hasResponsibleTrainer',trainer_user_id is not null,
      'initialWorkoutDeliveredAt',initial_workout_delivered_at,
      'initialNutritionDeliveredAt',initial_nutrition_delivered_at,
      'joinedAt',created_at,
      'urgency',urgency,
      'pendingActivation',pending_activation,
      'urgencyKind',urgency_kind,
      'urgencyDueAt',urgency_due_at,
      'urgencyRemainingSeconds',urgency_remaining_seconds,
      'urgencySourceAssignmentId',urgency_source_assignment_id,
      'urgencySourceSubmissionId',urgency_source_submission_id
    ) order by row_number),'[]'::jsonb),
    case when (select count(*) from ordered)>page_limit then
      rtrim(translate(replace(encode(convert_to(jsonb_build_object(
        'id',(select id from visible order by row_number desc limit 1),
        'key',(select sort_key from visible order by row_number desc limit 1)
      )::text,'UTF8'),'base64'),E'\n',''),'+/','-_'),'=') else null end
  from visible
  into result_clients,next_cursor;

  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return jsonb_build_object('status','ok','clients',result_clients,'next_cursor',next_cursor);
end
$function$;

CREATE OR REPLACE FUNCTION app_private.po_priority_source()
 RETURNS TABLE(event_key text, kind text, workspace_id uuid, workspace_name text, created_at timestamp with time zone, quantity integer, href text, waiting_since timestamp with time zone, latest_at timestamp with time zone, seats jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.event_key, s.kind, s.workspace_id, s.workspace_name, s.created_at, s.quantity, s.href, s.created_at, s.latest_at, null::jsonb from (
  -- Payments, not financial transactions: a refund of a waiting payment needs no second decision.
  select 'fx:'||l.workspace_id::text||':'||l.currency||':EGP' as event_key,
    'fx_pending'::text as kind,l.workspace_id,w.name as workspace_name,min(l.waiting_since) as created_at,
    count(*)::integer as quantity,'/reports?workspace='||l.workspace_id::text as href,
    max(l.waiting_since) as latest_at
  from app_private.po_fx_waiting_lines(null,null) l join public.workspaces w on w.id=l.workspace_id
  where l.kind='collection' group by l.workspace_id,l.currency,w.name
  union all
  select 'registration:'||c.workspace_id::text,'registration',c.workspace_id,w.name,min(c.created_at),count(*)::integer,
    '/registration-approvals?workspace='||c.workspace_id::text,max(c.created_at)
  from public.clients c join public.workspaces w on w.id=c.workspace_id
  where c.approval_state='pending-approval' and c.deactivated_at is null group by c.workspace_id,w.name
  union all
  -- A salary month nobody has finished, from the second day after it. The link opens that month, not the running one.
  select 'payroll:'||d.month::text,'payroll',null::uuid,'Platform',min(d.since),count(*)::integer,'/payroll?month='||to_char(d.month,'YYYY-MM'),min(d.since)
  from app_private.p7_salaries_due() d group by d.month
  union all
  select 'overdue:'||o.workspace_id::text,'overdue',o.workspace_id,w.name,
    min(o.due_on::timestamptz),count(*)::integer,
    '/payments?workspace='||o.workspace_id::text,
    -- An installment joins the list the day after it was due, at midnight in Cairo.
    max((o.due_on+1)::timestamp at time zone 'Africa/Cairo')
  from app_private.po_open_installments(null) o join public.workspaces w on w.id=o.workspace_id
  where o.due_on<(statement_timestamp() at time zone 'Africa/Cairo')::date
  group by o.workspace_id,w.name
  union all
  select 'release:'||r.id::text,'release',null::uuid,'Platform',r.publish_at,1,'/studio/releases',r.created_at
  from public.po_releases r where r.status='scheduled' and r.publish_at>now()
  ) s
  union all
  -- Full now, by the live count. The key belongs to the episode, so the next time it fills up is unread again.
  select 'capacity:'||w.id::text||coalesce(':'||(array_agg(e.id::text order by e.recorded_at,e.id) filter(where e.id is not null))[1],''),
    'capacity',w.id,w.name,coalesce(min(e.recorded_at),w.created_at),cardinality(f.kinds),
    '/workspaces?workspace='||w.id::text,
    -- Unknown for one kind of seat is unknown for the workspace: that one may be the oldest.
    case when count(e.started_at)=cardinality(f.kinds) then min(e.started_at) end,
    -- One key is one episode, so nothing newer can arrive under it.
    coalesce(min(e.recorded_at),w.created_at),f.seats
  from public.workspaces w
  join public.workspace_limits lim on lim.workspace_id=w.id
    and num_nonnulls(lim.max_clients,lim.max_trainers,lim.max_sales)>0
  cross join lateral (
    -- `offset 0` keeps each step to one count, however often its result is used.
    select q.seats,array(select x->>'kind' from jsonb_array_elements(q.seats) x) as kinds
    from (select app_private.workspace_full_seats(w.id) as seats offset 0) q offset 0
  ) f
  left join app_private.workspace_full_episodes e
    on e.workspace_id=w.id and e.ended_at is null and e.seat_kind=any(f.kinds)
  where cardinality(f.kinds)>0
  group by w.id,w.name,w.created_at,f.kinds,f.seats
$function$;

CREATE OR REPLACE FUNCTION public.po_priority_details()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  most constant integer := 200;
  today constant date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  answer jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with feed as materialized (
    select s.* from app_private.po_priority_source() s
  ), registration as (
    select f.event_key, row_number() over(partition by f.event_key order by c.created_at,c.id) as rn,
      jsonb_build_object('client_id',c.id,'name',c.name,'package',v.name_en,'since',c.created_at,
        'amount_minor',coalesce(li.amount_minor,mi.amount_minor,l.price_minor,m.price_minor)::text,
        'currency',coalesce(l.currency,m.currency)) as line
    from feed f
    join public.clients c on c.workspace_id=f.workspace_id
      and c.approval_state='pending-approval' and c.deactivated_at is null
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join public.registration_link_installments li
      on li.workspace_id=l.workspace_id and li.link_id=l.id and li.seq=1
    left join app_private.manual_client_terms m
      on c.registration_link_id is null and m.workspace_id=c.workspace_id and m.client_id=c.id
    left join app_private.manual_client_installments mi
      on mi.workspace_id=m.workspace_id and mi.client_id=m.client_id and mi.seq=1
    where f.kind='registration'
  ), overdue as (
    select f.event_key, row_number() over(partition by f.event_key order by o.due_on,i.seq,o.obligation_id) as rn,
      jsonb_build_object('obligation_id',o.obligation_id,'client_id',o.client_id,'subscription_id',i.subscription_id,
        'name',c.name,'package',v.name_en,'seq',i.seq,'amount_minor',o.amount_minor::text,'currency',o.currency,
        'due_on',o.due_on,'days',today-o.due_on,'revision',coalesce(t.revision,0),'previous_event_id',t.id,
        -- A payment can only be recorded after the ones before it in the same plan.
        'after',(select e.id from public.subscription_installments e
          left join lateral (select p.kind from public.payment_events p
            where p.workspace_id=e.workspace_id and p.obligation_id=e.id order by p.revision desc limit 1) et on true
          where e.workspace_id=i.workspace_id and e.subscription_id=i.subscription_id and e.seq<i.seq
            and e.renewal_id is not distinct from i.renewal_id and et.kind is distinct from 'collection'
          order by e.seq desc limit 1)) as line
    from app_private.po_open_installments(null) o
    join feed f on f.kind='overdue' and f.workspace_id=o.workspace_id
    join public.subscription_installments i on i.workspace_id=o.workspace_id and i.id=o.obligation_id
    join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    join public.clients c on c.workspace_id=o.workspace_id and c.id=o.client_id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    left join lateral (select e.id,e.revision from public.payment_events e
      where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
    where o.due_on<today
  ), owed as materialized (
    select d.month, d.employee_id from app_private.p7_salaries_due() d
  ), payroll as (
    -- The same rows as the salary page. `blocked` says why one cannot be paid yet: no salary set, or points in another currency.
    select f.event_key, row_number() over(partition by f.event_key order by r.state->>'blocked' is not null,p.display_name,r.employee_id) as rn,
      jsonb_build_object('employee_id',r.employee_id,'name',coalesce(p.display_name,u.email),'role',p.role,
        'amount_minor',r.state->>'total_minor','currency',r.state#>>'{salary,currency}',
        'base_minor',r.state#>>'{salary,amount_minor}','blocked',r.state->>'blocked') as line
    from feed f
    cross join lateral (select substr(f.event_key,9)::date as month) m
    cross join lateral app_private.p7_payroll_rows((select array_agg(o.employee_id) from owed o where o.month=m.month),m.month) r
    left join public.staff_profiles p on p.user_id=r.employee_id
    left join auth.users u on u.id=r.employee_id
    where f.kind='payroll'
  ), listed as (
    select x.event_key, jsonb_agg(x.line order by x.rn) as lines from (
      select * from registration union all select * from overdue union all select * from payroll
    ) x where x.rn<=most group by x.event_key
  ), waiting as materialized (
    select l.* from app_private.po_fx_waiting_lines(null,null) l where exists(select 1 from feed where kind='fx_pending')
  ), fx as (
    -- Reports open on the month of the longest wait and count every transaction in it, not only payments.
    select f.event_key, jsonb_build_object('currency',split_part(f.event_key,':',3),
        'lines',count(*),'refunds',count(*) filter(where w.kind='refund'),
        'rates',count(distinct w.rate_day),'rate_day',min(w.rate_day),
        'in_reports',(select count(*) from app_private.po_fx_waiting_lines(f.workspace_id,
            date_trunc('month',f.created_at at time zone 'Africa/Cairo')::date) r
          where r.currency=split_part(f.event_key,':',3))) as facts
    from feed f join waiting w on w.workspace_id=f.workspace_id and w.currency=split_part(f.event_key,':',3)
    where f.kind='fx_pending' group by f.event_key,f.workspace_id,f.created_at
  ), capacity as (
    select f.event_key, jsonb_build_object('seats',f.seats) as facts from feed f where f.kind='capacity'
  ), release as (
    select f.event_key, jsonb_build_object('title',r.content->'title','publish_at',r.publish_at) as facts
    from feed f join public.po_releases r on 'release:'||r.id::text=f.event_key where f.kind='release'
  )
  select coalesce(jsonb_agg(jsonb_build_object('event_key',f.event_key,'kind',f.kind,'quantity',f.quantity)
      ||coalesce(fx.facts,capacity.facts,release.facts,jsonb_build_object('rows',coalesce(listed.lines,'[]'::jsonb)))
    order by f.event_key),'[]'::jsonb) into answer
  from feed f left join listed using(event_key) left join fx using(event_key)
    left join capacity using(event_key) left join release using(event_key);
  return jsonb_build_object('status','ok','as_of',statement_timestamp(),'items',answer);
end $function$;

CREATE OR REPLACE FUNCTION public.po_plan_downgrade(p_plan jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ws uuid; cid uuid; sid uuid; offer uuid; key uuid; hash bytea; c public.clients%rowtype; s public.subscriptions%rowtype;
  o public.package_offers%rowtype; v public.package_versions%rowtype; b public.package_versions%rowtype; d app_private.subscription_downgrades%rowtype; state text; rev integer; made uuid;
  one constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if jsonb_typeof(p_plan) is distinct from 'object' then return jsonb_build_object('status', 'invalid_input'); end if;
  -- Money already paid would have to go back, and nobody has decided how much, from when, or until when.
  if p_plan ->> 'when' in ('now', 'date') then return jsonb_build_object('status', 'undecided'); end if;
  if p_plan ->> 'when' is distinct from 'renewal' or coalesce(p_plan ->> 'ws', '') !~* one or coalesce(p_plan ->> 'client', '') !~* one or coalesce(p_plan ->> 'sub', '') !~* one
    or coalesce(p_plan ->> 'offer', '') !~* one or coalesce(p_plan ->> 'key', '') !~* one or coalesce(p_plan ->> 'price', '') !~ '^[1-9][0-9]{0,17}$'
    or coalesce(p_plan ->> 'rev', '') !~ '^(0|[1-9][0-9]{0,8})$' or coalesce(p_plan ->> 'cur', '') !~ '^[A-Z]{3}$' then return jsonb_build_object('status', 'invalid_input'); end if;
  ws := (p_plan ->> 'ws')::uuid; cid := (p_plan ->> 'client')::uuid; sid := (p_plan ->> 'sub')::uuid; offer := (p_plan ->> 'offer')::uuid; key := (p_plan ->> 'key')::uuid;
  hash := extensions.digest(convert_to(jsonb_build_array(ws, cid, sid, offer, p_plan ->> 'price', p_plan ->> 'cur', p_plan ->> 'rev')::text, 'UTF8'), 'sha256');
  -- The order every other change of a subscription takes, so a renewal, an upgrade or a refund at the same moment is seen.
  select * into c from public.clients x where x.workspace_id = ws and x.id = cid for update;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into s from public.subscriptions x where x.workspace_id = ws and x.client_id = cid and x.id = sid and x.kind = 'initial' for update;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into d from app_private.subscription_downgrades x where x.created_by = auth.uid() and x.request_key = key;
  if found then return case when d.request_hash = hash then jsonb_build_object('status', 'ok', 'id', d.id) else jsonb_build_object('status', 'key_conflict') end; end if;
  if c.deactivated_at is not null or c.approval_state <> 'approved' or c.deletion_state <> 'active' then return jsonb_build_object('status', 'closed'); end if;
  state := app_private.f13_project_entitlement(ws, sid, (clock_timestamp() at time zone 'Africa/Cairo')::date) ->> 'status';
  if state not in ('active', 'frozen') then return jsonb_build_object('status', case state when 'expired' then 'expired' when 'refunded' then 'closed' else 'waits' end); end if;
  select (select count(*) from public.subscription_renewals x where x.workspace_id = ws and x.subscription_id = sid) + (select count(*) from public.subscription_upgrades x where x.workspace_id = ws and x.subscription_id = sid) into rev;
  select * into o from public.package_offers x where x.workspace_id = ws and x.id = offer for share;
  select * into v from public.package_versions x where x.workspace_id = ws and x.id = o.current_version_id and x.offer_id = offer;
  select * into strict b from public.package_versions x where x.workspace_id = ws and x.id = app_private.subscription_last_version(ws, sid);
  if rev <> (p_plan ->> 'rev')::integer or v.id is null or not o.available or v.price_minor::text <> p_plan ->> 'price' or v.currency <> p_plan ->> 'cur' then return jsonb_build_object('status', 'changed'); end if;
  if v.currency <> b.currency or v.price_minor >= b.price_minor or v.offer_id = b.offer_id then return jsonb_build_object('status', 'not_lower'); end if;
  update app_private.subscription_downgrades x set closed_at = clock_timestamp(), closed_by = auth.uid(), closed_as = 'replaced' where x.workspace_id = ws and x.subscription_id = sid and x.closed_at is null;
  insert into app_private.subscription_downgrades(workspace_id, client_id, subscription_id, package_offer_id, seen_version_id, seen_price_minor, currency, created_by, request_key, request_hash)
    values (ws, cid, sid, offer, v.id, v.price_minor, v.currency, auth.uid(), key, hash) returning id into made;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'subscription.downgrade_planned', 'subscription_downgrades', made, ws, jsonb_build_object('client_id', cid, 'subscription_id', sid, 'package_version_id', v.id, 'price_minor', v.price_minor::text, 'currency', v.currency));
  return jsonb_build_object('status', 'ok', 'id', made);
end $function$;

CREATE OR REPLACE FUNCTION public.po_finance_month(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;

  with lines as materialized (
    select l.* from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(distinct l.subscription_id) from lines l)) x
  )
  select (select array_agg(distinct l.subscription_id) from lines l),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', s.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
      'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
      'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
      -- A rate that is missing: may it be typed already, or can the bank still send it? A refund waits with the payment it gives back.
      'type', case when l.rate is null and l.kind <> 'back' and app_private.po_rate_may_be_typed(l.currency, l.day) then true end,
      'typed', case when fx.provider_key = 'TYPED' then (fx.typed_at at time zone 'Africa/Cairo')::date end,
      -- One refund can give back several payments. They carry the same `op`.
      'op', g.refund_operation_id, 'said', why.reason, 'coach', (select p.display_name from public.staff_profiles p where p.user_id = why.coach_user_id), 'points', why.points::text,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', case when u.id is not null then 'upgrade' else x.why end,
      'pack', coalesce(case when u.id is null then x.pack end, (select v.name_en from public.package_versions v where v.workspace_id = s.workspace_id
        and v.id = coalesce(u.package_version_id, s.package_version_id))),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end, 'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      -- Only the last word about an instalment can be taken back, and not when some of it was refunded or the plan has ended.
      'can', case when l.kind = 'in' and x.tail_id = l.id and not exists (select 1 from app_private.ending_refunds o
        where o.workspace_id = l.workspace_id and o.subscription_id = l.subscription_id)
        and not exists (select 1 from public.refund_allocation_events o where o.workspace_id = l.workspace_id and o.source_collection_event_id = l.id) then true end
    )) order by l.day, l.id), '[]'::jsonb)
    into subs, list
  from lines l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join steps x on x.id = l.obligation_id
  left join public.subscription_upgrades u on u.workspace_id = l.workspace_id
    and u.id = case when l.kind = 'back' then l.source_id else l.id end
  left join public.refund_allocation_events g on l.kind = 'back' and g.workspace_id = l.workspace_id and g.id = l.id
  left join app_private.refund_reasons why on why.refund_operation_id = g.refund_operation_id
  left join app_private.income_rates fx on fx.workspace_id = l.workspace_id
    and fx.event_id = case when l.kind = 'back' then l.source_id else l.id end;
  return jsonb_build_object('status', 'ok', 'month', to_char(p_month, 'YYYY-MM'), 'lines', list,
      -- The newest saved rate of each currency, to compare a typed one with.
      'rates', coalesce((select jsonb_object_agg(q.source_currency, q.rate::text) from (
        select distinct on (s.source_currency) s.source_currency, s.rate from app_private.income_rates s
        where s.status = 'ready' and s.source_currency <> 'EGP' order by s.source_currency, s.transaction_at desc, s.event_id) q), '{}'::jsonb))
    || app_private.po_money_names(coalesce(subs, '{}'));
end $function$;
drop function public.po_move_to_smaller(jsonb);
drop function public.po_smaller_packages(uuid, uuid, uuid, date);
drop function app_private.smaller_packages_due();
drop function app_private.subscription_downgrade_now(uuid, uuid);
CREATE OR REPLACE FUNCTION app_private.subscription_downgrade_now(ws uuid, sid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', d.id, 'offer_id', d.package_offer_id, 'name_en', v.name_en, 'name_ar', v.name_ar, 'amount_minor', v.price_minor::text, 'currency', v.currency,
    'duration_days', v.duration_days, 'seen_minor', d.seen_price_minor::text, 'at', d.created_at,
    'state', case when not o.available or v.currency <> d.currency then 'gone' when v.price_minor >= b.price_minor then 'higher'
      when v.price_minor <> d.seen_price_minor or v.duration_days <> s.duration_days then 'price' else 'ready' end)
  from app_private.subscription_downgrades d
  join public.package_offers o on o.workspace_id = d.workspace_id and o.id = d.package_offer_id
  join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
  join public.package_versions s on s.workspace_id = d.workspace_id and s.id = d.seen_version_id
  join public.package_versions b on b.workspace_id = d.workspace_id and b.id = app_private.subscription_last_version(ws, sid)
  where d.workspace_id = ws and d.subscription_id = sid and d.closed_at is null
$function$;
alter function app_private.subscription_downgrade_now(uuid, uuid) owner to postgres;
revoke all on function app_private.subscription_downgrade_now(uuid, uuid) from public, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION app_private.subscription_last_version(ws uuid, sid uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select x.package_version_id from (
      select r.package_version_id, r.recorded_at from public.subscription_renewals r where r.workspace_id = ws and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = sid
      union all
      select u.package_version_id, u.recorded_at from public.subscription_upgrades u where u.workspace_id = ws and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = sid
    ) x order by x.recorded_at desc limit 1), (select s.package_version_id from public.subscriptions s where s.workspace_id = ws and s.id = sid))
$function$;
drop function app_private.smaller_quote(uuid, jsonb, uuid, date);
drop function app_private.smaller_facts(uuid, uuid, uuid, date);
drop function app_private.smaller_sources(uuid, uuid, jsonb);
drop function app_private.subscription_current_version(uuid, uuid, date);
alter table app_private.refund_reasons drop constraint refund_reasons_kind_check, drop constraint refund_reasons_shape_check,
  add constraint refund_reasons_kind_check check (kind in ('other', 'coach')),
  add constraint refund_reasons_shape_check check (case kind when 'other' then reason is not null and coach_user_id is null and points is null and entry_id is null
    else coach_user_id is not null and points > 0 and entry_id is not null end);
alter table app_private.subscription_downgrades drop constraint subscription_downgrades_day_check, drop column on_date, drop column suggested_minor, drop column agreed_minor, drop column reason,
  drop constraint subscription_downgrades_closed_as_check, add constraint subscription_downgrades_closed_as_check check (closed_as in ('cancelled', 'replaced', 'renewed', 'renewed_other', 'upgraded'));
delete from app_private.retention_purge_allowlist where table_oid = 'public.subscription_package_changes'::regclass;
drop table public.subscription_package_changes;
drop function app_private.guard_package_change();
notify pgrst, 'reload schema';
