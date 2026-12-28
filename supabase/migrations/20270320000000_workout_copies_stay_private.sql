-- Copying one client's workout plan to another client takes the training with it and nothing about the first person.
-- Until now "copy from an existing plan" carried what the coach wrote to them. A copy for the same client is unchanged.
-- And a training day with no exercises can no longer be published, whoever calls the function.

-- The lines the Exercise Lab writes itself, at the end of a note, for what the stored plan has no field for: tempo, drop sets,
-- supersets, exact rests. They are training, so they travel. This reads them the way lib/workout-lab/spoken.ts does; the test
-- workout-plan-boundaries.test.ts holds the two together. A superset must name exercises of the same day.
create function app_private.workout_spoken_lines(p_note text, p_item jsonb, p_names text[]) returns text
language plpgsql immutable set search_path = '' as $$
declare v_lines text[] := pg_catalog.string_to_array(coalesce(p_note, ''), E'\n'); v_kept text[] := '{}'; v_said text[] := '{}'; v_line text; v_kind text; v_list text;
  v_sets jsonb := case when pg_catalog.jsonb_typeof(p_item -> 'sets') = 'array' then p_item -> 'sets' else '[]'::jsonb end;
  v_warm integer; v_work integer;
begin
  select count(*) filter (where s.value ->> 'type' = 'warmup'), count(*) filter (where s.value ->> 'type' is distinct from 'warmup')
    into v_warm, v_work from pg_catalog.jsonb_array_elements(v_sets) s(value);
  while coalesce(pg_catalog.array_length(v_lines, 1), 0) > 0 loop
    v_line := pg_catalog.btrim(pg_catalog.replace(v_lines[pg_catalog.array_length(v_lines, 1)], U&'\200E', ''), E' \t\r');
    v_kind := case
      when v_line ~ '^(Superset with|من غير راحة مع) .+$' then 'mates'
      when v_line ~ '^(Each side on its own|كل جنب لوحده|Both sides together|الجنبين مع بعض)$' then 'sides'
      when v_line ~ '^(Tempo|تمبو) [0-9]{1,2}-[0-9]{1,2}-[0-9]{1,2}-[0-9]{1,2}$' then 'tempo'
      when v_line ~ '^(Last set|آخر مجموعة): (drop set|دروب سيت|rest-pause|ريست بوز) x[0-9]{1,2}$' then 'technique'
      when v_line ~ '^[0-9]{1,3}(-[0-9]{1,3})? (seconds|ثانية)$' and not p_item ? 'reps' then 'seconds'
      when v_line ~ '^RIR [0-9](, [0-9])+$' and not p_item ? 'rir' then 'rir'
      when v_line ~ '^(Warm-up sets|أرقام الإحماء): .+$' then 'warm'
      when v_line ~ '^(Reps by set|عدّات كل مجموعة): .+$' then 'work'
      when v_line ~ '^(Rest|راحة) [0-9]{1,3} (seconds|ثانية)$' and not p_item ? 'restSec' then 'rest' end;
    exit when v_kind is null or v_kind = any (v_said);
    if v_kind in ('warm', 'work') then
      v_list := pg_catalog.substring(v_line, ': (.+)$');
      exit when pg_catalog.array_length(pg_catalog.string_to_array(v_list, ','), 1) <> case v_kind when 'warm' then v_warm else v_work end
        or exists (select 1 from pg_catalog.unnest(pg_catalog.string_to_array(v_list, ',')) x(v) where pg_catalog.btrim(x.v) !~ '^([?]|[0-9]{1,3}(-[0-9]{1,3})?)$');
    end if;
    -- A sentence that only begins like one is somebody's own words.
    exit when v_kind = 'mates' and exists (select 1 from pg_catalog.unnest(pg_catalog.string_to_array(
      pg_catalog.regexp_replace(v_line, '^(Superset with|من غير راحة مع) ', ''), ' + ')) x(v) where not x.v = any (p_names));
    v_said := v_said || v_kind;
    v_kept := v_lines[pg_catalog.array_length(v_lines, 1)] || v_kept;
    v_lines := v_lines[1:pg_catalog.array_length(v_lines, 1) - 1];
  end loop;
  return nullif(pg_catalog.array_to_string(v_kept, E'\n'), '');
end $$;

