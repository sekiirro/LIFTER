-- Exercise Lab: what belongs to the coach follows them to every device, and a plan's name goes out with the plan.
--
-- 1. A coach's own keys, sets of numbers, likes and calculator settings. One row per person, for every workspace and
--    every device. The older of two saves never writes over the newer one: it gets the newer one back.
-- 2. The name a workout plan has when it is published stays with that version, like its content. The client's page, the
--    cover of the PDF and the Excel file read it from there. A new name reaches the client with the next version.
--
-- Rollback: `supabase/cleanup/20270315000000_workout_lab_account_and_plan_names_down.sql`.

-- ---- 1. The coach's own things ----

create table public.coach_workout_lab_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint coach_workout_lab_settings_check check (
    jsonb_typeof(settings) = 'object' and pg_catalog.octet_length(settings::text) <= 262144
  )
);
alter table public.coach_workout_lab_settings enable row level security;
alter table public.coach_workout_lab_settings force row level security;
revoke all on table public.coach_workout_lab_settings from public, anon, authenticated;
grant select on table public.coach_workout_lab_settings to authenticated;
create policy coach_workout_lab_settings_select on public.coach_workout_lab_settings
  for select to authenticated using (user_id = (select auth.uid()));

create function public.save_coach_workout_lab_settings(p_settings jsonb, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved public.coach_workout_lab_settings%rowtype;
begin
  if actor is null or app_private.current_staff_role() is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object'
    or pg_catalog.octet_length(p_settings::text) > 262144
    or p_expected_version is null or p_expected_version < 0
    or exists (
      select 1 from pg_catalog.jsonb_each(p_settings) as part(name, held)
      where jsonb_typeof(part.held) is distinct from case
        when part.name in ('keys', 'taste', 'notFor', 'settings') then 'object'
        when part.name in ('singles', 'learn') then 'boolean'
        when part.name = 'presets' and jsonb_typeof(part.held) = 'null' then 'null'
        when part.name = 'presets' then 'array' end
    ) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_expected_version = 0 then
    insert into public.coach_workout_lab_settings (user_id, settings) values (actor, p_settings)
      on conflict (user_id) do nothing returning * into saved;
  else
    update public.coach_workout_lab_settings
      set settings = p_settings, version = version + 1, updated_at = pg_catalog.clock_timestamp()
      where user_id = actor and version = p_expected_version returning * into saved;
  end if;
  if saved.user_id is null then
    select * into saved from public.coach_workout_lab_settings where user_id = actor;
    return pg_catalog.jsonb_build_object('status', 'stale_version', 'version', coalesce(saved.version, 0),
      'settings', coalesce(saved.settings, '{}'::jsonb));
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'version', saved.version);
end;
$$;
revoke all on function public.save_coach_workout_lab_settings(jsonb, integer) from public, anon, service_role;
grant execute on function public.save_coach_workout_lab_settings(jsonb, integer) to authenticated;

-- ---- 2. The name goes out with the plan ----

alter table public.plan_revisions
  add column title text check (title is null or char_length(btrim(title)) between 1 and 120);
comment on column public.plan_revisions.title is
  'The name a workout plan had when this version was published. A nutrition plan keeps its name in its content.';

create function app_private.name_workout_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.title := case when new.plan_kind = 'workout' then (
    select nullif(btrim(l.title), '') from public.workout_plan_labels l
    where l.workspace_id = new.workspace_id and l.plan_id = new.plan_id
  ) end;
  return new;
end;
$$;
revoke all on function app_private.name_workout_revision() from public, anon, authenticated, service_role;
create trigger name_workout_revision before insert on public.plan_revisions
  for each row execute function app_private.name_workout_revision();

