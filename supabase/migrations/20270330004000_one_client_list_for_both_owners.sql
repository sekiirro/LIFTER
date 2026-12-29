-- One clients list for both owners. What the Platform Owner's list already answered (place, page starts, neighbours, the drawings of
-- a row) moves into two readers that know nothing about who asks; each owner gets a door of their own in front of them.
-- 1. app_private.client_list_place and client_list_facts: the shared work. No door of their own, so nobody may call them.
-- 2. po_client_place, po_client_rows: the Platform Owner's doors, same answers as before. The place can also bring the page it opens,
--    so a list opens on one pass over the people instead of two.
-- 3. wo_client_place, wo_client_rows: the Workspace Owner's doors. One gym, their own, whatever the question says.
-- 4. staff_client_trainer_facets: the same answer, worked out for everybody at once instead of client by client.
-- 5. Two indexes. A subscription's payment steps are asked for by the subscription alone, which read every payment of every gym for each
--    person drawn. The client's file asks the same way.
-- No rule about dates, money, waiting or rights changes, and no other reader is touched.

create index if not exists subscription_installments_subscription_idx on public.subscription_installments (subscription_id);
create index if not exists payment_events_subscription_idx on public.payment_events (subscription_id);

create function app_private.client_list_place(p_query jsonb, p_client uuid, p_page integer, p_workspace_id uuid, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare result jsonb; down boolean := p_query->'sort'->>'direction' = 'desc'; size integer := (p_query->'page'->>'limit')::integer;
begin
  with l as materialized (
    select x.*, row_number() over (order by case when not down then x.sort_key end asc, case when down then x.sort_key end desc, x.id asc) as n
    from app_private.po_client_list(p_query) x
  ), all_of as (select count(*) as total from l
  ), me as (select l.n from l where l.id = p_client
  ), opened as (
    -- The page they stand on today; else the one asked for; when the list got shorter, its last one.
    select least(coalesce((select (me.n - 1) / size from me), p_page), greatest((all_of.total - 1) / size, 0)) as page from all_of where p_page is not null
  )
  select jsonb_build_object('status', 'ok', 'total', (select total from all_of), 'position', (select n from me),
    -- Who it is, also when they are not in this list.
    'me', (select jsonb_build_object('name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'life', case c.approval_state when 'pending-approval' then 'pending_approval' when 'rejected' then 'rejected'
        else coalesce((select l.lifecycle_state from l where l.id = c.id), app_private.f22_subscription_core(c.workspace_id, c.id)->>'status', 'other') end)
      from public.clients c where c.id = p_client and c.deletion_state = 'active' and (p_workspace_id is null or c.workspace_id = p_workspace_id)),
    'prev', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n - 1),
    'next', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n + 1),
    -- Every page's start, for somebody who asks for the place alone. With a page only its own start and the next one's: ten thousand
    -- people have 667 pages, and nobody stands on more than one.
    'cursors', case when p_page is not null then '[]'::jsonb else coalesce((select jsonb_agg(rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') order by l.n)
      from l where l.n % size = 0 and l.n < (select total from all_of) and l.n <= size * 700), '[]'::jsonb) end)
    || coalesce((select jsonb_build_object('page', o.page,
      'start', (select rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') from l where l.n = o.page * size),
      'after', (select rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') from l where l.n = (o.page + 1) * size and l.n < (select total from all_of)), 'clients', coalesce((select jsonb_agg(jsonb_build_object(
      'clientId',l.id,
      'workspaceId',l.workspace_id,
      'workspaceName',l.workspace_name,
      'platformUsername',l.username_normalized,
      'telegramUsername',l.telegram_username,
      'firstName',l.first_name,
      'lastName',l.last_name,
      'lifecycleState',l.lifecycle_state,
      'effectiveExpiry',case when l.end_exclusive is null then null else app_private.f23_cairo_date_start(l.end_exclusive) end,
      'remainingSeconds',case when l.urgency is not null and l.lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then l.expiry_seconds else null end,
      'elapsedSeconds',l.elapsed_seconds,
      'resumptionDate',l.resumption_date,
      'packageVersionId',l.version_id,
      'packageName',l.package_name,
      'packageTierRank',l.tier_rank,
      'purchasedDuration',l.purchased_duration,
      'responsibleTrainerName',l.trainer_name,
      'isAssignedToMe',coalesce(l.trainer_user_id=p_actor,false),
      'hasResponsibleTrainer',l.trainer_user_id is not null,
      'initialWorkoutDeliveredAt',l.initial_workout_delivered_at,
      'initialNutritionDeliveredAt',l.initial_nutrition_delivered_at,
      'joinedAt',l.created_at,
      'urgency',l.urgency,
      'pendingActivation',l.pending_activation,
      'urgencyKind',l.urgency_kind,
      'urgencyDueAt',l.urgency_due_at,
      'urgencyRemainingSeconds',l.urgency_remaining_seconds,
      'urgencySourceAssignmentId',l.urgency_source_assignment_id,
      'urgencySourceSubmissionId',app_private.po_submission_revision_identifier(l.workspace_id,l.urgency_source_assignment_id,l.urgency_revision)
    ) order by l.n)
      from l where l.n > o.page * size and l.n <= (o.page + 1) * size), '[]'::jsonb)) from opened o), '{}'::jsonb) into result;
  return result;
