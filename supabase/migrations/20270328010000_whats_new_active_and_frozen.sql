-- What's New of the client app is for clients whose plan runs or is paused (owner's decision, 2026-12-27). Somebody who waits for approval,
-- was rejected, or whose plan has ended gets none of it: not the list, the count, what opens by itself, a picture, or a mark that it was read.
-- All of those ask app_private.my_release_places, so the rule is said once, here. It is a rule about updates and nothing else: what a client may
-- open in the app is decided elsewhere, and an unpaid instalment, which closes plans, does not close What's New.
-- A workspace that switched updates off has them switched off for everything, also for an update that must be finished.
CREATE OR REPLACE FUNCTION app_private.my_release_places(p_portal text)
 RETURNS TABLE(workspace_id uuid, since timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.workspace_id, c.created_at from public.clients c join public.workspaces w on w.id = c.workspace_id
   where p_portal = 'client' and c.auth_user_id = auth.uid() and c.deletion_state = 'active' and c.deactivated_at is null
     and w.suspended_at is null and w.archived_at is null
     and app_private.workspace_feature_enabled(c.workspace_id, 'client_tours') and c.approval_state = 'approved'
     and exists (select 1 from public.subscriptions s where s.workspace_id = c.workspace_id and s.client_id = c.id and s.kind = 'initial'
       and app_private.f13_project_entitlement(s.workspace_id, s.id, (statement_timestamp() at time zone 'Africa/Cairo')::date) ->> 'status' in ('active', 'frozen'))
  union all
  select m.workspace_id, s.created_at from public.workspace_memberships m
    join public.staff_profiles s on s.user_id = m.user_id join public.workspaces w on w.id = m.workspace_id
   where p_portal in ('trainer', 'workspace_owner', 'sales') and m.user_id = auth.uid() and m.revoked_at is null
     and w.suspended_at is null and w.archived_at is null and app_private.current_staff_role()::text = p_portal
$function$;

CREATE OR REPLACE FUNCTION public.po_read_eligible_releases(p_portal text, p_workspace uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_releases jsonb; v_tours jsonb; v_since timestamptz;
begin
  if auth.uid() is null or p_portal is null or p_portal not in ('trainer','workspace_owner','sales','client') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_portal = 'client' then
    if not exists (select 1 from public.clients c where c.auth_user_id = auth.uid() and c.deletion_state = 'active'
      and (p_workspace is null or c.workspace_id = p_workspace)) then
      raise exception 'not_permitted' using errcode = '42501';
    end if;
    -- Theirs, but updates are switched off there, or their plan is not running: the app shows no What's New at all.
    if not exists (select 1 from app_private.my_release_places('client') p
      where p_workspace is null or p.workspace_id = p_workspace) then
      return jsonb_build_object('status', 'off');
    end if;
  elsif app_private.current_staff_role()::text is distinct from p_portal
    or (p_workspace is not null and not exists (select 1 from app_private.my_release_places(p_portal) p where p.workspace_id = p_workspace)) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select min(p.since) into v_since from app_private.my_release_places(p_portal) p
   where p_workspace is null or p.workspace_id = p_workspace;

  with mine as (
    select r.*, v.seen_at, v.dismissed_at, v.finished_at, v.tour_completed_at, v.last_step
    from public.po_releases r
    left join public.po_release_views v on v.release_id = r.id and v.user_id = auth.uid()
    where r.id in (select app_private.my_releases(p_portal, p_workspace))
  ), kept as (
    -- The newest sixty, and whatever still has to be finished however old it is.
    select m.*, row_number() over (order by m.publish_at desc nulls last, m.id) as place from mine m
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', k.id, 'version', k.version, 'title', k.content->'title', 'summary', k.content->'summary',
      'status', 'published', 'publishAt', k.publish_at, 'updatedAt', k.publish_at,
      'portals', jsonb_build_array(p_portal), 'audience', jsonb_build_object('scope', 'all'),
      'contentMode', 'shared', 'screens', app_private.release_screens(k.content, p_portal), 'screensByPortal', '{}'::jsonb,
      'presentation', k.content->'presentation', 'delivery', k.content->'delivery', 'dismissal', k.content->'dismissal',
      'tourIds', '[]'::jsonb, 'template', 'blank',
      'viewerState', jsonb_build_object(
        'seenAt', k.seen_at, 'dismissedAt', k.dismissed_at, 'finishedAt', k.finished_at, 'tourCompletedAt', k.tour_completed_at,
        'lastStep', k.last_step, 'before', coalesce(k.publish_at < v_since, false))
    ) order by k.publish_at desc nulls last, k.id), '[]'::jsonb)
    into v_releases from kept k
   where k.place <= 60 or (k.content->>'dismissal' = 'until_finished' and k.content->>'delivery' = 'automatic'
     and k.finished_at is null);

  select coalesce(jsonb_agg(t.content || jsonb_build_object('id', t.id, 'portal', t.portal, 'updatedAt', t.updated_at)), '[]'::jsonb)
    into v_tours from public.po_tours t
   where t.portal = p_portal and exists (select 1 from public.po_releases r
     where r.id in (select app_private.my_releases(p_portal, p_workspace)) and r.content->'tourIds' ? t.id::text);
  return jsonb_build_object('status', 'ok', 'viewer', auth.uid(), 'releases', v_releases, 'tours', v_tours);
end $function$;
