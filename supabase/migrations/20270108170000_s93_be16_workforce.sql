-- S93 BE-16: FR-030 WO follow-up queue and bounded per-period workforce aggregates.
create function public.get_workforce_checkin_review_queue(
  p_workspace_id uuid, p_from date, p_to date,
  p_limit integer default 50, p_offset integer default 0
) returns table (
  client_id uuid, assignment_id uuid, client_name text, phone_e164 text,
  username_normalized text, telegram_username text, responsible_trainer_id uuid,
  scheduled_at timestamptz, submitted_at timestamptz, followup_due_at timestamptz,
  form_status text, followup_status text, followup_actor_id uuid, followup_at timestamptz,
  answer_history jsonb, followup_history jsonb
) language plpgsql volatile security definer set search_path = '' as $$
declare actor uuid := auth.uid(); role public.staff_role;
begin
  role := app_private.current_staff_role();
  if actor is null or role is null
    or role not in ('platform_owner'::public.staff_role,'trainer'::public.staff_role,'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to-p_from > 400 or p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000 then
    raise exception 'invalid_input' using errcode='22023';
  end if;
  return query select x.* from public.get_trainer_checkins_workspace_internal(
    p_workspace_id,p_from,p_to,p_limit,p_offset
  ) x;
  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
end $$;
alter function public.get_workforce_checkin_review_queue(uuid,date,date,integer,integer) owner to postgres;
revoke all on function public.get_workforce_checkin_review_queue(uuid,date,date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_workforce_checkin_review_queue(uuid,date,date,integer,integer) to authenticated;

create function public.owner_team_workload_period(
  p_workspace_id uuid,p_period_start date,p_period_end date
) returns table (
  trainer_user_id uuid,period_start date,period_end date,
  completed_plans bigint,late_plans bigint,completed_followups bigint,late_followups bigint,
  plan_scope text,followup_scope text
) language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); role public.staff_role;
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role)
    or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_period_start is null or p_period_end is null or not isfinite(p_period_start) or not isfinite(p_period_end)
    or p_period_end < p_period_start or p_period_end-p_period_start > 400 then
    raise exception 'invalid_input' using errcode='22023';
  end if;
  return query
  with trainers as (
    select m.user_id from public.workspace_memberships m
      join public.staff_profiles s on s.user_id=m.user_id and s.role='trainer'
      where m.workspace_id=p_workspace_id and m.revoked_at is null
    union select d.delivered_by from public.plan_deliveries d where d.workspace_id=p_workspace_id
      and (d.delivered_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end
    union select e.trainer_user_id from public.workforce_plan_delay_events e where e.workspace_id=p_workspace_id
      and (e.breach_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end
  ), checkins as (
    select x.responsible_trainer_id as trainer_id,x.followup_status,x.followup_history
    from public.get_trainer_checkins_workspace_internal(p_workspace_id,p_period_start,p_period_end,10000,0) x
  )
  select t.user_id,p_period_start,p_period_end,
    (select count(distinct d.plan_id) from public.plan_deliveries d where d.workspace_id=p_workspace_id and d.delivered_by=t.user_id
      and (d.delivered_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end),
    (select count(*) from public.workforce_plan_delay_events e where e.workspace_id=p_workspace_id and e.trainer_user_id=t.user_id
      and (e.breach_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end),
    (select count(*) from checkins c where c.trainer_id=t.user_id and c.followup_status='Followed Up'),
    (select count(*) from checkins c where c.trainer_id=t.user_id and (c.followup_status='Late' or c.followup_history @> '[{"status":"Late"}]'::jsonb)),
    'plan_deliveries + workforce_plan_delay_events','weekly_checkin_assignments + followup_history'
  from trainers t;
  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
end $$;
alter function public.owner_team_workload_period(uuid,date,date) owner to postgres;
revoke all on function public.owner_team_workload_period(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.owner_team_workload_period(uuid,date,date) to authenticated;
notify pgrst,'reload schema';
