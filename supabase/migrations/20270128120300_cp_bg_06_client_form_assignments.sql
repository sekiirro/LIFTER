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

  select c.workspace_id, c.id into target_workspace_id, target_client_id
  from public.clients c
  where c.auth_user_id = caller_id
    and c.approval_state = 'approved'
    and c.deletion_state = 'active';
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

alter function public.client_form_assignments() owner to postgres;
revoke all on function public.client_form_assignments() from public, anon, service_role;
grant execute on function public.client_form_assignments() to authenticated;
comment on function public.client_form_assignments() is
  'CP-BG-06 client-owned F15 assignment directory; returns titles and assignment status without answer content.';
