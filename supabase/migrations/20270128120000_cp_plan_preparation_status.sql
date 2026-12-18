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
   where c.auth_user_id=auth.uid() and c.approval_state='approved' and c.deactivated_at is null;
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
alter function public.client_plan_preparation_status() owner to postgres;
revoke all on function public.client_plan_preparation_status() from public, anon, service_role;
grant execute on function public.client_plan_preparation_status() to authenticated;
