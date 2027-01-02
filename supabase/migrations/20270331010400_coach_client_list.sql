-- T02-B R6: the coach's door on the one clients list (client_list_place, client_list_facts). Every client of the gym, no
-- colleague's name, no money. Answers are built from the keys named here, so a new key of the shared readers does not reach a
-- coach by itself. Needs app_private.is_active_coach_in (T02-A).
create function app_private.coach_reads_clients(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.is_active_coach_in(p_workspace_id, auth.uid())
    and coalesce(app_private.has_workspace_access(p_workspace_id, 'coaching_work'), false)
$$;
alter function app_private.coach_reads_clients(uuid) owner to postgres;
revoke all on function app_private.coach_reads_clients(uuid) from public, anon, authenticated, service_role;

-- The object with these keys and no others; a key it does not have stays away.
create function app_private.only_keys(p_object jsonb, p_keys text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p_object) e where e.key = any(p_keys)
$$;
alter function app_private.only_keys(jsonb, text[]) owner to postgres;
revoke all on function app_private.only_keys(jsonb, text[]) from public, anon, authenticated, service_role;

-- A subscription term without its price, payments or parts.
create function app_private.coach_term(p_term jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_term) = 'object' then
    app_private.only_keys(p_term, array['id', 'how', 'start', 'end', 'contract', 'freezes', 'was'])
    || jsonb_build_object('pack', app_private.only_keys(p_term->'pack', array['id', 'version', 'name', 'days', 'tier'])) end
$$;
alter function app_private.coach_term(jsonb) owner to postgres;
revoke all on function app_private.coach_term(jsonb) from public, anon, authenticated, service_role;

-- Weeks as a coach may see them. Who reviewed is never said: only whether it was me. A refusal and its reason are told for my
-- own report or my own client.
create function app_private.coach_weeks(p_workspace_id uuid, p_actor uuid, p_mine boolean, p_weeks jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app_private.only_keys(w.v, array['id', 'on', 'until', 'sent', 'seen'])
      || jsonb_build_object('by_me', coalesce(w.v->>'by' = p_actor::text, false))
      || coalesce((select jsonb_build_object('mark', f.state, 'why', f.reason) from app_private.checkin_followups f
        where f.workspace_id = p_workspace_id and f.assignment_id = (w.v->>'id')::uuid and (p_mine or f.reported_by = p_actor)), '{}'::jsonb)
    order by w.n), '[]'::jsonb)
  from jsonb_array_elements(p_weeks) with ordinality w(v, n)
$$;
alter function app_private.coach_weeks(uuid, uuid, boolean, jsonb) owner to postgres;
revoke all on function app_private.coach_weeks(uuid, uuid, boolean, jsonb) from public, anon, authenticated, service_role;

create function public.coach_client_place(p_workspace_id uuid, p_query jsonb, p_client uuid default null, p_page integer default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); asked jsonb; answer jsonb; mine_only jsonb;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  mine_only := p_query->'filters'->'trainerIds';
  -- The gym is the one the door was opened for, and the only coach a question may name is the one who asks.
  if not app_private.po_client_question(p_query) or p_page not between 0 and 100000 or p_query->'filters' ? 'workspaceIds'
    or coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false)
    or (mine_only is not null and mine_only not in ('[]'::jsonb, jsonb_build_array(actor))) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  asked := jsonb_set(p_query, '{filters,workspaceIds}', jsonb_build_array(p_workspace_id));
  answer := app_private.client_list_place(asked, p_client, p_page, p_workspace_id, actor);
  if answer->>'status' is distinct from 'ok' then return jsonb_build_object('status', answer->'status'); end if;
  return app_private.only_keys(answer, array['status', 'total', 'position', 'prev', 'next', 'cursors', 'page', 'start', 'after'])
    || jsonb_build_object('ws', p_workspace_id, 'as_of', statement_timestamp(), 'me', case when jsonb_typeof(answer->'me') = 'object' then
      app_private.only_keys(answer->'me', array['name', 'life']) || jsonb_build_object('code',
        (select c.client_code from public.clients c where c.id = p_client and c.workspace_id = p_workspace_id)) end)
    || case when answer ? 'clients' then jsonb_build_object('clients', (
      select coalesce(jsonb_agg(app_private.only_keys(r.v, array['clientId', 'workspaceId', 'workspaceName', 'platformUsername',
          'telegramUsername', 'firstName', 'lastName', 'lifecycleState', 'effectiveExpiry', 'remainingSeconds', 'elapsedSeconds',
          'resumptionDate', 'packageVersionId', 'packageName', 'packageTierRank', 'purchasedDuration', 'isAssignedToMe',
          'hasResponsibleTrainer', 'initialWorkoutDeliveredAt', 'initialNutritionDeliveredAt', 'joinedAt', 'urgency',
          'pendingActivation', 'urgencyKind', 'urgencyDueAt', 'urgencyRemainingSeconds', 'urgencySourceAssignmentId',
          'urgencySourceSubmissionId']) || jsonb_build_object('phone', c.phone_e164) order by r.n), '[]'::jsonb)
      from jsonb_array_elements(answer->'clients') with ordinality r(v, n)
      join public.clients c on c.workspace_id = p_workspace_id and c.id = (r.v->>'clientId')::uuid)) else '{}'::jsonb end;
end $$;

create function public.coach_client_rows(p_workspace_id uuid, p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); facts jsonb; rows jsonb;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) > 50 then return jsonb_build_object('status', 'invalid_input'); end if;
  facts := app_private.client_list_facts(p_workspace_id, p_ids);
  select coalesce(jsonb_agg(app_private.only_keys(r.v, array['id', 'from', 'ice', 'line'])
    || jsonb_build_object('mine', coalesce(r.v->'coach'->>'id' = actor::text, false),
      'assigned', jsonb_typeof(r.v->'coach') = 'object',
      'term', app_private.coach_term(r.v->'term'),
      'weeks', app_private.coach_weeks(p_workspace_id, actor, coalesce(r.v->'coach'->>'id' = actor::text, false), r.v->'weeks'))
    order by r.n), '[]'::jsonb)
    into rows
  from jsonb_array_elements(facts->'rows') with ordinality r(v, n);
  return app_private.only_keys(facts, array['status', 'today', 'now']) || jsonb_build_object('ws', p_workspace_id, 'rows', rows);
end $$;

alter function public.coach_client_place(uuid, jsonb, uuid, integer) owner to postgres;
alter function public.coach_client_rows(uuid, uuid[]) owner to postgres;
revoke all on function public.coach_client_place(uuid, jsonb, uuid, integer), public.coach_client_rows(uuid, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.coach_client_place(uuid, jsonb, uuid, integer), public.coach_client_rows(uuid, uuid[]) to authenticated;
notify pgrst, 'reload schema';
