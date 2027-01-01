-- Undo 20270331020000_f23_main_food_change.sql
-- Open requests prepared the new way stay open and become unprepared; their drafts are not touched.
-- Closed ones keep their status. Their preparation columns are emptied, because the old check does
-- not allow them without an option id; the audit log keeps what happened.
-- Run it in one transaction.

begin;

lock table public.food_replacement_requests in access exclusive mode;

-- Closed rows are immutable to the guard, so it rests while the columns are emptied.
alter table public.food_replacement_requests disable trigger food_replacement_requests_guard_row;
update public.food_replacement_requests
  set prepared_draft_version = null, prepared_by = null, prepared_at = null, prepared_kind = null
  where prepared_kind = 'main';
alter table public.food_replacement_requests enable trigger food_replacement_requests_guard_row;

drop trigger f23_skip_replaced_choice on public.client_nutrition_alternative_selections;
drop function app_private.f23_skip_replaced_choice();
drop function public.prepare_main_food_change(uuid, uuid, integer, jsonb, boolean, boolean, text, boolean, bigint, bigint, uuid);
drop function app_private.f23_main_change_audit(uuid, text, public.food_replacement_requests, text, public.food_request_main_changes, jsonb, uuid);
drop function app_private.f23_main_change_met(jsonb, public.food_request_main_changes);

create or replace function app_private.f23_reconcile_food_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.food_replacement_requests%rowtype;
  v_path text[];
  v_next text;
  v_closed public.food_replacement_requests%rowtype;
begin
  perform pg_catalog.set_config('app.f23_food_request_write', 'on', true);
  for r in
    select q.* from public.food_replacement_requests q
    where q.workspace_id = new.workspace_id and q.plan_id = new.plan_id and q.status = 'open'
    order by q.created_at, q.id for update
  loop
    v_path := app_private.f23_nutrition_item_path(new.document, r.item_id);
    v_next := null;
    if v_path is null then
      v_next := 'stale_closed';
    elsif r.prepared_alternative_id is not null and exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(new.document #> (v_path || array['alternatives'])) = 'array'
          then new.document #> (v_path || array['alternatives']) else '[]'::jsonb end) a
      where a.value->>'id' = r.prepared_alternative_id
    ) then
      v_next := 'approved';
    end if;
    if v_next is not null then
      update public.food_replacement_requests q
      set status = v_next, resolved_at = clock_timestamp(), resolved_by = new.created_by
      where q.workspace_id = r.workspace_id and q.id = r.id
      returning * into v_closed;
      perform app_private.f23_food_request_audit(new.created_by,
        case v_next when 'approved' then 'progress.food_replacement_approved'
          else 'progress.food_replacement_stale_closed' end, v_closed, v_next);
    elsif r.prepared_alternative_id is not null then
      -- The trainer published a revision without the prepared alternative: the request is not
      -- satisfied yet, so clear the stale preparation and let it be prepared again.
      update public.food_replacement_requests q
      set prepared_alternative_id = null, prepared_draft_version = null, prepared_by = null, prepared_at = null
      where q.workspace_id = r.workspace_id and q.id = r.id;
    end if;
  end loop;
  perform pg_catalog.set_config('app.f23_food_request_write', '', true);
  return null;
end $$;
alter function app_private.f23_reconcile_food_requests() owner to postgres;
revoke all on function app_private.f23_reconcile_food_requests()
  from public, anon, authenticated, service_role;

