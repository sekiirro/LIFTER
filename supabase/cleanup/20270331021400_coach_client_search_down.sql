-- The door exactly as 20270331010400 made it and 20270331021200 set it.
begin;
drop function public.coach_client_place(uuid, jsonb, uuid, integer, boolean);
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
alter function public.coach_client_place(uuid, jsonb, uuid, integer) owner to postgres;
revoke all on function public.coach_client_place(uuid, jsonb, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_client_place(uuid, jsonb, uuid, integer) to authenticated;
alter function public.coach_client_place(uuid, jsonb, uuid, integer) set enable_nestloop = off;
drop function app_private.coach_list_place(jsonb, uuid, integer, uuid, uuid, boolean);
drop function app_private.coach_client_match(uuid, jsonb);
drop function app_private.coach_search_entries(jsonb);
delete from supabase_migrations.schema_migrations where version = '20270331021400';
notify pgrst, 'reload schema';
commit;
