-- S93-PO-16 / 003 FR-013, FR-017: preserve the fixed roster projection while
-- allowing Platform Owners to read it in any explicitly requested workspace.
create or replace function public.f3_workspace_owner_roster(p_workspace_id uuid)
returns table (
  user_id uuid,
  role public.staff_role,
  workspace_id uuid,
  granted_at timestamptz,
  revoked_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select member.user_id, profile.role, member.workspace_id,
         member.granted_at, member.revoked_at
  from public.workspace_memberships as member
  join public.staff_profiles as profile on profile.user_id = member.user_id
  where member.workspace_id = p_workspace_id
    and member.revoked_at is null
    and not exists (
      select 1 from app_private.account_deletion_intents di
      where di.target_user_id = member.user_id
    )
    and exists (
      select 1
      from public.staff_profiles as actor_profile
      where actor_profile.user_id = auth.uid()
        and not exists (
          select 1 from app_private.account_deletion_intents ai
          where ai.target_user_id = actor_profile.user_id
        )
        and (
          actor_profile.role = 'platform_owner'::public.staff_role
          or (
            actor_profile.role = 'workspace_owner'::public.staff_role
            and exists (
              select 1
              from public.workspace_memberships as actor_membership
              where actor_membership.user_id = actor_profile.user_id
                and actor_membership.workspace_id = p_workspace_id
                and actor_membership.revoked_at is null
            )
          )
        )
    );
$$;
alter function public.f3_workspace_owner_roster(uuid) owner to postgres;
revoke all on function public.f3_workspace_owner_roster(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.f3_workspace_owner_roster(uuid) to authenticated;
