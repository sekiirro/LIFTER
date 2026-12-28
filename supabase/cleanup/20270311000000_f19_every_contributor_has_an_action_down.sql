-- Undo 20270311000000: the function as 20261122030000 made it. Publishing somebody else's untouched draft fails again after this.
begin;
create or replace function app_private.f19_set_plan_revision_contributor_actions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_authored_by uuid;
  v_revision_number bigint;
  v_previous_published_at timestamptz;
  v_actions text[] := array[]::text[];
begin
  select r.authored_by, r.revision_number
    into v_authored_by, v_revision_number
    from public.plan_revisions r
    where r.workspace_id = new.workspace_id
      and r.id = new.revision_id;
  if not found then
    return new;
  end if;

  select max(r.published_at)
    into v_previous_published_at
    from public.plan_revisions r
    where r.workspace_id = new.workspace_id
      and r.plan_id = new.plan_id
      and r.revision_number < v_revision_number;

  if exists (
    select 1
    from app_private.plan_operation_keys k
    where k.workspace_id = new.workspace_id
      and k.plan_id = new.plan_id
      and k.actor_user_id = new.user_id
      and k.operation_type = 'save_draft'
      and k.recorded_at > coalesce(v_previous_published_at, '-infinity'::timestamptz)
  ) then
    v_actions := array_append(v_actions, 'save');
  end if;
  if v_authored_by = new.user_id then
    v_actions := array_append(v_actions, 'publish');
  end if;
  if cardinality(v_actions) = 0 then
    raise exception 'plan_revision_contributor_action_missing' using errcode = '23514';
  end if;

  new.action_codes := v_actions;
  return new;
end;
$$;
delete from supabase_migrations.schema_migrations where version = '20270311000000';
commit;
