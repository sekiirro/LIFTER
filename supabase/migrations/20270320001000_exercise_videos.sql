-- An exercise has one video for everybody, and a workspace can put its own in its place. That is all there is:
-- what a workspace sees = its own video, or else the shared one. There is no third state in which a workspace sees none
-- although there is a shared one, so taking its own away always brings the shared one back.

-- The Exercise Library could mark a video as "blank on purpose". No reader outside it followed that: the client's app and the
-- exports showed the shared one. Old versions that carry the mark stay as they are and are read as following.
do $$
declare x record; v_src text;
begin
  for x in select * from (values
    -- Reading.
    ('app_private.exercise_library_effective(jsonb,jsonb)', $a$    f := case f when 'video_url' then 'video' else f end;$a$, $b$    continue when f = 'video_url';$b$),
    -- Writing: nobody can ask for it, and the next save of the record drops an old mark without touching anything else.
    ('app_private.exercise_library_blank_ok(jsonb)', $a$'default_rest_time', 'notes', 'video_url')$a$, $b$'default_rest_time', 'notes')$b$),
    ('app_private.exercise_library_override(jsonb,jsonb)', $a$declare v jsonb := p_now || (p_request - 'alternatives');$a$,
      $b$declare v jsonb := case when p_now -> 'blank_fields' ? 'video_url' then jsonb_set(p_now, '{blank_fields}', (p_now -> 'blank_fields') - 'video_url') else p_now end || (p_request - 'alternatives');$b$),
    ('public.exercise_library_save(uuid,uuid,jsonb,boolean)', $a$select jsonb_array_elements_text(coalesce(v_was -> 'blank_fields', '[]'::jsonb)) except$a$,
      $b$select jsonb_array_elements_text(coalesce(v_was -> 'blank_fields', '[]'::jsonb) - 'video_url') except$b$),
    -- A link that was given is the workspace's own, even when it is the shared one today: it stays when the shared one changes.
    ('app_private.exercise_library_differs(jsonb,jsonb,jsonb)', $a$, ['notes', 'notes'], ['video_url', 'video_url']] loop$a$, $b$, ['notes', 'notes']] loop$b$)
  ) as t(fn, was, now) loop
    v_src := replace(pg_get_functiondef(x.fn::regprocedure), chr(13), '');
    if array_length(string_to_array(v_src, x.was), 1) <> 2 then raise exception '% is not the reviewed version', x.fn; end if;
    execute replace(v_src, x.was, x.now);
  end loop;
end $$;

-- One exercise in every workspace, for the Platform Owner: whose video is its own, and the version to save over.
create function public.exercise_library_videos(p_exercise_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.exercise_library_may(null);
  if not exists (select 1 from public.exercises e where e.id = p_exercise_id and e.lifecycle_state = 'active') then raise exception 'not_permitted' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'version', coalesce(o.current_version, 0),
      'video', case when app_private.catalog_video_url_allowed(v.payload ->> 'video_url') then v.payload ->> 'video_url' end) order by lower(w.name), w.id), '[]'::jsonb)
    from public.workspaces w
    left join public.exercise_overrides o on o.workspace_id = w.id and o.exercise_id = p_exercise_id
    left join public.exercise_override_versions v on v.workspace_id = o.workspace_id and v.exercise_id = o.exercise_id and v.version = o.current_version);
end $$;
revoke all on function public.exercise_library_videos(uuid) from public, anon, authenticated, service_role;
grant execute on function public.exercise_library_videos(uuid) to authenticated;

-- How many workspaces have a video of their own, beside the shared shelf. Only the Platform Owner reads that one.
create function app_private.exercise_library_video_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.exercise_id, x.n), '{}'::jsonb) from (
    select o.exercise_id, count(*) as n from public.exercise_overrides o
    join public.exercise_override_versions v on v.workspace_id = o.workspace_id and v.exercise_id = o.exercise_id and v.version = o.current_version
    where app_private.catalog_video_url_allowed(v.payload ->> 'video_url') group by o.exercise_id) x
$$;
revoke all on function app_private.exercise_library_video_counts() from public, anon, authenticated, service_role;
do $$
declare v_src text := replace(pg_get_functiondef('public.exercise_library_shelf(uuid)'::regprocedure), chr(13), '');
  v_was constant text := $a$    return jsonb_build_object(
      'exercises', $a$;
begin
  if array_length(string_to_array(v_src, v_was), 1) <> 2 then raise exception 'exercise_library_shelf is not the reviewed version'; end if;
  execute replace(v_src, v_was, $b$    return jsonb_build_object(
      'videos', app_private.exercise_library_video_counts(),
      'exercises', $b$);
end $$;
