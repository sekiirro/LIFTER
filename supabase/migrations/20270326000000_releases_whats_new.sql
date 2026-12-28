-- Releases and What's New (D08).
--  * One rule says who gets an update. Reading it, keeping what somebody did with it and opening its pictures all ask
--    that rule, so they can never disagree. Clients of a workspace that switched updates off get nothing at all.
--  * Every save, publish and change names the version it was made from and the window it came from. A late or repeated
--    answer can never put words back, publish twice or take back an update that people already have.

alter table public.po_releases
  add column if not exists revision integer not null default 1,
  add column if not exists writer uuid,
  add column if not exists writer_seq integer not null default 0,
  add column if not exists publish_key uuid,
  add column if not exists cancelled_keys uuid[] not null default '{}',
  add column if not exists planned_at timestamptz;
comment on column public.po_releases.revision is 'Goes up with every write. A write made from an older one is refused.';
comment on column public.po_releases.writer is 'The window that wrote last. Its own next write is accepted even if the answer to this one got lost.';
comment on column public.po_releases.writer_seq is 'Number of that window''s last write. An older one that arrives late is refused.';
comment on column public.po_releases.publish_key is 'The one press of Publish that sent it out or planned it. The same press again changes nothing.';
comment on column public.po_releases.cancelled_keys is 'Presses of Publish whose answer never came and that were asked about while it was a draft. They can no longer send it.';
comment on column public.po_releases.planned_at is 'The time it was planned for before it went back to being a draft, offered again when it is published.';

-- Every write goes through the functions below: they check, and they leave a trace.
drop policy if exists po_releases_po_all on public.po_releases;
drop policy if exists po_releases_po_read on public.po_releases;
create policy po_releases_po_read on public.po_releases for select to authenticated
  using (coalesce(app_private.is_platform_owner(), false));
drop policy if exists po_release_targets_po_all on public.po_release_targets;
drop policy if exists po_release_targets_po_read on public.po_release_targets;
create policy po_release_targets_po_read on public.po_release_targets for select to authenticated
  using (coalesce(app_private.is_platform_owner(), false));
revoke all on public.po_releases, public.po_release_targets, public.po_release_views from public, anon, authenticated;
grant select on public.po_releases, public.po_release_targets, public.po_release_views to authenticated;

------------------------------------------------------------------------------------------------------------------------
-- Who gets it
------------------------------------------------------------------------------------------------------------------------

/* The workspaces in which the person asking has this app now, and since when they have been here. Whoever the app itself
   turns away (access ended, or the workspace is suspended or archived) has none. */
