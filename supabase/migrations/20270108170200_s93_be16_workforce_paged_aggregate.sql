-- Keep the period aggregate exact while reading check-ins through the capped (100-row) internal projection.
create or replace function public.owner_team_workload_period(
  p_workspace_id uuid,p_period_start date,p_period_end date
) returns table (
  trainer_user_id uuid,period_start date,period_end date,
  completed_plans bigint,late_plans bigint,completed_followups bigint,late_followups bigint,
  plan_scope text,followup_scope text
) language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); role public.staff_role;
  v_offset integer := 0; v_page_count integer; v_checkin record;
  v_counts jsonb := '{}'::jsonb; v_entry jsonb; v_key text;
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

  loop
    v_page_count := 0;
    for v_checkin in select * from public.get_trainer_checkins_workspace_internal(
      p_workspace_id,p_period_start,p_period_end,100,v_offset
    ) loop
      v_page_count := v_page_count + 1;
      if v_checkin.responsible_trainer_id is not null then
        v_key := v_checkin.responsible_trainer_id::text;
        v_entry := coalesce(v_counts -> v_key,'{"completed":0,"late":0}'::jsonb);
        v_entry := jsonb_build_object(
          'completed',coalesce((v_entry->>'completed')::bigint,0) + (case when v_checkin.followup_status='Followed Up' then 1 else 0 end),
          'late',coalesce((v_entry->>'late')::bigint,0) + (case when v_checkin.followup_status='Late' or v_checkin.followup_history @> '[{"status":"Late"}]'::jsonb then 1 else 0 end)
        );
        v_counts := jsonb_set(v_counts,array[v_key],v_entry,true);
      end if;
    end loop;
    exit when v_page_count < 100;
    v_offset := v_offset + 100;
    if v_offset > 10000 then
      raise exception 'period_too_large' using errcode='22023';
    end if;
  end loop;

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
    select key::uuid as user_id,(value->>'completed')::bigint as completed,(value->>'late')::bigint as late
    from jsonb_each(v_counts)
  )
  select t.user_id,p_period_start,p_period_end,
    (select count(distinct d.plan_id) from public.plan_deliveries d where d.workspace_id=p_workspace_id and d.delivered_by=t.user_id
      and (d.delivered_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end),
    (select count(*) from public.workforce_plan_delay_events e where e.workspace_id=p_workspace_id and e.trainer_user_id=t.user_id
      and (e.breach_at at time zone 'Africa/Cairo')::date between p_period_start and p_period_end),
    coalesce(c.completed,0),coalesce(c.late,0),
    'plan_deliveries + workforce_plan_delay_events','weekly_checkin_assignments + followup_history'
  from trainers t left join checkins c on c.user_id=t.user_id;
  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
end $$;
alter function public.owner_team_workload_period(uuid,date,date) owner to postgres;
revoke all on function public.owner_team_workload_period(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.owner_team_workload_period(uuid,date,date) to authenticated;
notify pgrst,'reload schema';
