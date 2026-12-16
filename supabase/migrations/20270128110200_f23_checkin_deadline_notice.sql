-- F23 client-side check-in submission deadline notice. The notice is tied to
-- the assignment's configured deadline and is suppressed once a submission
-- exists. It uses the existing F22 client inbox and assignment-keyed dedupe.

alter table app_private.client_inbox_notices
  drop constraint client_inbox_notices_kind_check;
alter table app_private.client_inbox_notices
  add constraint client_inbox_notices_kind_check
  check (notice_kind in (
    'workout_delivered', 'nutrition_delivered', 'subscription_activated',
    'workout_delivered_activated', 'nutrition_delivered_activated',
    'checkin_reminder_day_of', 'checkin_reminder_followup',
    'food_replacement_resolved', 'checkin_submission_deadline',
    'subscription_expiring_t3', 'subscription_expiring_t3_short_lead',
    'subscription_expiring_t1', 'subscription_expired'
  ));
alter table app_private.client_inbox_notices
  drop constraint client_inbox_notices_stage_check;
alter table app_private.client_inbox_notices
  add constraint client_inbox_notices_stage_check
  check (source_stage in (
    'workout_delivered', 'nutrition_delivered', 'subscription_activated',
    'workout_delivered_activated', 'nutrition_delivered_activated',
    'checkin_reminder_day_of', 'checkin_reminder_followup',
    'food_replacement_resolved', 'checkin_submission_deadline',
    't3', 't1', 'expiry'
  ));

create or replace function app_private.f22_enqueue_client_notice(
  p_workspace_id uuid, p_client_id uuid, p_notice_kind text, p_source_key uuid,
  p_source_revision text, p_source_stage text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare notice_id uuid; expiry_kind boolean;
begin
  expiry_kind := p_notice_kind in (
    'subscription_expiring_t3', 'subscription_expiring_t3_short_lead',
    'subscription_expiring_t1', 'subscription_expired');
  if p_workspace_id is null or p_client_id is null or p_source_key is null
    or p_notice_kind is null or p_source_revision is null or p_source_stage is null
    or p_source_revision !~ '^(source|[0-9]{4}-[0-9]{2}-[0-9]{2})$'
    or (expiry_kind and not (
      (p_source_stage = 't3' and p_notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead'))
      or (p_source_stage = 't1' and p_notice_kind = 'subscription_expiring_t1')
      or (p_source_stage = 'expiry' and p_notice_kind = 'subscription_expired')
    ))
    or (not expiry_kind and (
      p_source_revision <> 'source' or p_source_stage <> p_notice_kind
      or p_notice_kind not in (
        'workout_delivered', 'nutrition_delivered', 'subscription_activated',
        'workout_delivered_activated', 'nutrition_delivered_activated',
        'checkin_reminder_day_of', 'checkin_reminder_followup',
        'food_replacement_resolved', 'checkin_submission_deadline')
    )) then
    raise exception 'invalid_client_notice' using errcode = '22023';
  end if;
  if expiry_kind and p_source_revision = 'source' then
    raise exception 'invalid_client_notice' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_client_id
      and c.approval_state = 'approved' and c.deactivated_at is null
  ) then
    return null;
  end if;
  insert into app_private.client_inbox_notices(
      workspace_id, client_id, notice_kind, source_key, source_revision, source_stage)
    values (p_workspace_id, p_client_id, p_notice_kind, p_source_key, p_source_revision, p_source_stage)
    on conflict (workspace_id, client_id, source_key, source_revision, source_stage) do nothing
    returning id into notice_id;
  if notice_id is null then
    select n.id into notice_id from app_private.client_inbox_notices n
      where n.workspace_id = p_workspace_id and n.client_id = p_client_id
        and n.notice_kind = p_notice_kind and n.source_key = p_source_key
        and n.source_revision = p_source_revision and n.source_stage = p_source_stage;
    return notice_id;
  end if;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'client_notice.enqueued', 'client_inbox_notices', notice_id, p_workspace_id,
      jsonb_build_object('client_id', p_client_id, 'notice_kind', p_notice_kind));
  return notice_id;
end $$;

create or replace function app_private.f22_enqueue_client_notice(
  p_workspace_id uuid, p_client_id uuid, p_notice_kind text, p_source_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return app_private.f22_enqueue_client_notice(
    p_workspace_id, p_client_id, p_notice_kind, p_source_key, 'source', p_notice_kind);
end $$;

create or replace function app_private.f23_checkin_deadline_notices_run(p_now timestamptz default null)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  now_ts timestamptz := coalesce(p_now, clock_timestamp());
  due record;
  total integer := 0;
  notice_id uuid;
  today date;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_checkin_owner_required' using errcode = '42501';
  end if;
  if not isfinite(now_ts) then raise exception 'invalid_input' using errcode = '22023'; end if;
  today := (now_ts at time zone 'Africa/Cairo')::date;
  for due in
    select a.workspace_id, a.id as assignment_id, a.client_id
    from public.form_assignments a
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where a.client_deadline_at is not null and a.client_deadline_at <= now_ts
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and not exists (select 1 from app_private.form_submissions s
        where s.workspace_id = a.workspace_id and s.assignment_id = a.id)
      and not exists (select 1 from app_private.client_inbox_notices n
        where n.workspace_id = a.workspace_id and n.client_id = a.client_id
          and n.notice_kind = 'checkin_submission_deadline' and n.source_key = a.id)
    order by a.client_deadline_at, a.workspace_id, a.id
  loop
    if app_private.f23_client_frozen_on(due.workspace_id, due.client_id, today)
      or not exists (select 1 from public.subscriptions s
        where s.workspace_id = due.workspace_id and s.client_id = due.client_id
          and app_private.f13_project_entitlement(s.workspace_id, s.id, today)->>'status' = 'active') then
      continue;
    end if;
    notice_id := app_private.f22_enqueue_client_notice(
      due.workspace_id, due.client_id, 'checkin_submission_deadline', due.assignment_id,
      'source', 'checkin_submission_deadline');
    if notice_id is not null then total := total + 1; end if;
  end loop;
  return total;
end $$;

create or replace function app_private.f23_weekly_checkin_schedule_activate() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_checkin_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11023, 1);
  perform app_private.f23_weekly_checkin_schedule_deactivate();
  perform cron.schedule('lifter-f23-weekly-checkins', '5 * * * *',
    'select app_private.f23_weekly_checkin_run(); select app_private.f23_checkin_reminders_run(); select app_private.f23_checkin_deadline_notices_run();');
end $$;

alter function app_private.f22_enqueue_client_notice(uuid, uuid, text, uuid, text, text) owner to postgres;
alter function app_private.f22_enqueue_client_notice(uuid, uuid, text, uuid) owner to postgres;
alter function app_private.f23_checkin_deadline_notices_run(timestamptz) owner to postgres;
alter function app_private.f23_weekly_checkin_schedule_activate() owner to postgres;
revoke all on function app_private.f22_enqueue_client_notice(uuid, uuid, text, uuid, text, text),
  app_private.f22_enqueue_client_notice(uuid, uuid, text, uuid),
  app_private.f23_checkin_deadline_notices_run(timestamptz),
  app_private.f23_weekly_checkin_schedule_activate()
  from public, anon, authenticated, service_role;

comment on function app_private.f23_checkin_deadline_notices_run(timestamptz) is
  'Enqueues one client inbox notice at/after each open weekly check-in client submission deadline; assignment ID is the dedupe key.';

notify pgrst, 'reload schema';