-- Whether these words are the exercise's own, as the library holds or held them for this workspace: general instructions, not a message.
create function app_private.workout_words_of_library(p_text text, p_ref jsonb, p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.btrim(p_text), '') <> '' and case
    when coalesce(p_ref ->> 'identity_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then false
    when p_ref ->> 'source' = 'global' then exists (
        select 1 from public.exercise_versions v where v.exercise_id = (p_ref ->> 'identity_id')::uuid
          and pg_catalog.btrim(p_text) in (pg_catalog.btrim(v.notes), pg_catalog.btrim(v.payload ->> 'notes'), pg_catalog.btrim(v.payload ->> 'description')))
      or exists (select 1 from public.exercise_override_versions o where o.workspace_id = p_workspace_id and o.exercise_id = (p_ref ->> 'identity_id')::uuid
          and pg_catalog.btrim(p_text) in (pg_catalog.btrim(o.payload ->> 'notes'), pg_catalog.btrim(o.payload ->> 'description')))
    else exists (select 1 from public.workspace_exercise_versions w where w.workspace_id = p_workspace_id and w.workspace_exercise_id = (p_ref ->> 'identity_id')::uuid
          and pg_catalog.btrim(p_text) in (pg_catalog.btrim(w.payload ->> 'notes'), pg_catalog.btrim(w.payload ->> 'description'))) end
$$;

-- A day's title goes along when it says what is trained and nothing else. Anything a coach made up may be about the person, in either
-- language and in any spelling, so it stays behind and the day is called by its number.
create function app_private.workout_title_is_training(p_title text, p_person text[]) returns boolean
language sql immutable set search_path = '' as $$
  with known as (select pg_catalog.regexp_split_to_array(app_private.normalize_ar_en_v1(
    'a b c d e f i ii iii iv v vi day days week workout session training push pull leg legs lower upper body full half arm arms chest back shoulder shoulders delt delts rear front side '
    'lateral biceps triceps bicep tricep forearm forearms glute glutes quad quads hamstring hamstrings ham hams calf calves core abs ab trap traps lat lats hip hips thigh thighs torso '
    'posterior anterior chain strength hypertrophy power volume heavy light medium deload pump conditioning cardio hiit liss circuit mobility stretch stretching recovery active rest warm warmup up cool down '
    'technique skill accessory accessories compound isolation machine machines dumbbell dumbbells barbell cable cables bodyweight home gym split ppl and or plus with only focus emphasis priority main '
    'first second third fourth fifth sixth seventh one two three four five six seven monday tuesday wednesday thursday friday saturday sunday morning evening am pm phase block horizontal vertical '
    'squat deadlift bench press row hinge run running sprint walk '
    'يوم ايام اسبوع تمرين تمارين حصة جلسة علوي سفلي دفع سحب رجل رجلين ارجل جسم كامل كله فول بادي بوش بول ليج ليجز ابر لور صدر ضهر ظهر كتف اكتاف ذراع دراع ذراعات دراعات باي تراي بايسبس ترايسبس '
    'ساعد سواعد مؤخرة ارداف جلوتس فخد فخذ افخاد افخاذ امامي امامية خلفي خلفية جانبي سمانة بطن كور ترابيس مجنص لاتس قوة تضخيم حجم تقيل ثقيل خفيف متوسط كارديو اطالة مرونة استشفاء راحة احماء '
    'تكنيك اساسي مساعد اجهزة جهاز دمبل بار كابل وزن بيت جيم مع بس و تركيز اول اولى تاني ثاني تانية ثانية تالت ثالث رابع خامس سادس سابع واحد اتنين تلاتة اربعة خمسة ستة سبعة '
    'سبت حد احد اثنين تلات ثلاثاء اربع اربعاء خميس جمعة صباحي مسائي ا ب ج د سكوات ديدليفت بنش ضغط'), '\s+') as words)
  select not exists (
    select 1 from known, pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(p_title), '[^[:alnum:]]+') said(word)
    where said.word <> '' and (said.word = any (p_person) or not (
      said.word = any (known.words) or pg_catalog.regexp_replace(said.word, '^و?(ال|لل|ل|ب)?', '') = any (known.words) or said.word ~ '^[0-9]{1,2}$')))
$$;

