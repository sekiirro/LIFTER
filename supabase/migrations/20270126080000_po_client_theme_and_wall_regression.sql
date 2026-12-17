-- PB9: preserve established client identity predicates and guard theme reads.

create or replace function app_private.f22_portal_client()
returns table(workspace_id uuid, client_id uuid)
language sql stable security definer set search_path = '' as $$
  select c.workspace_id, c.id
  from public.clients c
  join public.workspaces w on w.id = c.workspace_id
  where auth.uid() is not null
    and c.auth_user_id = auth.uid()
    and c.approval_state = 'approved'
    and c.deactivated_at is null
    and c.deletion_state = 'active'
    and w.suspended_at is null
$$;
alter function app_private.f22_portal_client() owner to postgres;
revoke all on function app_private.f22_portal_client() from public, anon, authenticated, service_role;

create or replace function public.workspace_theme_current_read(workspace_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p app_private.po_theme_publications%rowtype;
  allowed boolean := false;
begin
  if auth.uid() is null or workspace_theme_current_read.workspace_id is null then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  allowed := coalesce(app_private.is_platform_owner(), false)
    or exists (
      select 1 from public.workspace_memberships m
      where m.workspace_id = workspace_theme_current_read.workspace_id
        and m.user_id = auth.uid() and m.revoked_at is null
    )
    or exists (
      select 1 from public.clients c
      where c.workspace_id = workspace_theme_current_read.workspace_id
        and c.auth_user_id = auth.uid()
        and c.approval_state = 'approved'
        and c.deactivated_at is null
        and c.deletion_state = 'active'
    );
  if not allowed then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  select * into p from app_private.po_theme_publications as publications
  where publications.workspace_id = workspace_theme_current_read.workspace_id;
  if not found or not app_private.po_theme_preset_valid(p.preset_id) or p.color !~ '^#[0-9A-Fa-f]{6}$'
    or p.corner_style not in ('tight','standard','soft') or p.background_tone not in ('neutral','warm','cool') then
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral');
  end if;
  return jsonb_build_object('published',true,'presetId',p.preset_id,'color',p.color,'cornerStyle',p.corner_style,'backgroundTone',p.background_tone);
end $$;
alter function public.workspace_theme_current_read(uuid) owner to postgres;
revoke all on function public.workspace_theme_current_read(uuid) from public, anon, authenticated, service_role;
grant execute on function public.workspace_theme_current_read(uuid) to authenticated;