end $$;
revoke all on function app_private.client_list_place(jsonb, uuid, integer, uuid, uuid) from public, anon, authenticated, service_role;

-- What a row of the list draws: the subscription that runs, its weeks and the weight in it. A gym's owner gets no prices with it.
create function app_private.client_list_facts(p_workspace_id uuid, p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'coach', k.coach, 'term', case when p_workspace_id is null then t.v - 'payments' - 'was' else t.v - 'payments' - 'was' - 'price' - 'cur' - 'extra' end, 'from', x.anchor,
      'ice', coalesce((select jsonb_agg(jsonb_build_array(f.applied_on, app_private.f13_freeze_contribution(f.workspace_id, f.subscription_id, f.id)) order by f.applied_on) from public.subscription_freezes f
        join public.subscriptions s on s.workspace_id = f.workspace_id and s.id = f.subscription_id where s.workspace_id = c.workspace_id and s.client_id = c.id), '[]'::jsonb),
      'weeks', case when t.v->>'start' is null then '[]'::jsonb else app_private.client_weeks(c.workspace_id, c.id, (t.v->>'start')::date, (t.v->>'end')::date) end,
      'line', (select jsonb_build_object('type', m.measurement_type, 'unit_en', max(m.unit_en), 'unit_ar', max(m.unit_ar), 'points', jsonb_agg(jsonb_build_array(m.recorded_on, m.value) order by m.recorded_on))
        from public.progress_measurements m where m.workspace_id = c.workspace_id and m.client_id = c.id and m.recorded_on >= (t.v->>'start')::date and m.recorded_on < (t.v->>'end')::date and m.recorded_on <= today
        group by m.measurement_type order by m.measurement_type = 'bodyWeight' desc, count(*) desc, m.measurement_type limit 1))), '[]'::jsonb)
    into result
  from public.clients c
  cross join lateral (select app_private.client_terms(c.workspace_id, c.id, today) as v offset 0) h
  left join lateral (select e.v from jsonb_array_elements(h.v) with ordinality e(v, n) order by coalesce(e.v->>'start' is null or (e.v->>'start')::date <= today, false) desc,
    case when e.v->>'start' is null or (e.v->>'start')::date <= today then e.n else -e.n end desc limit 1) t on true
  left join lateral (select app_private.f23_client_checkin_anchor(c.workspace_id, c.id) as anchor) x on true
  left join lateral (select jsonb_build_object('id', p.user_id, 'name', p.display_name, 'look', p.look) as coach from public.staff_profiles p where p.user_id = app_private.current_assigned_trainer(c.workspace_id, c.id)) k on true
  where c.id = any(p_ids) and c.deletion_state = 'active' and (p_workspace_id is null or c.workspace_id = p_workspace_id);
  return jsonb_build_object('status', 'ok', 'today', today, 'now', statement_timestamp(), 'rows', result);
end $$;
revoke all on function app_private.client_list_facts(uuid, uuid[]) from public, anon, authenticated, service_role;

