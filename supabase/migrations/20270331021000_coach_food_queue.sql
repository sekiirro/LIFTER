-- T02-B C2 and C3: the gym's open food requests with the coach's own marked, and one request on a press. A request
-- prepared either way (an added alternative, or a new main food from 20270331020000) is "prepared". No colleague's id
-- or name, no money. The words and values are made in the app from the snapshot names, as the planner makes them.

-- The snapshot entries one item and its alternatives need, out of a whole plan's map.
create function app_private.coach_food_item_map(p_map jsonb, p_item jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k.key, p_map -> k.key), '{}'::jsonb)
  from (
    select app_private.nutrition_snapshot_map_key(x->>'foodId', (x->>'foodVersion')::integer, x->'quantity'->'unit') as key
    from jsonb_array_elements(jsonb_build_array(p_item) || coalesce(p_item->'alternatives', '[]'::jsonb)) x
  ) k where p_map ? k.key
$$;

-- The name of the day an item sits in, as the planner names it. Null when the plan has one kind of day.
create function app_private.coach_food_day(p_document jsonb, p_item_id text) returns jsonb
language sql immutable set search_path = '' as $$
  select app_private.coach_names(t.kind->'name')
  from jsonb_array_elements(case when p_document->>'structure' is distinct from 'single_day'
      and jsonb_array_length(coalesce(p_document->'dayTypes', '[]'::jsonb)) > 1 then p_document->'days' else '[]'::jsonb end) d(day)
  join lateral jsonb_array_elements(p_document->'dayTypes') t(kind) on t.kind->>'id' = d.day->>'dayTypeId'
  where jsonb_path_exists(d.day, '$.meals[*].items[*] ? (@.id == $i)', jsonb_build_object('i', p_item_id))
  order by (d.day->>'dayIndex')::integer limit 1
$$;

