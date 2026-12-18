-- TP-PO-1 (TP-BG-17): the client's CURRENT responsible Trainer reads that client's weekly
-- check-in history, including occurrences handled under previous Trainers. No staff
-- identities are projected. Answer reads stay audited through read_form_answer.

create or replace function public.trainer_client_checkin_history(
  p_workspace_id uuid, p_client_id uuid, p_limit integer default 12
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  items jsonb;
begin
  if actor is null or p_workspace_id is null or p_client_id is null
    or app_private.current_staff_role() is distinct from 'trainer'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
    or app_private.current_assigned_trainer(p_workspace_id, p_client_id) is distinct from actor
    or not exists (select 1 from public.clients c where c.workspace_id = p_workspace_id
      and c.id = p_client_id and c.approval_state = 'approved') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'assignment_id', x.assignment_id,
      'scheduled_on', x.scheduled_on,
      'submitted_at', x.submitted_at,
      'followed_up_at', x.followed_up_at,
      'form_status', case
        when x.scheduled_on > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
        when x.submitted_at is not null then 'Submitted'
        when x.client_deadline_at <= clock_timestamp() then 'Client Overdue'
        else 'Awaiting Client' end,
      'followup_status', case
        when x.disputed then 'Disputed'
        when x.followed_up_at is not null then 'Followed Up'
        when clock_timestamp() > x.submitted_at + interval '24 hours' then 'Late'
        else 'Pending' end,
      'version_snapshot', x.version_snapshot,
      'answers', case when x.submitted_at is null then null
        else public.read_form_answer(p_workspace_id, x.assignment_id, 'current') end
    ) order by x.scheduled_on desc, x.assignment_id), '[]'::jsonb)
    into items
  from (
    select a.id as assignment_id, substring(a.occurrence_key from 16)::date as scheduled_on,
      a.client_deadline_at, a.version_snapshot, s.submitted_at,
      (select max(t.occurred_at) from app_private.workforce_checkin_transitions t
        where t.workspace_id = a.workspace_id and t.assignment_id = a.id
          and t.status = 'Followed Up') as followed_up_at,
      exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = a.workspace_id and d.assignment_id = a.id
          and r.id is null) as disputed
    from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id
      and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    left join app_private.form_submissions s
      on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    order by substring(a.occurrence_key from 16)::date desc, a.id
    limit p_limit
  ) x;

  -- Assignment or access may have changed while reading.
  if not app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
    or app_private.current_assigned_trainer(p_workspace_id, p_client_id) is distinct from actor then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'ok', 'checkins', items);
end $$;

alter function public.trainer_client_checkin_history(uuid, uuid, integer) owner to postgres;
revoke all on function public.trainer_client_checkin_history(uuid, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.trainer_client_checkin_history(uuid, uuid, integer) to authenticated;
notify pgrst, 'reload schema';
