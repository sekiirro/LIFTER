-- T02-F (private): a coach answers a client's food request by changing the item's main food.
-- The old main food becomes the first option. The intention is recorded on the request and in a
-- coach-only table; publishing closes the request only when the published item has that food.
-- Undo: supabase/cleanup/20270331020000_f23_main_food_change_down.sql

alter table public.food_replacement_requests
  add column prepared_kind text
  constraint food_replacement_requests_prepared_kind_check check (prepared_kind is null or prepared_kind = 'main');

-- The preparation check was never named. Make sure the name Postgres gave it is the one replaced.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint c
    where c.conrelid = 'public.food_replacement_requests'::regclass
      and c.conname = 'food_replacement_requests_check1'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%prepared_by%'
  ) then
    raise exception 'f23_prepared_check_not_found';
  end if;
end $$;
alter table public.food_replacement_requests drop constraint food_replacement_requests_check1;
alter table public.food_replacement_requests add constraint food_replacement_requests_check1 check (
  pg_catalog.num_nonnulls(prepared_at, prepared_by, prepared_draft_version) in (0, 3)
  and (prepared_at is not null) = (prepared_alternative_id is not null or prepared_kind is not null)
  and pg_catalog.num_nonnulls(prepared_alternative_id, prepared_kind) <= 1
);

-- The foods stand apart from the request row: the client reads that row, and must not learn an
-- unpublished food from it.
create table public.food_request_main_changes (
  workspace_id uuid not null,
  request_id uuid not null,
  plan_id uuid not null,
  item_id text not null,
  before_item jsonb not null check (jsonb_typeof(before_item) = 'object'),
  after_item jsonb not null check (jsonb_typeof(after_item) = 'object'),
  food_id uuid not null,
  food_version integer not null check (food_version > 0),
  quantity jsonb not null check (jsonb_typeof(quantity) = 'object'),
  outgoing jsonb check (outgoing is null or jsonb_typeof(outgoing) = 'object'),
  kept_old boolean not null,
  draft_version bigint not null check (draft_version > 0),
  operation_key uuid not null,
  fingerprint bytea not null,
  prepared_by uuid not null references auth.users(id) on delete restrict,
  prepared_at timestamptz not null check (isfinite(prepared_at)),
  primary key (request_id),
  foreign key (workspace_id, request_id)
    references public.food_replacement_requests(workspace_id, id) on delete restrict,
  foreign key (workspace_id, plan_id) references public.plan_roots(workspace_id, id) on delete restrict
);

-- Written only by the definer functions; a closed request's row is history.
create function app_private.f23_guard_main_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_catalog.current_setting('app.f23_food_request_write', true) is distinct from 'on' then
    raise exception 'food_replacement_direct_dml_denied' using errcode = '23514';
  end if;
  if tg_op = 'TRUNCATE' then
    raise exception 'food_replacement_history_immutable' using errcode = '23514';
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    if not exists (
      select 1 from public.food_replacement_requests q where q.id = old.request_id and q.status = 'open'
    ) then
      raise exception 'food_replacement_closed_immutable' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
alter function app_private.f23_guard_main_change() owner to postgres;
revoke all on function app_private.f23_guard_main_change()
  from public, anon, authenticated, service_role;

create trigger food_request_main_changes_guard_row
  before insert or update or delete on public.food_request_main_changes
  for each row execute function app_private.f23_guard_main_change();
create trigger food_request_main_changes_guard_truncate
  before truncate on public.food_request_main_changes
  for each statement execute function app_private.f23_guard_main_change();

alter table public.food_request_main_changes enable row level security;
alter table public.food_request_main_changes force row level security;

create policy food_request_main_changes_staff_read on public.food_request_main_changes
  for select to authenticated
  using ((select app_private.has_workspace_access(workspace_id, 'coaching_work')));

revoke all on public.food_request_main_changes from public, anon, authenticated, service_role;
grant select on public.food_request_main_changes to authenticated;

comment on table public.food_request_main_changes is
  'T02-F: what a coach prepared when answering a food request with a new main food. Coaches of the gym only.';

