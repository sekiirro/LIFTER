-- The coach's check-in read (review of wo-final-1, T01-1). It worked out answers, disputes and history for every week of the
-- gym and threw all but a page away: over eight seconds for 10,000 clients, so the page never came.
--   1. app_private.staff_checkins: picks the rows of the page first and works out only those; one coach or one client on request
--   2. get_trainer_checkins_workspace_internal: same columns, order, rights and record as before, now read through (1)
--   3. public.get_staff_checkins: who may use get_trainer_checkins may ask for one coach or one client
-- Only answers that are really handed over are written down as viewed; before, every answer of the gym was.

create function app_private.staff_checkins(
  p_workspace_id uuid, p_from date, p_to date, p_limit integer, p_offset integer,
  p_trainer_id uuid, p_client_id uuid
) returns table (
  client_id uuid, assignment_id uuid, client_name text, phone_e164 text,
  username_normalized text, telegram_username text, responsible_trainer_id uuid,
  scheduled_at timestamptz, submitted_at timestamptz, followup_due_at timestamptz,
  form_status text, followup_status text, followup_actor_id uuid, followup_at timestamptz,
  answer_history jsonb, followup_history jsonb
) language plpgsql volatile security definer set search_path = '' set plan_cache_mode = 'force_custom_plan' set jit = off as $$
begin
  return query
  with page as materialized (
    select a.id, a.client_id, a.created_at, a.client_deadline_at, c.name, c.phone_e164 as phone,
      c.username_normalized as username, c.telegram_username as telegram,
      substring(a.occurrence_key from 16)::date as week,
      s.assignment_id is not null as sent, s.submitted_at as sent_at
    from public.form_assignments a
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    left join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and (p_client_id is null or a.client_id = p_client_id)
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_from and p_to
      -- The coach of a week is the one the answer names below: who had the client when it was sent, or has them now.
      and (p_trainer_id is null or (
        a.client_id = any (array(select h.client_id from public.client_trainer_assignments h
          where h.workspace_id = p_workspace_id and h.trainer_user_id = p_trainer_id))
        and p_trainer_id = case
          when s.submitted_at is null then app_private.current_assigned_trainer(a.workspace_id, a.client_id)
          else (select h.trainer_user_id from public.client_trainer_assignments h
            where h.workspace_id = a.workspace_id and h.client_id = a.client_id
              and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
            order by h.assigned_at desc, h.id desc limit 1) end))
    order by week, c.name, a.id
    offset p_offset limit p_limit
  )
  select g.client_id, g.id, g.name, g.phone, g.username, g.telegram,
    case when g.sent_at is null then app_private.current_assigned_trainer(p_workspace_id, g.client_id)
      else (select h.trainer_user_id from public.client_trainer_assignments h
        where h.workspace_id = p_workspace_id and h.client_id = g.client_id
          and h.assigned_at <= g.sent_at and (h.ended_at is null or h.ended_at > g.sent_at)
        order by h.assigned_at desc, h.id desc limit 1) end,
    g.created_at, g.sent_at, g.sent_at + interval '24 hours',
    case
      when g.week > (clock_timestamp() at time zone 'Africa/Cairo')::date then 'Scheduled'
      when not g.sent and g.client_deadline_at is not null and g.client_deadline_at <= clock_timestamp() then 'Client Overdue'
      when not g.sent then 'Awaiting Client'
      else 'Submitted' end,
    case
      when exists (select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = p_workspace_id and d.assignment_id = g.id and r.id is null) then 'Disputed'
      when done.occurred_at is not null then 'Followed Up'
      when g.sent_at is not null and clock_timestamp() > g.sent_at + interval '24 hours' then 'Late'
      else 'Pending' end,
    done.actor_user_id, done.occurred_at,
    case when g.sent_at is null then '[]'::jsonb
      else jsonb_build_array(jsonb_build_object('answers', public.read_form_answer(p_workspace_id, g.id))) end,
    coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'actor_user_id', h.actor_user_id, 'occurred_at', h.occurred_at)
      order by h.occurred_at, h.id)
     from (
       select t.status, t.actor_user_id, t.occurred_at, t.id from app_private.workforce_checkin_transitions t
       where t.workspace_id = p_workspace_id and t.assignment_id = g.id
       union all
       select 'Late', null::uuid, g.sent_at + interval '24 hours', gen_random_uuid()
       where g.sent_at is not null and clock_timestamp() > g.sent_at + interval '24 hours'
         and not exists (select 1 from app_private.workforce_checkin_transitions t
           where t.workspace_id = p_workspace_id and t.assignment_id = g.id
             and (t.status = 'Late' or (t.status = 'Followed Up' and t.occurred_at <= g.sent_at + interval '24 hours')))
       union all
       select 'Resolved: ' || r.outcome, r.actor_user_id, r.resolved_at, r.id
       from app_private.workforce_checkin_disputes d
       join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
       where d.workspace_id = p_workspace_id and d.assignment_id = g.id
     ) h), '[]'::jsonb)
  from page g
  left join lateral (
    select t.actor_user_id, t.occurred_at from app_private.workforce_checkin_transitions t
    where t.workspace_id = p_workspace_id and t.assignment_id = g.id and t.status = 'Followed Up'
    order by t.occurred_at desc, t.id desc limit 1
  ) done on true
  order by g.week, g.name, g.id;
end
$$;
alter function app_private.staff_checkins(uuid,date,date,integer,integer,uuid,uuid) owner to postgres;
revoke all on function app_private.staff_checkins(uuid,date,date,integer,integer,uuid,uuid) from public, anon, authenticated, service_role;

create or replace function public.get_trainer_checkins_workspace_internal(
  p_workspace_id uuid, p_from date, p_to date, p_limit integer default 50, p_offset integer default 0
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
  reference_id uuid := gen_random_uuid();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role, 'trainer'::public.staff_role, 'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_from is null or p_to is null
    or not isfinite(p_from) or not isfinite(p_to) or p_to < p_from or p_to - p_from > 400
    or p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query select x.* from app_private.staff_checkins(p_workspace_id, p_from, p_to, p_limit, p_offset, null, null) x;

  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values (actor,'audit.opaque_reference','opaque_reference',reference_id,p_workspace_id,
    jsonb_build_object('reference_id',reference_id));
end
$$;

create function public.get_staff_checkins(
  p_workspace_id uuid, p_from date, p_to date, p_limit integer default 50, p_offset integer default 0,
  p_trainer_id uuid default null, p_client_id uuid default null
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
  reference_id uuid := gen_random_uuid();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role, 'trainer'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_from is null or p_to is null
    or not isfinite(p_from) or not isfinite(p_to) or p_to < p_from or p_to - p_from > 400
    or p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query select x.* from app_private.staff_checkins(p_workspace_id, p_from, p_to, p_limit, p_offset, p_trainer_id, p_client_id) x;

  if actor is distinct from auth.uid() or app_private.current_staff_role() is distinct from role
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values (actor,'audit.opaque_reference','opaque_reference',reference_id,p_workspace_id,
    jsonb_build_object('reference_id',reference_id));
end
$$;
alter function public.get_staff_checkins(uuid,date,date,integer,integer,uuid,uuid) owner to postgres;
revoke all on function public.get_staff_checkins(uuid,date,date,integer,integer,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_staff_checkins(uuid,date,date,integer,integer,uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
