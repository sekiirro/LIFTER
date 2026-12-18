-- S88 C18: schedule the existing expiry evaluator at 08:00 Africa/Cairo and
-- add recipient-scoped dismiss state to the existing F15 alert inbox.
-- pg_cron runs in UTC: the two guarded triggers cover Cairo UTC+02 and UTC+03.
-- Activation remains owner-controlled; this migration registers no jobs.

create function app_private.f23_subscription_expiry_cairo_hour_due(p_at timestamptz)
returns boolean
language sql stable security invoker set search_path = '' as $$
  select coalesce(
    p_at is not null
    and extract(hour from (p_at at time zone 'Africa/Cairo')) = 8
    and extract(minute from (p_at at time zone 'Africa/Cairo')) = 0,
    false
  )
$$;

create function app_private.f23_subscription_expiry_schedule_run()
returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_schedule_owner_required' using errcode = '42501';
  end if;
  if not app_private.f23_subscription_expiry_cairo_hour_due(clock_timestamp()) then
    return 0;
  end if;
  return app_private.f23_subscription_expiry_notices_run(null, 250);
end $$;

create function app_private.f23_subscription_expiry_schedule_deactivate()
returns void
language plpgsql security invoker set search_path = '' as $$
declare existing_job bigint;
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_schedule_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11023, 2);
  for existing_job in
    select jobid from cron.job
    where jobname in ('lifter-f23-expiry-0500utc', 'lifter-f23-expiry-0600utc')
      and username = current_user
  loop
    perform cron.unschedule(existing_job);
  end loop;
end $$;

create function app_private.f23_subscription_expiry_schedule_activate()
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user <> 'postgres' then
    raise exception 'f23_expiry_schedule_owner_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(11023, 2);
  perform app_private.f23_subscription_expiry_schedule_deactivate();
  perform cron.schedule(
    'lifter-f23-expiry-0500utc', '0 5 * * *',
    'select app_private.f23_subscription_expiry_schedule_run();'
  );
  perform cron.schedule(
    'lifter-f23-expiry-0600utc', '0 6 * * *',
    'select app_private.f23_subscription_expiry_schedule_run();'
  );
end $$;

alter function app_private.f23_subscription_expiry_cairo_hour_due(timestamptz) owner to postgres;
alter function app_private.f23_subscription_expiry_schedule_run() owner to postgres;
alter function app_private.f23_subscription_expiry_schedule_deactivate() owner to postgres;
alter function app_private.f23_subscription_expiry_schedule_activate() owner to postgres;
revoke all on function app_private.f23_subscription_expiry_cairo_hour_due(timestamptz),
  app_private.f23_subscription_expiry_schedule_run(),
  app_private.f23_subscription_expiry_schedule_deactivate(),
  app_private.f23_subscription_expiry_schedule_activate()
  from public, anon, authenticated, service_role;

alter table app_private.form_alert_inbox
  add column dismissed_at timestamptz;

create or replace function public.read_form_alert_inbox(
  p_limit integer default 50, p_before timestamptz default null
) returns table(delivery_id uuid, workspace_id uuid, source_assignment_id uuid,
  stage text, created_at timestamptz, read_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  inbox_row record;
begin
  if actor_id is null or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'form_alert_inbox_unavailable' using errcode = 'P0001';
  end if;
  for inbox_row in
    select i.* from app_private.form_alert_inbox i
    where i.recipient_user_id = actor_id
      and i.dismissed_at is null
      and (p_before is null or i.created_at < p_before)
      and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(
        i.workspace_id, i.source_assignment_id, actor_id
      ))
      and app_private.f15_alert_recipient_authorized(
        i.workspace_id, actor_id, i.stage
      )
    order by i.created_at desc, i.id desc limit p_limit
  loop
    insert into public.audit_events(
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      actor_id, 'form.alert_inbox_read', 'form_alert_inbox', inbox_row.id,
      inbox_row.workspace_id, jsonb_build_object('delivery_id', inbox_row.delivery_id,
        'source_assignment_id', inbox_row.source_assignment_id, 'stage', inbox_row.stage)
    );
    delivery_id := inbox_row.delivery_id;
    workspace_id := inbox_row.workspace_id;
    source_assignment_id := inbox_row.source_assignment_id;
    stage := inbox_row.stage;
    created_at := inbox_row.created_at;
    read_at := inbox_row.read_at;
    return next;
  end loop;
exception when others then
  raise exception 'form_alert_inbox_unavailable' using errcode = 'P0001';
end
$$;
alter function public.read_form_alert_inbox(integer, timestamptz) owner to postgres;
revoke all on function public.read_form_alert_inbox(integer, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.read_form_alert_inbox(integer, timestamptz) to authenticated;

create function public.dismiss_form_alert(p_delivery_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  inbox_row record;
begin
  if actor_id is null or p_delivery_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select i.* into inbox_row
  from app_private.form_alert_inbox i
  where i.delivery_id = p_delivery_id and i.recipient_user_id = actor_id
  for update;
  if not found or not app_private.f15_alert_recipient_authorized(
    inbox_row.workspace_id, actor_id, inbox_row.stage
  ) or (inbox_row.stage = 'client_trainer_24h'
    and not app_private.f15_alert_trainer_assignment_visible(
      inbox_row.workspace_id, inbox_row.source_assignment_id, actor_id
    )) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if inbox_row.dismissed_at is null then
    update app_private.form_alert_inbox
    set dismissed_at = clock_timestamp()
    where id = inbox_row.id and recipient_user_id = actor_id
      and dismissed_at is null;
    if found then
      insert into public.audit_events(
        actor_user_id, action, target_table, target_id, workspace_id, details
      ) values (
        actor_id, 'form.alert_inbox_dismissed', 'form_alert_inbox', inbox_row.id,
        inbox_row.workspace_id, jsonb_build_object('delivery_id', inbox_row.delivery_id)
      );
    end if;
  end if;
  return jsonb_build_object('status', 'dismissed');
exception when others then
  raise exception 'form_alert_inbox_unavailable' using errcode = 'P0001';
end
$$;
alter function public.dismiss_form_alert(uuid) owner to postgres;
revoke all on function public.dismiss_form_alert(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.dismiss_form_alert(uuid) to authenticated;

notify pgrst, 'reload schema';
