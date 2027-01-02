-- One answer for the colour of a workspace. A gym that published its colour before 20270322000000 and never since has it
-- only in the branding record, and this function said "nothing published": Forms showed the Platform Owner LIFTER's blue.
-- Who may ask is unchanged. Nothing stored changes.
CREATE OR REPLACE FUNCTION public.workspace_theme_current_read(workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p app_private.po_theme_publications%rowtype;
  allowed boolean := false;
  earlier text;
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
  -- Published before Appearance existed and never since: the colour is only in the branding record. The client's app, the
  -- sign-in page, plan books and the Platform Owner's lists already take it from there.
  if not found then
    earlier := upper(app_private.look_branding_published(workspace_theme_current_read.workspace_id)->>'color');
    if earlier ~ '^#[0-9A-F]{6}$' then
      return jsonb_build_object('published',true,'presetId','custom','color',earlier,'cornerStyle','standard','backgroundTone','neutral');
    end if;
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral');
  end if;
  if not app_private.po_theme_preset_valid(p.preset_id) or p.color !~ '^#[0-9A-Fa-f]{6}$'
    or p.corner_style not in ('tight','standard','soft') or p.background_tone not in ('neutral','warm','cool') then
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral');
  end if;
  return jsonb_build_object('published',true,'presetId',p.preset_id,'color',p.color,'cornerStyle',p.corner_style,'backgroundTone',p.background_tone);
end $function$;
notify pgrst, 'reload schema';
