-- Nutrition Lab package 2: per-(user, workspace) coach nutrition settings,
-- read-only publish readiness check, and single-audit client nutrition profile read.
--
-- Rollback note:
--   DROP FUNCTION IF EXISTS public.read_client_nutrition_profile(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.read_nutrition_publish_readiness(uuid);
--   DROP FUNCTION IF EXISTS public.save_coach_nutrition_settings(uuid, jsonb, integer);
--   DROP TABLE IF EXISTS public.coach_nutrition_settings;

create table if not exists public.coach_nutrition_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  settings jsonb not null,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (user_id, workspace_id),
  constraint coach_nutrition_settings_object_check check (jsonb_typeof(settings) = 'object'),
  constraint coach_nutrition_settings_size_check check (pg_catalog.octet_length(settings::text) <= 65536)
);

alter table public.coach_nutrition_settings enable row level security;
alter table public.coach_nutrition_settings force row level security;

revoke all on table public.coach_nutrition_settings from public, anon, authenticated;
-- Read only: every write goes through save_coach_nutrition_settings, so the version check cannot be skipped.
grant select on table public.coach_nutrition_settings to authenticated;

drop policy if exists coach_nutrition_settings_select on public.coach_nutrition_settings;
create policy coach_nutrition_settings_select
  on public.coach_nutrition_settings
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select app_private.has_workspace_access(workspace_id, 'coaching_work'))
  );

create or replace function public.save_coach_nutrition_settings(
  p_workspace_id uuid,
  p_settings jsonb,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.coach_nutrition_settings%rowtype;
begin
  if v_actor is null
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  if p_settings is null
    or jsonb_typeof(p_settings) <> 'object'
    or pg_catalog.octet_length(p_settings::text) > 65536
    or p_expected_version is null
    or p_expected_version < 0 then
    raise exception using errcode = '22023', message = 'invalid_input';
  end if;

  if p_expected_version = 0 then
    insert into public.coach_nutrition_settings (user_id, workspace_id, settings, version, updated_at)
    values (v_actor, p_workspace_id, p_settings, 1, pg_catalog.clock_timestamp())
    on conflict (user_id, workspace_id) do nothing
    returning * into v_row;

    if not found then
      select * into v_row
      from public.coach_nutrition_settings
      where user_id = v_actor and workspace_id = p_workspace_id;
      return jsonb_build_object(
        'status', 'stale_version',
        'version', coalesce(v_row.version, 0),
        'settings', v_row.settings
      );
    end if;

    return jsonb_build_object(
      'status', 'ok',
      'version', v_row.version,
      'settings', v_row.settings
    );
  end if;

  update public.coach_nutrition_settings
  set settings = p_settings,
      version = version + 1,
      updated_at = pg_catalog.clock_timestamp()
  where user_id = v_actor
    and workspace_id = p_workspace_id
    and version = p_expected_version
  returning * into v_row;

  if not found then
    select * into v_row
    from public.coach_nutrition_settings
    where user_id = v_actor and workspace_id = p_workspace_id;
    return jsonb_build_object(
      'status', 'stale_version',
      'version', coalesce(v_row.version, 0),
      'settings', v_row.settings
    );
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'version', v_row.version,
    'settings', v_row.settings
  );
end;
$$;

revoke all on function public.save_coach_nutrition_settings(uuid, jsonb, integer) from public, anon, service_role;
grant execute on function public.save_coach_nutrition_settings(uuid, jsonb, integer) to authenticated;

