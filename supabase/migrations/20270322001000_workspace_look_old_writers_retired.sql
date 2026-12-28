-- One published look per workspace has one writer (20270322000000). The ways of publishing it that came before are
-- called by nobody any more and are taken away, so nothing can write a second look beside it. Tables, drafts,
-- pictures and everything ever published stay exactly as they are.
drop function public.po_workspace_look_publish(uuid, jsonb, jsonb, text, text[], text[]);
drop function public.po_theme_draft_save(uuid, bigint, text, text, text, text);
drop function public.po_theme_publish(uuid, bigint);
drop function public.po_theme_reset(uuid);
drop function public.po_theme_assets_publish(uuid);
drop function public.po_theme_assets_reset(uuid);
drop function public.po_login_draft_save(uuid, bigint, text);
drop function public.po_login_publish(uuid);
drop function public.po_login_reset(uuid);

-- The look of the signed-in client's own workspace. The client app looked for the workspace among the team's memberships,
-- where a client never is, so no client ever saw the look their workspace published. Same rule as
-- workspace_theme_current_read: an approved, active client, their own workspace only, and only what is published.
create function public.client_workspace_look_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ws uuid;
  t app_private.po_theme_publications%rowtype;
  brand text;
begin
  select c.workspace_id into ws from public.clients c
  where c.auth_user_id = auth.uid() and c.approval_state = 'approved'
    and c.deactivated_at is null and c.deletion_state = 'active';
  if ws is null then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into t from app_private.po_theme_publications p where p.workspace_id = ws;
  if t.workspace_id is null then
    select v.fields->>'color' into brand from app_private.branding_current_publications c
    join app_private.branding_published_versions v on v.workspace_id = c.workspace_id and v.id = c.version_id
    where c.workspace_id = ws;
  end if;
  return jsonb_build_object('status', 'ok', 'workspaceId', ws, 'color', coalesce(t.color, brand),
    'cornerStyle', coalesce(t.corner_style, 'standard'), 'backgroundTone', coalesce(t.background_tone, 'neutral'),
    -- Which of the app's pictures the workspace has of its own, so no other one is ever asked for.
    'slots', coalesce((select jsonb_agg(a.slot order by a.slot) from app_private.po_theme_asset_publications a
      where a.workspace_id = ws), '[]'::jsonb));
end $$;
revoke all on function public.client_workspace_look_read() from public, anon, service_role;
grant execute on function public.client_workspace_look_read() to authenticated;

-- The Food Library's four pages of the platform owner are read with the person's own session only. The background role
-- had them by default and uses none of them.
revoke execute on function public.food_library_desk() from service_role;
revoke execute on function public.food_library_judge(uuid, text, uuid) from service_role;
revoke execute on function public.food_library_record(uuid) from service_role;
revoke execute on function public.food_library_save(uuid, integer, uuid, uuid, jsonb, jsonb) from service_role;

notify pgrst, 'reload schema';
