-- The Exercise Library: what a record can hold, the Platform Owner's private queue, one save for many records, and a way back.
-- Every new field is optional. No existing function changes its signature, and no stored record is rewritten.

/* ------------------------------------------------------------------ closed doors */

-- These views run with their owner's rights and were writable by every signed-in person: a coach could remove a shared exercise
-- through catalog_exercises_safe. They were always meant to be read only.
revoke insert, update, delete, truncate, references, trigger on public.catalog_exercises_safe, public.catalog_exercise_versions_safe,
  public.catalog_foods_safe, public.catalog_food_versions_safe, public.catalog_food_serving_units_safe, public.catalog_food_export_safe
  from public, anon, authenticated;

/* ------------------------------------------------------------------ what a record can also hold */

create function app_private.exercise_library_whole(p_value jsonb, p_min integer, p_max integer) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) is distinct from 'number' or (p_value #>> '{}') !~ '^[0-9]{1,4}$' then false
    else (p_value #>> '{}')::integer between p_min and p_max end
$$;

-- Null always means "not known". Unknown keys are refused by the callers, as before.
create function app_private.exercise_library_fields_ok(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare v jsonb; n constant jsonb := 'null'::jsonb;
begin
  v := p -> 'default_sets';
  if v is not null and v <> n and not app_private.exercise_library_whole(v, 1, 20) then return false; end if;

  v := p -> 'default_seconds';
  if v is not null and v <> n then
    if jsonb_typeof(v) <> 'object' or exists (select 1 from jsonb_object_keys(v) k where k not in ('min', 'max')) then return false; end if;
    if not app_private.exercise_library_whole(v -> 'min', 1, 600) or not app_private.exercise_library_whole(v -> 'max', 1, 600) then return false; end if;
    if (v ->> 'min')::integer > (v ->> 'max')::integer then return false; end if;
    -- A set is counted or timed, never both.
    if coalesce(p -> 'default_reps', n) <> n then return false; end if;
  end if;

  v := p -> 'default_rir_by_set';
  if v is not null and v <> n then
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) not between 2 and 20 then return false; end if;
    if exists (select 1 from jsonb_array_elements(v) x(value) where not app_private.exercise_library_whole(x.value, 0, 5)) then return false; end if;
  end if;

  v := p -> 'aliases';
  if v is not null and v <> n then
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 30 then return false; end if;
    if exists (select 1 from jsonb_array_elements(v) x(value) where jsonb_typeof(x.value) <> 'string' or btrim(x.value #>> '{}') = '' or char_length(x.value #>> '{}') > 120) then return false; end if;
  end if;

  v := p -> 'traits';
  if v is not null and v <> n then
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 12 then return false; end if;
    if exists (select 1 from jsonb_array_elements(v) x(value) where jsonb_typeof(x.value) <> 'string' or (x.value #>> '{}') !~ '^[a-z][a-z0-9_]{0,39}$') then return false; end if;
  end if;

  v := p -> 'movement';
  if v is not null and v <> n and (jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[a-z][a-z0-9_-]{0,59}$') then return false; end if;
  v := p -> 'region';
  if v is not null and v <> n and (jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('upper_chest', 'mid_chest', 'lower_chest', 'long_head', 'lower_abs', 'obliques', 'gastrocnemius', 'soleus')) then return false; end if;
  v := p -> 'kind';
  if v is not null and v <> n and (jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('strength', 'stretch', 'hold')) then return false; end if;
  v := p -> 'per_side';
  if v is not null and v <> n and jsonb_typeof(v) <> 'boolean' then return false; end if;
  return true;
end $$;

-- What a workspace says of its own over a shared record. A field in blank_fields is known to be empty here, which is not the same as following.
create function app_private.exercise_library_blank_ok(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or (jsonb_typeof(p) = 'array' and not exists (select 1 from jsonb_array_elements(p) x(value)
    where jsonb_typeof(x.value) <> 'string' or (x.value #>> '{}') not in ('default_sets', 'default_reps', 'default_rir', 'default_rest_time', 'notes', 'video_url')))
$$;
create function app_private.exercise_library_override(p_now jsonb, p_request jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb := p_now || (p_request - 'alternatives');
begin
  -- Reps and seconds are one number, and so are the two ways to write RIR. A screen that knows only the older one replaces both.
  if p_request ? 'default_reps' and not p_request ? 'default_seconds' then v := v - 'default_seconds'; end if;
  if p_request ? 'default_rir' and not p_request ? 'default_rir_by_set' then v := v - 'default_rir_by_set'; end if;
  if v ? 'blank_fields' and not p_request ? 'blank_fields' then
    v := jsonb_set(v, '{blank_fields}', (select coalesce(jsonb_agg(b.f), '[]'::jsonb) from jsonb_array_elements_text(v -> 'blank_fields') b(f) where not p_request ? b.f));
  end if;
  return v;
end $$;

-- What a workspace typed, against the shared record: the same value again is following it, and an empty one is left blank on purpose.
create function app_private.exercise_library_differs(p_shared jsonb, p_beside jsonb, p_patch jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb := p_patch; b jsonb := '[]'::jsonb; k text; n constant jsonb := 'null'::jsonb; v_same boolean; v_pair text[];
  -- An older record can hold one number of reps instead of a range.
  s jsonb := p_shared || case when jsonb_typeof(p_shared -> 'default_reps') = 'number' then jsonb_build_object('default_reps', jsonb_build_object('min', p_shared -> 'default_reps', 'max', p_shared -> 'default_reps')) else '{}'::jsonb end;
begin
  foreach v_pair slice 1 in array array[['name_en', 'name_ar'], ['default_reps', 'default_seconds'], ['default_rir', 'default_rir_by_set'], ['default_sets', 'default_sets'], ['default_rest_time', 'default_rest_time'], ['notes', 'notes'], ['video_url', 'video_url']] loop
    continue when not v ? v_pair[1] and not v ? v_pair[2];
    if v_pair[1] <> v_pair[2] and not (v ? v_pair[1] and v ? v_pair[2]) then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
    v_same := coalesce(v -> v_pair[1], n) = coalesce(s -> v_pair[1], n) and coalesce(v -> v_pair[2], n) = coalesce(s -> v_pair[2], n);
    if v_same then foreach k in array v_pair loop v := v || jsonb_build_object(k, null); end loop;
    elsif coalesce(v -> v_pair[1], n) = n and coalesce(v -> v_pair[2], n) = n then b := b || to_jsonb(v_pair[1]); end if;
  end loop;
  if v ? 'alternatives' and coalesce(nullif(v -> 'alternatives', n), '[]'::jsonb) = p_beside then v := v || jsonb_build_object('alternatives', null); end if;
  return v || jsonb_build_object('blank_fields', b);
end $$;

-- The fields that already existed, as a workspace sees them, once its newer ones are taken into account.
create function app_private.exercise_library_effective(p_fields jsonb, p_override jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb := p_fields; f text; none constant jsonb := jsonb_build_object('value', null, 'source', 'override'); n constant jsonb := 'null'::jsonb;
begin
  if p_override is null then return v; end if;
  if coalesce(p_override -> 'default_seconds', n) <> n then v := jsonb_set(v, '{default_reps}', none); end if;
  if coalesce(p_override -> 'default_rir_by_set', n) <> n and coalesce(p_override -> 'default_rir', n) = n then v := jsonb_set(v, '{default_rir}', none); end if;
  for f in select jsonb_array_elements_text(coalesce(p_override -> 'blank_fields', '[]'::jsonb)) loop
    f := case f when 'video_url' then 'video' else f end;
    if v ? f then v := jsonb_set(v, array[f], none); end if;
  end loop;
  return v;
end $$;

-- The newer fields for workspace_exercise_index. A key that is missing was never told; a key that is null is known to be empty.
create function app_private.exercise_library_read(p jsonb, o jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb := '{}'::jsonb; n constant jsonb := 'null'::jsonb; told boolean := p ? 'kind'; blank jsonb := coalesce(o -> 'blank_fields', '[]'::jsonb);
begin
  o := coalesce(o, '{}'::jsonb);
  if p ? 'aliases' then v := v || jsonb_build_object('aliases', coalesce(nullif(p -> 'aliases', n), '[]'::jsonb)); end if;
  if coalesce(p -> 'movement', n) <> n then v := v || jsonb_build_object('movement', p -> 'movement'); end if;
  if p ? 'traits' then v := v || jsonb_build_object('traits', coalesce(nullif(p -> 'traits', n), '[]'::jsonb)); end if;
  if p ? 'region' then v := v || jsonb_build_object('region', p -> 'region'); end if;
  if p ? 'per_side' then v := v || jsonb_build_object('perSide', coalesce(nullif(p -> 'per_side', n), 'false'::jsonb)); end if;
  if coalesce(p -> 'kind', n) <> n then v := v || jsonb_build_object('kind', p -> 'kind'); end if;
  if told or p ? 'default_sets' or o ? 'default_sets' or blank ? 'default_sets' then
    v := v || jsonb_build_object('sets', case when blank ? 'default_sets' then n else coalesce(nullif(o -> 'default_sets', n), p -> 'default_sets', n) end);
  end if;
  if told or p ? 'default_seconds' or o ? 'default_seconds' then
    v := v || jsonb_build_object('seconds', case when blank ? 'default_reps' or coalesce(o -> 'default_reps', n) <> n then n else coalesce(nullif(o -> 'default_seconds', n), p -> 'default_seconds', n) end);
  end if;
  if told or p ? 'default_rir_by_set' or o ? 'default_rir_by_set' or blank ? 'default_rir' then
    v := v || jsonb_build_object('rirBySet', case
      when blank ? 'default_rir' then '[]'::jsonb
      when coalesce(o -> 'default_rir_by_set', n) <> n then o -> 'default_rir_by_set'
      when coalesce(o -> 'default_rir', n) <> n then jsonb_build_array(o -> 'default_rir')
      when coalesce(p -> 'default_rir_by_set', n) <> n then p -> 'default_rir_by_set'
      when coalesce(p -> 'default_rir', n) <> n then jsonb_build_array(p -> 'default_rir')
      else '[]'::jsonb end);
  end if;
  return v;
end $$;

-- An older screen writes a whole record without the newer fields. They stay, unless what it wrote contradicts them.
create function app_private.exercise_library_carry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_was jsonb; k text; n constant jsonb := 'null'::jsonb;
begin
  if new.version < 2 then return new; end if;
  if tg_table_name = 'exercise_versions' then
    select v.payload into v_was from public.exercise_versions v where v.exercise_id = new.exercise_id and v.version = new.version - 1;
  else
    select v.payload into v_was from public.workspace_exercise_versions v where v.workspace_id = new.workspace_id and v.workspace_exercise_id = new.workspace_exercise_id and v.version = new.version - 1;
  end if;
  foreach k in array array['default_sets', 'default_seconds', 'default_rir_by_set', 'aliases', 'movement', 'traits', 'region', 'per_side', 'kind'] loop
    continue when v_was is null or not v_was ? k or new.payload ? k;
    continue when k = 'default_seconds' and coalesce(new.payload -> 'default_reps', n) <> n;
    continue when k = 'default_rir_by_set' and coalesce(new.payload -> 'default_rir', n) <> coalesce(v_was -> 'default_rir', n);
    new.payload := new.payload || jsonb_build_object(k, v_was -> k);
  end loop;
  return new;
end $$;
create trigger exercise_versions_carry_library_fields before insert on public.exercise_versions for each row execute function app_private.exercise_library_carry();
create trigger workspace_exercise_versions_carry_library_fields before insert on public.workspace_exercise_versions for each row execute function app_private.exercise_library_carry();

/* ------------------------------------------------------------------ the functions that were there, one line each */

-- Each change names the one place it goes. If somebody moved that place, this stops instead of guessing.
do $$
declare x record; v_src text; v_count integer;
begin
  for x in select * from (values
    ('app_private.validate_exercise_payload(jsonb)', $a$'default_rest_time','default_rir','default_reps'
    )$a$, $b$'default_rest_time','default_rir','default_reps',
      'default_sets','default_seconds','default_rir_by_set','aliases','movement','traits','region','per_side','kind'
    )$b$),
    ('app_private.validate_exercise_payload(jsonb)', $a$  return p_request;$a$, $b$  if not app_private.exercise_library_fields_ok(p_request) then raise exception 'catalog_exercise_invalid' using errcode = '22023'; end if;
  return p_request;$b$),
    ('public.catalog_write_exercise_override(uuid,uuid,integer,uuid,jsonb)', $a$'default_reps','alternatives'))$a$, $b$'default_reps','alternatives','default_sets','default_seconds','default_rir_by_set','blank_fields'))$b$),
    ('public.catalog_write_exercise_override(uuid,uuid,integer,uuid,jsonb)', $a$  payload := current_payload || (p_request - 'alternatives'::text);$a$, $b$  payload := app_private.exercise_library_override(current_payload, p_request);
  if not app_private.exercise_library_fields_ok(payload) or not app_private.exercise_library_blank_ok(payload->'blank_fields') then
    raise exception 'catalog_exercise_override_invalid' using errcode = '22023';
  end if;$b$),
    ('app_private.catalog_effective_exercise_fields(uuid,uuid)', $a$  return result;$a$, $b$  return app_private.exercise_library_effective(result, override_payload);$b$),
    ('public.workspace_exercise_index(uuid)', $a$      v.payload ->> 'video_url' as own_video,$a$, $b$      v.payload ->> 'video_url' as own_video,
      ov.payload as override_payload,$b$),
    ('public.workspace_exercise_index(uuid)', $a$      wv.payload ->> 'video_url', null::integer$a$, $b$      wv.payload ->> 'video_url', null::jsonb, null::integer$b$),
    ('public.workspace_exercise_index(uuid)', $a$'[]'::jsonb) else '[]'::jsonb end
  )), '[]'::jsonb) into result$a$, $b$'[]'::jsonb) else '[]'::jsonb end
  ) || app_private.exercise_library_read(l.payload, l.override_payload)), '[]'::jsonb) into result$b$)
  ) as t(fn, was, now) loop
    v_src := replace(pg_get_functiondef(x.fn::regprocedure), chr(13), '');
    v_count := (length(v_src) - length(replace(v_src, replace(x.was, chr(13), ''), ''))) / length(replace(x.was, chr(13), ''));
    if v_count <> 1 then raise exception 'exercise_library_anchor: % found % times: %', x.fn, v_count, x.was; end if;
    execute replace(v_src, replace(x.was, chr(13), ''), replace(x.now, chr(13), ''));
  end loop;
end $$;

/* ------------------------------------------------------------------ the queue nobody else can see */

-- A seed record that waits for an answer. It is not an exercise yet: no search, picker, count or link reads this table.
create table app_private.exercise_drafts (
  id uuid primary key,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),
  state text not null default 'open' check (state in ('open', 'archived', 'published', 'merged')),
  revision integer not null default 1 check (revision > 0),
  merged_into uuid references public.exercises(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((state = 'merged') = (merged_into is not null)),
  check (state <> 'open' or jsonb_array_length(questions) > 0)
);
-- A movement nobody had written before, named by the exercise that needed it. A workspace's own stays with it.
create table app_private.exercise_movements (
  code text primary key check (code ~ '^m-[0-9a-f]{8}$'),
  workspace_id uuid references public.workspaces(id) on delete restrict,
  name_en text not null check (btrim(name_en) <> '' and char_length(name_en) <= 120),
  name_ar text not null check (btrim(name_ar) <> '' and char_length(name_ar) <= 120),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index exercise_movements_workspace_idx on app_private.exercise_movements (workspace_id);
-- What an answer, a merge or an archive changed, so it can be taken back as one step.
create table app_private.exercise_library_steps (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  workspace_id uuid references public.workspaces(id) on delete restrict,
  kind text not null check (kind in ('answer', 'same', 'state')),
  subject_id uuid not null,
  before jsonb not null,
  after jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index exercise_library_steps_subject_idx on app_private.exercise_library_steps (subject_id, created_at desc);
do $$ declare t text; begin
  foreach t in array array['exercise_drafts', 'exercise_movements', 'exercise_library_steps'] loop
    execute format('alter table app_private.%I owner to postgres', t);
    execute format('alter table app_private.%I enable row level security', t);
    execute format('alter table app_private.%I force row level security', t);
    execute format('revoke all on table app_private.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;
-- Taking an archive back is written down like the archive was.
alter table public.workspace_exercise_lifecycle_events drop constraint workspace_exercise_lifecycle_events_lifecycle_state_check;
alter table public.workspace_exercise_lifecycle_events add constraint workspace_exercise_lifecycle_events_lifecycle_state_check check (lifecycle_state in ('active', 'removed'));

/* ------------------------------------------------------------------ who may, and small readers */

-- Without a workspace it is the shared library, and only the Platform Owner is there.
create function app_private.exercise_library_may(p_workspace_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not coalesce(case when p_workspace_id is null then app_private.is_platform_owner() else app_private.has_workspace_access(p_workspace_id, 'coaching_work') end, false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return v_actor;
end $$;

create function app_private.exercise_library_shared(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'version', e.current_version, 'revision', e.lifecycle_revision, 'state', case e.lifecycle_state when 'active' then 'active' else 'archived' end,
    'payload', v.payload - 'alternatives', 'alternatives', (select coalesce(jsonb_agg(a.global_exercise_id order by a.position), '[]'::jsonb) from public.exercise_version_alternatives a
      join public.exercises t on t.id = a.global_exercise_id and t.lifecycle_state = 'active' where a.exercise_id = e.id and a.version = e.current_version))
  from public.exercises e join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version where e.id = p_id
$$;
create function app_private.exercise_library_private(p_workspace_id uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'version', e.current_version, 'revision', e.lifecycle_revision, 'state', case e.lifecycle_state when 'active' then 'active' else 'archived' end, 'workspace', e.workspace_id,
    'payload', v.payload - 'alternatives', 'alternatives', (select coalesce(jsonb_agg(coalesce(a.global_exercise_id, a.alternative_workspace_exercise_id) order by a.position), '[]'::jsonb) from public.workspace_exercise_version_alternatives a
      left join public.exercises g on g.id = a.global_exercise_id left join public.workspace_exercises w on w.workspace_id = a.workspace_id and w.id = a.alternative_workspace_exercise_id
      where a.workspace_id = e.workspace_id and a.workspace_exercise_id = e.id and a.version = e.current_version and coalesce(g.lifecycle_state, w.lifecycle_state) = 'active'))
  from public.workspace_exercises e join public.workspace_exercise_versions v on v.workspace_id = e.workspace_id and v.workspace_exercise_id = e.id and v.version = e.current_version
  where e.workspace_id = p_workspace_id and e.id = p_id
$$;
create function app_private.exercise_library_own(p_workspace_id uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.exercise_id, 'version', o.current_version, 'payload', v.payload, 'alternatives', case when v.alternatives_present then
      (select coalesce(jsonb_agg(coalesce(a.global_exercise_id, a.workspace_exercise_id) order by a.position), '[]'::jsonb) from public.exercise_override_alternatives a
      left join public.exercises g on g.id = a.global_exercise_id left join public.workspace_exercises w on w.workspace_id = a.workspace_id and w.id = a.workspace_exercise_id
      where a.workspace_id = o.workspace_id and a.exercise_id = o.exercise_id and a.override_version = o.current_version and coalesce(g.lifecycle_state, w.lifecycle_state) = 'active') end)
  from public.exercise_overrides o join public.exercise_override_versions v on v.workspace_id = o.workspace_id and v.exercise_id = o.exercise_id and v.version = o.current_version
  where o.workspace_id = p_workspace_id and o.exercise_id = p_id
$$;
create function app_private.exercise_library_draft(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'version', 1, 'revision', d.revision, 'state', case d.state when 'open' then 'active' else 'archived' end, 'payload', d.payload, 'alternatives', '[]'::jsonb, 'questions', d.questions, 'draft', true)
  from app_private.exercise_drafts d where d.id = p_id
$$;

-- Everything the page shows, in one read. A workspace never learns that a private queue or an archive exists.
create function public.exercise_library_shelf(p_workspace_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.exercise_library_may(p_workspace_id);
  if p_workspace_id is null then
    return jsonb_build_object(
      'exercises', (select coalesce(jsonb_agg(app_private.exercise_library_shared(e.id)), '[]'::jsonb) from public.exercises e
        where not exists (select 1 from app_private.exercise_drafts d where d.id = e.id and d.state <> 'published')),
      'drafts', (select coalesce(jsonb_agg(app_private.exercise_library_draft(d.id)), '[]'::jsonb) from app_private.exercise_drafts d where d.state <> 'published'),
      'movements', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'en', m.name_en, 'ar', m.name_ar) order by m.created_at, m.code), '[]'::jsonb) from app_private.exercise_movements m where m.workspace_id is null));
  end if;
  return jsonb_build_object(
    'exercises', (select coalesce(jsonb_agg(app_private.exercise_library_shared(e.id)), '[]'::jsonb) from public.exercises e where e.lifecycle_state = 'active')
      || (select coalesce(jsonb_agg(app_private.exercise_library_private(p_workspace_id, w.id)), '[]'::jsonb) from public.workspace_exercises w where w.workspace_id = p_workspace_id and w.lifecycle_state = 'active'),
    'own', (select coalesce(jsonb_agg(app_private.exercise_library_own(p_workspace_id, o.exercise_id)), '[]'::jsonb) from public.exercise_overrides o join public.exercises e on e.id = o.exercise_id and e.lifecycle_state = 'active' where o.workspace_id = p_workspace_id),
    'movements', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'en', m.name_en, 'ar', m.name_ar) order by m.created_at, m.code), '[]'::jsonb) from app_private.exercise_movements m where m.workspace_id is null or m.workspace_id = p_workspace_id));