drop function public.po_client_place(jsonb, uuid);
create function public.po_client_place(p_query jsonb, p_client uuid default null, p_page integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not app_private.po_client_question(p_query) or p_page not between 0 and 100000 then return jsonb_build_object('status', 'invalid_input'); end if;
  return app_private.client_list_place(p_query, p_client, p_page, null, auth.uid());
end $$;

create or replace function public.po_client_rows(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) > 100 then return jsonb_build_object('status', 'invalid_input'); end if;
  return app_private.client_list_facts(null, p_ids);
end $$;

-- A Workspace Owner of this gym, or the Platform Owner. A trainer has a list of their own and no door here.
create function app_private.owns_client_list(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_workspace_id is not null
    and coalesce(app_private.current_staff_role() in ('workspace_owner'::public.staff_role, 'platform_owner'::public.staff_role), false)
    and coalesce(app_private.has_workspace_access(p_workspace_id, 'coaching_work'), false)
$$;
revoke all on function app_private.owns_client_list(uuid) from public, anon, authenticated, service_role;

create function public.wo_client_place(p_workspace_id uuid, p_query jsonb, p_client uuid default null, p_page integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare asked jsonb; answer jsonb;
begin
  if not app_private.owns_client_list(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  -- The gym is the one the door was opened for. A question that names a gym itself is refused, not corrected.
  if not app_private.po_client_question(p_query) or p_page not between 0 and 100000 or p_query->'filters' ? 'workspaceIds' then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  asked := jsonb_set(p_query, '{filters,workspaceIds}', jsonb_build_array(p_workspace_id));
  answer := app_private.client_list_place(asked, p_client, p_page, p_workspace_id, auth.uid());
  -- The client's own page shows the code; an owner of the gym may see it, as in their directory.
  if jsonb_typeof(answer->'me') = 'object' then
    answer := jsonb_set(answer, '{me,code}', coalesce((select to_jsonb(c.client_code) from public.clients c where c.id = p_client and c.workspace_id = p_workspace_id), 'null'::jsonb));
  end if;
  return answer;
end $$;

create function public.wo_client_rows(p_workspace_id uuid, p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  if not app_private.owns_client_list(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) > 50 then return jsonb_build_object('status', 'invalid_input'); end if;
  return app_private.client_list_facts(p_workspace_id, p_ids);
end $$;

-- current_assigned_trainer's rule, once for the whole gym. Same names, same order, same count.
create or replace function public.staff_client_trainer_facets(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare trainer_facets jsonb; unassigned_count integer;
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with coached as materialized (
    select distinct on (a.client_id) a.client_id, a.trainer_user_id
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.client_id, a.assigned_at desc, a.id desc
  ), trainer_options as (
    select profile.user_id as id, profile.display_name from public.staff_profiles profile
    where profile.user_id in (select k.trainer_user_id from coached k join public.clients c on c.workspace_id = p_workspace_id and c.id = k.client_id)
      -- TP-PO-1 (TP-BG-02): a non-owner only ever gets their own facet.
      and (app_private.current_staff_role() in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role) or profile.user_id = auth.uid())
  )
  select coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'display_name', t.display_name) order by t.display_name, t.id) from trainer_options t), '[]'::jsonb),
    (select count(*)::integer from public.clients c where c.workspace_id = p_workspace_id and c.approval_state = 'approved' and c.deletion_state = 'active'
      and not exists (select 1 from coached k where k.client_id = c.id))
  into trainer_facets, unassigned_count;
  return jsonb_build_object('status', 'ok', 'trainers', trainer_facets, 'unassigned_count', unassigned_count);
end $$;

alter function public.po_client_place(jsonb, uuid, integer) owner to postgres;
alter function public.po_client_rows(uuid[]) owner to postgres;
alter function public.wo_client_place(uuid, jsonb, uuid, integer) owner to postgres;
alter function public.wo_client_rows(uuid, uuid[]) owner to postgres;
revoke all on function public.po_client_place(jsonb, uuid, integer), public.po_client_rows(uuid[]),
  public.wo_client_place(uuid, jsonb, uuid, integer), public.wo_client_rows(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.po_client_place(jsonb, uuid, integer), public.po_client_rows(uuid[]),
  public.wo_client_place(uuid, jsonb, uuid, integer), public.wo_client_rows(uuid, uuid[]) to authenticated;

notify pgrst, 'reload schema';