-- The one place that says when a published document has met the change. The food alone counts: the
-- coach may still adjust the amount or take a newer version of that food.
create function app_private.f23_main_change_met(p_document jsonb, p_change public.food_request_main_changes)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    (p_document #> app_private.f23_nutrition_item_path(p_document, p_change.item_id))->>'foodId'
      = p_change.food_id::text, false)
$$;
alter function app_private.f23_main_change_met(jsonb, public.food_request_main_changes) owner to postgres;
revoke all on function app_private.f23_main_change_met(jsonb, public.food_request_main_changes)
  from public, anon, authenticated, service_role;

-- The closing entry of such a request: what was prepared and what was published. Ids and numbers only.
create function app_private.f23_main_change_audit(
  p_actor uuid, p_action text, p_request public.food_replacement_requests, p_outcome text,
  p_change public.food_request_main_changes, p_document jsonb, p_revision_id uuid
) returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  select p_actor, p_action, 'food_replacement_requests', p_request.id, p_request.workspace_id,
    jsonb_build_object('client_id', p_request.client_id, 'plan_id', p_request.plan_id,
      'revision_id', p_request.plan_version_id, 'item_id', p_request.item_id, 'outcome', p_outcome,
      'published_revision_id', p_revision_id,
      'prepared', jsonb_build_object('food_id', p_change.food_id, 'food_version', p_change.food_version,
        'quantity', p_change.quantity->>'value'),
      'published', case when found.item is null then null else
        jsonb_build_object('food_id', found.item->>'foodId',
          'food_version', (found.item->>'foodVersion')::integer,
          'quantity', found.item->'quantity'->>'value') end)
  from (select p_document #> app_private.f23_nutrition_item_path(p_document, p_request.item_id) as item) found;
$$;
alter function app_private.f23_main_change_audit(uuid, text, public.food_replacement_requests, text, public.food_request_main_changes, jsonb, uuid) owner to postgres;
revoke all on function app_private.f23_main_change_audit(uuid, text, public.food_replacement_requests, text, public.food_request_main_changes, jsonb, uuid)
  from public, anon, authenticated, service_role;

-- A choice the client made before must not stand in front of the new main food. Only the publisher's
-- carry-over is left out: a choice people make themselves has created_by = themselves.
create function app_private.f23_skip_replaced_choice() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.created_by is distinct from (select auth.uid())
    and (new.plan_version_id::text || ':' || new.item_id) = any (pg_catalog.string_to_array(
      coalesce(pg_catalog.current_setting('app.f23_main_change_items', true), ''), ' ')) then
    return null;
  end if;
  return new;
end $$;
alter function app_private.f23_skip_replaced_choice() owner to postgres;
revoke all on function app_private.f23_skip_replaced_choice()
  from public, anon, authenticated, service_role;

create trigger f23_skip_replaced_choice
  before insert on public.client_nutrition_alternative_selections
  for each row execute function app_private.f23_skip_replaced_choice();

-- Prepares the F19 draft with the new main food. Never publishes.
create function public.prepare_main_food_change(
  p_request_id uuid,
  p_food_id uuid,
  p_food_version integer,
  p_quantity jsonb,
  p_keep_old boolean,
  p_keep_note boolean,
  p_expected_outgoing text,
  p_again boolean,
  p_expected_draft_version bigint,
  p_expected_published_version bigint,
  p_operation_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  v_request public.food_replacement_requests%rowtype;
  v_change public.food_request_main_changes%rowtype;
  v_has_change boolean;
  v_has_draft boolean;
  v_draft public.plan_drafts%rowtype;
  v_fingerprint bytea;
  v_published bigint;
  v_path text[];
  v_item jsonb;
  v_base jsonb;
  v_options jsonb;
  v_next jsonb;
  v_after jsonb;
  v_outgoing jsonb;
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
  if p_food_id is null or p_food_version is null or p_food_version < 1
    or p_keep_old is null or p_keep_note is null or p_again is null or p_operation_key is null
    or p_expected_draft_version is null or p_expected_draft_version < 1
    or p_expected_published_version is null or p_expected_published_version < 0
    or p_quantity is null or jsonb_typeof(p_quantity) <> 'object'
    or jsonb_typeof(p_quantity->'value') is distinct from 'string'
    or p_quantity - array['value', 'unit'] <> '{}'::jsonb then
    return '{"status":"invalid"}'::jsonb;
  end if;
  -- No new keys reach the plan's content.
  if jsonb_typeof(p_quantity->'unit') = 'object'
    and (p_quantity->'unit') - array['kind', 'value', 'unitKey'] <> '{}'::jsonb then
    return '{"status":"invalid"}'::jsonb;
  end if;
  -- Locked in the order publishing locks: plan, draft, request. The other way round the two could wait
  -- for each other for ever.
  perform 1 from public.plan_roots p
  where p.workspace_id = v_request.workspace_id and p.id = v_request.plan_id for key share;
  select d.* into v_draft from public.plan_drafts d
  where d.workspace_id = v_request.workspace_id and d.plan_id = v_request.plan_id for update;
  v_has_draft := found;
  select q.* into v_request from public.food_replacement_requests q
  where q.workspace_id = v_request.workspace_id and q.id = p_request_id for update;
  select c.* into v_change from public.food_request_main_changes c where c.request_id = p_request_id;
  v_has_change := found;
  v_fingerprint := extensions.digest(convert_to(jsonb_build_array(p_food_id, p_food_version, p_quantity,
    p_keep_old, p_keep_note, p_expected_outgoing, p_again, p_expected_draft_version,
    p_expected_published_version)::text, 'UTF8'), 'sha256');
  -- Exact replay: the stored answer, so a lost reply can be retried.
  if v_request.status = 'open' and v_request.prepared_kind = 'main' and v_has_change
    and v_change.operation_key = p_operation_key and v_change.prepared_by = actor then
    if v_change.fingerprint <> v_fingerprint then
      return '{"status":"key_conflict"}'::jsonb;
    end if;
    return jsonb_build_object('status', 'prepared', 'draft_version', v_change.draft_version,
      'outgoing', v_change.outgoing, 'replay', true);
  end if;
  if v_request.status <> 'open' then
    return '{"status":"not_open"}'::jsonb;
  end if;
  -- The old way has no record of the item before, so it cannot be done again from there.
  if v_request.prepared_alternative_id is not null or (v_request.prepared_kind is not null and not p_again) then
    return '{"status":"already_prepared"}'::jsonb;
  end if;

  if not v_has_draft then return '{"status":"unavailable"}'::jsonb; end if;
  -- Read under the draft lock, which a publication holds until it commits.
  select coalesce(max(r.revision_number), 0) into v_published from public.plan_revisions r
  where r.workspace_id = v_request.workspace_id and r.plan_id = v_request.plan_id;
  if v_draft.draft_version <> p_expected_draft_version or v_published <> p_expected_published_version then
    return jsonb_build_object('status', 'stale_version', 'draft_version', v_draft.draft_version);
  end if;

  v_path := app_private.f23_nutrition_item_path(v_draft.content, v_request.item_id);
  if v_path is null then
    return '{"status":"target_missing"}'::jsonb;
  end if;
  v_item := v_draft.content #> v_path;
  v_base := v_item;
  if v_request.prepared_kind = 'main' then
    -- A second choice starts from the item before the first, so a food that never reached the
    -- client does not turn into an option.
    if not v_has_change or v_item is distinct from v_change.after_item then
      return '{"status":"changed_since"}'::jsonb;
    end if;
    v_base := v_change.before_item;
  end if;
  if lower(v_base->>'foodId') = p_food_id::text then
    return '{"status":"same_food"}'::jsonb;
  end if;

  v_options := case when jsonb_typeof(v_base->'alternatives') = 'array' then v_base->'alternatives' else '[]'::jsonb end;
  select coalesce(jsonb_agg(a.value order by a.ord), '[]'::jsonb) into v_next
  from jsonb_array_elements(v_options) with ordinality as a(value, ord)
  where lower(a.value->>'foodId') is distinct from p_food_id::text
    -- The old food stands once, first, or goes completely: never a second time among the options.
    and lower(a.value->>'foodId') is distinct from lower(v_base->>'foodId');
  if p_keep_old then
    v_next := jsonb_build_array(jsonb_build_object(
      'id', app_private.f23_derived_uuid_v4('f23-main-food:' || p_request_id || ':' || p_operation_key),
      'foodId', v_base->'foodId', 'foodVersion', v_base->'foodVersion',
      'quantity', v_base->'quantity')) || v_next;
  end if;
  -- Only one food can be named as leaving, so an item already over the cap is not touched.
  if jsonb_array_length(v_next) > 4 then
    return '{"status":"invalid"}'::jsonb;
  end if;
  if jsonb_array_length(v_next) > 3 then
    v_outgoing := v_next->3;
    v_next := v_next - 3;
    if v_outgoing->>'id' is distinct from p_expected_outgoing then
      return jsonb_build_object('status', 'confirm_outgoing', 'outgoing', v_outgoing);
    end if;
  end if;

  v_after := v_base || jsonb_build_object('foodId', p_food_id::text, 'foodVersion', p_food_version,
    'quantity', p_quantity, 'alternatives', v_next);
  if not p_keep_note and v_base ? 'note' then
    v_after := v_after || '{"note":null}'::jsonb;
  end if;
  v_doc := jsonb_set(v_draft.content, v_path, v_after);

  begin
    perform app_private.nutrition_validate_document(v_doc);
    perform app_private.nutrition_build_snapshot_map(v_doc);
  exception when sqlstate '22023' then
    return '{"status":"invalid_food"}'::jsonb;
  end;

  begin
    v_new_version := public.save_plan_draft(v_request.plan_id, p_expected_draft_version, v_doc, p_operation_key);
  exception when unique_violation then
    if sqlerrm <> 'key_conflict' then raise; end if;
    return '{"status":"key_conflict"}'::jsonb;
  end;

  perform pg_catalog.set_config('app.f23_food_request_write', 'on', true);
  insert into public.food_request_main_changes as c (
    workspace_id, request_id, plan_id, item_id, before_item, after_item, food_id, food_version,
    quantity, outgoing, kept_old, draft_version, operation_key, fingerprint, prepared_by, prepared_at
  ) values (
    v_request.workspace_id, v_request.id, v_request.plan_id, v_request.item_id, v_base, v_after,
    p_food_id, p_food_version, p_quantity, v_outgoing, p_keep_old, v_new_version, p_operation_key,
    v_fingerprint, actor, clock_timestamp()
  )
  on conflict (request_id) do update set
    before_item = excluded.before_item, after_item = excluded.after_item, food_id = excluded.food_id,
    food_version = excluded.food_version, quantity = excluded.quantity, outgoing = excluded.outgoing,
    kept_old = excluded.kept_old, draft_version = excluded.draft_version,
    operation_key = excluded.operation_key, fingerprint = excluded.fingerprint,
    prepared_by = excluded.prepared_by, prepared_at = excluded.prepared_at;
  update public.food_replacement_requests q
  set prepared_kind = 'main', prepared_draft_version = v_new_version,
      prepared_by = actor, prepared_at = clock_timestamp()
  where q.workspace_id = v_request.workspace_id and q.id = v_request.id
  returning * into v_request;
  perform app_private.f23_food_request_audit(actor, 'progress.food_replacement_prepared', v_request, 'main_prepared');
  perform pg_catalog.set_config('app.f23_food_request_write', '', true);
  return jsonb_build_object('status', 'prepared', 'draft_version', v_new_version,
    'outgoing', v_outgoing, 'replay', false);
end $$;
alter function public.prepare_main_food_change(uuid, uuid, integer, jsonb, boolean, boolean, text, boolean, bigint, bigint, uuid) owner to postgres;
revoke all on function public.prepare_main_food_change(uuid, uuid, integer, jsonb, boolean, boolean, text, boolean, bigint, bigint, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.prepare_main_food_change(uuid, uuid, integer, jsonb, boolean, boolean, text, boolean, bigint, bigint, uuid)
  to authenticated;

-- Publishing: today's text plus the branch for a recorded main-food intention.
create or replace function app_private.f23_reconcile_food_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.food_replacement_requests%rowtype;
  v_path text[];
  v_next text;
  v_closed public.food_replacement_requests%rowtype;
  v_change public.food_request_main_changes%rowtype;
  v_replaced text[] := '{}';
begin
  -- Emptied first: a second publication in one transaction must not see the first one's items.
  perform pg_catalog.set_config('app.f23_main_change_items', '', true);
  perform pg_catalog.set_config('app.f23_food_request_write', 'on', true);
  for r in
    select q.* from public.food_replacement_requests q
    where q.workspace_id = new.workspace_id and q.plan_id = new.plan_id and q.status = 'open'
    order by q.created_at, q.id for update
  loop
    v_path := app_private.f23_nutrition_item_path(new.document, r.item_id);
    v_next := null;
    if r.prepared_kind = 'main' then
      select c.* into v_change from public.food_request_main_changes c where c.request_id = r.id;
    end if;
    if v_path is null then
      v_next := 'stale_closed';
    elsif r.prepared_alternative_id is not null and exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(new.document #> (v_path || array['alternatives'])) = 'array'
          then new.document #> (v_path || array['alternatives']) else '[]'::jsonb end) a
      where a.value->>'id' = r.prepared_alternative_id
    ) then
      v_next := 'approved';
    elsif r.prepared_kind = 'main' and app_private.f23_main_change_met(new.document, v_change) then
      v_next := 'approved';
      v_replaced := v_replaced || (new.revision_id::text || ':' || r.item_id);
    end if;
    if v_next is not null then
      update public.food_replacement_requests q
      set status = v_next, resolved_at = clock_timestamp(), resolved_by = new.created_by
      where q.workspace_id = r.workspace_id and q.id = r.id
      returning * into v_closed;
      if r.prepared_kind = 'main' then
        perform app_private.f23_main_change_audit(new.created_by,
          case v_next when 'approved' then 'progress.food_replacement_approved'
            else 'progress.food_replacement_stale_closed' end, v_closed, v_next,
          v_change, new.document, new.revision_id);
      else
        perform app_private.f23_food_request_audit(new.created_by,
          case v_next when 'approved' then 'progress.food_replacement_approved'
            else 'progress.food_replacement_stale_closed' end, v_closed, v_next);
      end if;
    elsif r.prepared_alternative_id is not null then
      -- The trainer published a revision without the prepared alternative: the request is not
      -- satisfied yet, so clear the stale preparation and let it be prepared again.
      update public.food_replacement_requests q
      set prepared_alternative_id = null, prepared_draft_version = null, prepared_by = null, prepared_at = null
      where q.workspace_id = r.workspace_id and q.id = r.id;
    elsif r.prepared_kind = 'main' then
      -- The row goes first, while the request is still open for the guard.
      delete from public.food_request_main_changes c where c.request_id = r.id;
      update public.food_replacement_requests q
      set prepared_kind = null, prepared_draft_version = null, prepared_by = null, prepared_at = null
      where q.workspace_id = r.workspace_id and q.id = r.id;
    end if;
  end loop;
  perform pg_catalog.set_config('app.f23_food_request_write', '', true);
  -- Read by the choice trigger when the publishing function carries choices, right after this.
  perform pg_catalog.set_config('app.f23_main_change_items', pg_catalog.array_to_string(v_replaced, ' '), true);
  return null;
end $$;
alter function app_private.f23_reconcile_food_requests() owner to postgres;
revoke all on function app_private.f23_reconcile_food_requests()
  from public, anon, authenticated, service_role;

-- The old way: today's text, but a request prepared the new way counts as prepared too.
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
  if v_request.prepared_alternative_id is not null or v_request.prepared_kind is not null then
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
  if v_request.prepared_alternative_id is not null or v_request.prepared_kind is not null then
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

notify pgrst, 'reload schema';
