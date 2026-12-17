-- PB4 delta 3: correct trigger row shapes and restore pre-PB4 ACL boundaries.

create or replace function app_private.po_guard_plan_feature_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; pid uuid; kind text; feature text;
begin
  if tg_table_name = 'plan_roots' then
    ws := new.workspace_id;
    pid := new.id;
    kind := new.plan_kind;
  else
    ws := new.workspace_id;
    pid := new.plan_id;
    select plan_kind into kind from public.plan_roots where workspace_id = ws and id = pid;
  end if;
  feature := case kind when 'nutrition' then 'nutrition_planner'
    when 'workout' then 'workout_planner' else null end;
  if feature is not null and not app_private.workspace_feature_enabled(ws, feature) then
    raise exception 'feature_disabled' using errcode = 'P0001';
  end if;
  return new;
end $$;
alter function app_private.po_guard_plan_feature_write() owner to postgres;
revoke all on function app_private.po_guard_plan_feature_write() from public, anon, authenticated, service_role;

create or replace function app_private.guard_workspace_feature_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; feature text;
begin
  ws := new.workspace_id;
  if tg_table_name = 'progress_measurements' then
    feature := 'progress_tracking';
  else
    feature := 'leaderboard';
    if new.state = 'rejected' then return new; end if;
  end if;
  if not app_private.workspace_feature_enabled(ws, feature) then
    raise exception 'feature_disabled' using errcode = 'P0001';
  end if;
  return new;
end $$;
alter function app_private.guard_workspace_feature_write() owner to postgres;
revoke all on function app_private.guard_workspace_feature_write() from public, anon, authenticated, service_role;

create or replace function app_private.f13_actor_preflight(ws uuid, cap text, po_only boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists(select 1 from app_private.account_deletion_intents where target_user_id = auth.uid())
    and exists(select 1 from public.workspaces w join public.staff_profiles p on p.user_id = auth.uid()
      where w.id = ws and (p.role = 'platform_owner' or w.suspended_at is null)
        and (not po_only or p.role = 'platform_owner'::public.staff_role)
        and app_private.role_has_capability(p.role, cap)
        and app_private.workspace_feature_allows_capability(ws, cap)
        and (p.role = 'platform_owner' or exists(select 1 from public.workspace_memberships m
          where m.workspace_id = ws and m.user_id = auth.uid() and m.revoked_at is null)))
$$;
alter function app_private.f13_actor_preflight(uuid, text, boolean) owner to postgres;
revoke all on function app_private.f13_actor_preflight(uuid, text, boolean) from public, anon, authenticated, service_role;

-- The latest pre-PB4 definitions expose client_has_access only through definer/RLS callers.
alter function app_private.client_has_access(uuid, uuid) owner to postgres;
revoke all on function app_private.client_has_access(uuid, uuid) from public, anon, authenticated, service_role;
-- F23 visibility is deliberately executable by authenticated for its RLS policies.
alter function app_private.f23_client_progress_visible(uuid, uuid) owner to postgres;
revoke all on function app_private.f23_client_progress_visible(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app_private.f23_client_progress_visible(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