create or replace function app_private.my_release_places(p_portal text)
returns table (workspace_id uuid, since timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.workspace_id, c.created_at from public.clients c join public.workspaces w on w.id = c.workspace_id
   where p_portal = 'client' and c.auth_user_id = auth.uid() and c.deletion_state = 'active' and c.deactivated_at is null
     and w.suspended_at is null and w.archived_at is null
     and app_private.workspace_feature_enabled(c.workspace_id, 'client_tours')
  union all
  select m.workspace_id, s.created_at from public.workspace_memberships m
    join public.staff_profiles s on s.user_id = m.user_id join public.workspaces w on w.id = m.workspace_id
   where p_portal in ('trainer', 'workspace_owner', 'sales') and m.user_id = auth.uid() and m.revoked_at is null
     and w.suspended_at is null and w.archived_at is null and app_private.current_staff_role()::text = p_portal
$$;

/* The updates that are out and meant for the person asking, in one app and, if one is named, one workspace. */
create or replace function app_private.my_releases(p_portal text, p_workspace uuid default null)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with places as materialized (
    select p.workspace_id from app_private.my_release_places(p_portal) p
     where p_workspace is null or p.workspace_id = p_workspace
  )
  select distinct r.id from public.po_releases r join public.po_release_targets a on a.release_id = r.id
   where auth.uid() is not null and a.portal = p_portal
     and (r.status = 'published' or (r.status = 'scheduled' and r.publish_at <= now()))
     and case when a.workspace_id is null then exists (select 1 from places)
       else a.workspace_id in (select workspace_id from places) end
$$;

/* The parts one app gets: its own words where every app has its own, otherwise the shared ones. */
create or replace function app_private.release_screens(p_content jsonb, p_portal text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(case when p_content->>'contentMode' = 'per_portal' then p_content->'screensByPortal'->p_portal end,
    p_content->'screens', '[]'::jsonb)
$$;

create or replace function public.po_read_eligible_releases(p_portal text, p_workspace uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    -- Theirs, but every workspace asked about has updates switched off: the app shows no What's New at all.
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
end $$;

create or replace function public.po_record_release_state(p_release uuid, p_event text, p_step integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_event is null or p_event not in ('seen','dismissed','finished','tour_completed','last_step')
    or (p_event = 'last_step' and (p_step is null or p_step not between 0 and 99))
    or not exists (select 1 from unnest(array['trainer','workspace_owner','sales','client']) p(portal)
      where p_release in (select app_private.my_releases(p.portal))) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  -- Whoever did anything with it has opened it, even if that first message got lost.
  insert into public.po_release_views as v (user_id, release_id, seen_at, dismissed_at, finished_at, tour_completed_at, last_step)
  values (auth.uid(), p_release, now(), case when p_event = 'dismissed' then now() end, case when p_event = 'finished' then now() end,
    case when p_event = 'tour_completed' then now() end, case when p_event = 'last_step' then p_step end)
  on conflict (user_id, release_id) do update set
    seen_at = coalesce(v.seen_at, excluded.seen_at), dismissed_at = coalesce(excluded.dismissed_at, v.dismissed_at),
    finished_at = coalesce(v.finished_at, excluded.finished_at), tour_completed_at = coalesce(v.tour_completed_at, excluded.tour_completed_at),
    last_step = coalesce(excluded.last_step, v.last_step),
    updated_at = now();
  return jsonb_build_object('status', 'ok');
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Pictures: private, for whoever gets the update that shows them, for as long as they get it
------------------------------------------------------------------------------------------------------------------------

create or replace function app_private.can_read_release_media(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app_private.is_platform_owner(), false) or exists (
    select 1 from unnest(array['trainer','workspace_owner','sales','client']) p(portal)
    cross join lateral app_private.my_releases(p.portal) m(id)
    join public.po_releases r on r.id = m.id
    where jsonb_path_exists(app_private.release_screens(r.content, p.portal),
      '$[*].blocks[*] ? (@.src == $f || @.before == $f || @.after == $f)',
      jsonb_build_object('f', 'storage://po-release-media/' || p_name)))
$$;
drop policy if exists po_release_media_read on storage.objects;
create policy po_release_media_read on storage.objects for select to authenticated
  using (bucket_id = 'po-release-media' and app_private.can_read_release_media(name));

------------------------------------------------------------------------------------------------------------------------
-- Writing, sending out, planning, taking down
------------------------------------------------------------------------------------------------------------------------

/* The same window: only its newer writes. Another window: only when it saw the latest version. */
create or replace function app_private.release_write_ok(p_at public.po_releases, p_revision integer, p_writer uuid, p_seq integer)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_at.writer is not null and p_at.writer = p_writer then coalesce(p_seq, 0) > p_at.writer_seq
    else coalesce(p_revision, -1) = p_at.revision end
$$;

/* What people did with an update: everybody counts once. */
create or replace function app_private.release_reach(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('views', count(*) filter (where v.seen_at is not null), 'dismissals', count(*) filter (where v.dismissed_at is not null),
    'completions', count(*) filter (where v.finished_at is not null), 'tour_completions', count(*) filter (where v.tour_completed_at is not null),
    'drop_off_step', (select x.last_step from public.po_release_views x where x.release_id = p_id and x.last_step is not null and x.finished_at is null
      group by x.last_step order by count(*) desc, x.last_step limit 1))
  from public.po_release_views v where v.release_id = p_id
$$;

create or replace function app_private.release_note_change(p_at public.po_releases, p_from text, p_to text, p_more jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (actor_user_id, action, target_table, target_id, details)
  values (auth.uid(), 'po.release_status_changed', 'po_releases', p_at.id,
    jsonb_build_object('from', p_from, 'to', p_to, 'version', p_at.version, 'publishAt', p_at.publish_at,
      'portals', p_at.content->'portals') || p_more)
$$;

/* Writes who it is for. Returns what is wrong with it, or null. */
create or replace function app_private.release_put_targets(p_id uuid, p_targets jsonb)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_targets) is distinct from 'array' or exists (select 1 from jsonb_array_elements(p_targets) t
    where coalesce(t->>'portal', '') not in ('trainer','workspace_owner','sales','client')) then return 'invalid'; end if;
  if exists (select 1 from jsonb_array_elements(p_targets) t where nullif(t->>'workspaceId', '') is not null
    and not exists (select 1 from public.workspaces w where w.id = (t->>'workspaceId')::uuid)) then return 'workspace_missing'; end if;
  delete from public.po_release_targets where release_id = p_id;
  insert into public.po_release_targets (release_id, portal, workspace_id)
  select distinct p_id, t->>'portal', nullif(t->>'workspaceId', '')::uuid from jsonb_array_elements(p_targets) t;
  return null;
end $$;

create or replace function app_private.release_content(p_release jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select p_release - 'id' - 'status' - 'version' - 'publishAt' - 'updatedAt' - 'revision' - 'plannedAt' - 'reach' - 'attempt' - 'viewerState'
$$;

/* A draft, saved while it is written. Never touches an update that is planned, out or taken down. */
create or replace function public.po_save_release_draft(p_release jsonb, p_targets jsonb, p_revision integer, p_writer uuid, p_seq integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_at public.po_releases; v_new jsonb; v_wrong text;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if jsonb_typeof(p_release) is distinct from 'object' or p_writer is null or p_seq is null
    or length(coalesce(p_release->>'version', '')) > 80 then return jsonb_build_object('status', 'invalid'); end if;
  v_id := (p_release->>'id')::uuid;
  if v_id is null then return jsonb_build_object('status', 'invalid'); end if;
  v_new := app_private.release_content(p_release);
  if coalesce(p_revision, 0) = 0 then
    insert into public.po_releases (id, version, status, content, revision, writer, writer_seq)
    values (v_id, coalesce(p_release->>'version', ''), 'draft', v_new, 0, p_writer, p_seq - 1) on conflict (id) do nothing;
  end if;
  select * into v_at from public.po_releases where id = v_id for update;
  if v_at.id is null then return jsonb_build_object('status', 'gone'); end if;
  if v_at.status <> 'draft' then return jsonb_build_object('status', 'not_draft', 'now', v_at.status, 'revision', v_at.revision); end if;
  if not app_private.release_write_ok(v_at, p_revision, p_writer, p_seq) then
    return jsonb_build_object('status', case when v_at.writer = p_writer then 'late' else 'conflict' end, 'revision', v_at.revision);
  end if;
  v_wrong := app_private.release_put_targets(v_id, p_targets);
  if v_wrong is not null then
    delete from public.po_releases where id = v_id and revision = 0;
    return jsonb_build_object('status', v_wrong);
  end if;
  update public.po_releases set version = coalesce(p_release->>'version', ''), content = v_new, revision = revision + 1,
    writer = p_writer, writer_seq = p_seq, updated_at = now() where id = v_id returning * into v_at;
  return jsonb_build_object('status', 'ok', 'id', v_id, 'revision', v_at.revision, 'updatedAt', v_at.updated_at);
exception when invalid_text_representation then return jsonb_build_object('status', 'invalid');
end $$;

/* Sends a draft out now, or plans it. p_key belongs to one press: the same press again answers what it already did. */
create or replace function public.po_publish_release(p_release jsonb, p_targets jsonb, p_revision integer, p_writer uuid, p_seq integer, p_key uuid, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_at public.po_releases; v_new jsonb; v_wrong text; v_taken public.po_releases;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if jsonb_typeof(p_release) is distinct from 'object' or p_writer is null or p_seq is null or p_key is null then
    return jsonb_build_object('status', 'invalid'); end if;
  v_id := (p_release->>'id')::uuid;
  select * into v_at from public.po_releases where id = v_id for update;
  if v_at.id is null then return jsonb_build_object('status', 'gone'); end if;
  -- Its sender was already told that it did not go out.
  if p_key = any (v_at.cancelled_keys) then return jsonb_build_object('status', 'late', 'revision', v_at.revision); end if;
  if v_at.status in ('published', 'scheduled') and v_at.publish_key = p_key then
    return jsonb_build_object('status', 'ok', 'now', v_at.status, 'publishAt', v_at.publish_at, 'revision', v_at.revision, 'again', true);
  end if;
  if v_at.status <> 'draft' then return jsonb_build_object('status', 'not_draft', 'now', v_at.status, 'revision', v_at.revision); end if;
  if not app_private.release_write_ok(v_at, p_revision, p_writer, p_seq) then
    return jsonb_build_object('status', case when v_at.writer = p_writer then 'late' else 'conflict' end, 'revision', v_at.revision);
  end if;
  v_new := app_private.release_content(p_release);
  if p_at is not null and p_at <= now() then return jsonb_build_object('status', 'past'); end if;
  if coalesce(btrim(p_release->>'version'), '') = '' or length(p_release->>'version') > 80
    or coalesce(btrim(v_new->'title'->>'en'), '') = '' or coalesce(btrim(v_new->'title'->>'ar'), '') = ''
    or jsonb_typeof(p_targets) is distinct from 'array' or jsonb_array_length(p_targets) = 0
    or exists (select 1 from jsonb_array_elements(p_targets) t
      where jsonb_array_length(app_private.release_screens(v_new, t->>'portal')) = 0) then
    return jsonb_build_object('status', 'invalid');
  end if;
  -- Every tour a button starts must exist, for an app that gets this update.
  if exists (select 1 from jsonb_array_elements_text(coalesce(v_new->'tourIds', '[]'::jsonb)) x(id)
    where not exists (select 1 from public.po_tours t where t.id::text = x.id and jsonb_array_length(coalesce(t.content->'steps', '[]'::jsonb)) > 0
      and exists (select 1 from jsonb_array_elements(p_targets) a where a->>'portal' = t.portal))) then
    return jsonb_build_object('status', 'tour_missing');
  end if;
  -- And every picture must be in its private place, or people would see a hole.
  if v_new::text like '%"data:image/%' or exists (
    select 1 from jsonb_path_query(v_new, '$.**.blocks[*]') b cross join lateral unnest(array[b->>'src', b->>'before', b->>'after']) s(ref)
    where s.ref like 'storage://po-release-media/%'
      and not exists (select 1 from storage.objects o where o.bucket_id = 'po-release-media' and 'storage://po-release-media/' || o.name = s.ref)) then
    return jsonb_build_object('status', 'media_missing');
  end if;
  v_wrong := app_private.release_put_targets(v_id, p_targets);
  if v_wrong is not null then return jsonb_build_object('status', v_wrong); end if;
  begin
    update public.po_releases set version = btrim(p_release->>'version'), content = v_new, status = case when p_at is null then 'published' else 'scheduled' end,
      publish_at = coalesce(p_at, now()), publish_key = p_key, planned_at = null, revision = revision + 1, writer = p_writer, writer_seq = p_seq,
      updated_at = now() where id = v_id returning * into v_at;
  exception when unique_violation then
    select * into v_taken from public.po_releases where version = btrim(p_release->>'version') and status in ('published', 'scheduled') limit 1;
    return jsonb_build_object('status', 'version_conflict', 'taken', jsonb_build_object('id', v_taken.id, 'title', v_taken.content->'title'));
  end;
  perform app_private.release_note_change(v_at, 'draft', v_at.status, jsonb_build_object('workspaces',
    (select count(distinct t.workspace_id) from public.po_release_targets t where t.release_id = v_id and t.workspace_id is not null)));
  return jsonb_build_object('status', 'ok', 'now', v_at.status, 'publishAt', v_at.publish_at, 'revision', v_at.revision);
exception when invalid_text_representation then return jsonb_build_object('status', 'invalid');
end $$;

/* Asks what became of one press of Publish. If it did not go out, that press can no longer do anything afterwards:
   an answer "it did not go out" stays true, however late the lost message arrives. Only the press is cancelled. The words
   and whoever wrote them last stay as they are, so asking never puts older words over newer ones. */
create or replace function public.po_check_release_publish(p_id uuid, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_at public.po_releases;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_key is null then return jsonb_build_object('status', 'invalid'); end if;
  select * into v_at from public.po_releases where id = p_id for update;
  if v_at.id is null then return jsonb_build_object('status', 'gone'); end if;
  if v_at.status <> 'draft' then
    return jsonb_build_object('status', 'ok', 'now', v_at.status, 'mine', v_at.publish_key is not distinct from p_key,
      'publishAt', v_at.publish_at, 'revision', v_at.revision);
  end if;
  if not p_key = any (v_at.cancelled_keys) then
    update public.po_releases set cancelled_keys = array_append(cancelled_keys, p_key) where id = p_id;
  end if;
  return jsonb_build_object('status', 'ok', 'now', 'draft', 'revision', v_at.revision);
end $$;

/* Back to being a draft (a planned one, or one that was taken down), or taken down (one that is out). */
create or replace function public.po_move_release(p_id uuid, p_to text, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_at public.po_releases; v_out boolean; v_from text; v_more jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select * into v_at from public.po_releases where id = p_id for update;
  if v_at.id is null then return jsonb_build_object('status', 'gone'); end if;
  if v_at.revision is distinct from p_revision then return jsonb_build_object('status', 'conflict', 'now', v_at.status, 'revision', v_at.revision); end if;
  v_out := v_at.status = 'published' or (v_at.status = 'scheduled' and v_at.publish_at <= now());
  v_from := case when v_out then 'published' else v_at.status end;
  if p_to = 'archived' and v_out then
    v_more := jsonb_build_object('reach', app_private.release_reach(p_id));
    update public.po_releases set status = 'archived', revision = revision + 1, writer = null, updated_at = now() where id = p_id returning * into v_at;
  elsif p_to = 'draft' and v_from in ('scheduled', 'archived') then
    update public.po_releases set status = 'draft', planned_at = case when v_from = 'scheduled' then publish_at end, publish_at = null, publish_key = null,
      revision = revision + 1, writer = null, updated_at = now() where id = p_id returning * into v_at;
  else
    -- For one: its planned minute passed while somebody was deciding. People have it, so it is not pulled back unasked.
    return jsonb_build_object('status', case when v_out then 'already_out' else 'invalid' end, 'now', v_from, 'publishAt', v_at.publish_at, 'revision', v_at.revision);
  end if;
  perform app_private.release_note_change(v_at, v_from, p_to, v_more);
  return jsonb_build_object('status', 'ok', 'now', v_at.status, 'revision', v_at.revision, 'plannedAt', v_at.planned_at, 'updatedAt', v_at.updated_at);
end $$;

create or replace function public.po_release_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; t jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select coalesce(jsonb_agg((x.content || jsonb_build_object('id', x.id, 'version', x.version, 'status', x.status, 'publishAt', x.publish_at,
      'updatedAt', x.updated_at, 'revision', x.revision, 'plannedAt', x.planned_at,
      'reach', case when x.status <> 'draft' then app_private.release_reach(x.id) end)) order by x.updated_at desc), '[]')
    into r from public.po_releases x;
  select coalesce(jsonb_agg(app_private.po_tour_json(p) order by p.updated_at desc), '[]') into t from public.po_tours p;
  return jsonb_build_object('status', 'ok', 'releases', r, 'tours', t);
end $$;

/* The workspaces in an audience, and those among them whose clients will not get it because updates are switched off. */
create or replace function public.po_release_audience(p_workspaces uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return (with w as (select x.id, x.name, app_private.workspace_feature_enabled(x.id, 'client_tours') as gets from public.workspaces x
      where x.archived_at is null and x.suspended_at is null and (p_workspaces is null or x.id = any (p_workspaces)))
    select jsonb_build_object('status', 'ok', 'total', count(*), 'off', count(*) filter (where not w.gets),
      'names', coalesce((select jsonb_agg(n.name order by n.name) from (select o.name from w o where not o.gets order by o.name limit 6) n), '[]'::jsonb)) from w);
end $$;

/* What happened to one update: planned, out, back to a draft, taken down, with its numbers at that moment. */
create or replace function public.po_release_history(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.occurred_at, 'from', e.details->>'from',
      'to', e.details->>'to', 'version', e.details->>'version', 'publishAt', e.details->'publishAt', 'reach', e.details->'reach') order by e.occurred_at, e.id)
    from (select * from public.audit_events a where a.target_table = 'po_releases' and a.target_id = p_id and a.action = 'po.release_status_changed'
      order by a.occurred_at desc, a.id desc limit 40) e), '[]'::jsonb));
end $$;

drop function if exists public.po_save_release(jsonb, jsonb);
drop function if exists public.po_release_reach(uuid);

alter function app_private.my_release_places(text) owner to postgres;
alter function app_private.my_releases(text, uuid) owner to postgres;
alter function app_private.release_screens(jsonb, text) owner to postgres;
alter function app_private.can_read_release_media(text) owner to postgres;
alter function app_private.release_write_ok(public.po_releases, integer, uuid, integer) owner to postgres;
alter function app_private.release_reach(uuid) owner to postgres;
alter function app_private.release_note_change(public.po_releases, text, text, jsonb) owner to postgres;
alter function app_private.release_put_targets(uuid, jsonb) owner to postgres;
alter function app_private.release_content(jsonb) owner to postgres;
alter function public.po_read_eligible_releases(text, uuid) owner to postgres;
alter function public.po_record_release_state(uuid, text, integer) owner to postgres;
alter function public.po_save_release_draft(jsonb, jsonb, integer, uuid, integer) owner to postgres;
alter function public.po_publish_release(jsonb, jsonb, integer, uuid, integer, uuid, timestamptz) owner to postgres;
alter function public.po_check_release_publish(uuid, uuid) owner to postgres;
alter function public.po_move_release(uuid, text, integer) owner to postgres;
alter function public.po_release_catalog() owner to postgres;
alter function public.po_release_audience(uuid[]) owner to postgres;
alter function public.po_release_history(uuid) owner to postgres;

revoke all on function app_private.my_release_places(text), app_private.my_releases(text, uuid), app_private.release_screens(jsonb, text),
  app_private.can_read_release_media(text), app_private.release_write_ok(public.po_releases, integer, uuid, integer),
  app_private.release_reach(uuid), app_private.release_note_change(public.po_releases, text, text, jsonb),
  app_private.release_put_targets(uuid, jsonb), app_private.release_content(jsonb)
  from public, anon, authenticated, service_role;
-- The storage rule runs as the person who asks.
grant execute on function app_private.can_read_release_media(text) to authenticated;

revoke all on function public.po_read_eligible_releases(text, uuid), public.po_record_release_state(uuid, text, integer),
  public.po_save_release_draft(jsonb, jsonb, integer, uuid, integer),
  public.po_publish_release(jsonb, jsonb, integer, uuid, integer, uuid, timestamptz),
  public.po_check_release_publish(uuid, uuid), public.po_move_release(uuid, text, integer),
  public.po_release_catalog(), public.po_release_audience(uuid[]), public.po_release_history(uuid)
  from public, anon, service_role;
grant execute on function public.po_read_eligible_releases(text, uuid), public.po_record_release_state(uuid, text, integer),
  public.po_save_release_draft(jsonb, jsonb, integer, uuid, integer),
  public.po_publish_release(jsonb, jsonb, integer, uuid, integer, uuid, timestamptz),
  public.po_check_release_publish(uuid, uuid), public.po_move_release(uuid, text, integer),
  public.po_release_catalog(), public.po_release_audience(uuid[]), public.po_release_history(uuid)
  to authenticated;
notify pgrst, 'reload schema';
