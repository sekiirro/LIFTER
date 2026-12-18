create or replace function app_private.f22_freeze_until(p_workspace_id uuid, p_subscription_id uuid)
returns date language sql stable security definer set search_path = '' as $function$
  select pg_catalog.max(f.applied_on + app_private.f13_freeze_contribution(
    s.workspace_id, s.id, f.id) - 1)
  from public.subscriptions s
  join public.subscription_freezes f
    on f.workspace_id=s.workspace_id and f.subscription_id=s.id
  where s.workspace_id=p_workspace_id and s.id=p_subscription_id
    and app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id) > 0
    and (pg_catalog.statement_timestamp() at time zone 'Africa/Cairo')::date >= f.applied_on
    and (pg_catalog.statement_timestamp() at time zone 'Africa/Cairo')::date <
      f.applied_on + app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id);
$function$;

alter function app_private.f22_freeze_until(uuid, uuid) owner to postgres;
revoke all on function app_private.f22_freeze_until(uuid, uuid) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.client_portal_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  client_row record;
  summary jsonb;
  plans jsonb;
  milestones jsonb;
  subscription_details jsonb;
  v_subscription_id uuid;
begin
  select c.workspace_id, c.client_id, cl.name
    into client_row
  from app_private.f22_portal_client() c
  join public.clients cl on cl.workspace_id=c.workspace_id and cl.id=c.client_id;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  summary := app_private.f22_subscription_summary(client_row.workspace_id, client_row.client_id);
  if summary is null then return jsonb_build_object('status', 'invalid'); end if;
  v_subscription_id := (summary->>'subscription_id')::uuid;

  select jsonb_build_object(
      'startDate', (a.activated_at at time zone 'Africa/Cairo')::date,
      'packageName', pv.name_en,
      'freezeUntil', (
        select max(f.applied_on + app_private.f13_freeze_contribution(
          s.workspace_id, s.id, f.id) - 1)
        from public.subscription_freezes f
        where f.workspace_id=s.workspace_id and f.subscription_id=s.id
          and app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id) > 0
          and (statement_timestamp() at time zone 'Africa/Cairo')::date >= f.applied_on
          and (statement_timestamp() at time zone 'Africa/Cairo')::date <
            f.applied_on + app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id)
      ))
    into subscription_details
  from public.subscriptions s
  left join public.subscription_activations a
    on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  join public.package_versions pv
    on pv.workspace_id=s.workspace_id and pv.id=s.package_version_id
  where s.workspace_id=client_row.workspace_id
    and s.id=(summary->>'subscription_id')::uuid;

  summary := (summary - 'subscription_id') || coalesce(subscription_details, '{}'::jsonb);
  if summary->>'status' is distinct from 'active' or coalesce((summary->>'overdue')::boolean, true) then
    return jsonb_build_object('status', 'restricted',
      'subscription', jsonb_build_object('status', summary->'status',
        'effective_end_exclusive', summary->'effective_end_exclusive',
        'overdue', summary->'overdue') || case when summary->>'status' = 'frozen'
          then jsonb_build_object('freezeUntil', summary->'freezeUntil') else '{}'::jsonb end);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'plan_id', x.plan_id, 'plan_kind', x.plan_kind,
      'revision_number', x.revision_number, 'published_at', x.published_at)
      order by x.plan_kind, x.published_at desc, x.plan_id), '[]'::jsonb)
    into plans
  from (
    select distinct on (d.plan_id) d.plan_id, d.plan_kind, r.revision_number, r.published_at
    from public.plan_deliveries d
    join public.plan_revisions r
      on r.workspace_id = d.workspace_id and r.plan_id = d.plan_id and r.id = d.revision_id
    where d.workspace_id = client_row.workspace_id
      and d.client_id = client_row.client_id
      and app_private.f19_resolve_subscription_id(d.workspace_id, d.subscription_id)
        = v_subscription_id
    order by d.plan_id, r.revision_number desc
  ) x;
  select coalesce(jsonb_object_agg(m.kind, jsonb_build_object('value', m.value, 'seenAt', m.seen_at)), '{}'::jsonb)
    into milestones from app_private.client_milestones m where m.client_id = client_row.client_id;
  return jsonb_build_object('status', 'ok', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
    'subscription', summary, 'plans', plans, 'milestones', milestones);
