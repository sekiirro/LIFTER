-- S91 BE-06 (S91-PO-7; S91-PO-9 item 1.A): extend the shared unread action
-- to F15 alerts using its current recipient authorization boundary.

create function public.mark_form_alert_unread(p_delivery_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); inbox_row record;
begin
  if actor is null or p_delivery_id is null then
    return '{"status":"not_found"}'::jsonb;
  end if;
  select i.* into inbox_row from app_private.form_alert_inbox i
  where i.delivery_id = p_delivery_id and i.recipient_user_id = actor
  for update;
  if not found or not app_private.f15_alert_recipient_authorized(
    inbox_row.workspace_id, actor, inbox_row.stage
  ) then
    return '{"status":"not_found"}'::jsonb;
  end if;
  if inbox_row.read_at is not null then
    update app_private.form_alert_inbox set read_at = null
      where id = inbox_row.id;
    insert into public.audit_events(
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      actor, 'form.alert_inbox_marked_unread', 'form_alert_inbox', inbox_row.id,
      inbox_row.workspace_id, jsonb_build_object(
        'delivery_id', inbox_row.delivery_id,
        'source_assignment_id', inbox_row.source_assignment_id,
        'stage', inbox_row.stage
      )
    );
  end if;
  return '{"status":"unread"}'::jsonb;
exception when others then
  raise exception 'form_alert_inbox_unavailable' using errcode = 'P0001';
end $$;

alter function public.mark_form_alert_unread(uuid) owner to postgres;
revoke all on function public.mark_form_alert_unread(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.mark_form_alert_unread(uuid) to authenticated;

notify pgrst, 'reload schema';
