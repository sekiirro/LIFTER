-- Undo of 20270330010300: the function exactly as it was. Nothing stored changed. Files back first: they ask only this function.
begin;
CREATE OR REPLACE FUNCTION public.workspace_theme_current_read(workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
delete from supabase_migrations.schema_migrations where version = '20270330010300';
notify pgrst, 'reload schema';
commit;
