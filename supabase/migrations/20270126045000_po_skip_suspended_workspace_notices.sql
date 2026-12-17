-- Keep global scheduled notice sweeps running while skipping suspended scopes.
create or replace function app_private.po_skip_suspended_workspace_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.workspaces where id=new.workspace_id and suspended_at is not null) then
    return null;
  end if;
  return new;
end $$;
alter function app_private.po_skip_suspended_workspace_notice() owner to postgres;
revoke all on function app_private.po_skip_suspended_workspace_notice() from public,anon,authenticated,service_role;
drop trigger if exists po_suspended_notice_guard on app_private.staff_inbox_notices;
create trigger po_suspended_notice_guard before insert on app_private.staff_inbox_notices
  for each row execute function app_private.po_skip_suspended_workspace_notice();