-- Side-effect-free publish readiness check mirroring public.publish_nutrition_revision
-- and app_private.ready_and_publish_plan_impl.
create or replace function public.read_nutrition_publish_readiness(p_plan_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_root public.plan_roots%rowtype;
  v_client public.clients%rowtype;
  v_draft public.plan_drafts%rowtype;
  v_blockers text[] := '{}';
  v_invalid_successor boolean;
  v_active_count integer := 0;
  v_eligible_count integer := 0;
  v_target_id uuid;
  v_target_kind text;
  v_assigned_trainer uuid;
begin
  if v_actor is null or p_plan_id is null then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  select * into v_root from public.plan_roots where id = p_plan_id;
  if not found
    or v_root.plan_kind <> 'nutrition'
    or not app_private.has_workspace_access(v_root.workspace_id, 'coaching_work') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  select * into v_client
  from public.clients c
  where c.workspace_id = v_root.workspace_id and c.id = v_root.client_id;
  if not found then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  if v_client.approval_state <> 'approved' or v_client.deactivated_at is not null then
    v_blockers := pg_catalog.array_append(v_blockers, 'client_inactive');
  end if;

  if not app_private.f17_has_authoritative_submitted_intake(v_root.workspace_id, v_root.client_id) then
    v_blockers := pg_catalog.array_append(v_blockers, 'intake_required');
  end if;

  select exists(
    select 1
    from app_private.f19_reattachment_candidates() c
    join public.subscriptions s on s.workspace_id = c.workspace_id and s.id = c.successor_subscription_id
    where s.workspace_id = v_root.workspace_id
      and s.client_id = v_root.client_id
      and not exists(
        select 1 from app_private.subscription_reattachments a
        where a.successor_subscription_id = s.id
      )
  ) into v_invalid_successor;

  select count(distinct app_private.f19_resolve_subscription_id(s.workspace_id, s.id))::integer
  into v_active_count
  from public.subscriptions s
  cross join lateral app_private.f13_project_entitlement(
    s.workspace_id, s.id, (statement_timestamp() at time zone 'Africa/Cairo')::date
  ) as e(value)
  where s.workspace_id = v_root.workspace_id
    and s.client_id = v_root.client_id
    and e.value->>'status' in ('active', 'frozen');

  select count(distinct resolved_id)::integer, (array_agg(resolved_id order by resolved_id))[1]
  into v_eligible_count, v_target_id
  from (
    select distinct app_private.f19_resolve_subscription_id(s.workspace_id, s.id) as resolved_id
    from public.subscriptions s
    cross join lateral app_private.f13_project_entitlement(
      s.workspace_id, s.id, (statement_timestamp() at time zone 'Africa/Cairo')::date
    ) as e(value)
    where s.workspace_id = v_root.workspace_id
      and s.client_id = v_root.client_id
      and e.value->>'status' in ('awaiting_activation', 'active', 'frozen')
  ) eligible;

  if v_invalid_successor or v_active_count > 1 then
    if not ('not_permitted' = any(v_blockers)) then
      v_blockers := pg_catalog.array_append(v_blockers, 'not_permitted');
    end if;
  elsif v_eligible_count <> 1 or v_target_id is null then
    v_blockers := pg_catalog.array_append(v_blockers, 'no_subscription');
  else
    select s.kind into v_target_kind
    from public.subscriptions s
    where s.workspace_id = v_root.workspace_id and s.id = v_target_id;

    if v_target_kind = 'initial'
      and not exists (
        select 1 from public.subscription_activations a
        where a.workspace_id = v_root.workspace_id and a.subscription_id = v_target_id
      )
      and exists (
        select 1 from public.plan_deliveries d
        where d.workspace_id = v_root.workspace_id
          and d.client_id = v_root.client_id
          and d.subscription_id = v_target_id
          and d.plan_kind <> v_root.plan_kind
      ) then
      v_assigned_trainer := app_private.current_assigned_trainer(v_root.workspace_id, v_root.client_id);
      if v_assigned_trainer is null then
        if not exists (
          select 1 from public.staff_profiles sp
          join public.workspace_memberships wm
            on wm.user_id = sp.user_id and wm.workspace_id = v_root.workspace_id and wm.revoked_at is null
          where sp.user_id = v_actor and sp.role = 'trainer'::public.staff_role
        ) then
          if not ('not_permitted' = any(v_blockers)) then
            v_blockers := pg_catalog.array_append(v_blockers, 'not_permitted');
          end if;
        end if;
      elsif not exists (
        select 1 from public.staff_profiles sp
        join public.workspace_memberships wm
          on wm.user_id = sp.user_id and wm.workspace_id = v_root.workspace_id and wm.revoked_at is null
        where sp.user_id = v_assigned_trainer and sp.role = 'trainer'::public.staff_role
      ) then
        if not ('not_permitted' = any(v_blockers)) then
          v_blockers := pg_catalog.array_append(v_blockers, 'not_permitted');
        end if;
      end if;
    end if;
  end if;

  select * into v_draft
  from public.plan_drafts d
  where d.workspace_id = v_root.workspace_id and d.plan_id = v_root.id;
  if not found or v_draft.content is null or v_draft.content = '{}'::jsonb then
    v_blockers := pg_catalog.array_append(v_blockers, 'empty_plan');
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'blockers', pg_catalog.to_jsonb(v_blockers)
  );
end;
$$;

revoke all on function public.read_nutrition_publish_readiness(uuid) from public, anon, service_role;
grant execute on function public.read_nutrition_publish_readiness(uuid) to authenticated;

