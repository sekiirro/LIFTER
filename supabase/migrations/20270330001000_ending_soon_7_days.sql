-- ============================================================================
-- 20270330001000_ending_soon_7_days.sql
-- Ending soon = 7 Cairo days (start(end_day - 7) <= now < start(end_day)),
-- final 72 hours visually urgent (computed on display, never stored, never a
-- second notice).
--
-- Replaces:
--   1. app_private.f23_subscription_expiry_notices_run (staff notices -> 7d,
--      stage 't3' preserved for zero duplicates, client notices stay 72h/24h,
--      bulk client_entitlements scan, + drain helper so 10k clients never drop)
--   2. public.staff_client_directory_v2 (optional expiringHours filter for
--      owners; trainers unchanged at 72h)
--   3. public.wo_home_summary (old Home expiring_rows -> 7 Cairo days)
--
-- Own down script: wo-redesign/W03/integration/20270330001000_ending_soon_7_days_down.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Scan-once + short-lock expiry notice architecture:
--    - f23_subscription_expiry_notices_scan: read-only, ZERO locks held, exact
--      original resolved-subscription scan (client 72h/24h/expired unchanged;
--      staff early notice moved to 7 Cairo days keeping stage 't3').
--    - f23_subscription_expiry_notices_process_one: locks ONE client + ONE
--      canonical subscription, re-projects, enqueues idempotently.
--    - f23_subscription_expiry_notices_drain_proc (PROCEDURE): scans ONCE with
--      zero locks, then loops through all due candidates committing every
--      p_commit_every (default 25) rows so client locks stay <50 ms and
--      leading no-op rows never block anyone behind them.
--    - f23_subscription_expiry_schedule_drain (PROCEDURE): daily cron runner.
--    - f23_subscription_expiry_notices_drain (FUNCTION): scan-once single-pass
--      drain for SQL callers (and f23_subscription_expiry_schedule_run).
--    - public.run_subscription_expiry_notices (API/service_role): stays
--      bounded to one 250-row batch so PostgREST 8s timeout is never hit.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_notices_scan(
  p_now timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS TABLE(
  workspace_id uuid,
  client_id uuid,
  subscription_id uuid,
  end_day date,
  status text,
  expiry_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  scan_now timestamptz := coalesce(p_now, clock_timestamp());
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_owner_required' using errcode = '42501';
  end if;
  if p_now is not null and not isfinite(p_now) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
  with resolved as (
    select distinct s.workspace_id, s.client_id,
      app_private.f19_resolve_subscription_id(s.workspace_id, s.id) as subscription_id
    from public.subscriptions s
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
    where c.approval_state = 'approved' and c.deactivated_at is null
  ), projected as (
    select r.*, e.value->>'status' as status,
      nullif(e.value->>'effective_end_exclusive', '')::date as end_day
    from resolved r
    cross join lateral (select app_private.f13_project_entitlement(
      r.workspace_id, r.subscription_id, (scan_now at time zone 'Africa/Cairo')::date) as value) e
  ), due as (
    select p.*,
      app_private.f23_cairo_date_start(p.end_day) as expiry_at,
      app_private.f23_cairo_date_start(p.end_day - 7) as staff_start_at
    from projected p
    where p.end_day is not null and p.status in ('future', 'active', 'frozen', 'expired')
  )
  select d.workspace_id, d.client_id, d.subscription_id, d.end_day, d.status, d.expiry_at
  from due d
  where (
    -- Staff 7-day early notice (keeps stage 't3' so existing 72h notices never duplicate).
    (d.status in ('future', 'active', 'frozen')
      and scan_now < d.expiry_at and scan_now >= d.staff_start_at
      and not exists (select 1 from app_private.staff_inbox_notices n
        where n.workspace_id = d.workspace_id and n.source_key = d.subscription_id
          and n.source_stage = 't3' and n.source_revision = d.end_day::text))
    -- Client 72-hour reminder (exact original rule, unchanged).
    or (d.status in ('future', 'active', 'frozen')
      and scan_now < d.expiry_at and scan_now >= d.expiry_at - interval '72 hours'
      and not exists (select 1 from app_private.client_inbox_notices n
        where n.workspace_id = d.workspace_id and n.client_id = d.client_id
          and n.source_key = d.subscription_id and n.source_revision = d.end_day::text
          and n.source_stage = 't3'
          and not exists (select 1 from public.subscription_renewals r
            where r.workspace_id = d.workspace_id
              and r.predecessor_subscription_id = d.subscription_id)))
    -- Client 24-hour reminder (exact original rule, unchanged).
    or (d.status in ('future', 'active', 'frozen')
      and scan_now < d.expiry_at and scan_now >= d.expiry_at - interval '24 hours'
      and not exists (select 1 from app_private.client_inbox_notices n
        where n.workspace_id = d.workspace_id and n.client_id = d.client_id
          and n.source_key = d.subscription_id and n.source_revision = d.end_day::text
          and n.source_stage = 't1'
          and not exists (select 1 from public.subscription_renewals r
            where r.workspace_id = d.workspace_id
              and r.predecessor_subscription_id = d.subscription_id)))
    -- Expired notice for staff and client (exact original rule, unchanged).
    or (d.status = 'expired' and scan_now >= d.expiry_at
      and (
        not exists (select 1 from app_private.staff_inbox_notices n
          where n.workspace_id = d.workspace_id and n.source_key = d.subscription_id
            and n.notice_kind = 'subscription_expired' and n.source_revision = d.end_day::text)
        or not exists (select 1 from app_private.client_inbox_notices n
          where n.workspace_id = d.workspace_id and n.client_id = d.client_id
            and n.source_key = d.subscription_id and n.source_revision = d.end_day::text
            and n.source_stage = 'expiry'
            and not exists (select 1 from public.subscription_renewals r
              where r.workspace_id = d.workspace_id
                and r.predecessor_subscription_id = d.subscription_id))
      ))
  )
  order by d.workspace_id, d.subscription_id;
end $function$;

CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_notices_process_one(
  p_workspace_id uuid,
  p_client_id uuid,
  p_subscription_id uuid,
  p_now timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  sampled timestamptz;
  today_cairo date;
  client_row public.clients%rowtype;
  subscription public.subscriptions%rowtype;
  canonical_subscription_id uuid;
  projection jsonb;
  end_day date;
  expiry_at timestamptz;
  staff_window_start timestamptz;
  first_eligible_at timestamptz;
  stage_kind text;
  client_kind text;
  client_stage text;
  recipient uuid;
  notice_id uuid;
  total integer := 0;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_owner_required' using errcode = '42501';
  end if;

  -- Same F13 writer order: client row first, then the canonical subscription.
  select c.* into client_row from public.clients c
  where c.workspace_id = p_workspace_id and c.id = p_client_id
  for update;
  if not found or client_row.approval_state <> 'approved' or client_row.deactivated_at is not null then
    return 0;
  end if;
  canonical_subscription_id := app_private.f19_resolve_subscription_id(
    p_workspace_id, p_subscription_id);
  if canonical_subscription_id is null then return 0; end if;
  select s.* into subscription from public.subscriptions s
  where s.workspace_id = p_workspace_id and s.client_id = p_client_id
    and s.id = canonical_subscription_id
  for update;
  if not found then return 0; end if;

  -- F13 starts the initial term on the activation's Cairo date.
  select app_private.f23_cairo_date_start(
    (min(a.activated_at) at time zone 'Africa/Cairo')::date)
  into first_eligible_at
  from public.subscription_activations a
  where a.workspace_id = p_workspace_id
    and app_private.f19_resolve_subscription_id(
      a.workspace_id, a.subscription_id) = canonical_subscription_id;

  -- Re-sample and re-project after both lifecycle locks have been acquired.
  sampled := case when p_now is null then clock_timestamp() else p_now end;
  today_cairo := (sampled at time zone 'Africa/Cairo')::date;
  projection := app_private.f13_project_entitlement(
    p_workspace_id, canonical_subscription_id, today_cairo);
  end_day := nullif(projection->>'effective_end_exclusive', '')::date;
  if end_day is null then return 0; end if;
  expiry_at := app_private.f23_cairo_date_start(end_day);
  staff_window_start := app_private.f23_cairo_date_start(end_day - 7);
  stage_kind := null;
  if projection->>'status' in ('future', 'active', 'frozen')
    and sampled < expiry_at and sampled >= staff_window_start then
    stage_kind := case when first_eligible_at > staff_window_start
      then 'subscription_expiring_t3_short_lead' else 'subscription_expiring_t3' end;
  elsif projection->>'status' = 'expired' and sampled >= expiry_at then
    stage_kind := 'subscription_expired';
  end if;

  if stage_kind is not null then
    for recipient in
      select distinct recipients.user_id from (
        select p.user_id from public.staff_profiles p
          where p.role = 'platform_owner'::public.staff_role
        union
        select m.user_id from public.workspace_memberships m
          join public.staff_profiles p on p.user_id = m.user_id
          where m.workspace_id = p_workspace_id and m.revoked_at is null
            and p.role = 'workspace_owner'::public.staff_role
        union
        select m.user_id from public.workspace_memberships m
          join public.staff_profiles p on p.user_id = m.user_id
          where m.workspace_id = p_workspace_id and m.revoked_at is null
            and p.role = 'trainer'::public.staff_role
            and app_private.role_has_capability(p.role, 'coaching_work')
      ) recipients
    loop
      notice_id := null;
      insert into app_private.staff_inbox_notices(
        workspace_id, recipient_user_id, notice_kind, source_key, source_revision,
        client_id, source_stage
      ) values (
        p_workspace_id, recipient, stage_kind, canonical_subscription_id, end_day::text,
        p_client_id,
        case when stage_kind = 'subscription_expired' then 'expiry' else 't3' end
      ) on conflict (workspace_id, recipient_user_id, source_key, source_revision, source_stage) do nothing
      returning id into notice_id;
      if notice_id is not null then
        total := total + 1;
        insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
        values (auth.uid(), 'staff_notice.enqueued', 'staff_inbox_notices', notice_id,
          p_workspace_id, jsonb_build_object(
            'notice_kind', stage_kind, 'subscription_id', canonical_subscription_id,
            'effective_expiry_revision', end_day::text));
      end if;
    end loop;
  end if;

  -- Client reminders stay at 72 hours (t3), 24 hours (t1), and expiry.
  if not exists (select 1 from public.subscription_renewals r
    where r.workspace_id = p_workspace_id
      and r.predecessor_subscription_id = canonical_subscription_id) then
    if projection->>'status' in ('future', 'active', 'frozen') and sampled < expiry_at then
      if sampled >= expiry_at - interval '72 hours' and not exists (
        select 1 from app_private.client_inbox_notices n
        where n.workspace_id = p_workspace_id and n.client_id = p_client_id
          and n.source_key = canonical_subscription_id and n.source_revision = end_day::text
          and n.source_stage = 't3') then
        client_stage := 't3';
        client_kind := case when first_eligible_at > expiry_at - interval '72 hours'
          then 'subscription_expiring_t3_short_lead' else 'subscription_expiring_t3' end;
        notice_id := app_private.f22_enqueue_client_notice(
          p_workspace_id, p_client_id, client_kind, canonical_subscription_id,
          end_day::text, client_stage);
        if notice_id is not null then total := total + 1; end if;
      end if;
      if sampled >= expiry_at - interval '24 hours' and not exists (
        select 1 from app_private.client_inbox_notices n
        where n.workspace_id = p_workspace_id and n.client_id = p_client_id
          and n.source_key = canonical_subscription_id and n.source_revision = end_day::text
          and n.source_stage = 't1') then
        notice_id := app_private.f22_enqueue_client_notice(
          p_workspace_id, p_client_id, 'subscription_expiring_t1',
          canonical_subscription_id, end_day::text, 't1');
        if notice_id is not null then total := total + 1; end if;
      end if;
    elsif projection->>'status' = 'expired' and sampled >= expiry_at and not exists (
      select 1 from app_private.client_inbox_notices n
      where n.workspace_id = p_workspace_id and n.client_id = p_client_id
        and n.source_key = canonical_subscription_id and n.source_revision = end_day::text
        and n.source_stage = 'expiry') then
      notice_id := app_private.f22_enqueue_client_notice(
        p_workspace_id, p_client_id, 'subscription_expired',
        canonical_subscription_id, end_day::text, 'expiry');
      if notice_id is not null then total := total + 1; end if;
    end if;
  end if;

  return total;
end $function$;

-- Bounded single-batch runner (kept for backward compatibility & API timeout safety).
CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_notices_run(
  p_now timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_limit integer DEFAULT 250
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  candidate record;
  total integer := 0;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_owner_required' using errcode = '42501';
  end if;
  if (p_now is not null and not isfinite(p_now)) or p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  for candidate in
    select s.workspace_id, s.client_id, s.subscription_id
    from app_private.f23_subscription_expiry_notices_scan(p_now) s
    limit p_limit
  loop
    total := total + app_private.f23_subscription_expiry_notices_process_one(
      candidate.workspace_id, candidate.client_id, candidate.subscription_id, p_now);
  end loop;
  return total;
end $function$;

-- Scan-once single-pass drain function (never re-scans; never stalls on 0-new-notices).
CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_notices_drain(
  p_now timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_batch_size integer DEFAULT 250
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  candidate record;
  total integer := 0;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_owner_required' using errcode = '42501';
  end if;
  if (p_now is not null and not isfinite(p_now)) or p_batch_size is null or p_batch_size < 1 or p_batch_size > 10000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  -- Scan ONCE (no locks held during scan), then process every due candidate.
  for candidate in
    select s.workspace_id, s.client_id, s.subscription_id
    from app_private.f23_subscription_expiry_notices_scan(p_now) s
  loop
    total := total + app_private.f23_subscription_expiry_notices_process_one(
      candidate.workspace_id, candidate.client_id, candidate.subscription_id, p_now);
  end loop;
  return total;
end $function$;

-- Scan-once, commit-between-batches PROCEDURE (authoritative daily cron runner):
-- Scans ONCE with zero locks into pg_temp, then commits every p_commit_every
-- candidates (default 5) so no client row lock is held longer than ~300 ms and
-- leading no-op rows never block anyone behind them.
-- Note: PostgreSQL forbids SET clauses on procedures that execute COMMIT; all
-- identifiers below are schema-qualified (same pattern as p7_checkin_delay_run).
CREATE OR REPLACE PROCEDURE app_private.f23_subscription_expiry_notices_drain_proc(
  p_now timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_commit_every integer DEFAULT 5
)
LANGUAGE plpgsql
AS $procedure$
declare
  cand record;
  in_batch integer := 0;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_owner_required' using errcode = '42501';
  end if;
  if (p_now is not null and not pg_catalog.isfinite(p_now)) or p_commit_every is null or p_commit_every < 1 or p_commit_every > 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  create temp table if not exists pg_temp._f23_expiry_due (
    ord integer primary key,
    workspace_id uuid not null,
    client_id uuid not null,
    subscription_id uuid not null
  ) on commit preserve rows;
  truncate table pg_temp._f23_expiry_due;

  insert into pg_temp._f23_expiry_due (ord, workspace_id, client_id, subscription_id)
  select row_number() over (order by s.workspace_id, s.subscription_id)::integer,
    s.workspace_id, s.client_id, s.subscription_id
  from app_private.f23_subscription_expiry_notices_scan(p_now) s;
  -- Release read snapshot before acquiring any row locks.
  commit;

  for cand in
    select workspace_id, client_id, subscription_id
    from pg_temp._f23_expiry_due
    order by ord
  loop
    perform app_private.f23_subscription_expiry_notices_process_one(
      cand.workspace_id, cand.client_id, cand.subscription_id, p_now);
    in_batch := in_batch + 1;
    if in_batch >= p_commit_every then
      commit;
      in_batch := 0;
    end if;
  end loop;

  drop table if exists pg_temp._f23_expiry_due;
  commit;
end $procedure$;

CREATE OR REPLACE PROCEDURE app_private.f23_subscription_expiry_schedule_drain()
LANGUAGE plpgsql
AS $procedure$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_schedule_owner_required' using errcode = '42501';
  end if;
  if not app_private.f23_subscription_expiry_cairo_hour_due(pg_catalog.clock_timestamp()) then
    return;
  end if;
  call app_private.f23_subscription_expiry_notices_drain_proc(null, 5);
end $procedure$;

CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_schedule_activate()
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_schedule_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11023, 2);
  perform app_private.f23_subscription_expiry_schedule_deactivate();
  perform cron.schedule(
    'lifter-f23-expiry-0500utc', '0 5 * * *',
    'call app_private.f23_subscription_expiry_schedule_drain();'
  );
  perform cron.schedule(
    'lifter-f23-expiry-0600utc', '0 6 * * *',
    'call app_private.f23_subscription_expiry_schedule_drain();'
  );
end $function$;

CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_schedule_run()
RETURNS integer
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_schedule_owner_required' using errcode = '42501';
  end if;
  if not app_private.f23_subscription_expiry_cairo_hour_due(clock_timestamp()) then
    return 0;
  end if;
  return app_private.f23_subscription_expiry_notices_drain(null, 250);
end $function$;

-- API / service_role entrypoint stays bounded to one 250-row batch so the
-- 8-second PostgREST statement timeout is never exceeded; the scheduled cron
-- procedure (f23_subscription_expiry_schedule_drain) is the authoritative
-- full-drain runner with short per-batch commits.
CREATE OR REPLACE FUNCTION public.run_subscription_expiry_notices()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return app_private.f23_subscription_expiry_notices_run(null, 250);
end $function$;

REVOKE ALL ON FUNCTION app_private.f23_subscription_expiry_notices_scan(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.f23_subscription_expiry_notices_process_one(uuid, uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.f23_subscription_expiry_notices_run(timestamptz, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.f23_subscription_expiry_notices_drain(timestamptz, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON PROCEDURE app_private.f23_subscription_expiry_notices_drain_proc(timestamptz, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON PROCEDURE app_private.f23_subscription_expiry_schedule_drain() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.f23_subscription_expiry_schedule_activate() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.f23_subscription_expiry_schedule_run() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_subscription_expiry_notices() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_subscription_expiry_notices() TO service_role;

-- ----------------------------------------------------------------------------
-- 2. public.staff_client_directory_v2 — optional expiringHours for owners
--    (default 72h; trainers unchanged at 72h).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  hide_trainers boolean := true;
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  words text[];
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  expiring_hours integer := 72;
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
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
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
  if (select count(*) from jsonb_object_keys(query_filters)) > 7
    or (query_filters - array['status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned','expiringHours']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (query_filters ? 'expiringHours' and (
      jsonb_typeof(query_filters->'expiringHours') is distinct from 'number'
      or query_filters->>'expiringHours' !~ '^[1-9][0-9]{0,3}$'
      or (query_filters->>'expiringHours')::integer > 8760
    ))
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
      where k not in ('includeUnassigned', 'expiringHours') and jsonb_typeof(query_filters->k) is distinct from 'array')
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
  -- Trainers keep the standard 72-hour window; owners may supply expiringHours (e.g. 168 for 7 days).
  if not hide_trainers and query_filters ? 'expiringHours' then
    expiring_hours := (query_filters->>'expiringHours')::integer;
  end if;
  words := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(search_tokens));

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

  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.workspace_id = p_workspace_id
      and (cardinality(words) = 0 or not exists (
        select 1 from unnest(words) word
        where position(word in lower(normalize(c.name, NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.username_normalized, ''), NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.telegram_username, ''), NFKC))) = 0))
  ), stands as materialized (
    select * from app_private.client_entitlements(array[p_workspace_id], today)
  ), written as materialized (
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id,
        case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid,
        r.package_version_id, r.recorded_at, r.id,
        coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d
          where d.workspace_id = r.workspace_id and d.subscription_id = r.subscription_id and d.renewal_id = r.id
          order by d.revision desc limit 1), r.service_start_date) as start_on
      from public.subscription_renewals r
      left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
      where r.workspace_id = p_workspace_id
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id),
        u.package_version_id, u.recorded_at, u.id, u.service_start_date
      from public.subscription_upgrades u where u.workspace_id = p_workspace_id
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id),
        g.package_version_id, g.recorded_at, g.id, g.effective_on
      from public.subscription_package_changes g where g.workspace_id = p_workspace_id
    ) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'workout' and delivery.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'nutrition' and delivery.delivered_at >= submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.workspace_id, d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w
      where w.submitted_at is null and w.client_deadline_at is not null
      union all
      select w.workspace_id, w.client_id, w.submitted_at + interval '24 hours' as due_at, w.id as assignment_id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = w.workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = dispute.workspace_id and res.dispute_id = dispute.id
          where dispute.workspace_id = w.workspace_id and dispute.assignment_id = w.id and res.id is null)
    ) d
    order by d.workspace_id, d.client_id, d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id,
      min(d.delivered_at) filter (where d.plan_kind = 'workout') as workout_at,
      min(d.delivered_at) filter (where d.plan_kind = 'nutrition') as nutrition_at
    from public.plan_deliveries d
    where d.workspace_id = p_workspace_id
    group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state = 'pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive,
      coalesce(s.status, '') = 'awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name,
      version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date,
      v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    left join stands s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.subscriptions sub on sub.workspace_id = c.workspace_id and sub.id = s.subscription_id
    left join written y on y.workspace_id = c.workspace_id and y.sid = s.subscription_id
    left join public.package_versions version on version.workspace_id = c.workspace_id
      and version.id = coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id = version.workspace_id and offer.id = version.offer_id
    left join coached t on t.workspace_id = c.workspace_id and t.client_id = c.id
    left join plan_due p on p.workspace_id = c.workspace_id and p.client_id = c.id
    left join checkin k on k.workspace_id = c.workspace_id and k.client_id = c.id
    left join delivered v on v.workspace_id = c.workspace_id and v.client_id = c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status = 'frozen' and f.workspace_id = c.workspace_id and f.subscription_id = s.subscription_id
        and app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) > 0
        and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id)
      order by f.applied_on desc, f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state = 'pending-approval' then 'pending_approval'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status = 'active' and source.end_exclusive is not null
          and (
            (expiring_hours = 168 and sampled >= app_private.f23_cairo_date_start(source.end_exclusive - 7)
              and sampled < app_private.f23_cairo_date_start(source.end_exclusive))
            or (expiring_hours <> 168 and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours))
          ) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state = 'pending-approval' then 'other'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and (
            (expiring_hours = 168 and sampled >= app_private.f23_cairo_date_start(source.end_exclusive - 7)
              and sampled < app_private.f23_cairo_date_start(source.end_exclusive))
            or (expiring_hours <> 168 and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + make_interval(hours => expiring_hours))
          ) then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive) - sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status = 'expired' and source.end_exclusive is not null
        then greatest(0, (extract(epoch from (sampled - app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status = 'frozen' and source.freeze_started_at is not null
        then greatest(0, (extract(epoch from (sampled - source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) = 'infinity'::timestamptz then 'LOW'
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
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) - sampled)))::bigint end as urgency_remaining_seconds,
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
        when 'status' then (case when approval_state = 'pending-approval' then '0' else '1' end) || ':' || lifecycle_state
        when 'package' then lpad((4 - coalesce(tier_rank, 0))::text, 2, '0') || ':' || coalesce(package_name, '')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:' || to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC', 'YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end) || ':' ||
          coalesce(lpad((extract(epoch from urgency_due_at) * 1000000)::numeric(20,0)::text, 20, '0'), repeat('9', 20))
      end as sort_key,
      case when name ~ '\s' then split_part(name, ' ', 1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name, '^\S+\s*', '') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status) = 0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value = 'pending-approval' and lifecycle_state = 'pending_approval')
          or (wanted.value = 'active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value = lifecycle_state)
          or (wanted.value = 'other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages) = 0 or version_id = any(requested_packages))
      and ((cardinality(requested_trainers) = 0 and not include_unassigned)
        or (trainer_user_id = any(requested_trainers) and (not hide_trainers or trainer_user_id = actor))
        or (include_unassigned and trainer_user_id is null and approval_state = 'approved' and deletion_state = 'active'))
      and (cardinality(requested_expiry) = 0 or expiry_bucket = any(requested_expiry))
      and (cardinality(requested_urgency) = 0 or urgency = any(requested_urgency))
      and (cursor_id is null or
        (sort_direction = 'asc' and (sort_key > cursor_key or (sort_key = cursor_key and id > cursor_id))) or
        (sort_direction = 'desc' and (sort_key < cursor_key or (sort_key = cursor_key and id > cursor_id))))
  ), ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction = 'asc' then sort_key end asc,
        case when sort_direction = 'desc' then sort_key end desc, id asc
    ) as row_number
    from filtered
    order by case when sort_direction = 'asc' then sort_key end asc,
      case when sort_direction = 'desc' then sort_key end desc, id asc
    limit page_limit + 1
  ), visible as (
    select * from ordered where row_number <= page_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'clientId', id,
      'platformUsername', username_normalized,
      'telegramUsername', telegram_username,
      'firstName', first_name,
      'lastName', last_name,
      'lifecycleState', lifecycle_state,
      'effectiveExpiry', case when end_exclusive is null then null else app_private.f23_cairo_date_start(end_exclusive) end,
      'remainingSeconds', case when urgency is not null and lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then expiry_seconds else null end,
      'elapsedSeconds', elapsed_seconds,
      'resumptionDate', resumption_date,
      'packageVersionId', version_id,
      'packageName', package_name,
      'packageTierRank', tier_rank,
      'purchasedDuration', purchased_duration,
      'responsibleTrainerName', case when hide_trainers and trainer_user_id is distinct from actor
        then null else trainer_name end,
      'isAssignedToMe', coalesce(trainer_user_id = actor, false),
      'hasResponsibleTrainer', trainer_user_id is not null,
      'initialWorkoutDeliveredAt', initial_workout_delivered_at,
      'initialNutritionDeliveredAt', initial_nutrition_delivered_at,
      'joinedAt', created_at,
      'urgency', urgency,
      'pendingActivation', pending_activation,
      'urgencyKind', urgency_kind,
      'urgencyDueAt', urgency_due_at,
      'urgencyRemainingSeconds', urgency_remaining_seconds,
      'urgencySourceAssignmentId', urgency_source_assignment_id,
      'urgencySourceSubmissionId', case when urgency_source_assignment_id is not null and urgency_revision is not null
        then app_private.po_submission_revision_identifier(workspace_id, urgency_source_assignment_id, urgency_revision)
        else null end
    ) order by row_number), '[]'::jsonb),
    case when (select count(*) from ordered) > page_limit then
      rtrim(translate(replace(encode(convert_to(jsonb_build_object(
        'id', (select id from visible order by row_number desc limit 1),
        'key', (select sort_key from visible order by row_number desc limit 1)
      )::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') else null end
  from visible
  into result_clients, next_cursor;

  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'ok', 'clients', result_clients, 'next_cursor', next_cursor);
end $function$;

-- ----------------------------------------------------------------------------
-- 3. public.wo_home_summary — align old Home expiring_rows with 7 Cairo days
--    until W02-F-home replaces the old Home in Turn 4.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_home_summary(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  month_start date := date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date;
  can_pay boolean;
  can_approve boolean;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() not in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');
  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');

  with stands as materialized (
    select s.client_id, s.subscription_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
  ), approved_clients as materialized (
    select c.id, c.name, c.approval_state, st.subscription_id, st.status as sub_status, st.end_exclusive
    from public.clients c
    left join stands st on st.client_id = c.id
    where c.workspace_id = p_workspace_id and c.approval_state = 'approved'
  ), active_ids as materialized (
    select id from approved_clients where sub_status = 'active'
  ), pending_approvals as (
    select count(*)::integer as cnt
    from public.clients c
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'
  ), pending_followups as (
    select count(*)::integer as cnt
    from app_private.form_assignment_policies pol
    join public.form_assignments a on a.workspace_id = pol.workspace_id and a.policy_id = pol.id
    join app_private.form_submissions fs on fs.workspace_id = a.workspace_id and fs.assignment_id = a.id
    where pol.workspace_id = p_workspace_id and pol.trigger_kind = 'weekly_checkin'
      and (fs.submitted_at at time zone 'Africa/Cairo')::date between (today - 30) and today
      and fs.submitted_at + interval '24 hours' > sampled
      and not exists (select 1 from app_private.workforce_checkin_transitions tr
        where tr.workspace_id = a.workspace_id and tr.assignment_id = a.id and tr.status = 'Followed Up')
      and not exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = a.workspace_id and d.assignment_id = a.id and r.id is null)
  ), client_work as (
    select ac.id as client_id, ac.name,
      coalesce(pw.cnt, 0) as plans_waiting,
      coalesce(rw.cnt, 0) as pending_replacements
    from approved_clients ac
    left join (
      select p.client_id, count(*)::integer as cnt
      from public.plan_roots p
      where p.workspace_id = p_workspace_id and p.discarded_at is null
        and not exists (select 1 from public.plan_revisions r where r.workspace_id = p_workspace_id and r.plan_id = p.id)
      group by p.client_id
    ) pw on pw.client_id = ac.id
    left join (
      select q.client_id, count(*)::integer as cnt
      from public.food_replacement_requests q
      where q.workspace_id = p_workspace_id and q.status = 'open'
      group by q.client_id
    ) rw on rw.client_id = ac.id
    where coalesce(pw.cnt, 0) > 0 or coalesce(rw.cnt, 0) > 0
  ), expiring_rows as (
    select ac.subscription_id, ac.id as client_id, ac.name,
      app_private.f23_cairo_date_start(ac.end_exclusive) as effective_expiry,
      case when ac.sub_status = 'expired' then 'expired' else 'expiring' end as expiry_state
    from approved_clients ac
    where ac.subscription_id is not null and ac.end_exclusive is not null
      and (ac.sub_status = 'expired'
        or (ac.sub_status = 'active'
          and sampled >= app_private.f23_cairo_date_start(ac.end_exclusive - 7)
          and sampled < app_private.f23_cairo_date_start(ac.end_exclusive)))
    order by ac.name, ac.id
    limit 15
  ), raw_events as materialized (
    select e.id, e.kind, e.reverses_event_id, e.amount_minor, e.commission_minor, e.currency::text as currency,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.recorded_at, s.client_id, o.package_id,
      fx.status as fx_status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp,
      case when e.currency = 'EGP' then e.commission_minor::numeric when fx.status = 'ready' then e.commission_minor * fx.rate end as share_egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join public.package_versions v on v.workspace_id = s.workspace_id and v.id = coalesce(e.package_version_id, s.package_version_id)
    left join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id
    left join app_private.income_rates fx on e.currency <> 'EGP' and fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.workspace_id = p_workspace_id
      and e.kind in ('collection', 'correction_reversal')
  ), nothing as materialized (
    select c.id as a, r.id as b from raw_events r
    join raw_events c on c.id = r.reverses_event_id
    where r.reverses_event_id is not null
      and date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.fx_status is not distinct from r.fx_status and c.rate is not distinct from r.rate))
  ), dropped as materialized (
    select a as id from nothing
    union
    select b as id from nothing
  ), net_lines as materialized (
    select e.id, case e.kind when 'collection' then 'in' else 'undo' end as line_kind,
      e.day, e.recorded_at, e.client_id, e.package_id, e.rate, e.egp, e.share_egp
    from raw_events e
    where not exists (select 1 from dropped d where d.id = e.id)
    union all
    select a.id, 'back', a.effective_on, a.recorded_at, s.client_id, null::uuid,
      r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
    from public.refund_allocation_events a
    join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
    left join app_private.income_rates fx
      on a.currency <> 'EGP' and fx.workspace_id = a.workspace_id
      and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
    cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
    where a.workspace_id = p_workspace_id
  ), monthly_rev as (
    select
      coalesce(round(sum(n.egp)), 0)::bigint as amount_minor,
      coalesce(round(sum(n.share_egp)), 0)::bigint as commission_minor,
      count(*) filter (where n.rate is null)::integer as pending_count,
      count(*)::integer as cnt
    from net_lines n
    where n.day >= month_start and n.day <= today
  ), all_time_rev as (
    select
      coalesce(round(sum(n.egp)), 0)::bigint as amount_minor,
      coalesce(round(sum(n.share_egp)), 0)::bigint as commission_minor,
      count(*) filter (where n.rate is null)::integer as pending_count
    from net_lines n
    where n.day <= today
  ), rev_by_month as (
    select to_char(n.day, 'YYYY-MM') as ym,
      coalesce(round(sum(n.egp)), 0)::bigint as amount_minor,
      coalesce(round(sum(n.share_egp)), 0)::bigint as commission_minor,
      count(*) filter (where n.rate is null)::integer as pending_count
    from net_lines n
    where n.day <= today
    group by 1
    order by 1
  ), active_pkg as (
    select latest.package_id, count(*)::integer as cnt
    from (
      select distinct on (e.client_id) e.client_id, e.package_id
      from raw_events e
      join active_ids a on a.id = e.client_id
      where e.kind = 'collection' and e.package_id is not null
      order by e.client_id, e.recorded_at desc, e.id desc
    ) latest
    group by latest.package_id
  ), latest_pay as materialized (
    select distinct on (e.obligation_id) e.obligation_id, e.kind
    from public.payment_events e
    where can_pay and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), unpaid_inst as materialized (
    select i.subscription_id, i.currency, sum(i.amount_minor)::bigint as unpaid_minor
    from public.subscription_installments i
    left join latest_pay lp on lp.obligation_id = i.id
    where can_pay and i.workspace_id = p_workspace_id
      and lp.kind is distinct from 'collection'
      and not exists (select 1 from public.subscription_obligation_cancellations x
        where x.workspace_id = i.workspace_id and x.obligation_id = i.id)
    group by i.subscription_id, i.currency
  ), unpaid_by_sub as materialized (
    select u.subscription_id, sum(u.unpaid_minor)::bigint as total_unpaid,
      jsonb_agg(jsonb_build_object('currency', u.currency, 'unpaid_minor', u.unpaid_minor::text) order by u.currency) as by_currency
    from unpaid_inst u
    group by u.subscription_id
  ), ended_roots as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from app_private.ending_refunds r where can_pay and r.workspace_id = p_workspace_id
  ), bounded_payments as (
    select c.id as client_id, s.id as subscription_id, c.name, c.approval_state,
      pv.name_en as package_name,
      coalesce(s.price_minor, l.price_minor, m.price_minor, 0)::bigint as price_minor,
      coalesce(s.currency, l.currency, m.currency, 'EGP') as currency,
      coalesce(ub.by_currency, '[]'::jsonb) as unpaid_by_currency,
      case
        when c.approval_state is distinct from 'approved' then 'notApproved'
        when coalesce(ub.total_unpaid, 0) > 0 then 'installment'
        when s.id is not null and exists (
          select 1 from ended_roots er
          where er.root_sub_id = app_private.f19_resolve_subscription_id(p_workspace_id, s.id)
        ) and app_private.f22_refund_scope(p_workspace_id, s.id) = 'full' then 'refunded'
        else 'paid'
      end as payment_status,
      case when coalesce(ub.total_unpaid, 0) > 0 then 0
        when c.approval_state is distinct from 'approved' then 1 else 2 end as prio,
      coalesce(s.id, c.id) as sort_id
    from public.clients c
    left join public.subscriptions s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join unpaid_by_sub ub on ub.subscription_id = s.id
    left join public.package_versions pv on pv.workspace_id = c.workspace_id and pv.id = coalesce(s.package_version_id, c.package_version_id)
    where can_pay and c.workspace_id = p_workspace_id
    order by prio asc, sort_id asc
    limit 8
  ), payment_total as (
    select count(*)::integer as cnt from public.clients c where can_pay and c.workspace_id = p_workspace_id
  ), unpaid_totals as (
    select coalesce(jsonb_agg(jsonb_build_object('currency', u.currency, 'unpaid_minor', u.amt::text) order by u.currency), '[]'::jsonb) as val
    from (select currency, sum(unpaid_minor)::bigint as amt from unpaid_inst group by currency) u
  ), pay_counts as (
    select count(distinct subscription_id)::integer as installment_clients
    from unpaid_inst where unpaid_minor > 0
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', today,
    'active_clients_count', (select count(*)::integer from active_ids),
    'pending_approvals_count', case when can_approve then (select cnt from pending_approvals) else null end,
    'pending_followups_count', (select cnt from pending_followups),
    'active_by_package', coalesce((select jsonb_agg(jsonb_build_object('package_id', package_id, 'count', cnt) order by cnt desc, package_id) from active_pkg), '[]'::jsonb),
    'client_work', coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', cw.client_id, 'name', cw.name,
      'plans_waiting_for_delivery', cw.plans_waiting,
      'pending_food_replacements', cw.pending_replacements
    ) order by cw.name, cw.client_id) from client_work cw), '[]'::jsonb),
    'expiring', coalesce((select jsonb_agg(jsonb_build_object(
      'subscription_id', e.subscription_id, 'client_id', e.client_id, 'name', e.name,
      'effective_expiry', e.effective_expiry, 'expiry_state', e.expiry_state
    )) from expiring_rows e), '[]'::jsonb),
    'monthly_revenue', (select jsonb_build_object('amount_minor', amount_minor::text, 'commission_minor', commission_minor::text, 'pending_count', pending_count, 'has_collections', cnt > 0) from monthly_rev),
    'all_time_revenue', (select jsonb_build_object('amount_minor', amount_minor::text, 'commission_minor', commission_minor::text, 'pending_count', pending_count) from all_time_rev),
    'revenue_by_month', coalesce((select jsonb_agg(jsonb_build_object('month', ym, 'amount_minor', amount_minor::text, 'commission_minor', commission_minor::text, 'pending_count', pending_count) order by ym) from rev_by_month), '[]'::jsonb),
    'payment_items', case when can_pay then coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', bp.client_id, 'subscription_id', bp.subscription_id, 'name', bp.name,
      'package_name', bp.package_name, 'approval_state', bp.approval_state,
      'payment_status', bp.payment_status, 'price_minor', bp.price_minor::text,
      'currency', bp.currency, 'unpaid_by_currency', case when bp.subscription_id is null then '[]'::jsonb else bp.unpaid_by_currency end
    ) order by bp.prio, bp.sort_id) from bounded_payments bp), '[]'::jsonb) else null end,
    'payment_summary', case when can_pay then jsonb_build_object(
      'total_count', (select cnt from payment_total),
      'installment_clients', (select installment_clients from pay_counts),
      'unpaid_totals', (select val from unpaid_totals)
    ) else null end
  ) into result;

  return result;
end $function$;

REVOKE ALL ON FUNCTION public.staff_client_directory_v2(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_client_directory_v2(uuid, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.wo_home_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wo_home_summary(uuid) TO authenticated;