end $$;

/* ------------------------------------------------------------------ writing */

create function app_private.exercise_library_hash(p jsonb) returns text
language sql immutable set search_path = '' as $$ select 'sha256:' || encode(extensions.digest(convert_to(p::text, 'UTF8'), 'sha256'), 'hex') $$;

-- A movement of the library's own list, or one that was named here or for everyone.
create function app_private.exercise_library_movement_ok(p_payload jsonb, p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_payload ->> 'movement', '') !~ '^m-' or exists (select 1 from app_private.exercise_movements m where m.code = p_payload ->> 'movement' and (m.workspace_id is null or m.workspace_id = p_workspace_id))
$$;
-- The active record that already has this English name. Only what this person can open is looked at.
create function app_private.exercise_library_taken(p_name text, p_workspace_id uuid, p_except uuid default null) returns uuid
language sql stable security definer set search_path = '' as $$
  with n as (select regexp_replace(btrim(app_private.normalize_ar_en_v1(p_name)), '\s+', ' ', 'g') as v)
  select q.id from (
    select e.id, v.name_norm_en_v1 as x from public.exercises e join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version where e.lifecycle_state = 'active'
    union all select w.id, v.name_norm_en_v1 from public.workspace_exercises w join public.workspace_exercise_versions v on v.workspace_id = w.workspace_id and v.workspace_exercise_id = w.id and v.version = w.current_version
      where w.workspace_id = p_workspace_id and w.lifecycle_state = 'active'
    union all select d.id, app_private.normalize_ar_en_v1(d.payload ->> 'name_en') from app_private.exercise_drafts d where p_workspace_id is null and d.state = 'open'
  ) q, n where q.id is distinct from p_except and regexp_replace(btrim(q.x), '\s+', ' ', 'g') = n.v limit 1