-- Single-audit reader returning the latest master-intake submission answers,
-- client DOB & goal type, and newer check-in body weights in kg.
-- Writes exactly ONE audit_events row per call that reads answers: the intake form, the check-in weights, or both.
create or replace function public.read_client_nutrition_profile(
  p_workspace_id uuid,
  p_client_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role public.staff_role := app_private.current_staff_role();
  v_client record;
  v_goal record;
  v_intake record;
  v_later_weights jsonb := '[]'::jsonb;
  v_weight_forms uuid[] := '{}';
  v_master_ids text[] := array[
    'B02', 'B03', 'B04', 'B05', 'B06',
    'N01', 'N02', 'N03', 'N04', 'N05', 'N06',
    'N07.meal_count', 'N07.training_timing',
    'N08', 'N08.foods', 'N09', 'N09.liked', 'N09.disliked',
    'N10', 'N11', 'N12',
    'T01', 'T03', 'T04', 'T05'
  ];
begin
  if v_actor is null
    or p_workspace_id is null
    or p_client_id is null
    or v_role is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work')
    or not app_private.role_has_capability(v_role, 'read_form_answers')
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  select c.id, c.date_of_birth, c.approval_state
  into v_client
  from public.clients c
  where c.workspace_id = p_workspace_id
    and c.id = p_client_id
    and c.approval_state = 'approved';

  if not found then
    return null;
  end if;

  select g.goal_type, g.updated_at
  into v_goal
  from public.client_goal_types g
  where g.workspace_id = p_workspace_id
    and g.client_id = p_client_id;

  select
    a.id as assignment_id,
    f.name as form_title,
    s.submitted_at,
    a.version_snapshot,
    r.answer_values,
    r.revision
  into v_intake
  from app_private.form_submissions s
  join public.form_assignments a
    on a.workspace_id = s.workspace_id and a.id = s.assignment_id
  join public.forms f
    on f.workspace_id = a.workspace_id and f.id = a.form_id
  join lateral (
    select r1.answer_values, r1.revision
    from public.form_answer_revisions r1
    where r1.workspace_id = s.workspace_id and r1.assignment_id = s.assignment_id
    order by r1.revision desc
    limit 1
  ) r on true
  where s.workspace_id = p_workspace_id
    and a.client_id = p_client_id
    and exists (
      select 1
      from jsonb_array_elements(coalesce(a.version_snapshot->'questions', '[]'::jsonb)) q
      where (q->>'id') = any(v_master_ids)
    )
  order by s.submitted_at desc, a.id
  limit 1;

  -- Check-in body weights newer than intake submission, only when unambiguously body weight in kg.
  select coalesce(
    pg_catalog.jsonb_agg(
      jsonb_build_object(
        'raw', w.raw_val,
        'at', w.submitted_at
      )
      order by w.submitted_at desc
    ),
    '[]'::jsonb
  ), coalesce(pg_catalog.array_agg(distinct w.assignment_id), '{}')
  into v_later_weights, v_weight_forms
  from (
    select
      a.id as assignment_id,
      r.answer_values -> (q->>'id') as raw_val,
      s.submitted_at
    from app_private.form_submissions s
    join public.form_assignments a
      on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join lateral (
      select r1.answer_values
      from public.form_answer_revisions r1
      where r1.workspace_id = s.workspace_id and r1.assignment_id = s.assignment_id
      order by r1.revision desc
      limit 1
    ) r on true
    left join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id
    cross join lateral jsonb_array_elements(coalesce(a.version_snapshot->'questions', '[]'::jsonb)) q
    where s.workspace_id = p_workspace_id
      and a.client_id = p_client_id
      and (v_intake.submitted_at is null or s.submitted_at > v_intake.submitted_at)
      and (
        p.trigger_kind = 'weekly_checkin'
        or lower(coalesce(q->>'id', '')) in ('bodyweight', 'body_weight', 'weight_kg', 'weightkg', 'weight')
      )
      and (
        lower(coalesce(q->>'id', '')) in ('bodyweight', 'body_weight', 'weight_kg', 'weightkg', 'weight')
        or lower(coalesce(q->'label'->>'en', '')) ~ '\m(body\s*weight|weight\s*\(?kg\)?)\M'
        or coalesce(q->'label'->>'ar', '') ~ 'الوزن'
      )
      and lower(coalesce(q->'label'->>'en', '')) !~ '\m(waist|target|goal|change|delta|lb|lbs|pounds?)\M'
      and lower(coalesce(q->>'unit', '')) in ('', 'kg')
      and (r.answer_values ? (q->>'id'))
      and jsonb_typeof(r.answer_values -> (q->>'id')) in ('number', 'string')
  ) w;

  -- One row for the reading: the intake form when there is one, and the check-ins whose weights were read.
  if v_intake.assignment_id is not null or pg_catalog.cardinality(v_weight_forms) > 0 then
    insert into public.audit_events (
      actor_user_id, action, target_table, target_id, workspace_id, details
    ) values (
      v_actor,
      'form.answer_viewed',
      'form_answer_current',
      coalesce(v_intake.assignment_id, v_weight_forms[1]),
      p_workspace_id,
      jsonb_strip_nulls(jsonb_build_object(
        'view', 'current',
        'revision', v_intake.revision,
        'purpose', 'nutrition_lab_profile',
        'weight_forms', case
          when pg_catalog.cardinality(v_weight_forms) > 0
          then to_jsonb(v_weight_forms)
        end
      ))
    );
  end if;

  return jsonb_build_object(
    'assignmentId', v_intake.assignment_id,
    'formTitle', v_intake.form_title,
    'submittedAt', v_intake.submitted_at,
    'versionSnapshot', v_intake.version_snapshot,
    'answers', v_intake.answer_values,
    'dateOfBirth', v_client.date_of_birth,
    'clientGoalType', v_goal.goal_type,
    'clientGoalUpdatedAt', v_goal.updated_at,
    'laterWeights', v_later_weights
  );
end;
$$;

revoke all on function public.read_client_nutrition_profile(uuid, uuid) from public, anon, service_role;
grant execute on function public.read_client_nutrition_profile(uuid, uuid) to authenticated;
