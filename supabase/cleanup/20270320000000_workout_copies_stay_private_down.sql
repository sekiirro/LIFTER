-- Takes 20270320000000_workout_copies_stay_private.sql out again. No stored plan is touched. Copies carry the first client's notes again
-- and an empty training day can be published again.
begin;
do $$
declare x record; v_src text;
begin
  for x in select * from (values
    ('public.copy_plan_to_draft(uuid,uuid,text,uuid,uuid,integer)', $b$  if p_create_mode = 'existing_plan' and v_plan_kind = 'workout' then
    v_copied_content := coalesce((
      select app_private.workout_for_other_client(v_copied_content, app_private.workout_person(p_workspace_id, r.client_id), p_workspace_id)
      from public.plan_roots r where r.workspace_id = p_workspace_id and r.id = p_source_id and r.client_id <> p_target_client_id), v_copied_content);
  end if;

$b$),
    ('app_private.ready_and_publish_plan_impl(uuid,bigint,bigint,uuid)', $b$  if root.plan_kind = 'workout' and app_private.workout_publish_stop(draft.content) is not null then
    return jsonb_build_object('status', 'invalid_document', 'reason', app_private.workout_publish_stop(draft.content));
  end if;
  if root.plan_kind = 'workout' and not coalesce(app_private.f17_workout_document_valid(draft.content), false) then
    return jsonb_build_object('status', 'invalid_document');
  end if;
$b$)) as t(fn, added) loop
    v_src := replace(pg_get_functiondef(x.fn::regprocedure), chr(13), '');
    if array_length(string_to_array(v_src, replace(x.added, chr(13), '')), 1) <> 2 then raise exception '% is not the version this undoes', x.fn; end if;
    execute replace(v_src, replace(x.added, chr(13), ''), '');
  end loop;
end $$;
drop function public.workout_plans_to_borrow(uuid, uuid[]);
drop function app_private.workout_for_other_client(jsonb, text[], uuid);
drop function app_private.workout_person(uuid, uuid);
drop function app_private.workout_names_of(jsonb, uuid);
drop function app_private.workout_shape(jsonb);
drop function app_private.workout_title_is_training(text, text[]);
drop function app_private.workout_words_of_library(text, jsonb, uuid);
drop function app_private.workout_spoken_lines(text, jsonb, text[]);
drop function app_private.workout_publish_stop(jsonb);
delete from supabase_migrations.schema_migrations where version = '20270320000000';
commit;
