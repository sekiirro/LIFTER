-- TP-PO-1 (TP-BG-07): time-based Trainer notices for the responsible trainer's own
-- clients, additive to the F23 staff inbox. Deadlines are the ones the directory
-- urgency projection already uses (D-03 form_submission_slas; check-in follow-up at
-- submitted_at + 24h). Drained by the existing every-minute cron worker.

alter table app_private.staff_inbox_notices drop constraint staff_inbox_notices_kind_check;
alter table app_private.staff_inbox_notices add constraint staff_inbox_notices_kind_check
  check (notice_kind in (
    'food_replacement_open', 'monthly_quality_reminder',
    'subscription_expiring_t3', 'subscription_expiring_t3_short_lead',
    'subscription_expired', 'client_assigned', 'checkin_submitted',
    'plan_due_soon', 'plan_overdue', 'checkin_due_soon', 'checkin_overdue'
  ));
-- One row per (recipient, source assignment, stage): the dedupe key.
alter table app_private.staff_inbox_notices drop constraint staff_inbox_notices_source_stage_check;
alter table app_private.staff_inbox_notices add constraint staff_inbox_notices_source_stage_check
  check (source_stage in ('source', 't3', 'expiry', 'deadline_soon', 'deadline_overdue'));

-- Approaching = plan within 24h (the projection's HIGH band); check-in follow-up
-- within the last 6h of its 24h window. Overdue keeps the F15 Q4 seven-day catch-up.
create or replace function app_private.tp_deadline_notices_run(
  p_now timestamptz default null,
  p_workspace_id uuid default null,
  p_limit integer default 250
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  scan_now timestamptz := coalesce(p_now, clock_timestamp());
  total integer;
begin
  if not isfinite(scan_now) or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  with initial_plan as (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, a.id as source_key, sla.deadline_at as due_at
    from app_private.form_submission_slas sla
    join public.form_assignments a
      on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
    join app_private.form_submissions s
      on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where (p_workspace_id is null or a.workspace_id = p_workspace_id)
      and sla.deadline_at <= scan_now + interval '24 hours'
      and sla.deadline_at > scan_now - interval '7 days'
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d
          where d.workspace_id = a.workspace_id and d.client_id = a.client_id
            and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at)
        and exists (select 1 from public.plan_deliveries d
          where d.workspace_id = a.workspace_id and d.client_id = a.client_id
            and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at)
      )
    order by a.workspace_id, a.client_id,
      case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end,
      s.submitted_at, a.id
  ), followup as (
    select a.workspace_id, a.client_id, a.id as source_key,
      s.submitted_at + interval '24 hours' as due_at
    from app_private.form_submissions s
    join public.form_assignments a
      on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where (p_workspace_id is null or a.workspace_id = p_workspace_id)
      and s.submitted_at <= scan_now - interval '18 hours'
      and s.submitted_at > scan_now - interval '8 days'
      and not exists (select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = a.workspace_id and t.assignment_id = a.id
          and t.status = 'Followed Up')
      and not exists (select 1 from app_private.workforce_checkin_disputes dispute
        left join app_private.workforce_checkin_dispute_resolutions resolution
          on resolution.workspace_id = dispute.workspace_id and resolution.dispute_id = dispute.id
        where dispute.workspace_id = a.workspace_id and dispute.assignment_id = a.id
          and resolution.id is null)
  ), due as (
    select i.*,
      case when i.due_at <= scan_now then 'plan_overdue' else 'plan_due_soon' end as notice_kind
    from initial_plan i
    union all
    select f.*,
      case when f.due_at <= scan_now then 'checkin_overdue' else 'checkin_due_soon' end
    from followup f
  ), staged as (
    select d.*, case when d.due_at <= scan_now then 'deadline_overdue'
      else 'deadline_soon' end as source_stage
    from due d
  ), pending as (
    select s.*, trainer.user_id
    from staged s
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      and c.approval_state = 'approved' and c.deactivated_at is null
    -- Active membership, trainer role and no deletion intent are inside this function.
    cross join lateral (
      select app_private.current_assigned_trainer(s.workspace_id, s.client_id) as user_id
    ) trainer
    cross join lateral (
      select app_private.f22_subscription_core(s.workspace_id, s.client_id) as summary
    ) subscription
    where trainer.user_id is not null
      and not coalesce(subscription.summary->>'status' = 'refunded'
        and subscription.summary->>'refund_scope' = 'full', false)
      and not exists (select 1 from app_private.staff_inbox_notices n
        where n.workspace_id = s.workspace_id and n.recipient_user_id = trainer.user_id
          and n.source_key = s.source_key and n.source_revision = 'source'
          and n.source_stage = s.source_stage)
    order by s.due_at, s.source_key
    limit p_limit
  ), inserted as (
    insert into app_private.staff_inbox_notices(
      workspace_id, recipient_user_id, notice_kind, source_key, client_id, source_stage)
    select workspace_id, user_id, notice_kind, source_key, client_id, source_stage from pending
    on conflict do nothing
    returning id, workspace_id, notice_kind
  ), audited as (
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    select auth.uid(), 'staff_notice.enqueued', 'staff_inbox_notices', id, workspace_id,
      jsonb_build_object('notice_kind', notice_kind)
    from inserted
    returning 1
  )
  select count(*) into total from audited;
  return total;
