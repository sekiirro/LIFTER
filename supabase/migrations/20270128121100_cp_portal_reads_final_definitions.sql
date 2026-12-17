-- S96 architect: final CP portal read definitions (W10 coverage fixes), ordered after the C-lane migrations
-- (20270128120000/120100/120300) so a fresh chain matches the reviewed bodies: f22_portal_client gating
-- (workspace suspension) and support contact for any assigned trainer/workspace_owner/sales staff.
create or replace function public.client_plan_preparation_status()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  client_row public.clients%rowtype;
  submitted timestamptz;
  due_at timestamptz;
  delivered text[];
  start_day date;
  day_five date;
  today_cairo date;
  idx integer;
  d date;
  days jsonb := '[]'::jsonb;
  result_status text;
begin
  if auth.uid() is null then raise exception 'not_permitted' using errcode='42501'; end if;
  select c.* into client_row from public.clients c
    join app_private.f22_portal_client() portal on portal.client_id=c.id and portal.workspace_id=c.workspace_id;
  if not found then raise exception 'not_permitted' using errcode='42501'; end if;
  select s.submitted_at, sla.deadline_at into submitted, due_at
    from public.form_assignments a
    join app_private.form_submissions s on s.workspace_id=a.workspace_id and s.assignment_id=a.id
    join app_private.form_submission_slas sla on sla.workspace_id=s.workspace_id and sla.assignment_id=s.assignment_id
   where a.workspace_id=client_row.workspace_id and a.client_id=client_row.id and a.policy_kind='terms'
   order by s.submitted_at limit 1;
  select coalesce(array_agg(distinct x.plan_kind order by x.plan_kind), array[]::text[]) into delivered
    from public.plan_deliveries x where x.workspace_id=client_row.workspace_id and x.client_id=client_row.id;
  if submitted is null then
    return jsonb_build_object('status',case when cardinality(delivered)=2 then 'ready' else 'preparing' end,'firstSubmittedAt',null,'deadlineAt',null,
      'workingDayIndex',null,'workingDays','[]'::jsonb,'deliveredKinds',to_jsonb(delivered));
  end if;
  today_cairo := (clock_timestamp() at time zone 'Africa/Cairo')::date;
  start_day := (submitted at time zone 'Africa/Cairo')::date;
  if extract(isodow from start_day)=5 or (submitted at time zone 'Africa/Cairo')::time >= time '18:00' then
    start_day := start_day + 1;
    if extract(isodow from start_day)=5 then start_day:=start_day+1; end if;
  end if;
  d:=start_day; idx:=0;
  while idx<5 loop
    if extract(isodow from d)<>5 then idx:=idx+1; end if;
    if idx<5 then d:=d+1; end if;
  end loop;
  day_five:=d;
  select coalesce(jsonb_agg(jsonb_build_object('date',g::date,'isFriday',extract(isodow from g)=5)
      order by g), '[]'::jsonb) into days
    from generate_series(start_day,day_five,interval '1 day') g;
  if cardinality(delivered)=2 then result_status:='ready';
  elsif clock_timestamp()>due_at then result_status:='overdue';
  elsif cardinality(delivered)=1 then result_status:='partially_ready';
  else result_status:='preparing'; end if;
  idx:=null;
  if today_cairo>=start_day and today_cairo<=day_five and extract(isodow from today_cairo)<>5 then
    select count(*)::integer into idx from generate_series(start_day,today_cairo,interval '1 day') g
      where extract(isodow from g)<>5;
  end if;
  return jsonb_build_object('status',result_status,'firstSubmittedAt',submitted,'deadlineAt',due_at,
    'workingDayIndex',idx,'workingDays',days,'deliveredKinds',to_jsonb(delivered));
end $$;

-- CP-BG-06: give an approved client a bounded directory of their F15 assignments.
create or replace function public.client_form_assignments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  target_workspace_id uuid;
  target_client_id uuid;
  result jsonb;
begin
  if caller_id is null or app_private.current_staff_role() is not null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select portal.workspace_id, portal.client_id into target_workspace_id, target_client_id
  from app_private.f22_portal_client() portal;
  if not found then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'assignmentId', a.id,
      'title', coalesce(a.version_snapshot->'title', '{}'::jsonb),
      'kind', case when p.trigger_kind = 'weekly_checkin' then 'checkin' else 'intake' end,
      'state', case when s.assignment_id is null then 'open' else 'submitted' end,
      'dueAt', a.client_deadline_at,
      'submittedAt', s.submitted_at
    ) order by a.created_at desc, a.id desc
  ), '[]'::jsonb)
  into result
  from public.form_assignments a
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  left join app_private.form_submissions s
    on s.workspace_id = a.workspace_id and s.assignment_id = a.id
  where a.workspace_id = target_workspace_id and a.client_id = target_client_id;

  return result;
end
$$;


create or replace function public.client_support_contact()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  client_row record;
  trainer_id uuid;
  trainer_name text;
begin
  select c.workspace_id, c.client_id into client_row from app_private.f22_portal_client() c;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  select a.trainer_user_id into trainer_id
  from public.client_trainer_assignments a
  join public.workspace_memberships m on m.workspace_id=a.workspace_id
    and m.id=a.workspace_membership_id and m.user_id=a.trainer_user_id and m.revoked_at is null
  join public.staff_profiles p on p.user_id=a.trainer_user_id
    and p.role in ('trainer'::public.staff_role, 'workspace_owner'::public.staff_role, 'sales'::public.staff_role)
  where a.workspace_id=client_row.workspace_id and a.client_id=client_row.client_id and a.ended_at is null
  order by a.assigned_at desc,a.id desc limit 1;
  if trainer_id is null then
    return jsonb_build_object('trainerDisplayName', null, 'telegramUsername', null, 'workspaceSupportUrl', null);
  end if;
  select p.display_name into trainer_name from public.staff_profiles p
  where p.user_id=trainer_id and p.role in ('trainer'::public.staff_role, 'workspace_owner'::public.staff_role, 'sales'::public.staff_role);
  return jsonb_build_object('trainerDisplayName', trainer_name, 'telegramUsername', null, 'workspaceSupportUrl', null);
end $$;

alter function public.client_plan_preparation_status() owner to postgres;
revoke all on function public.client_plan_preparation_status() from public,anon,service_role;
grant execute on function public.client_plan_preparation_status() to authenticated;
alter function public.client_form_assignments() owner to postgres;
revoke all on function public.client_form_assignments() from public,anon,service_role;
grant execute on function public.client_form_assignments() to authenticated;
alter function public.client_support_contact() owner to postgres;
revoke all on function public.client_support_contact() from public,anon,service_role;
grant execute on function public.client_support_contact() to authenticated;
