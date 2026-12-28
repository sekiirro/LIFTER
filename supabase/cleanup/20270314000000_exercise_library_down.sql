-- Takes 20270314000000_exercise_library.sql out again. Exercises that were published stay; so do their versions.
-- Not taken back on purpose: the views that anybody signed in could write to stay read only.
-- Refuses while private records, new movements or answers exist, unless told: set exercise_library.drop = 'yes'
begin;
do $$ declare n integer; begin
  select (select count(*) from app_private.exercise_drafts) + (select count(*) from app_private.exercise_movements) + (select count(*) from app_private.exercise_library_steps) into n;
  if n > 0 and coalesce(current_setting('exercise_library.drop', true), '') <> 'yes' then raise exception 'There are % private records, movements and answers. Nothing was touched. Export them first, then run with: set exercise_library.drop = ''yes'';', n; end if;
end $$;
drop trigger exercise_versions_carry_library_fields on public.exercise_versions;
drop trigger workspace_exercise_versions_carry_library_fields on public.workspace_exercise_versions;
do $$
declare x record; v_src text;
begin
  for x in select * from (values
    ('app_private.validate_exercise_payload(jsonb)', $b$'default_rest_time','default_rir','default_reps',
      'default_sets','default_seconds','default_rir_by_set','aliases','movement','traits','region','per_side','kind'
    )$b$, $a$'default_rest_time','default_rir','default_reps'
    )$a$),
    ('app_private.validate_exercise_payload(jsonb)', $b$  if not app_private.exercise_library_fields_ok(p_request) then raise exception 'catalog_exercise_invalid' using errcode = '22023'; end if;
  return p_request;$b$, $a$  return p_request;$a$),
    ('public.catalog_write_exercise_override(uuid,uuid,integer,uuid,jsonb)', $b$'default_reps','alternatives','default_sets','default_seconds','default_rir_by_set','blank_fields'))$b$, $a$'default_reps','alternatives'))$a$),
    ('public.catalog_write_exercise_override(uuid,uuid,integer,uuid,jsonb)', $b$  payload := app_private.exercise_library_override(current_payload, p_request);
  if not app_private.exercise_library_fields_ok(payload) or not app_private.exercise_library_blank_ok(payload->'blank_fields') then
    raise exception 'catalog_exercise_override_invalid' using errcode = '22023';
  end if;$b$, $a$  payload := current_payload || (p_request - 'alternatives'::text);$a$),
    ('app_private.catalog_effective_exercise_fields(uuid,uuid)', $b$  return app_private.exercise_library_effective(result, override_payload);$b$, $a$  return result;$a$),
    ('public.workspace_exercise_index(uuid)', $b$      v.payload ->> 'video_url' as own_video,
      ov.payload as override_payload,$b$, $a$      v.payload ->> 'video_url' as own_video,$a$),
    ('public.workspace_exercise_index(uuid)', $b$      wv.payload ->> 'video_url', null::jsonb, null::integer$b$, $a$      wv.payload ->> 'video_url', null::integer$a$),
    ('public.workspace_exercise_index(uuid)', $b$'[]'::jsonb) else '[]'::jsonb end
  ) || app_private.exercise_library_read(l.payload, l.override_payload)), '[]'::jsonb) into result$b$, $a$'[]'::jsonb) else '[]'::jsonb end
  )), '[]'::jsonb) into result$a$)
  ) as t(fn, was, now) loop
    v_src := replace(pg_get_functiondef(x.fn::regprocedure), chr(13), '');
    if (length(v_src) - length(replace(v_src, replace(x.was, chr(13), ''), ''))) / length(replace(x.was, chr(13), '')) <> 1 then raise exception 'changed since: %', x.fn; end if;
    execute replace(v_src, replace(x.was, chr(13), ''), replace(x.now, chr(13), ''));
  end loop;
end $$;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_private'::regnamespace) and p.proname like 'exercise\_library\_%' loop execute format('drop function %s', f); end loop;
end $$;
drop table app_private.exercise_library_steps, app_private.exercise_movements, app_private.exercise_drafts;
-- The narrower rule returns only if no archive was ever taken back.
do $$ begin
  if not exists (select 1 from public.workspace_exercise_lifecycle_events where lifecycle_state = 'active') then
    alter table public.workspace_exercise_lifecycle_events drop constraint workspace_exercise_lifecycle_events_lifecycle_state_check;
    alter table public.workspace_exercise_lifecycle_events add constraint workspace_exercise_lifecycle_events_lifecycle_state_check check (lifecycle_state = 'removed');
  end if;
end $$;
delete from supabase_migrations.schema_migrations where version = '20270314000000';
commit;