-- Only what is listed here travels, so a field added to the document later stays behind until somebody decides about it.
create function app_private.workout_shape(p_node jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb; f record;
begin
  if pg_catalog.jsonb_typeof(p_node) = 'array' then
    v := '[]'::jsonb;
    for f in select e.value from pg_catalog.jsonb_array_elements(p_node) e(value) loop
      if pg_catalog.jsonb_typeof(f.value) = 'object' then v := v || pg_catalog.jsonb_build_array(app_private.workout_shape(f.value)); end if;
    end loop;
    return v;
  elsif pg_catalog.jsonb_typeof(p_node) = 'object' then
    v := '{}'::jsonb;
    for f in select e.key, e.value, pg_catalog.jsonb_typeof(e.value) as kind from pg_catalog.jsonb_each(p_node) e loop
      continue when f.key <> all (array['id', 'exercise', 'name', 'reps', 'restSec', 'rir', 'alternatives', 'sets', 'source', 'identity_id', 'version', 'overrideVersion', 'overrideWorkspaceId',
          'workspace_id', 'type', 'load', 'mode', 'value', 'unit', 'min', 'max'])
        or (f.kind = 'string' and f.key = any (array['exercise', 'reps', 'restSec', 'rir', 'alternatives', 'sets', 'load', 'min', 'max']));
      v := v || pg_catalog.jsonb_build_object(f.key, case when f.kind in ('object', 'array') then app_private.workout_shape(f.value) else f.value end);
    end loop;
    return v;
  end if;
  return p_node;
end $$;

-- What the library calls or called an exercise in this workspace, the newest name last.
create function app_private.workout_names_of(p_ref jsonb, p_workspace_id uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  with ref as (select p_ref ->> 'source' as source, case when p_ref ->> 'identity_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (p_ref ->> 'identity_id')::uuid end as id)
  select coalesce(pg_catalog.array_agg(x.name order by x.own, x.version), '{}') from (
    select v.payload ->> 'name_en' as name, 0 as own, v.version from ref join public.exercise_versions v on v.exercise_id = ref.id where ref.source = 'global'
    union all select o.payload ->> 'name_en', 1, o.version from ref join public.exercise_override_versions o on o.workspace_id = p_workspace_id and o.exercise_id = ref.id where ref.source = 'global'
    union all select w.payload ->> 'name_en', 1, w.version from ref join public.workspace_exercise_versions w on w.workspace_id = p_workspace_id and w.workspace_exercise_id = ref.id where ref.source = 'workspace_private'
  ) x where x.name is not null
$$;

create function app_private.workout_for_other_client(p_doc jsonb, p_person text[], p_workspace_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('schema_version', p_doc -> 'schema_version', 'days', coalesce((
    select pg_catalog.jsonb_agg(
      (select coalesce(pg_catalog.jsonb_object_agg(f.key, f.value), '{}'::jsonb) from pg_catalog.jsonb_each(d.value) f
        where f.key in ('id', 'kind') or (f.key = 'title' and app_private.workout_title_is_training(f.value #>> '{}', p_person)))
      || pg_catalog.jsonb_build_object('items', coalesce((
        select pg_catalog.jsonb_agg(
          app_private.workout_shape(i.value)
          || case when pg_catalog.cardinality(called.names) > 0 and not coalesce(i.value ->> 'name' = any (called.names), false) then pg_catalog.jsonb_build_object('name', called.names[pg_catalog.cardinality(called.names)]) else '{}'::jsonb end
          || case when app_private.workout_words_of_library(i.value ->> 'description', i.value -> 'exercise', p_workspace_id) then pg_catalog.jsonb_build_object('description', i.value -> 'description') else '{}'::jsonb end
          || case when kept.note is null then '{}'::jsonb else pg_catalog.jsonb_build_object('notes', kept.note) end
          order by i.n)
        from pg_catalog.jsonb_array_elements(day.items) with ordinality i(value, n)
        cross join lateral (select app_private.workout_names_of(i.value -> 'exercise', p_workspace_id) as names) called
        cross join lateral (select app_private.workout_spoken_lines(i.value ->> 'notes', i.value, day.names) as lines) spoken
        cross join lateral (select pg_catalog.btrim(pg_catalog.left(coalesce(i.value ->> 'notes', ''),
          pg_catalog.length(coalesce(i.value ->> 'notes', '')) - pg_catalog.length(coalesce(spoken.lines, ''))), E'\n') as own) said
        cross join lateral (select nullif(pg_catalog.concat_ws(E'\n',
          case when app_private.workout_words_of_library(said.own, i.value -> 'exercise', p_workspace_id) then said.own end, spoken.lines), '') as note) kept
        where pg_catalog.jsonb_typeof(i.value) = 'object'
      ), '[]'::jsonb)) order by d.n)
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_doc -> 'days') = 'array' then p_doc -> 'days' else '[]'::jsonb end) with ordinality d(value, n)
    cross join lateral (select i.items, array(select x.name from pg_catalog.jsonb_array_elements(i.items) e(value), pg_catalog.unnest(app_private.workout_names_of(e.value -> 'exercise', p_workspace_id)) x(name)) as names
      from (select case when pg_catalog.jsonb_typeof(d.value -> 'items') = 'array' then d.value -> 'items' else '[]'::jsonb end as items) i) day
    where pg_catalog.jsonb_typeof(d.value) = 'object'
  ), '[]'::jsonb))
$$;
-- The words a client is called by.
create function app_private.workout_person(p_workspace_id uuid, p_client_id uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array(select w.word from public.clients c, pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(c.name), '[^[:alnum:]]+') w(word)
    where c.workspace_id = p_workspace_id and c.id = p_client_id and w.word <> '')
$$;

-- "Bring from another plan" in the Exercise Lab reads through the same filter, so there is one rule for what may leave a client's plan.
create function public.workout_plans_to_borrow(p_workspace_id uuid, p_revision_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_revision_ids is null or pg_catalog.cardinality(p_revision_ids) > 100 then raise exception 'invalid_input' using errcode = '22023'; end if;
  return (select coalesce(pg_catalog.jsonb_object_agg(r.id, app_private.workout_for_other_client(r.content, app_private.workout_person(p_workspace_id, p.client_id), p_workspace_id)), '{}'::jsonb)
    from public.plan_revisions r join public.plan_roots p on p.workspace_id = r.workspace_id and p.id = r.plan_id
    where r.workspace_id = p_workspace_id and r.plan_kind = 'workout' and r.id = any (p_revision_ids));
end $$;
revoke all on function public.workout_plans_to_borrow(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.workout_plans_to_borrow(uuid, uuid[]) to authenticated;

-- A training day needs an exercise, and a plan needs a training day. Null when it may be published. The Exercise Lab says the same
-- (checkProgram in lib/workout-lab/diff.ts). Drafts, templates and what is already published are not asked.
create function app_private.workout_publish_stop(p_content jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when count(*) filter (where d.value ->> 'kind' is distinct from 'rest') = 0 then 'no_days'
    when bool_or(d.value ->> 'kind' is distinct from 'rest' and not coalesce(pg_catalog.jsonb_path_exists(d.value, '$.items[*] ? (@.exercise.type() == "object")'), false)) then 'empty_day' end
  from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_content -> 'days') = 'array' then p_content -> 'days' else '[]'::jsonb end) d(value)
$$;

revoke all on function app_private.workout_spoken_lines(text, jsonb, text[]), app_private.workout_words_of_library(text, jsonb, uuid),
  app_private.workout_title_is_training(text, text[]), app_private.workout_shape(jsonb), app_private.workout_names_of(jsonb, uuid), app_private.workout_person(uuid, uuid),
  app_private.workout_for_other_client(jsonb, text[], uuid), app_private.workout_publish_stop(jsonb) from public, anon, authenticated, service_role;

-- One clause in each of the two functions that were there. Each is added by text, so nothing else in them can drift, and the
-- migration stops when a function is not the one that was reviewed.
do $$
declare x record; v_src text;
begin
  for x in select * from (values
    ('public.copy_plan_to_draft(uuid,uuid,text,uuid,uuid,integer)', $a$  insert into public.plan_roots ($a$, $b$  if p_create_mode = 'existing_plan' and v_plan_kind = 'workout' then
    v_copied_content := coalesce((
      select app_private.workout_for_other_client(v_copied_content, app_private.workout_person(p_workspace_id, r.client_id), p_workspace_id)
      from public.plan_roots r where r.workspace_id = p_workspace_id and r.id = p_source_id and r.client_id <> p_target_client_id), v_copied_content);
  end if;

  insert into public.plan_roots ($b$),
    ('app_private.ready_and_publish_plan_impl(uuid,bigint,bigint,uuid)', $a$    return jsonb_build_object('status', 'stale_version');
  end if;
$a$, $b$    return jsonb_build_object('status', 'stale_version');
  end if;
  if root.plan_kind = 'workout' and app_private.workout_publish_stop(draft.content) is not null then
    return jsonb_build_object('status', 'invalid_document', 'reason', app_private.workout_publish_stop(draft.content));
  end if;
  if root.plan_kind = 'workout' and not coalesce(app_private.f17_workout_document_valid(draft.content), false) then
    return jsonb_build_object('status', 'invalid_document');
  end if;
$b$)) as t(fn, was, now) loop
    v_src := replace(pg_get_functiondef(x.fn::regprocedure), chr(13), '');
    if pg_catalog.array_length(pg_catalog.string_to_array(v_src, replace(x.was, chr(13), '')), 1) <> 2 then raise exception '% is not the reviewed version', x.fn; end if;
    execute replace(v_src, replace(x.was, chr(13), ''), replace(x.now, chr(13), ''));
  end loop;
end $$;
