-- TP-PO-1 (TP-BG-07): two event-driven Trainer notices, additive to the F23 staff inbox:
-- client_assigned (new responsibility) and checkin_submitted (my client's weekly check-in).
-- Time-based approaching/late stages need a scheduler and are not part of this migration.

alter table app_private.staff_inbox_notices drop constraint staff_inbox_notices_kind_check;
alter table app_private.staff_inbox_notices add constraint staff_inbox_notices_kind_check
  check (notice_kind in (
    'food_replacement_open', 'monthly_quality_reminder',
    'subscription_expiring_t3', 'subscription_expiring_t3_short_lead',
    'subscription_expired', 'client_assigned', 'checkin_submitted'
  ));

create or replace function app_private.tp_enqueue_trainer_notice(
  p_workspace_id uuid, p_recipient uuid, p_client_id uuid, p_notice_kind text, p_source_key uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare notice_id uuid;
begin
  insert into app_private.staff_inbox_notices(
    workspace_id, recipient_user_id, notice_kind, source_key, client_id)
  values (p_workspace_id, p_recipient, p_notice_kind, p_source_key, p_client_id)
  on conflict do nothing
  returning id into notice_id;
  if notice_id is not null then
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'staff_notice.enqueued', 'staff_inbox_notices', notice_id, p_workspace_id,
      jsonb_build_object('notice_kind', p_notice_kind));
  end if;
end $$;

create or replace function app_private.tp_notify_client_assigned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ended_at is null
    and app_private.current_assigned_trainer(new.workspace_id, new.client_id) = new.trainer_user_id then
    perform app_private.tp_enqueue_trainer_notice(
      new.workspace_id, new.trainer_user_id, new.client_id, 'client_assigned', new.id);
  end if;
  return new;
end $$;

create or replace function app_private.tp_notify_checkin_submitted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target record;
begin
  select a.client_id, app_private.current_assigned_trainer(a.workspace_id, a.client_id) as trainer
    into target
  from public.form_assignments a
  join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id
    and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  where a.workspace_id = new.workspace_id and a.id = new.assignment_id;
  if found and target.trainer is not null then
    perform app_private.tp_enqueue_trainer_notice(
      new.workspace_id, target.trainer, target.client_id, 'checkin_submitted', new.assignment_id);
  end if;
  return new;
end $$;

alter function app_private.tp_enqueue_trainer_notice(uuid, uuid, uuid, text, uuid) owner to postgres;
alter function app_private.tp_notify_client_assigned() owner to postgres;
alter function app_private.tp_notify_checkin_submitted() owner to postgres;
revoke all on function app_private.tp_enqueue_trainer_notice(uuid, uuid, uuid, text, uuid),
  app_private.tp_notify_client_assigned(), app_private.tp_notify_checkin_submitted()
  from public, anon, authenticated, service_role;

drop trigger if exists tp_client_assigned_notice on public.client_trainer_assignments;
create trigger tp_client_assigned_notice after insert on public.client_trainer_assignments
  for each row execute function app_private.tp_notify_client_assigned();
drop trigger if exists tp_checkin_submitted_notice on app_private.form_submissions;
create trigger tp_checkin_submitted_notice after insert on app_private.form_submissions
  for each row execute function app_private.tp_notify_checkin_submitted();

create or replace function public.read_staff_notices(p_limit integer default 50, p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); notices jsonb;
begin
  if actor is null or not exists (
    select 1 from public.staff_profiles p where p.user_id = actor
  ) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or (p_before is not null and not isfinite(p_before)) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'notice_id', x.id, 'workspace_id', x.workspace_id, 'notice_kind', x.notice_kind,
      'source_key', x.source_key, 'created_at', x.created_at, 'read_at', x.read_at,
      'client_name', case when x.notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead', 'subscription_expired',
        'client_assigned', 'checkin_submitted'
      ) then x.client_name else null end,
      'expiry_date', case when x.notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead', 'subscription_expired'
      ) then x.source_revision::date else null end,
      'dismissed_at', x.dismissed_at)
      order by x.created_at desc, x.id desc), '[]'::jsonb) into notices
  from (
    select n.*, c.name as client_name from app_private.staff_inbox_notices n
    left join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    where n.recipient_user_id = actor and n.dismissed_at is null
      and app_private.has_workspace_access(n.workspace_id, 'coaching_work')
      and (p_before is null or n.created_at < p_before)
    order by n.created_at desc, n.id desc limit p_limit
  ) x;
  return jsonb_build_object('status', 'ok', 'notices', notices);
end $$;

alter function public.read_staff_notices(integer, timestamptz) owner to postgres;
revoke all on function public.read_staff_notices(integer, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.read_staff_notices(integer, timestamptz) to authenticated;
notify pgrst, 'reload schema';