$$;
-- Ids in, the shape each record keeps them in out. One that is not here or was archived is left for the validator to refuse.
create function app_private.exercise_library_beside(p_ids jsonb, p_workspace_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p_ids is null or p_ids = 'null'::jsonb then '[]'::jsonb else (select coalesce(jsonb_agg(
    case when p_workspace_id is null then to_jsonb(x.id) when exists (select 1 from public.workspace_exercises w where w.workspace_id = p_workspace_id and w.id::text = x.id) then jsonb_build_object('workspace_exercise_id', x.id)
      else jsonb_build_object('global_exercise_id', x.id) end order by x.n), '[]'::jsonb) from jsonb_array_elements_text(p_ids) with ordinality x(id, n)) end
$$;

-- Many records, all of them or none. Each change carries only what was typed, so nobody else's field is written over.
-- [{id, version, patch}]; force keeps mine where somebody else saved in between.
create function public.exercise_library_save(p_workspace_id uuid, p_operation_key uuid, p_changes jsonb, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_replay jsonb; v_result jsonb; c jsonb; v_id uuid; v_now integer; v_state text; v_was jsonb; v_patch jsonb; v_beside jsonb; v_versions jsonb := '{}'::jsonb; v_private boolean;
begin
  v_actor := app_private.exercise_library_may(p_workspace_id);
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) not between 1 and 2000
    or exists (select 1 from jsonb_array_elements(p_changes) x(c) where jsonb_typeof(x.c) <> 'object' or coalesce(x.c ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or not app_private.exercise_library_whole(x.c -> 'version', 0, 9999) or jsonb_typeof(x.c -> 'patch') is distinct from 'object')
    or (select count(distinct lower(x.c ->> 'id')) from jsonb_array_elements(p_changes) x(c)) <> jsonb_array_length(p_changes) then
    raise exception 'exercise_library_invalid' using errcode = '22023';
  end if;
  v_replay := app_private.claim_catalog_operation(v_actor, 'library.exercises_saved', p_operation_key, app_private.exercise_library_hash(jsonb_build_array(p_workspace_id, p_changes, coalesce(p_force, false))));
  if v_replay is not null then return v_replay; end if;

  for c in select x.c from jsonb_array_elements(p_changes) x(c) order by lower(x.c ->> 'id') loop
    v_id := (c ->> 'id')::uuid; v_patch := c -> 'patch'; v_private := false;
    if not app_private.exercise_library_movement_ok(v_patch, p_workspace_id) then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
    if p_workspace_id is not null then
      select e.current_version, e.lifecycle_state into v_now, v_state from public.workspace_exercises e where e.workspace_id = p_workspace_id and e.id = v_id for update;
      v_private := found;
    end if;
    if not v_private then
      select e.current_version, e.lifecycle_state into v_now, v_state from public.exercises e where e.id = v_id for update;
      if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
    end if;
    -- Somebody archived it in between.
    if v_state <> 'active' then raise exception 'exercise_library_conflict' using errcode = '40001', detail = v_id::text; end if;

    if p_workspace_id is not null and not v_private then
      v_now := 0; v_was := '{}'::jsonb;
      perform pg_advisory_xact_lock(hashtextextended('catalog.exercise_override:' || p_workspace_id::text || ':' || v_id::text, 0));
      select o.current_version, v.payload into v_now, v_was from public.exercise_overrides o join public.exercise_override_versions v on v.workspace_id = o.workspace_id and v.exercise_id = o.exercise_id and v.version = o.current_version
        where o.workspace_id = p_workspace_id and o.exercise_id = v_id;
      v_now := coalesce(v_now, 0);
      if not coalesce(p_force, false) and v_now <> (c ->> 'version')::integer then raise exception 'exercise_library_conflict' using errcode = '40001', detail = v_id::text; end if;
      v_patch := app_private.exercise_library_differs(app_private.exercise_library_shared(v_id) -> 'payload', app_private.exercise_library_shared(v_id) -> 'alternatives', v_patch);
      if v_patch -> 'alternatives' <> 'null'::jsonb then v_patch := v_patch || jsonb_build_object('alternatives', app_private.exercise_library_beside(v_patch -> 'alternatives', p_workspace_id)); end if;
      -- Blank stays blank until that field is written again.
      v_patch := v_patch || jsonb_build_object('blank_fields', (select coalesce(jsonb_agg(distinct b.f), '[]'::jsonb) from (
        select jsonb_array_elements_text(coalesce(v_was -> 'blank_fields', '[]'::jsonb)) except select jsonb_object_keys(c -> 'patch') union select jsonb_array_elements_text(v_patch -> 'blank_fields')) b(f)));
      v_versions := v_versions || jsonb_build_object(v_id::text, public.catalog_write_exercise_override(p_workspace_id, v_id, v_now, gen_random_uuid(), v_patch) -> 'version');
      continue;
    end if;

    if not coalesce(p_force, false) and v_now <> (c ->> 'version')::integer then raise exception 'exercise_library_conflict' using errcode = '40001', detail = v_id::text; end if;
    if v_private then
      select v.payload into v_was from public.workspace_exercise_versions v where v.workspace_id = p_workspace_id and v.workspace_exercise_id = v_id and v.version = v_now;
      v_beside := app_private.exercise_library_beside(case when v_patch ? 'alternatives' then v_patch -> 'alternatives' else app_private.exercise_library_private(p_workspace_id, v_id) -> 'alternatives' end, p_workspace_id);
      v_versions := v_versions || jsonb_build_object(v_id::text, public.catalog_write_workspace_exercise(p_workspace_id, v_id, v_now, gen_random_uuid(), v_was || v_patch || jsonb_build_object('alternatives', v_beside)) -> 'version');
    else
      select v.payload into v_was from public.exercise_versions v where v.exercise_id = v_id and v.version = v_now;
      v_beside := app_private.exercise_library_beside(case when v_patch ? 'alternatives' then v_patch -> 'alternatives' else app_private.exercise_library_shared(v_id) -> 'alternatives' end, null);
      v_versions := v_versions || jsonb_build_object(v_id::text, public.catalog_version_exercise(v_id, v_now, gen_random_uuid(), v_was || v_patch || jsonb_build_object('alternatives', v_beside)) -> 'version');
    end if;
  end loop;
  v_result := jsonb_build_object('versions', v_versions);
  perform app_private.set_catalog_operation_result(v_actor, p_operation_key, v_result);
  return v_result;
end $$;

-- A new exercise, with the movement it is the first of when nobody wrote that one yet.
create function public.exercise_library_create(p_workspace_id uuid, p_operation_key uuid, p_request jsonb, p_movement jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_replay jsonb; v_id uuid; v_result jsonb; v_twin uuid; v_request jsonb;
begin
  v_actor := app_private.exercise_library_may(p_workspace_id);
  if p_request is null or jsonb_typeof(p_request) <> 'object' then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
  v_replay := app_private.claim_catalog_operation(v_actor, 'library.exercise_created', p_operation_key, app_private.exercise_library_hash(jsonb_build_array(p_workspace_id, p_request, p_movement)));
  if v_replay is not null then return v_replay; end if;
  -- Two people adding the same name at once wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('library.exercise_name:' || coalesce(p_workspace_id::text, 'shared'), 0));
  v_twin := app_private.exercise_library_taken(p_request ->> 'name_en', p_workspace_id);
  if v_twin is not null then raise exception 'exercise_library_taken' using errcode = '23505', detail = v_twin::text; end if;
  if p_movement is not null and p_movement <> 'null'::jsonb then
    if jsonb_typeof(p_movement) <> 'object' or p_movement ->> 'code' is distinct from p_request ->> 'movement' or coalesce(p_movement ->> 'code', '') !~ '^m-[0-9a-f]{8}$' or btrim(coalesce(p_movement ->> 'en', '')) = '' or btrim(coalesce(p_movement ->> 'ar', '')) = ''
      or char_length(p_movement ->> 'en') > 120 or char_length(p_movement ->> 'ar') > 120 then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
    insert into app_private.exercise_movements(code, workspace_id, name_en, name_ar, created_by) values (p_movement ->> 'code', p_workspace_id, btrim(p_movement ->> 'en'), btrim(p_movement ->> 'ar'), v_actor);
  end if;
  if not app_private.exercise_library_movement_ok(p_request, p_workspace_id) then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
  v_request := p_request || jsonb_build_object('alternatives', app_private.exercise_library_beside(p_request -> 'alternatives', p_workspace_id));
  if p_workspace_id is null then v_id := (public.catalog_create_exercise(gen_random_uuid(), v_request) ->> 'exercise_id')::uuid;
  else v_id := (public.catalog_write_workspace_exercise(p_workspace_id, null, null, gen_random_uuid(), v_request) ->> 'exercise_id')::uuid; end if;
  v_result := jsonb_build_object('records', jsonb_build_array(case when p_workspace_id is null then app_private.exercise_library_shared(v_id) else app_private.exercise_library_private(p_workspace_id, v_id) end));
  perform app_private.set_catalog_operation_result(v_actor, p_operation_key, v_result);
  return v_result;
end $$;

/* ------------------------------------------------------------------ answering */

create function app_private.exercise_library_draft_ok(p_payload jsonb, p_questions jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or p_questions is null or jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) > 8 then return false; end if;
  if exists (select 1 from jsonb_object_keys(p_payload) k where k not in ('name_en', 'name_ar', 'primary_muscle_code', 'secondary_muscle_codes', 'equipment_codes', 'notes', 'video_url', 'default_rest_time', 'default_rir', 'default_reps',
    'default_sets', 'default_seconds', 'default_rir_by_set', 'aliases', 'movement', 'traits', 'region', 'per_side', 'kind')) then return false; end if;
  if coalesce(btrim(p_payload ->> 'name_en'), '') = '' or char_length(p_payload ->> 'name_en') > 120 or char_length(coalesce(p_payload ->> 'notes', '')) > 2000 then return false; end if;
  if exists (select 1 from jsonb_array_elements(p_questions) x(q) where jsonb_typeof(x.q) <> 'object' or coalesce(x.q ->> 'code', '') not in ('equipment', 'same_as', 'muscle', 'muscle_missing', 'setup')
    or coalesce(btrim(x.q ->> 'en'), '') = '' or coalesce(btrim(x.q ->> 'ar'), '') = '' or char_length(x.q::text) > 2000) then return false; end if;
  return app_private.exercise_library_fields_ok(p_payload);
end $$;

-- A private record becomes an exercise and keeps its id. One that was published and taken back returns as the same record.
create function app_private.exercise_library_publish(p_actor uuid, p_id uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_state text; v_version integer; v_revision integer; v_payload jsonb; v_twin uuid;
begin
  if not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('library.exercise_name:shared', 0));
  v_twin := app_private.exercise_library_taken(p_payload ->> 'name_en', null, p_id);
  if v_twin is not null then raise exception 'exercise_library_taken' using errcode = '23505', detail = v_twin::text; end if;
  if not app_private.exercise_library_movement_ok(p_payload, null) then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
  select e.lifecycle_state, e.current_version, e.lifecycle_revision into v_state, v_version, v_revision from public.exercises e where e.id = p_id for update;
  if found then
    if v_state <> 'removed' then raise exception 'exercise_library_conflict' using errcode = '40001', detail = p_id::text; end if;
    perform public.catalog_transition_exercise(p_id, v_revision, 'restore', gen_random_uuid());
    perform public.catalog_version_exercise(p_id, v_version, gen_random_uuid(), p_payload);
    return;
  end if;
  v_payload := app_private.validate_exercise_payload(p_payload);
  insert into public.exercises(id, created_by, current_version) values (p_id, p_actor, 1);
  insert into public.exercise_versions(exercise_id, version, payload, notes, default_rest_time, default_rir, default_reps, created_by)
    values (p_id, 1, v_payload, p_payload ->> 'notes', nullif(p_payload ->> 'default_rest_time', '')::integer, nullif(p_payload ->> 'default_rir', '')::smallint, nullif(p_payload -> 'default_reps', 'null'::jsonb), p_actor);
  perform app_private.catalog_write_audit(p_actor, 'catalog.exercise_created', 'exercises', p_id, null, jsonb_build_object('identity_id', p_id, 'version', 1, 'changed_fields', jsonb_build_array('name', 'notes', 'default_rest_time', 'default_rir', 'default_reps')));
end $$;

-- One answer. While a question is left the record stays private; with none left it is published.
create function public.exercise_library_answer(p_draft_id uuid, p_revision integer, p_operation_key uuid, p_payload jsonb, p_questions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_replay jsonb; v_result jsonb; d app_private.exercise_drafts%rowtype; v_step uuid; v_open boolean;
begin
  v_actor := app_private.exercise_library_may(null);
  v_replay := app_private.claim_catalog_operation(v_actor, 'library.question_answered', p_operation_key, app_private.exercise_library_hash(jsonb_build_array(p_draft_id, p_revision, p_payload, p_questions)));
  if v_replay is not null then return v_replay; end if;
  if not app_private.exercise_library_draft_ok(p_payload, p_questions) then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
  select * into d from app_private.exercise_drafts x where x.id = p_draft_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if d.state <> 'open' or d.revision is distinct from p_revision then raise exception 'exercise_library_conflict' using errcode = '40001', detail = p_draft_id::text; end if;
  v_open := jsonb_array_length(p_questions) > 0;
  update app_private.exercise_drafts set payload = p_payload, questions = p_questions, state = case when v_open then 'open' else 'published' end, revision = revision + 1, updated_at = now() where id = d.id;
  if not v_open then perform app_private.exercise_library_publish(v_actor, d.id, p_payload); end if;
  insert into app_private.exercise_library_steps(actor_user_id, kind, subject_id, before, after)
    values (v_actor, 'answer', d.id, jsonb_build_object('payload', d.payload, 'questions', d.questions), jsonb_build_object('revision', d.revision + 1, 'published', not v_open)) returning id into v_step;
  v_result := jsonb_build_object('step', v_step, 'records', jsonb_build_array(case when v_open then app_private.exercise_library_draft(d.id) else app_private.exercise_library_shared(d.id) end));
  perform app_private.set_catalog_operation_result(v_actor, p_operation_key, v_result);
  return v_result;
end $$;

-- "It is this one": the record joins another, and its name is kept there as one more name. Plans that use it go on as they are.
create function public.exercise_library_same(p_source_id uuid, p_revision integer, p_target_id uuid, p_operation_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_replay jsonb; v_result jsonb; d app_private.exercise_drafts%rowtype; v_name text; v_payload jsonb; v_version integer; v_state text; v_draft boolean; v_children jsonb := '[]'::jsonb; v_alias boolean; v_step uuid;
begin
  v_actor := app_private.exercise_library_may(null);
  v_replay := app_private.claim_catalog_operation(v_actor, 'library.exercise_joined', p_operation_key, app_private.exercise_library_hash(jsonb_build_array(p_source_id, p_revision, p_target_id)));
  if v_replay is not null then return v_replay; end if;
  if p_source_id is null or p_target_id is null or p_source_id = p_target_id then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('catalog.exercise.merge.global', 0));
  select * into d from app_private.exercise_drafts x where x.id = p_source_id and x.state <> 'published' for update;
  v_draft := found;
  if v_draft then
    if d.state <> 'open' or d.revision is distinct from p_revision then raise exception 'exercise_library_conflict' using errcode = '40001', detail = p_source_id::text; end if;
    v_name := d.payload ->> 'name_en';
  else
    select v.payload ->> 'name_en' into v_name from public.exercises e join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version where e.id = p_source_id;
    if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
    select coalesce(jsonb_agg(e.id), '[]'::jsonb) into v_children from public.exercises e where e.superseded_by = p_source_id;
  end if;
  select e.current_version, e.lifecycle_state, v.payload into v_version, v_state, v_payload from public.exercises e join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version where e.id = p_target_id for update of e;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if v_state <> 'active' then raise exception 'exercise_library_conflict' using errcode = '40001', detail = p_target_id::text; end if;

  if v_draft then update app_private.exercise_drafts set state = 'merged', merged_into = p_target_id, revision = revision + 1, updated_at = now() where id = d.id;
  else
    begin perform public.catalog_merge_exercise(p_source_id, p_target_id, p_revision, gen_random_uuid());
    exception when serialization_failure then raise exception 'exercise_library_conflict' using errcode = '40001', detail = p_source_id::text; end;
  end if;
  v_alias := lower(v_name) <> lower(v_payload ->> 'name_en') and not exists (select 1 from jsonb_array_elements_text(coalesce(nullif(v_payload -> 'aliases', 'null'::jsonb), '[]'::jsonb)) a(x) where lower(a.x) = lower(v_name))
    and jsonb_array_length(coalesce(nullif(v_payload -> 'aliases', 'null'::jsonb), '[]'::jsonb)) < 30;
  if v_alias then
    perform public.catalog_version_exercise(p_target_id, v_version, gen_random_uuid(), v_payload || jsonb_build_object('aliases', coalesce(nullif(v_payload -> 'aliases', 'null'::jsonb), '[]'::jsonb) || to_jsonb(v_name),
      'alternatives', app_private.exercise_library_shared(p_target_id) -> 'alternatives'));
  end if;
  insert into app_private.exercise_library_steps(actor_user_id, kind, subject_id, before, after)
    values (v_actor, 'same', p_source_id, jsonb_build_object('draft', v_draft, 'children', v_children), jsonb_build_object('target', p_target_id, 'alias', case when v_alias then v_name end)) returning id into v_step;
  v_result := jsonb_build_object('step', v_step, 'records', jsonb_build_array(case when v_draft then app_private.exercise_library_draft(p_source_id) else app_private.exercise_library_shared(p_source_id) end, app_private.exercise_library_shared(p_target_id)));
  perform app_private.set_catalog_operation_result(v_actor, p_operation_key, v_result);
  return v_result;
end $$;

-- A merged record stands on its own again, with those that had followed it.
create function app_private.exercise_library_part(p_actor uuid, p_id uuid, p_children jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_revision integer;
begin
  update public.exercises set superseded_by = null, lifecycle_state = 'active', lifecycle_revision = lifecycle_revision + 1 where id = p_id and lifecycle_state = 'merged' returning lifecycle_revision into v_revision;
  if v_revision is null then raise exception 'exercise_library_conflict' using errcode = '40001', detail = p_id::text; end if;
  insert into public.exercise_lifecycle_events(exercise_id, revision, lifecycle_state, actor_user_id) values (p_id, v_revision, 'active', p_actor);
  update public.exercises set superseded_by = p_id where lifecycle_state = 'merged' and id in (select x.id::uuid from jsonb_array_elements_text(p_children) x(id));
  perform app_private.catalog_write_audit(p_actor, 'catalog.exercise_restored', 'exercises', p_id, null, jsonb_build_object('identity_id', p_id, 'version', v_revision, 'changed_fields', jsonb_build_array('lifecycle')));
end $$;

-- Archive and bring back, for whatever the id is: a shared exercise, a private record, or a workspace's own exercise.
create function app_private.exercise_library_set(p_actor uuid, p_workspace_id uuid, p_id uuid, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_state text; v_revision integer; d app_private.exercise_drafts%rowtype;
begin
  if p_workspace_id is not null then
    select e.lifecycle_state, e.lifecycle_revision into v_state, v_revision from public.workspace_exercises e where e.workspace_id = p_workspace_id and e.id = p_id for update;
    if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
    if not p_active and v_state = 'active' then perform public.catalog_remove_workspace_exercise(p_workspace_id, p_id, v_revision, gen_random_uuid());
    elsif p_active and v_state = 'removed' then
      insert into public.workspace_exercise_lifecycle_events(workspace_id, workspace_exercise_id, revision, lifecycle_state, actor_user_id) values (p_workspace_id, p_id, v_revision + 1, 'active', p_actor);
      update public.workspace_exercises set lifecycle_state = 'active', lifecycle_revision = v_revision + 1 where workspace_id = p_workspace_id and id = p_id;
      perform app_private.catalog_write_audit(p_actor, 'catalog.workspace_exercise_restored', 'workspace_exercises', p_id, p_workspace_id, jsonb_build_object('identity_id', p_id, 'version', v_revision + 1, 'changed_fields', jsonb_build_array('lifecycle')));
    end if;
    return app_private.exercise_library_private(p_workspace_id, p_id);
  end if;
  select * into d from app_private.exercise_drafts x where x.id = p_id and x.state <> 'published' for update;
  if found then
    if p_active <> (d.state = 'open') then update app_private.exercise_drafts set state = case when p_active then 'open' else 'archived' end, merged_into = null, revision = revision + 1, updated_at = now() where id = p_id; end if;
    return app_private.exercise_library_draft(p_id);
  end if;
  select e.lifecycle_state, e.lifecycle_revision into v_state, v_revision from public.exercises e where e.id = p_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not p_active and v_state = 'active' then perform public.catalog_transition_exercise(p_id, v_revision, 'remove', gen_random_uuid());
  elsif p_active and v_state = 'removed' then perform public.catalog_transition_exercise(p_id, v_revision, 'restore', gen_random_uuid());
  elsif p_active and v_state = 'merged' then perform app_private.exercise_library_part(p_actor, p_id, '[]'::jsonb); end if;
  return app_private.exercise_library_shared(p_id);
end $$;
create function public.exercise_library_state(p_workspace_id uuid, p_id uuid, p_active boolean, p_operation_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_replay jsonb; v_row jsonb; v_step uuid; v_result jsonb;
begin
  v_actor := app_private.exercise_library_may(p_workspace_id);
  if p_id is null or p_active is null then raise exception 'exercise_library_invalid' using errcode = '22023'; end if;
  v_replay := app_private.claim_catalog_operation(v_actor, 'library.exercise_state', p_operation_key, app_private.exercise_library_hash(jsonb_build_array(p_workspace_id, p_id, p_active)));
  if v_replay is not null then return v_replay; end if;
  v_row := app_private.exercise_library_set(v_actor, p_workspace_id, p_id, p_active);
  insert into app_private.exercise_library_steps(actor_user_id, workspace_id, kind, subject_id, before, after) values (v_actor, p_workspace_id, 'state', p_id, jsonb_build_object('active', not p_active), jsonb_build_object('active', p_active)) returning id into v_step;
  v_result := jsonb_build_object('step', v_step, 'records', jsonb_build_array(v_row));
  perform app_private.set_catalog_operation_result(v_actor, p_operation_key, v_result);
  return v_result;
end $$;

-- Takes one step back. Only the person who took it, only once, and only while nothing was built on it.
create function public.exercise_library_undo(p_step uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); s app_private.exercise_library_steps%rowtype; v_target uuid; v_version integer; v_payload jsonb; v_revision integer; v_state text; v_rows jsonb;
begin
  select * into s from app_private.exercise_library_steps x where x.id = p_step and x.actor_user_id = v_actor for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  perform app_private.exercise_library_may(s.workspace_id);
  if s.undone_at is not null or exists (select 1 from app_private.exercise_library_steps n where n.subject_id = s.subject_id and n.undone_at is null and n.created_at > s.created_at) then
    raise exception 'exercise_library_conflict' using errcode = '40001', detail = s.subject_id::text;
  end if;

  if s.kind = 'state' then v_rows := jsonb_build_array(app_private.exercise_library_set(v_actor, s.workspace_id, s.subject_id, (s.before ->> 'active')::boolean));
  elsif s.kind = 'answer' then
    if (s.after ->> 'published')::boolean then
      select e.lifecycle_state, e.lifecycle_revision into v_state, v_revision from public.exercises e where e.id = s.subject_id for update;
      if v_state is distinct from 'active' then raise exception 'exercise_library_conflict' using errcode = '40001', detail = s.subject_id::text; end if;
      perform public.catalog_transition_exercise(s.subject_id, v_revision, 'remove', gen_random_uuid());
    end if;
    update app_private.exercise_drafts set payload = s.before -> 'payload', questions = s.before -> 'questions', state = 'open', merged_into = null, revision = revision + 1, updated_at = now() where id = s.subject_id;
    v_rows := jsonb_build_array(app_private.exercise_library_draft(s.subject_id));
  else
    v_target := (s.after ->> 'target')::uuid;
    if (s.before ->> 'draft')::boolean then update app_private.exercise_drafts set state = 'open', merged_into = null, revision = revision + 1, updated_at = now() where id = s.subject_id;
    else perform app_private.exercise_library_part(v_actor, s.subject_id, s.before -> 'children'); end if;
    select e.current_version, e.lifecycle_state, v.payload into v_version, v_state, v_payload from public.exercises e join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version where e.id = v_target for update of e;
    if v_state = 'active' and s.after ->> 'alias' is not null and coalesce(v_payload -> 'aliases', '[]'::jsonb) ? (s.after ->> 'alias') then
      perform public.catalog_version_exercise(v_target, v_version, gen_random_uuid(), v_payload || jsonb_build_object('aliases', (v_payload -> 'aliases') - (s.after ->> 'alias'), 'alternatives', app_private.exercise_library_shared(v_target) -> 'alternatives'));
    end if;
    v_rows := jsonb_build_array(case when (s.before ->> 'draft')::boolean then app_private.exercise_library_draft(s.subject_id) else app_private.exercise_library_shared(s.subject_id) end, app_private.exercise_library_shared(v_target));
  end if;
  update app_private.exercise_library_steps set undone_at = now() where id = s.id;
  return jsonb_build_object('records', v_rows);
end $$;

/* ------------------------------------------------------------------ who can call what */

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app_private'::regnamespace and p.proname like 'exercise\_library\_%' loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'exercise\_library\_%' loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
