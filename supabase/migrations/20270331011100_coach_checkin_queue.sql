-- T02-B C1 and C4: the whole gym's waiting check-ins with the coach's own marked, and what became of one item. Same rule
-- as every number (20270331010600), so "mine" here is that number. No answers, no colleague's id or name.

create function public.coach_item_state(p_workspace_id uuid, p_kind text, p_ref uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  state text; client uuid; reviewer uuid; request record; own boolean;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('checkin', 'food') or p_ref is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_kind = 'checkin' then
    select a.client_id into client from public.form_assignments a
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.id = p_ref
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$';
    select t.actor_user_id into reviewer from app_private.workforce_checkin_transitions t
    where t.workspace_id = p_workspace_id and t.assignment_id = p_ref and t.status = 'Followed Up' limit 1;
    -- "open" is what the queue lists; set aside by a dispute is "gone".
    state := case when client is null then 'gone'
      when exists (select 1 from app_private.coach_checkin_gym(p_workspace_id, actor, false, p_ref)) then 'open'
      when reviewer = actor then 'done_by_me' when reviewer is not null then 'taken' else 'gone' end;
  else
    select q.client_id, q.status, q.prepared_at, q.resolved_by into request
    from public.food_replacement_requests q where q.workspace_id = p_workspace_id and q.id = p_ref;
    client := request.client_id;
    state := case when client is null then 'gone'
      when request.status = 'open' then case when request.prepared_at is null then 'open' else 'prepared' end
      when request.status in ('cancelled', 'stale_closed') then 'withdrawn'
      when request.resolved_by is distinct from actor then 'taken'
      when request.status = 'approved' then 'published' else 'declined' end;
  end if;
  own := client in (select app_private.coach_own_clients(p_workspace_id, actor));
  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'kind', p_kind, 'ref', p_ref, 'state', state,
    'client', client, 'mine', coalesce(own, false),
    -- One opened thing only (no list carries it): the coach's present right to a client's phone.
    'phone', (select c.phone_e164 from public.clients c where c.workspace_id = p_workspace_id and c.id = client));
end $$;

