-- F19/F17: a plan could not be published when its draft was made by one person, never saved again by them, and published by
-- another. app_private.plan_draft_contributors lists everybody who wrote the draft since the last publish (its trigger runs on
-- every insert and update of the draft), but this function only knew a contributor by a 'save_draft' key. Whoever created the
-- draft, copied it from a template or approved a change into it has none, so the whole publish failed with
-- plan_revision_contributor_action_missing, and trying again could never help.
--
-- Being in that list is the proof of having written the draft. The person who publishes is in the list as well when they wrote
-- nothing, so for them the operation keys still decide between 'publish' and 'save, publish'.
create or replace function app_private.f19_set_plan_revision_contributor_actions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_authored_by uuid;
  v_revision_number bigint;
  v_previous_published_at timestamptz;
begin
  select r.authored_by, r.revision_number
    into v_authored_by, v_revision_number
    from public.plan_revisions r
    where r.workspace_id = new.workspace_id
      and r.id = new.revision_id;
  if not found then
    return new;
  end if;

  if v_authored_by is distinct from new.user_id then
    new.action_codes := array['save']::text[];
    return new;
  end if;

  select max(r.published_at)
    into v_previous_published_at
    from public.plan_revisions r
    where r.workspace_id = new.workspace_id
      and r.plan_id = new.plan_id
      and r.revision_number < v_revision_number;

  new.action_codes := case when exists (
    select 1
    from app_private.plan_operation_keys k
    where k.workspace_id = new.workspace_id
      and k.plan_id = new.plan_id
      and k.actor_user_id = new.user_id
      and k.operation_type in ('create_plan', 'save_draft')
      and k.recorded_at > coalesce(v_previous_published_at, '-infinity'::timestamptz)
  ) then array['save', 'publish']::text[] else array['publish']::text[] end;
  return new;
end;
$$;

alter function app_private.f19_set_plan_revision_contributor_actions() owner to postgres;
revoke all on function app_private.f19_set_plan_revision_contributor_actions()
  from public, anon, authenticated, service_role;
