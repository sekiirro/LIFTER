-- Workspace Owner Exercise Library: one read-only index of the complete
-- authorized library for a workspace, so search, filters, facet counts and
-- sorting cover every exercise. Authorization matches catalog_workspace_library
-- (coaching_work on the workspace). No write path and no schema change.
create function public.workspace_exercise_index(p_workspace_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  with library as (
    select 'global'::text as scope, e.id, e.current_version as version, v.payload,
      app_private.catalog_effective_exercise_fields(p_workspace_id, e.id) as eff,
      v.payload ->> 'video_url' as own_video,
      o.current_version as override_version,
      ov.payload ->> 'video_url' as override_video,
      ov.payload ->> 'notes' as override_notes,
      -- Only workspaces this caller can already open are counted.
      (select count(*) from public.exercise_overrides x
        join public.exercise_override_versions xv
          on xv.workspace_id = x.workspace_id and xv.exercise_id = x.exercise_id
          and xv.version = x.current_version
        where x.exercise_id = e.id and x.workspace_id <> p_workspace_id
          and app_private.catalog_video_url_allowed(xv.payload ->> 'video_url')
          and app_private.has_workspace_access(x.workspace_id, 'coaching_work')
      ) as other_videos
    from public.exercises e
    join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version
    left join public.exercise_overrides o
      on o.workspace_id = p_workspace_id and o.exercise_id = e.id
    left join public.exercise_override_versions ov
      on ov.workspace_id = o.workspace_id and ov.exercise_id = o.exercise_id
      and ov.version = o.current_version
    where e.lifecycle_state = 'active'
    union all
    select 'workspace', w.id, w.current_version, wv.payload,
      app_private.catalog_effective_workspace_exercise_fields(p_workspace_id, w.id),
      wv.payload ->> 'video_url', null::integer, null::text, null::text, 0::bigint
    from public.workspace_exercises w
    join public.workspace_exercise_versions wv
      on wv.workspace_id = w.workspace_id and wv.workspace_exercise_id = w.id
      and wv.version = w.current_version
    where w.workspace_id = p_workspace_id and w.lifecycle_state = 'active'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'scope', l.scope,
    'version', l.version,
    'nameEn', l.eff #>> '{name,value,name_en}',
    'nameAr', l.eff #>> '{name,value,name_ar}',
    'primary', l.payload ->> 'primary_muscle_code',
    'secondary', coalesce(l.payload -> 'secondary_muscle_codes', '[]'::jsonb),
    'equipment', coalesce(l.payload -> 'equipment_codes', '[]'::jsonb),
    'reps', l.eff #> '{default_reps,value}',
    'rest', l.eff #> '{default_rest_time,value}',
    'rir', l.eff #> '{default_rir,value}',
    'alternatives', l.eff #> '{alternatives,value}',
    'description', l.eff #>> '{description,value}',
    'notes', l.eff #>> '{notes,value}',
    -- Only hosts the product plays; a rejected link reads as no video.
    'ownVideo', case when app_private.catalog_video_url_allowed(l.own_video) then l.own_video end,
    'overrideVideo', case when app_private.catalog_video_url_allowed(l.override_video) then l.override_video end,
    'overrideNotes', l.override_notes,
    'overrideVersion', coalesce(l.override_version, 0),
    'otherVideos', l.other_videos,
    -- Which fields this workspace has customised on a global exercise.
    'overridden', case when l.scope = 'global' then coalesce((
      select jsonb_agg(f.key) from jsonb_each(l.eff) f
      where f.value ->> 'source' = 'override'), '[]'::jsonb) else '[]'::jsonb end
  )), '[]'::jsonb) into result
  from library l;
  return result;
end;
$$;
alter function public.workspace_exercise_index(uuid) owner to postgres;
revoke all on function public.workspace_exercise_index(uuid) from public, anon, service_role;
grant execute on function public.workspace_exercise_index(uuid) to authenticated;
