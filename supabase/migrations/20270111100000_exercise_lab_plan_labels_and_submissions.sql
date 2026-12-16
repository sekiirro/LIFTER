-- Exercise Lab (V4). Two gaps the approved design needs:
--   1. Workout plans had no name, archive state, manual order or removal.
--   2. Staff had no way to list a client's submitted forms
--      (app_private.form_submissions is not readable by authenticated).
-- Presentation labels only: plan_roots, drafts, revisions and deliveries are unchanged.

create table public.workout_plan_labels (
  workspace_id uuid not null,
  plan_id uuid not null,
  title text check (title is null or char_length(btrim(title)) between 1 and 120),
  position integer,
  archived_at timestamptz,
  removed_at timestamptz,
  updated_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, plan_id),
  foreign key (workspace_id, plan_id)
    references public.plan_roots(workspace_id, id) on delete cascade
);

alter table public.workout_plan_labels enable row level security;
alter table public.workout_plan_labels force row level security;
revoke all on public.workout_plan_labels from public, anon, authenticated;
grant select on public.workout_plan_labels to authenticated;
create policy workout_plan_labels_staff_read on public.workout_plan_labels
  for select to authenticated
  using (app_private.has_workspace_access(workspace_id, 'coaching_work'));

create function public.set_workout_plan_label(
  p_workspace_id uuid,
  p_plan_id uuid,
  p_title text,
  p_position integer,
  p_archived boolean,
  p_removed boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_archived is null or p_removed is null or not exists (
    select 1 from public.plan_roots r
    where r.workspace_id = p_workspace_id and r.id = p_plan_id and r.plan_kind = 'workout'
  ) then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  -- A published plan is part of the client's history: archive it, never remove it.
  if p_removed and exists (
    select 1 from public.plan_revisions v
    where v.workspace_id = p_workspace_id and v.plan_id = p_plan_id
  ) then
    raise exception 'plan_published' using errcode = '55000';
  end if;
  insert into public.workout_plan_labels as l
    (workspace_id, plan_id, title, position, archived_at, removed_at, updated_by)
  values (p_workspace_id, p_plan_id, nullif(btrim(p_title), ''), p_position,
    case when p_archived then clock_timestamp() end,
    case when p_removed then clock_timestamp() end, actor)
  on conflict (workspace_id, plan_id) do update set
    title = excluded.title,
    position = excluded.position,
    archived_at = case when p_archived then coalesce(l.archived_at, excluded.archived_at) end,
    removed_at = case when p_removed then coalesce(l.removed_at, excluded.removed_at) end,
    updated_by = actor,
    updated_at = clock_timestamp();
end
$$;
revoke all on function public.set_workout_plan_label(uuid, uuid, text, integer, boolean, boolean)
  from public, anon;
grant execute on function public.set_workout_plan_label(uuid, uuid, text, integer, boolean, boolean)
  to authenticated;

-- Metadata only. Answers stay behind read_form_answer, which audits every view.
create function public.list_client_form_submissions(
  p_workspace_id uuid,
  p_client_id uuid
) returns table (
  assignment_id uuid,
  form_name text,
  submitted_at timestamptz,
  corrected boolean,
  version_snapshot jsonb
)
language plpgsql stable security definer set search_path = '' as $$
declare
  role public.staff_role := app_private.current_staff_role();
begin
  if auth.uid() is null or role is null
    or not app_private.role_has_capability(role, 'read_form_answers')
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return query
    select a.id, f.name, s.submitted_at,
      exists (
        select 1 from app_private.form_corrections x
        where x.workspace_id = s.workspace_id and x.assignment_id = s.assignment_id
      ),
      a.version_snapshot
    from app_private.form_submissions s
    join public.form_assignments a
      on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join public.forms f on f.workspace_id = a.workspace_id and f.id = a.form_id
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    where s.workspace_id = p_workspace_id and a.client_id = p_client_id
      and c.approval_state = 'approved'
    order by s.submitted_at desc, a.id
    limit 100;
end
$$;
revoke all on function public.list_client_form_submissions(uuid, uuid) from public, anon;
grant execute on function public.list_client_form_submissions(uuid, uuid) to authenticated;
