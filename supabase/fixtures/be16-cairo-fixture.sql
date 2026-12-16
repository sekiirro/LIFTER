-- Development fixture only. Installed by scripts/s91/seed-be16.mjs on a
-- guarded local Stack B or Stack C; never part of the production migration chain.
create or replace function public.be16_fixture_backdate_cairo_checkin(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_age_hours integer default 26
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  submission_revision integer;
  previous_submitted_at timestamptz;
  next_submitted_at timestamptz;
begin
  if auth.uid() is distinct from 'fa83acb8-fe75-476a-8bc8-28d884d1a3a0'::uuid
    or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or auth.jwt()->'app_metadata'->>'be16_fixture_stack' is distinct from 'C'
    or p_workspace_id is distinct from '8c7b63e6-5cba-4948-b55e-cb76174b2f27'::uuid then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_id is null or p_age_hours is null or p_age_hours < 25 or p_age_hours > 48 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  select s.revision, s.submitted_at
  into submission_revision, previous_submitted_at
  from app_private.form_submissions s
  join public.form_assignments a on a.workspace_id=s.workspace_id and a.id=s.assignment_id
  join public.clients c on c.workspace_id=a.workspace_id and c.id=a.client_id
  join app_private.form_assignment_policies p on p.workspace_id=a.workspace_id
    and p.id=a.policy_id and p.trigger_kind='weekly_checkin'
  where s.workspace_id=p_workspace_id and s.assignment_id=p_assignment_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and c.username_normalized like 'be16cairo%'
  order by s.revision desc
  limit 1
  for update of s;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;

  if previous_submitted_at <= clock_timestamp() - interval '25 hours' then
    return jsonb_build_object('status', 'already_late');
  end if;
  update app_private.form_submissions as fs
  set submitted_at = clock_timestamp() - make_interval(hours => p_age_hours)
  where fs.workspace_id=p_workspace_id and fs.assignment_id=p_assignment_id
    and fs.revision=submission_revision
  returning fs.submitted_at into next_submitted_at;
  return jsonb_build_object('status', 'late', 'submitted_at', next_submitted_at);
end
$$;
alter function public.be16_fixture_backdate_cairo_checkin(uuid,uuid,integer) owner to postgres;
revoke all on function public.be16_fixture_backdate_cairo_checkin(uuid,uuid,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.be16_fixture_backdate_cairo_checkin(uuid,uuid,integer)
  to authenticated;
notify pgrst, 'reload schema';