end $$;

create or replace function public.run_trainer_deadline_notices() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return app_private.tp_deadline_notices_run(null, null, 250);
end $$;

alter function app_private.tp_deadline_notices_run(timestamptz, uuid, integer) owner to postgres;
alter function public.run_trainer_deadline_notices() owner to postgres;
revoke all on function app_private.tp_deadline_notices_run(timestamptz, uuid, integer),
  public.run_trainer_deadline_notices() from public, anon, authenticated, service_role;
grant execute on function public.run_trainer_deadline_notices() to service_role;

-- Deadline notices add client_id, due_at (and plan_tab) and are visible only while
-- the reader is still the responsible trainer.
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
        'client_assigned', 'checkin_submitted',
        'plan_due_soon', 'plan_overdue', 'checkin_due_soon', 'checkin_overdue'
      ) then x.client_name else null end,
      'expiry_date', case when x.notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead', 'subscription_expired'
      ) then x.source_revision::date else null end,
      'dismissed_at', x.dismissed_at)
      || case
        when x.notice_kind in ('plan_due_soon', 'plan_overdue') then jsonb_build_object(
          'client_id', x.client_id,
          'due_at', (select sla.deadline_at from app_private.form_submission_slas sla
            where sla.workspace_id = x.workspace_id and sla.assignment_id = x.source_key),
          'plan_tab', case when exists (
              select 1 from public.plan_deliveries d
              join app_private.form_submissions s
                on s.workspace_id = d.workspace_id and s.assignment_id = x.source_key
              where d.workspace_id = x.workspace_id and d.client_id = x.client_id
                and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at
            ) then 'nutrition' else 'workout' end)
        when x.notice_kind in ('checkin_due_soon', 'checkin_overdue') then jsonb_build_object(
          'client_id', x.client_id,
          'due_at', (select s.submitted_at + interval '24 hours' from app_private.form_submissions s
            where s.workspace_id = x.workspace_id and s.assignment_id = x.source_key))
        else '{}'::jsonb end
      order by x.created_at desc, x.id desc), '[]'::jsonb) into notices
  from (
    select n.*, c.name as client_name from app_private.staff_inbox_notices n
    left join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    where n.recipient_user_id = actor and n.dismissed_at is null
      and app_private.has_workspace_access(n.workspace_id, 'coaching_work')
      and (n.notice_kind not in ('plan_due_soon', 'plan_overdue', 'checkin_due_soon', 'checkin_overdue')
        or app_private.current_assigned_trainer(n.workspace_id, n.client_id) = actor)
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