create or replace function public.approve_food_replacement_request(
  p_request_id uuid,
  p_food_id uuid,
  p_food_version integer,
  p_quantity jsonb,
  p_replace_alternative_id text,
  p_expected_draft_version bigint,
  p_operation_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  v_request public.food_replacement_requests%rowtype;
  v_draft public.plan_drafts%rowtype;
  v_path text[];
  v_item jsonb;
  v_alts jsonb;
  v_next_alts jsonb;
  v_alt jsonb;
  v_alt_id text;
  v_doc jsonb;
  v_new_version bigint;
begin
  if actor is null or p_request_id is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select q.* into v_request from public.food_replacement_requests q where q.id = p_request_id;
  if not found or not app_private.has_workspace_access(v_request.workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_food_id is null or p_food_version is null or p_food_version < 1 or p_quantity is null
    or jsonb_typeof(p_quantity) <> 'object' or p_operation_key is null
    or p_expected_draft_version is null or p_expected_draft_version < 1 then
    return '{"status":"invalid"}'::jsonb;
  end if;
  select q.* into v_request from public.food_replacement_requests q
  where q.workspace_id = v_request.workspace_id and q.id = p_request_id for update;
  v_alt_id := app_private.f23_derived_uuid_v4('f23-food-replacement:' || p_request_id || ':' || p_operation_key);
  -- Exact replay of the same approval: report the draft already prepared.
  if v_request.status = 'open' and v_request.prepared_alternative_id = v_alt_id then
    return jsonb_build_object('status', 'prepared', 'draft_version', v_request.prepared_draft_version,
      'alternative_id', v_alt_id, 'replay', true);
  end if;
  if v_request.status <> 'open' then
    return jsonb_build_object('status', 'not_open');
  end if;
  if v_request.prepared_alternative_id is not null then
    return jsonb_build_object('status', 'already_prepared');
  end if;

  select d.* into v_draft from public.plan_drafts d
  where d.workspace_id = v_request.workspace_id and d.plan_id = v_request.plan_id for update;
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  if v_draft.draft_version <> p_expected_draft_version then
    return jsonb_build_object('status', 'stale_version', 'draft_version', v_draft.draft_version);
  end if;

  v_path := app_private.f23_nutrition_item_path(v_draft.content, v_request.item_id);
  if v_path is null then
    return '{"status":"target_missing"}'::jsonb;
  end if;
  v_item := v_draft.content #> v_path;
  v_alts := case when jsonb_typeof(v_item->'alternatives') = 'array' then v_item->'alternatives' else '[]'::jsonb end;
  v_alt := jsonb_build_object('id', v_alt_id, 'foodId', p_food_id::text,
    'foodVersion', p_food_version, 'quantity', p_quantity);

  if p_replace_alternative_id is null then
    -- FR-023: never exceed the cap, even temporarily.
    if jsonb_array_length(v_alts) >= 3 then
      return '{"status":"cap_reached"}'::jsonb;
    end if;
    v_next_alts := v_alts || jsonb_build_array(v_alt);
  else
    if not exists (select 1 from jsonb_array_elements(v_alts) a where a.value->>'id' = p_replace_alternative_id) then
      return '{"status":"invalid_replace"}'::jsonb;
    end if;
    select jsonb_agg(case when a.value->>'id' = p_replace_alternative_id then v_alt else a.value end
      order by a.ord) into v_next_alts
    from jsonb_array_elements(v_alts) with ordinality as a(value, ord);
  end if;
  if jsonb_array_length(v_next_alts) > 3 then
    return '{"status":"cap_reached"}'::jsonb;
  end if;
  v_doc := jsonb_set(v_draft.content, v_path || array['alternatives'], v_next_alts);

  -- F18 owns document validity (units, food versions, unique ids); a rejection leaves the draft untouched.
  begin
    perform app_private.nutrition_validate_document(v_doc);
    perform app_private.nutrition_build_snapshot_map(v_doc);
  exception when sqlstate '22023' then
    return '{"status":"invalid_alternative"}'::jsonb;
  end;

  -- F19 draft CAS and operation-key idempotency; staff authorization is re-checked there too.
  v_new_version := public.save_plan_draft(v_request.plan_id, p_expected_draft_version, v_doc, p_operation_key);

  perform pg_catalog.set_config('app.f23_food_request_write', 'on', true);
  update public.food_replacement_requests q
  set prepared_alternative_id = v_alt_id, prepared_draft_version = v_new_version,
      prepared_by = actor, prepared_at = clock_timestamp()
  where q.workspace_id = v_request.workspace_id and q.id = v_request.id
  returning * into v_request;
  perform app_private.f23_food_request_audit(actor, 'progress.food_replacement_prepared', v_request, 'draft_prepared');
  perform pg_catalog.set_config('app.f23_food_request_write', '', true);
  return jsonb_build_object('status', 'prepared', 'draft_version', v_new_version, 'alternative_id', v_alt_id);
end $$;
alter function public.approve_food_replacement_request(uuid, uuid, integer, jsonb, text, bigint, uuid) owner to postgres;
revoke all on function public.approve_food_replacement_request(uuid, uuid, integer, jsonb, text, bigint, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.approve_food_replacement_request(uuid, uuid, integer, jsonb, text, bigint, uuid) to authenticated;

create or replace function public.cancel_food_replacement_request(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); v_request public.food_replacement_requests%rowtype;
begin
  if actor is null or p_request_id is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select q.* into v_request from public.food_replacement_requests q where q.id = p_request_id;
  -- Another client's (or workspace's) request is indistinguishable from a missing one.
  if not found or not exists (
    select 1 from public.clients c
    where c.workspace_id = v_request.workspace_id and c.id = v_request.client_id
      and c.auth_user_id = actor and c.approval_state = 'approved' and c.deactivated_at is null
  ) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select q.* into v_request from public.food_replacement_requests q
  where q.workspace_id = v_request.workspace_id and q.id = p_request_id for update;
  if v_request.status <> 'open' then
    return jsonb_build_object('status', 'not_open');
  end if;
  -- B1: once a trainer approved (a draft carries the alternative) the client cannot withdraw it.
  if v_request.prepared_alternative_id is not null then
    return jsonb_build_object('status', 'already_prepared');
  end if;
  perform pg_catalog.set_config('app.f23_food_request_write', 'on', true);
  update public.food_replacement_requests q
  set status = 'cancelled', resolved_at = clock_timestamp(), resolved_by = actor
  where q.workspace_id = v_request.workspace_id and q.id = v_request.id
  returning * into v_request;
  perform app_private.f23_food_request_audit(actor, 'progress.food_replacement_cancelled', v_request, 'cancelled');
  perform pg_catalog.set_config('app.f23_food_request_write', '', true);
  return jsonb_build_object('status', 'cancelled');
end $$;
alter function public.cancel_food_replacement_request(uuid) owner to postgres;
revoke all on function public.cancel_food_replacement_request(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.cancel_food_replacement_request(uuid) to authenticated;

drop table public.food_request_main_changes;
drop function app_private.f23_guard_main_change();

alter table public.food_replacement_requests drop constraint food_replacement_requests_check1;
alter table public.food_replacement_requests add constraint food_replacement_requests_check1 check (
  (prepared_alternative_id is null) = (prepared_at is null)
  and (prepared_alternative_id is null) = (prepared_by is null)
  and (prepared_alternative_id is null) = (prepared_draft_version is null)
);
alter table public.food_replacement_requests drop column prepared_kind;

delete from supabase_migrations.schema_migrations where version = '20270331020000';
notify pgrst, 'reload schema';

commit;