end $function$;

alter function public.client_portal_overview() owner to postgres;
revoke all on function public.client_portal_overview() from public, anon, service_role;
grant execute on function public.client_portal_overview() to authenticated;

CREATE OR REPLACE FUNCTION public.client_portal_plan(p_plan_id uuid, p_revision_number integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  client_row record;
  summary jsonb;
  revisions jsonb;
  selected record;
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
  select v.* into selected
  from app_private.f22_delivered_revisions(client_row.workspace_id, client_row.client_id,
    p_plan_id, (summary->>'subscription_id')::uuid) v
  where p_revision_number is null or v.revision_number = p_revision_number
  order by v.revision_number desc limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'revision_number', v.revision_number, 'published_at', v.published_at)
      order by v.revision_number desc), '[]'::jsonb)
    into revisions
  from app_private.f22_delivered_revisions(client_row.workspace_id, client_row.client_id,
    p_plan_id, (summary->>'subscription_id')::uuid) v;
  return jsonb_build_object('status', 'ok',
    'subscription', summary - 'subscription_id',
    'plan', jsonb_build_object('plan_id', p_plan_id, 'plan_kind', selected.plan_kind,
      'revision_number', selected.revision_number, 'published_at', selected.published_at,
      'content', case when selected.plan_kind = 'workout'
        then app_private.f17_client_safe_workout_document(selected.content)
        else selected.content end),
    'revisions', revisions);
end $function$;

alter function public.client_portal_plan(uuid,integer) owner to postgres;
revoke all on function public.client_portal_plan(uuid,integer) from public, anon, service_role;
grant execute on function public.client_portal_plan(uuid,integer) to authenticated;

CREATE OR REPLACE FUNCTION public.client_portal_nutrition_plan(p_plan_id uuid, p_revision_number integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  client_row record;
  summary jsonb;
  selected record;
  content_row record;
  selections jsonb;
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
  select v.revision_number, v.published_at, r.id as revision_id into selected
  from app_private.f22_delivered_revisions(client_row.workspace_id, client_row.client_id,
    p_plan_id, (summary->>'subscription_id')::uuid) v
  join public.plan_revisions r
    on r.workspace_id = client_row.workspace_id
   and r.plan_id = p_plan_id
   and r.revision_number = v.revision_number
  where v.plan_kind = 'nutrition'
    and (p_revision_number is null or v.revision_number = p_revision_number)
  order by v.revision_number desc limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select c.document, c.snapshot_map, c.computed_values into content_row
  from public.nutrition_plan_version_contents c
  where c.workspace_id = client_row.workspace_id
    and c.plan_id = p_plan_id
    and c.revision_id = selected.revision_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'item_id', s.item_id, 'alternative_id', s.alternative_id)
      order by s.item_id), '[]'::jsonb)
    into selections
  from public.client_nutrition_alternative_selections s
  where s.workspace_id = client_row.workspace_id
    and s.plan_version_id = selected.revision_id
    and s.client_id = client_row.client_id;
  return jsonb_build_object('status', 'ok',
    'subscription', summary - 'subscription_id',
    'plan', jsonb_build_object('plan_id', p_plan_id,
      'workspace_id', client_row.workspace_id,
      'client_id', client_row.client_id,
      'revision_id', selected.revision_id,
      'revision_number', selected.revision_number,
      'published_at', selected.published_at),
    'content', jsonb_build_object('document', content_row.document,
      'snapshot_map', content_row.snapshot_map,
      'computed_values', content_row.computed_values),
    'selections', selections);
end $function$;

alter function public.client_portal_nutrition_plan(uuid,integer) owner to postgres;
revoke all on function public.client_portal_nutrition_plan(uuid,integer) from public, anon, service_role;
grant execute on function public.client_portal_nutrition_plan(uuid,integer) to authenticated;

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
  select r.id as revision_id, r.revision_number, r.published_at, r.content into selected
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
      'published_at', selected.published_at),
    'document', safe_document,
    'exercises', exercise_rows);
end $function$;

alter function public.client_portal_workout_plan(uuid,integer) owner to postgres;
revoke all on function public.client_portal_workout_plan(uuid,integer) from public, anon, service_role;
grant execute on function public.client_portal_workout_plan(uuid,integer) to authenticated;

notify pgrst, 'reload schema';
