-- WO Client Notes: pinned notes. A pin is an organisational flag on a note, scoped to the note's
-- workspace and client. It never changes the note body, author or timestamps, so the existing
-- immutable-column guard and author-only edit rule are untouched.
begin;

alter table public.client_notes
  add column pinned_at timestamptz,
  add column pinned_by uuid references public.staff_profiles(user_id) on delete restrict;

alter table public.client_notes
  add constraint client_notes_pin_pair
  check ((pinned_at is null) = (pinned_by is null));

create index client_notes_pinned_idx
  on public.client_notes (workspace_id, client_id, pinned_at desc)
  where pinned_at is not null;

create function public.set_client_note_pin(p_note_id uuid, p_pinned boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.client_notes%rowtype;
  v_pinned_at timestamptz;
begin
  if auth.uid() is null or p_pinned is null then
    raise exception 'client note pin denied' using errcode = '42501';
  end if;

  select n.* into v_note
  from public.client_notes n
  where n.id = p_note_id
  for update;
  -- Absent and unauthorized notes fail identically so existence is never revealed.
  if not found
    or not app_private.has_workspace_access(v_note.workspace_id, 'coaching_work') then
    raise exception 'client note pin denied' using errcode = '42501';
  end if;

  v_pinned_at := case when p_pinned then pg_catalog.clock_timestamp() end;
  update public.client_notes n
  set pinned_at = v_pinned_at,
      pinned_by = case when p_pinned then auth.uid() end
  where n.id = v_note.id;

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    auth.uid(),
    case when p_pinned then 'client_note.pinned' else 'client_note.unpinned' end,
    'client_notes', v_note.id, v_note.workspace_id,
    pg_catalog.jsonb_build_object('client_id', v_note.client_id)
  );
  return v_pinned_at;
end;
$$;
alter function public.set_client_note_pin(uuid, boolean) owner to postgres;
revoke all on function public.set_client_note_pin(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.set_client_note_pin(uuid, boolean) to authenticated;

commit;
