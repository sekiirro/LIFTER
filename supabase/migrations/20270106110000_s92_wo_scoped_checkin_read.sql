-- S92-PO-6: separate Client Details projection from the P7 workspace-wide queue.
create or replace function public.get_client_checkins(
  p_workspace_id uuid, p_client_id uuid, p_from date, p_to date
) returns table (
  client_id uuid, assignment_id uuid, client_name text, phone_e164 text,
  username_normalized text, telegram_username text, responsible_trainer_id uuid,
  scheduled_at timestamptz, submitted_at timestamptz, followup_due_at timestamptz,
  form_status text, followup_status text, followup_actor_id uuid, followup_at timestamptz,
  answer_history jsonb, followup_history jsonb
) language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
begin
  role := app_private.current_staff_role();
  if actor is null or role is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null or p_client_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'manage_workspaces') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to - p_from > 400 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
  select a.client_id, a.id, c.name, c.phone_e164, c.username_normalized, c.telegram_username,
    case when s.submitted_at is null then app_private.current_assigned_trainer(a.workspace_id,a.client_id)
      else (select h.trainer_user_id from public.client_trainer_assignments h
        where h.workspace_id=a.workspace_id and h.client_id=a.client_id
          and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
        order by h.assigned_at desc,h.id desc limit 1) end,
    a.created_at, s.submitted_at, s.submitted_at + interval '24 hours',
    case when substring(a.occurrence_key from 16)::date > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
      when s.assignment_id is null and a.client_deadline_at is not null and a.client_deadline_at <= clock_timestamp() then 'Client Overdue'
      when s.assignment_id is null then 'Awaiting Client' else 'Submitted' end,
    case
      when exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id=d.workspace_id and r.dispute_id=d.id
        where d.workspace_id=a.workspace_id and d.assignment_id=a.id and r.id is null) then 'Disputed'
      when exists (select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id=a.workspace_id and t.assignment_id=a.id and t.status='Followed Up') then 'Followed Up'
      when s.submitted_at is not null and clock_timestamp() > s.submitted_at + interval '24 hours' then 'Late'
      else 'Pending' end,
    (select t.actor_user_id from app_private.workforce_checkin_transitions t
      where t.workspace_id=a.workspace_id and t.assignment_id=a.id and t.status='Followed Up'
      order by t.occurred_at desc,t.id desc limit 1),
    (select t.occurred_at from app_private.workforce_checkin_transitions t
      where t.workspace_id=a.workspace_id and t.assignment_id=a.id and t.status='Followed Up'
      order by t.occurred_at desc,t.id desc limit 1),
    case when s.submitted_at is null then '[]'::jsonb
      else jsonb_build_array(jsonb_build_object('answers',public.read_form_answer(a.workspace_id,a.id))) end,
    coalesce((select jsonb_agg(jsonb_build_object('status',h.status,'actor_user_id',h.actor_user_id,'occurred_at',h.occurred_at)
      order by h.occurred_at,h.id) from (
        select t.status,t.actor_user_id,t.occurred_at,t.id from app_private.workforce_checkin_transitions t
          where t.workspace_id=a.workspace_id and t.assignment_id=a.id
        union all
        select 'Resolved: '||r.outcome,r.actor_user_id,r.resolved_at,r.id
          from app_private.workforce_checkin_disputes d join app_private.workforce_checkin_dispute_resolutions r
            on r.workspace_id=d.workspace_id and r.dispute_id=d.id
          where d.workspace_id=a.workspace_id and d.assignment_id=a.id
      ) h),'[]'::jsonb)
  from public.form_assignments a
  join app_private.form_assignment_policies p on p.workspace_id=a.workspace_id and p.id=a.policy_id and p.trigger_kind='weekly_checkin'
  join public.clients c on c.workspace_id=a.workspace_id and c.id=a.client_id
  left join app_private.form_submissions s on s.workspace_id=a.workspace_id and s.assignment_id=a.id
  where a.workspace_id=p_workspace_id and a.client_id=p_client_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and substring(a.occurrence_key from 16)::date between p_from and p_to
  order by substring(a.occurrence_key from 16)::date,a.id;

  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id, 'manage_workspaces')
    or not exists (select 1 from public.clients c where c.workspace_id=p_workspace_id and c.id=p_client_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
end
$$;
alter function public.get_client_checkins(uuid,uuid,date,date) owner to postgres;
revoke all on function public.get_client_checkins(uuid,uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.get_client_checkins(uuid,uuid,date,date) to authenticated;

-- Retain the legacy implementation behind a private name; no caller can invoke it directly.
alter function public.get_trainer_checkins(uuid,date,date,integer,integer) rename to get_trainer_checkins_workspace_internal;
revoke all on function public.get_trainer_checkins_workspace_internal(uuid,date,date,integer,integer) from public,anon,authenticated,service_role;

-- The P7 workspace-wide history remains available to PO and Trainers, never WO.
create function public.get_trainer_checkins(
  p_workspace_id uuid, p_from date, p_to date,
  p_limit integer default 50, p_offset integer default 0
) returns table (
  client_id uuid, assignment_id uuid, client_name text, phone_e164 text,
  username_normalized text, telegram_username text, responsible_trainer_id uuid,
  scheduled_at timestamptz, submitted_at timestamptz, followup_due_at timestamptz,
  form_status text, followup_status text, followup_actor_id uuid, followup_at timestamptz,
  answer_history jsonb, followup_history jsonb
) language plpgsql volatile security definer set search_path = '' as $$
declare actor uuid := auth.uid(); role public.staff_role; reference_id uuid := gen_random_uuid();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role,'trainer'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to-p_from > 400 or p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000 then
    raise exception 'invalid_input' using errcode='22023';
  end if;
  return query
  select x.* from public.get_trainer_checkins_workspace_internal(p_workspace_id,p_from,p_to,p_limit,p_offset) x;
end
$$;
alter function public.get_trainer_checkins(uuid,date,date,integer,integer) owner to postgres;
revoke all on function public.get_trainer_checkins(uuid,date,date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_trainer_checkins(uuid,date,date,integer,integer) to authenticated;
