-- F15: Safe non-destructive retirement (superseding) of obsolete form assignments.
-- Preserves all immutable historical snapshot triggers and audit trails while
-- ensuring superseded assignments cannot appear, resume, or be routed to as the
-- client's active onboarding Intake.

create table if not exists app_private.superseded_form_assignments (
  workspace_id uuid not null,
  assignment_id uuid not null,
  superseded_by_assignment_id uuid,
  reason text not null default 'replaced_by_newer_version',
  superseded_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, assignment_id),
  foreign key (workspace_id, assignment_id)
    references public.form_assignments(workspace_id, id) on delete restrict,
  foreign key (workspace_id, superseded_by_assignment_id)
    references public.form_assignments(workspace_id, id) on delete restrict,
  check (char_length(reason) between 1 and 200)
);

alter table app_private.superseded_form_assignments enable row level security;
alter table app_private.superseded_form_assignments force row level security;

create or replace function public.client_form_assignments()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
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
  where a.workspace_id = target_workspace_id
    and a.client_id = target_client_id
    and not exists (
      select 1
      from app_private.superseded_form_assignments sup
      where sup.workspace_id = a.workspace_id
        and sup.assignment_id = a.id
    );

  return result;
end
$function$;

create or replace function public.read_client_intake_destination()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  target_workspace_id uuid;
  target_client_id uuid;
  assignment_id uuid;
  assignment_count integer;
begin
  if auth.uid() is null then return null; end if;

  select c.workspace_id, c.id into target_workspace_id, target_client_id
  from public.clients c
  where c.auth_user_id = auth.uid() and c.approval_state = 'approved'
    and c.deletion_state = 'active';
  if not found then return null; end if;

  -- Priority 1: active (non-superseded) initial onboarding intake from consumptions.
  select a.id into assignment_id
  from app_private.form_assignment_consumptions fc
  join public.form_assignments a
    on a.workspace_id = fc.workspace_id and a.id = fc.assignment_id
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where fc.workspace_id = target_workspace_id
    and fc.client_id = target_client_id
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.superseded_form_assignments sup
      where sup.workspace_id = a.workspace_id and sup.assignment_id = a.id
    )
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    )
  order by a.created_at asc, a.id asc
  limit 1;

  if assignment_id is not null then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;

  -- Priority 1b: newest unsubmitted replacement for a superseded onboarding assignment.
  select a.id into assignment_id
  from app_private.superseded_form_assignments sup
  join public.form_assignments a
    on a.workspace_id = sup.workspace_id and a.id = sup.superseded_by_assignment_id
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where sup.workspace_id = target_workspace_id
    and a.client_id = target_client_id
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.superseded_form_assignments sup2
      where sup2.workspace_id = a.workspace_id and sup2.assignment_id = a.id
    )
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    )
  order by a.created_at desc, a.id desc
  limit 1;

  if assignment_id is not null then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;

  -- Priority 2: single unsubmitted initial:<client_id> non-weekly non-superseded assignment.
  select count(*)::integer, (array_agg(a.id order by a.id))[1]
    into assignment_count, assignment_id
  from public.form_assignments a
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where a.workspace_id = target_workspace_id
    and a.client_id = target_client_id
    and a.occurrence_key = 'initial:' || target_client_id::text
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.superseded_form_assignments sup
      where sup.workspace_id = a.workspace_id and sup.assignment_id = a.id
    )
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    );
  if assignment_count = 1 then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;

  -- Priority 3: single unsubmitted non-weekly non-superseded assignment (legacy compatibility).
  select count(*)::integer, (array_agg(a.id order by a.id))[1]
    into assignment_count, assignment_id
  from public.form_assignments a
  left join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where a.workspace_id = target_workspace_id and a.client_id = target_client_id
    and p.trigger_kind is distinct from 'weekly_checkin'
    and not exists (
      select 1 from app_private.superseded_form_assignments sup
      where sup.workspace_id = a.workspace_id and sup.assignment_id = a.id
    )
    and not exists (
      select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id
    );

  if assignment_count = 1 then
    return jsonb_build_object('status', 'ok', 'assignment_id', assignment_id);
  end if;
  return jsonb_build_object('status', 'ok', 'assignment_id', null);
end
$function$;

comment on table app_private.superseded_form_assignments is
  'Append-only marker retiring obsolete form assignments without weakening immutable snapshot triggers.';