CREATE OR REPLACE FUNCTION public.client_portal_workout_plan(p_plan_id uuid, p_revision_number integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uuid_pattern constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  client_row record;
  summary jsonb;
  selected record;
  safe_document jsonb;
  ref_row record;
  source_value text;
  identity_value text;
  override_value text;
  private_workspace_value text;
  survivor_id uuid;
  name_value text;
  video_value text;
  found_exercise boolean;
  exercise_rows jsonb := '[]'::jsonb;
begin
  select * into client_row from app_private.f22_portal_client();
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  summary := app_private.f22_subscription_summary(client_row.workspace_id, client_row.client_id);
  if summary is null then return jsonb_build_object('status', 'invalid'); end if;
  if summary->>'status' is distinct from 'active' or coalesce((summary->>'overdue')::boolean, true) then
    return jsonb_build_object('status', 'restricted',
      'subscription', jsonb_build_object('status', summary->'status',
        'effective_end_exclusive', summary->'effective_end_exclusive',
        'overdue', summary->'overdue') || case when summary->>'status' = 'frozen'
          then jsonb_build_object('freezeUntil', app_private.f22_freeze_until(
            client_row.workspace_id, (summary->>'subscription_id')::uuid)) else '{}'::jsonb end);
  end if;
  if p_plan_id is null or (p_revision_number is not null and p_revision_number < 1) then
    return jsonb_build_object('status', 'not_found');
  end if;
  select r.id as revision_id, r.revision_number, r.published_at, r.content, r.title into selected
  from public.plan_deliveries d
  join public.plan_roots pr
    on pr.workspace_id = d.workspace_id and pr.id = d.plan_id
  join public.plan_revisions r
    on r.workspace_id = d.workspace_id and r.plan_id = d.plan_id and r.id = d.revision_id
  where d.workspace_id = client_row.workspace_id
    and d.client_id = client_row.client_id
    and d.plan_id = p_plan_id
    and d.plan_kind = 'workout'
    and r.plan_kind = 'workout'
    and pr.client_id = client_row.client_id
    and app_private.f19_resolve_subscription_id(d.workspace_id, d.subscription_id)
      = (summary->>'subscription_id')::uuid
    and (p_revision_number is null or r.revision_number = p_revision_number)
  order by r.revision_number desc limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  safe_document := app_private.f17_client_safe_workout_document(selected.content);
  if safe_document is null then return jsonb_build_object('status', 'not_found'); end if;

  begin
    for ref_row in
      select distinct ref.value
      from pg_catalog.jsonb_array_elements(safe_document -> 'days') d(value)
      cross join lateral pg_catalog.jsonb_array_elements(d.value -> 'items') i(value)
      cross join lateral (
        select i.value -> 'exercise' as value
        union all
        select a.value from pg_catalog.jsonb_array_elements(i.value -> 'alternatives') a(value)
      ) ref
    loop
      if pg_catalog.jsonb_typeof(ref_row.value) is distinct from 'object' then
        return jsonb_build_object('status', 'not_found');
      end if;
      source_value := ref_row.value ->> 'source';
      identity_value := ref_row.value ->> 'identity_id';
      if source_value is null or source_value not in ('global', 'workspace_private')
        or identity_value is null or identity_value !~* uuid_pattern then
        return jsonb_build_object('status', 'not_found');
      end if;
      name_value := null;
      video_value := null;
      override_value := ref_row.value ->> 'overrideWorkspaceId';
      private_workspace_value := ref_row.value ->> 'workspace_id';

      if source_value = 'global' then
        -- A workspace-scoped component that does not equal the client's own
        -- workspace denies the whole call (F16 FR-029).
        if private_workspace_value is not null
          or (override_value is not null
            and (override_value !~* uuid_pattern
              or override_value::uuid <> client_row.workspace_id)) then
          return jsonb_build_object('status', 'not_found');
        end if;
        survivor_id := app_private.f17_client_resolve_global_exercise(identity_value::uuid);
        if survivor_id is null then return jsonb_build_object('status', 'not_found'); end if;
        select v.payload ->> 'name_en' into name_value
        from public.exercises e
        join public.exercise_versions v
          on v.exercise_id = e.id and v.version = e.current_version
        where e.id = survivor_id;
        select r.video_url into video_value
        from app_private.catalog_resolve_exercise_video(
          survivor_id, client_row.workspace_id, true) r;
      else
        if override_value is not null or private_workspace_value is null
          or private_workspace_value !~* uuid_pattern
          or private_workspace_value::uuid <> client_row.workspace_id then
          return jsonb_build_object('status', 'not_found');
        end if;
        select v.payload ->> 'name_en' into name_value
        from public.workspace_exercises e
        join public.workspace_exercise_versions v
          on v.workspace_id = e.workspace_id
         and v.workspace_exercise_id = e.id
         and v.version = e.current_version
        where e.workspace_id = client_row.workspace_id and e.id = identity_value::uuid;
        found_exercise := found;
        if not found_exercise then return jsonb_build_object('status', 'not_found'); end if;
        select r.video_url into video_value
        from app_private.catalog_resolve_workspace_exercise_video(
          client_row.workspace_id, identity_value::uuid, true) r;
      end if;
      if name_value is null or name_value = '' then
        return jsonb_build_object('status', 'not_found');
      end if;
      exercise_rows := exercise_rows || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'source', source_value,
          'identity_id', identity_value,
          'workspace_id', ref_row.value -> 'workspace_id',
          'overrideWorkspaceId', ref_row.value -> 'overrideWorkspaceId',
          'name', name_value,
          'video_url', video_value)));
    end loop;
  exception when others then
    return jsonb_build_object('status', 'not_found');
  end;

  return jsonb_build_object('status', 'ok',
    'subscription', summary - 'subscription_id',
    'plan', jsonb_build_object('plan_id', p_plan_id,
      'workspace_id', client_row.workspace_id,
      'revision_id', selected.revision_id,
      'revision_number', selected.revision_number,
      'published_at', selected.published_at,
      'title', selected.title),
    'document', safe_document,
    'exercises', exercise_rows);
end $function$;

alter function public.client_portal_workout_plan(uuid,integer) owner to postgres;
revoke all on function public.client_portal_workout_plan(uuid,integer) from public, anon, service_role;
grant execute on function public.client_portal_workout_plan(uuid,integer) to authenticated;

notify pgrst, 'reload schema';