-- The requested item in one published revision, with its meal's name. Null when it is not there.
create function app_private.coach_food_published(p_workspace_id uuid, p_revision_id uuid, p_item_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('item', i.item,
    'meal', app_private.coach_names(jsonb_path_query_first(c.document, '$.**.meals[*] ? (@.items[*].id == $i).name',
      jsonb_build_object('i', p_item_id))),
    'day', app_private.coach_food_day(c.document, p_item_id),
    'map', app_private.coach_food_item_map(c.snapshot_map, i.item))
  from public.nutrition_plan_version_contents c
  cross join lateral jsonb_path_query_first(c.document, '$.**.items[*] ? (@.id == $i)',
    jsonb_build_object('i', p_item_id)) i(item)
  where c.workspace_id = p_workspace_id and c.revision_id = p_revision_id and i.item is not null
$$;

create function app_private.coach_food_latest(p_workspace_id uuid, p_plan_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.plan_revisions r where r.workspace_id = p_workspace_id and r.plan_id = p_plan_id
  order by r.revision_number desc limit 1
$$;

-- What the draft holds for a prepared request. "changed": no longer what was prepared; "unreadable": cannot be shown.
create function app_private.coach_food_draft(p_workspace_id uuid, p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q public.food_replacement_requests%rowtype;
  change public.food_request_main_changes%rowtype;
  item jsonb; map jsonb; items jsonb; day jsonb;
begin
  select * into q from public.food_replacement_requests r where r.workspace_id = p_workspace_id and r.id = p_request;
  if not found or q.status <> 'open' or q.prepared_at is null then return null; end if;
  select jsonb_path_query_first(d.content, '$.**.items[*] ? (@.id == $i)', jsonb_build_object('i', q.item_id)),
    app_private.coach_food_day(d.content, q.item_id)
  into item, day from public.plan_drafts d where d.workspace_id = p_workspace_id and d.plan_id = q.plan_id;
  if item is null then return to_jsonb('changed'::text); end if;
  if q.prepared_kind = 'main' then
    select * into change from public.food_request_main_changes m
    where m.workspace_id = p_workspace_id and m.request_id = p_request;
    if not found then return to_jsonb('unreadable'::text); end if;
    if item is distinct from change.after_item then return to_jsonb('changed'::text); end if;
  elsif not exists (select 1 from jsonb_array_elements(coalesce(item->'alternatives', '[]'::jsonb)) a
      where a->>'id' = q.prepared_alternative_id::text) then
    return to_jsonb('changed'::text);
  end if;
  -- The food that leaves the options is described too: it rides along as one more item.
  items := jsonb_build_array(item) || case when change.outgoing is null then '[]'::jsonb
    else jsonb_build_array(change.outgoing - 'alternatives') end;
  begin
    map := app_private.nutrition_build_snapshot_map(jsonb_build_object('structure', 'single_day',
      'meals', jsonb_build_array(jsonb_build_object('items', items))));
  exception when others then
    return to_jsonb('unreadable'::text);
  end;
  return jsonb_build_object('kind', coalesce(q.prepared_kind, 'alternative'), 'item', item, 'map', map, 'day', day)
    || case when q.prepared_kind = 'main'
      then jsonb_build_object('old_kept', change.kept_old, 'outgoing', change.outgoing)
      else jsonb_build_object('alternative', q.prepared_alternative_id) end;
end $$;

create or replace function app_private.coach_food_json(p_workspace_id uuid, p_request uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'food', app_private.coach_names(coalesce(n.entry->'names', n.entry->'snapshot'->'names')),
      'request_text', q.request_text, 'asked_at', q.created_at,
      'state', case when q.prepared_at is null then 'open' else 'prepared' end,
      'plan_id', q.plan_id, 'item_id', q.item_id)
    || case when q.prepared_kind = 'main' then coalesce((
      select jsonb_build_object('prepared_food', app_private.coach_names(jsonb_build_object('ar', f.name_ar, 'en', f.name_en)))
      from public.food_request_main_changes m
      join public.food_versions f on f.food_id = m.food_id and f.version = m.food_version
      where m.workspace_id = q.workspace_id and m.request_id = q.id), '{}'::jsonb)
    when q.prepared_alternative_id is null then '{}'::jsonb else coalesce((
      select jsonb_build_object('prepared_food', app_private.coach_names(jsonb_build_object('ar', f.name_ar, 'en', f.name_en)))
      from public.plan_drafts d
      cross join lateral jsonb_path_query_first(d.content, '$.** ? (@.id == $a)',
        jsonb_build_object('a', q.prepared_alternative_id::text)) alt
      join public.food_versions f on f.food_id = (alt->>'foodId')::uuid and f.version = (alt->>'foodVersion')::integer
      where d.workspace_id = q.workspace_id and d.plan_id = q.plan_id), '{}'::jsonb) end
  from public.food_replacement_requests q
  left join lateral (
    select c.snapshot_map -> app_private.nutrition_snapshot_map_key(
        i.item->>'foodId', (i.item->>'foodVersion')::integer, i.item->'quantity'->'unit') as entry
    from public.nutrition_plan_version_contents c
    cross join lateral jsonb_path_query_first(c.document, '$.**.items[*] ? (@.id == $i)',
      jsonb_build_object('i', q.item_id)) i(item)
    where c.workspace_id = q.workspace_id and c.revision_id = q.plan_version_id and i.item is not null
  ) n on true
  where q.workspace_id = p_workspace_id and q.id = p_request
$$;

create function public.coach_food_queue(
  p_workspace_id uuid, p_scope text default 'gym', p_search text default null, p_after text default null,
  p_limit integer default 30, p_focus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  needle text := nullif(btrim(app_private.normalize_search_text_v2(ltrim(btrim(coalesce(p_search, '')), '@'))), '');
  handle text := nullif(lower(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  after1 numeric; after2 uuid;
  own_clients uuid[]; shown uuid[]; matched uuid[]; ids uuid[];
  totals jsonb; rows jsonb; next_key text; focus jsonb; focus_at integer; page_after text;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_scope is null or p_scope not in ('gym', 'mine') or p_limit is null or p_limit not between 1 and 30
    or length(p_search) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_after is not null then
    begin
      after1 := split_part(p_after, '|', 1)::numeric;
      after2 := split_part(p_after, '|', 2)::uuid;
    exception when others then
      raise exception 'invalid_input' using errcode = '22023';
    end;
  end if;
  own_clients := array(select c from app_private.coach_own_clients(p_workspace_id, actor) c);
  select jsonb_build_object('gym', count(*), 'mine', count(*) filter (where q.client_id = any(own_clients))),
    coalesce(array_agg(q.id) filter (where p_scope = 'gym' or q.client_id = any(own_clients)), '{}')
  into totals, shown
  from public.food_replacement_requests q where q.workspace_id = p_workspace_id and q.status = 'open';
  matched := shown;
  if handle is not null then
    matched := array(
      select q.id from public.food_replacement_requests q
      join public.clients c on c.workspace_id = q.workspace_id and c.id = q.client_id
      where q.workspace_id = p_workspace_id and q.id = any(shown) and (
        (needle is not null and (position(needle in app_private.normalize_search_text_v2(c.name)) > 0
          or position(needle in app_private.coach_food_search(p_workspace_id, q.id)) > 0))
        or position(handle in lower(coalesce(c.username_normalized, ''))) > 0
        or position(handle in lower(coalesce(c.telegram_username, ''))) > 0));
  end if;

  if p_focus is not null then
    select s.n into focus_at from (
      select q.id, row_number() over (order by extract(epoch from q.created_at), q.id) as n
      from public.food_replacement_requests q where q.workspace_id = p_workspace_id and q.id = any(matched)) s
    where s.id = p_focus;
    if focus_at > p_limit then
      select s.cursor into page_after from (
        select extract(epoch from q.created_at) || '|' || q.id as cursor,
          row_number() over (order by extract(epoch from q.created_at), q.id) as n
        from public.food_replacement_requests q where q.workspace_id = p_workspace_id and q.id = any(matched)) s
      where s.n = ((focus_at - 1) / p_limit) * p_limit;
      if p_after is null then
        after1 := split_part(page_after, '|', 1)::numeric;
        after2 := split_part(page_after, '|', 2)::uuid;
      end if;
    end if;
    focus := jsonb_build_object('index', focus_at, 'page_after', page_after,
      'state', public.coach_item_state(p_workspace_id, 'food', p_focus)->'state');
  end if;

  with page as materialized (
    select q.*, extract(epoch from q.created_at) as k1, row_number() over (order by extract(epoch from q.created_at), q.id) as place
    from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.id = any(matched)
      and (after1 is null or (extract(epoch from q.created_at), q.id) > (after1, after2))
    order by k1, q.id limit p_limit + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('ref', p.id, 'client', p.client_id, 'mine', p.client_id = any(own_clients),
        'asked_at', p.created_at, 'request_text', p.request_text, 'plan_id', p.plan_id, 'item_id', p.item_id,
        'state', case when p.prepared_at is null then 'open' else 'prepared' end,
        'prepared_kind', case when p.prepared_at is not null then coalesce(p.prepared_kind, 'alternative') end,
        'asked', asked.v,
        -- The published item the client asked about is no longer what the latest revision holds.
        'changed_since', (asked.v->'item') is distinct from (latest.v->'item'))
      order by p.place) filter (where p.place <= p_limit), '[]'::jsonb),
    coalesce(array_agg(p.client_id) filter (where p.place <= p_limit), '{}'),
    case when count(*) > p_limit then max(p.k1 || '|' || p.id) filter (where p.place = p_limit) end
  into rows, ids, next_key
  from page p
  left join lateral (select app_private.coach_food_published(p_workspace_id, p.plan_version_id, p.item_id) as v) asked on true
  left join lateral (select app_private.coach_food_published(p_workspace_id,
    app_private.coach_food_latest(p_workspace_id, p.plan_id), p.item_id) as v) latest on true;

  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'as_of', statement_timestamp(), 'scope', p_scope,
      'totals', totals, 'total', cardinality(shown), 'matched', cardinality(matched),
      'clients', app_private.coach_people_json(p_workspace_id, actor, ids), 'rows', rows, 'next', next_key)
    || case when focus is null then '{}'::jsonb else jsonb_build_object('focus', focus) end;
end $$;

create function public.coach_food_request(p_workspace_id uuid, p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  q public.food_replacement_requests%rowtype;
  what jsonb;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_request is null then raise exception 'invalid_input' using errcode = '22023'; end if;
  what := public.coach_item_state(p_workspace_id, 'food', p_request);
  select * into q from public.food_replacement_requests r where r.workspace_id = p_workspace_id and r.id = p_request;
  if not found then return what; end if;
  return what || jsonb_build_object(
    'clients', app_private.coach_people_json(p_workspace_id, actor, array[q.client_id]),
    -- One opened request only, never a list: the coach's present right to a client's phone.
    'phone', (select c.phone_e164 from public.clients c where c.workspace_id = p_workspace_id and c.id = q.client_id),
    'asked_at', q.created_at, 'request_text', q.request_text, 'plan_id', q.plan_id, 'item_id', q.item_id,
    'asked', app_private.coach_food_published(p_workspace_id, q.plan_version_id, q.item_id),
    'now', app_private.coach_food_published(p_workspace_id,
      app_private.coach_food_latest(p_workspace_id, q.plan_id), q.item_id),
    'draft', app_private.coach_food_draft(p_workspace_id, p_request));
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'app_private' and p.proname in ('coach_food_day', 'coach_food_item_map', 'coach_food_published', 'coach_food_latest',
        'coach_food_draft'))
      or (n.nspname = 'public' and p.proname in ('coach_food_queue', 'coach_food_request'))
  loop
    execute format('alter function %s owner to postgres', f.sig);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
