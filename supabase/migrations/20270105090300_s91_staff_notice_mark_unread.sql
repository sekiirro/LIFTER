-- S91 BE-06 (S91-PO-7; S91-PO-9 item 1.A): permit the notice recipient to
-- move only read_at back to NULL while preserving the existing row guard.

create or replace function app_private.f23_guard_staff_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE'
    and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then
    return old;
  end if;
  if tg_op = 'UPDATE'
    and (
      (old.read_at is null and new.read_at is not null
        and new.dismissed_at is not distinct from old.dismissed_at
        and (to_jsonb(new) - 'read_at') = (to_jsonb(old) - 'read_at'))
      or (old.read_at is not null and new.read_at is null
        and auth.uid() = old.recipient_user_id
        and new.dismissed_at is not distinct from old.dismissed_at
        and (to_jsonb(new) - 'read_at') = (to_jsonb(old) - 'read_at'))
      or (old.dismissed_at is null and new.dismissed_at is not null
        and new.read_at is not distinct from old.read_at
        and (to_jsonb(new) - 'dismissed_at') = (to_jsonb(old) - 'dismissed_at'))
    ) then
    return new;
  end if;
  raise exception 'staff_notice_immutable' using errcode = '23514';
end $$;

create function public.mark_staff_notice_unread(p_notice_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); notice app_private.staff_inbox_notices%rowtype;
begin
  if actor is null or not exists (
    select 1 from public.staff_profiles p where p.user_id = actor
  ) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_notice_id is null then return '{"status":"not_found"}'::jsonb; end if;
  -- A different recipient, inaccessible workspace, and unknown ID are the
  -- same not_found result, matching mark_staff_notice_read.
  select n.* into notice from app_private.staff_inbox_notices n
  where n.id = p_notice_id and n.recipient_user_id = actor
    and app_private.has_workspace_access(n.workspace_id, 'coaching_work')
  for update;
  if not found then return '{"status":"not_found"}'::jsonb; end if;
  if notice.read_at is not null then
    update app_private.staff_inbox_notices set read_at = null
      where workspace_id = notice.workspace_id and id = notice.id;
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'staff_notice.marked_unread', 'staff_inbox_notices', notice.id, notice.workspace_id,
        jsonb_build_object('notice_kind', notice.notice_kind));
  end if;
  return '{"status":"unread"}'::jsonb;
end $$;

alter function app_private.f23_guard_staff_notice() owner to postgres;
alter function public.mark_staff_notice_unread(uuid) owner to postgres;
revoke all on function public.mark_staff_notice_unread(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.mark_staff_notice_unread(uuid) to authenticated;

notify pgrst, 'reload schema';
