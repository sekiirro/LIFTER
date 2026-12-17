-- PB4b: queued F11 deletion requests stop consuming client capacity; scheduled
-- workspace writes also honor suspension at their final storage boundary.
create or replace function app_private.po_client_seat_count(p_workspace_id uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.clients c
  cross join lateral (select app_private.f22_subscription_core(c.workspace_id,c.id) as state) p
  where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
    and c.deletion_state='active' and p.state->>'status' in ('active','expired','frozen')
$$;
alter function app_private.po_client_seat_count(uuid) owner to postgres;
revoke all on function app_private.po_client_seat_count(uuid) from public,anon,authenticated,service_role;

create or replace function app_private.po_reject_suspended_workspace_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.workspaces where id=new.workspace_id and suspended_at is not null) then
    raise exception 'workspace_suspended' using errcode='P0001';
  end if;
  return new;
end $$;
alter function app_private.po_reject_suspended_workspace_write() owner to postgres;
revoke all on function app_private.po_reject_suspended_workspace_write() from public,anon,authenticated,service_role;
drop trigger if exists po_suspended_distribution_guard on public.client_trainer_assignments;
create trigger po_suspended_distribution_guard before insert on public.client_trainer_assignments
  for each row execute function app_private.po_reject_suspended_workspace_write();
drop trigger if exists po_suspended_notice_guard on app_private.staff_inbox_notices;
create trigger po_suspended_notice_guard before insert on app_private.staff_inbox_notices
  for each row execute function app_private.po_reject_suspended_workspace_write();