create function public.coach_checkin_queue(
  p_workspace_id uuid, p_scope text default 'gym', p_bands text[] default null, p_search text default null,
  p_after text default null, p_limit integer default 30, p_focus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  day_end timestamptz;
  bands text[] := coalesce(p_bands, array['late', 'today', 'later', 'undated']);
  needle text := nullif(btrim(app_private.normalize_search_text_v2(ltrim(btrim(coalesce(p_search, '')), '@'))), '');
  handle text := nullif(lower(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  after1 numeric; after2 numeric; after3 text;
  gym app_private.coach_item[]; own_items app_private.coach_item[]; unassigned uuid[];
  shown app_private.coach_item[]; matched app_private.coach_item[]; owed app_private.coach_item[];
  totals jsonb; rows jsonb; next_key text; ids uuid[];
  focus jsonb; focus_at integer; page_after text; focus_band text;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_scope is null or p_scope not in ('gym', 'mine') or cardinality(bands) = 0
    or not bands <@ array['late', 'today', 'later', 'undated']
    or p_limit is null or p_limit not between 1 and 30 or length(p_search) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_after is not null then
    begin
      after1 := split_part(p_after, '|', 1)::numeric;
      after2 := split_part(p_after, '|', 2)::numeric;
      after3 := split_part(p_after, '|', 3);
    exception when others then
      raise exception 'invalid_input' using errcode = '22023';
    end;
  end if;
  day_end := app_private.f23_cairo_date_start((sampled at time zone 'Africa/Cairo')::date + 1);

  select coalesce(array_agg(g.item), '{}'), coalesce(array_agg(g.item) filter (where g.mine), '{}'),
    coalesce(array_agg((g.item).ref) filter (where not g.assigned), '{}')
  into gym, own_items, unassigned
  from app_private.coach_checkin_gym(p_workspace_id, actor, false) g;

  with disputed as (
    select distinct d.assignment_id from app_private.workforce_checkin_disputes d
    left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
    where d.workspace_id = p_workspace_id and r.id is null
  ), mine_disputed as (
    select x.assignment_id from disputed x
    join public.form_assignments a on a.workspace_id = p_workspace_id and a.id = x.assignment_id
    left join lateral (select w.responsible_trainer_id, true as found from app_private.responsibility_windows w
      where w.workspace_id = p_workspace_id and w.task_kind = 'checkin' and w.task_id = x.assignment_id
      order by w.window_no desc limit 1) w on true
    where case when w.found then coalesce(w.responsible_trainer_id = actor, false)
      else a.client_id = any(array(select app_private.coach_own_clients(p_workspace_id, actor))) end
  )
  select jsonb_object_agg(s.scope, (select jsonb_object_agg(b, (
        select count(*) from unnest(case s.scope when 'gym' then gym else own_items end) i
        where app_private.coach_band(i.due_at, sampled, day_end) = b))
      from unnest(array['late', 'today', 'later', 'undated']) b)
    || jsonb_build_object('disputed', case s.scope when 'gym' then (select count(*) from disputed)
      else (select count(*) from mine_disputed) end))
  into totals from unnest(array['gym', 'mine']) s(scope);

  shown := array(select i from unnest(case p_scope when 'gym' then gym else own_items end) i
    where app_private.coach_band(i.due_at, sampled, day_end) = any(bands));
  matched := shown;
  if handle is not null then
    matched := array(
      select i from unnest(shown) i
      join public.clients c on c.workspace_id = p_workspace_id and c.id = i.client_id
      where (needle is not null and position(needle in app_private.normalize_search_text_v2(c.name)) > 0)
        or position(handle in lower(coalesce(c.username_normalized, ''))) > 0
        or position(handle in lower(coalesce(c.telegram_username, ''))) > 0);
  end if;

  if p_focus is not null then
    select s.n into focus_at from (
      select (k.item).ref as ref, row_number() over (order by k.k1, k.k2, k.k3) as n
      from app_private.coach_keys(matched, false) k) s where s.ref = p_focus;
    if focus_at > p_limit then
      select s.cursor into page_after from (
        select k.k1 || '|' || k.k2 || '|' || k.k3 as cursor, row_number() over (order by k.k1, k.k2, k.k3) as n
        from app_private.coach_keys(matched, false) k) s
      where s.n = ((focus_at - 1) / p_limit) * p_limit;
      if p_after is null then
        after1 := split_part(page_after, '|', 1)::numeric;
        after2 := split_part(page_after, '|', 2)::numeric;
        after3 := split_part(page_after, '|', 3);
      end if;
    end if;
    focus := jsonb_build_object('index', focus_at, 'page_after', page_after,
      'state', public.coach_item_state(p_workspace_id, 'checkin', p_focus)->'state');
    select app_private.coach_band(i.due_at, sampled, day_end) into focus_band from unnest(gym) i where i.ref = p_focus;
    if focus_band is not null then focus := focus || jsonb_build_object('band', focus_band); end if;
  end if;

  owed := array(select i from app_private.coach_work_items(p_workspace_id, actor) i);

  with page as materialized (
    select k.*, row_number() over (order by k.k1, k.k2, k.k3) as place
    from app_private.coach_keys(matched, false) k
    where after1 is null or (k.k1, k.k2, k.k3) > (after1, after2, after3)
    order by k.k1, k.k2, k.k3 limit p_limit + 1
  )
  select coalesce(jsonb_agg(
      app_private.coach_item_json(p_workspace_id, p.item, sampled, day_end) || jsonb_build_object(
        'client', (p.item).client_id,
        'mine', exists (select 1 from unnest(own_items) o where o.ref = (p.item).ref),
        'assigned', not (p.item).ref = any(unassigned),
        'submitted_at', (p.item).sent_at,
        'window_started_at', (p.item).began_at,
        'moved_at', case when (p.item).began_because = 'transfer' then (p.item).began_at end,
        -- Somebody else's to answer: a cover counts only once it is opened.
        'cover_candidate', not (p.item).ref = any(unassigned)
          and not exists (select 1 from unnest(own_items) o where o.ref = (p.item).ref)
          and (p.item).client_id <> all(array(select app_private.coach_own_clients(p_workspace_id, actor))),
        'rejected', (select jsonb_build_object('reason', f.reason, 'mine', f.reported_by = actor)
          from app_private.checkin_followups f
          where f.workspace_id = p_workspace_id and f.assignment_id = (p.item).ref and f.state = 'rejected'
            and (f.reported_by = actor
              or (p.item).client_id = any(array(select app_private.coach_own_clients(p_workspace_id, actor))))
          limit 1),
        'others', (select coalesce(jsonb_object_agg(o.kind, o.n), '{}'::jsonb) from (
          select i.kind, count(*) as n from unnest(owed) i
          where i.client_id = (p.item).client_id and not (i.kind = 'checkin' and i.ref = (p.item).ref)
          group by i.kind) o))
      order by p.place) filter (where p.place <= p_limit), '[]'::jsonb),
    coalesce(array_agg((p.item).client_id) filter (where p.place <= p_limit), '{}'),
    case when count(*) > p_limit then max(p.k1 || '|' || p.k2 || '|' || p.k3) filter (where p.place = p_limit) end
  into rows, ids, next_key from page p;

  return jsonb_build_object('status', 'ok', 'ws', p_workspace_id, 'as_of', sampled, 'scope', p_scope,
      'totals', totals, 'total', cardinality(shown), 'matched', cardinality(matched),
      'clients', app_private.coach_people_json(p_workspace_id, actor, ids), 'rows', rows, 'next', next_key)
    || case when focus is null then '{}'::jsonb else jsonb_build_object('focus', focus) end;
end $$;

alter function public.coach_item_state(uuid, text, uuid) owner to postgres;
alter function public.coach_checkin_queue(uuid, text, text[], text, text, integer, uuid) owner to postgres;
revoke all on function public.coach_item_state(uuid, text, uuid),
  public.coach_checkin_queue(uuid, text, text[], text, text, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.coach_item_state(uuid, text, uuid),
  public.coach_checkin_queue(uuid, text, text[], text, text, integer, uuid) to authenticated;
notify pgrst, 'reload schema';
