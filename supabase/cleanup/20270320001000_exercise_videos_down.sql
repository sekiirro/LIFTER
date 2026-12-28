-- Takes 20270320001000_exercise_videos.sql out again. No stored video is touched.
begin;
do $$
declare x record; v_src text;
begin
  for x in select * from (values
    ('app_private.exercise_library_effective(jsonb,jsonb)', $b$    continue when f = 'video_url';$b$, $a$    f := case f when 'video_url' then 'video' else f end;$a$),
    ('app_private.exercise_library_blank_ok(jsonb)', $b$'default_rest_time', 'notes')$b$, $a$'default_rest_time', 'notes', 'video_url')$a$),
    ('app_private.exercise_library_override(jsonb,jsonb)',
      $b$declare v jsonb := case when p_now -> 'blank_fields' ? 'video_url' then jsonb_set(p_now, '{blank_fields}', (p_now -> 'blank_fields') - 'video_url') else p_now end || (p_request - 'alternatives');$b$,
      $a$declare v jsonb := p_now || (p_request - 'alternatives');$a$),
    ('public.exercise_library_save(uuid,uuid,jsonb,boolean)', $b$select jsonb_array_elements_text(coalesce(v_was -> 'blank_fields', '[]'::jsonb) - 'video_url') except$b$,
      $a$select jsonb_array_elements_text(coalesce(v_was -> 'blank_fields', '[]'::jsonb)) except$a$),
    ('app_private.exercise_library_differs(jsonb,jsonb,jsonb)', $b$, ['notes', 'notes']] loop$b$, $a$, ['notes', 'notes'], ['video_url', 'video_url']] loop$a$),
    ('public.exercise_library_shelf(uuid)', $b$      'videos', app_private.exercise_library_video_counts(),
$b$, '')) as t(fn, was, now) loop
    v_src := replace(pg_get_functiondef(x.fn::regprocedure), chr(13), '');
    if array_length(string_to_array(v_src, replace(x.was, chr(13), '')), 1) <> 2 then raise exception '% is not the version this undoes', x.fn; end if;
    execute replace(v_src, replace(x.was, chr(13), ''), x.now);
  end loop;
end $$;
drop function public.exercise_library_videos(uuid);
drop function app_private.exercise_library_video_counts();
delete from supabase_migrations.schema_migrations where version = '20270320001000';
commit;
