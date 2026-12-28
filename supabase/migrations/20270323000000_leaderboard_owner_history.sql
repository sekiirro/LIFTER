-- The Platform Owner's leaderboard: every month, the rule behind each place, who is not ranked and why, and one look
-- across all workspaces. Ranking, eligibility, opt-out, incumbent protection and approval keep their rules; the
-- client, trainer, sales and workspace owner reads are untouched. No score, answer or weight is stored or returned.

-- What put a place above the next one, written while the month is prepared. Older rows stay null: it was never kept.
alter table public.leaderboard_entries
  add column ahead_by text
  constraint leaderboard_entries_ahead_by_check
  check (ahead_by in ('score', 'adherence', 'date', 'registration', 'kept'));

-- Who was not ranked when the month was prepared, as [{"client_id","reason","days"}]. Null: not kept.
alter table public.leaderboard_publications
  add column left_out jsonb
  constraint leaderboard_publications_left_out_check
  check (left_out is null or jsonb_typeof(left_out) = 'array');

-- The first five who may be shown, in order: the same people `f24_public_entries` names, without walking the rest.
create function app_private.f24_first_five(ws uuid, pid uuid)
returns table (client_id uuid, username text)
language sql stable security definer set search_path = ''
as $$
  select e.client_id, v.username
  from public.leaderboard_entries e
  cross join lateral (select app_private.f24_visible_username(e.workspace_id, e.client_id) as username) v
  where e.workspace_id = ws and e.publication_id = pid and v.username is not null
  order by e.rank
  limit 5
$$;
alter function app_private.f24_first_five(uuid, uuid) owner to postgres;
revoke all on function app_private.f24_first_five(uuid, uuid) from public, anon, authenticated, service_role;

drop function public.create_leaderboard_candidate(uuid, uuid[], uuid);
create function public.create_leaderboard_candidate(
  p_workspace_id uuid, p_client_ids uuid[], p_operation_key uuid,
  p_ahead_by text[] default null, p_left_out jsonb default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := auth.uid(); today date := app_private.f24_cairo_today();
  existing public.leaderboard_publications%rowtype; pid uuid; n integer; i integer;
begin
  if actor is null or not app_private.is_platform_owner() then
    return '{"status":"not_permitted"}'::jsonb;
  end if;
  if p_workspace_id is null or p_operation_key is null or p_client_ids is null
    or not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f24-leaderboard:'||p_workspace_id::text, 0));
  select * into existing from public.leaderboard_publications p
    where p.workspace_id=p_workspace_id and p.operation_key=p_operation_key;
  if found then
    return jsonb_build_object('status', 'replayed', 'publication_id', existing.id);
  end if;
  if not app_private.workspace_feature_enabled(p_workspace_id, 'leaderboard') then
    return '{"status":"feature_disabled"}'::jsonb;
  end if;
  n := coalesce(cardinality(p_client_ids), 0);
  if n < 1 or n > 5000 or exists(select 1 from unnest(p_client_ids) x where x is null)
    or (select count(distinct x) from unnest(p_client_ids) x) <> n then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  -- One rule for each place but the last, which has nobody below it.
  if p_ahead_by is not null and (cardinality(p_ahead_by) <> n
      or exists(select 1 from unnest(p_ahead_by) with ordinality r(rule, place)
        where case when r.place = n then r.rule is not null
          else r.rule is null or r.rule not in ('score', 'adherence', 'date', 'registration', 'kept') end)) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  if p_left_out is not null then
    if jsonb_typeof(p_left_out) <> 'array' or jsonb_array_length(p_left_out) > 20000 then
      return '{"status":"invalid_input"}'::jsonb;
    end if;
    if exists(select 1 from jsonb_array_elements(p_left_out) o
        left join public.clients c on c.workspace_id=p_workspace_id and c.id::text = o->>'client_id'
        where c.id is null or c.id = any(p_client_ids)
          or coalesce(o->>'reason', '') not in ('opted', 'none', 'future', 'frozen', 'ended', 'days', 'username',
            'goal', 'overdue', 'checkin', 'weight', 'record')
          or (o ? 'days' and coalesce(o->>'days', '') !~ '^(\d|1[0-3])$')
          or o - 'client_id' - 'reason' - 'days' <> '{}'::jsonb)
      or (select count(distinct o->>'client_id') from jsonb_array_elements(p_left_out) o)
        <> jsonb_array_length(p_left_out) then
      return '{"status":"invalid_input"}'::jsonb;
    end if;
  end if;
  if exists(select 1 from public.leaderboard_publications p
      where p.workspace_id=p_workspace_id and p.state='pending') then
    return '{"status":"pending_exists"}'::jsonb;
  end if;
  for i in 1..n loop
    if not app_private.f24_client_eligible(p_workspace_id, p_client_ids[i], today) then
      return '{"status":"ineligible_client"}'::jsonb;
    end if;
  end loop;
  insert into public.leaderboard_publications(workspace_id, period_month, operation_key, created_by, left_out)
    values (p_workspace_id, date_trunc('month', today)::date, p_operation_key, actor, p_left_out)
    returning id into pid;
  insert into public.leaderboard_entries(workspace_id, publication_id, client_id, rank, ahead_by)
    select p_workspace_id, pid, x.client_id, x.place, p_ahead_by[x.place]
    from unnest(p_client_ids) with ordinality x(client_id, place)
    order by x.place;
  return jsonb_build_object('status', 'created', 'publication_id', pid);
end $$;
alter function public.create_leaderboard_candidate(uuid, uuid[], uuid, text[], jsonb) owner to postgres;
revoke all on function public.create_leaderboard_candidate(uuid, uuid[], uuid, text[], jsonb)
  from public, anon, service_role;
grant execute on function public.create_leaderboard_candidate(uuid, uuid[], uuid, text[], jsonb) to authenticated;

-- An approval may name the five it was shown. If somebody left or came forward meanwhile, nothing is decided.
drop function public.decide_leaderboard_candidate(uuid, text);
create function public.decide_leaderboard_candidate(
  p_publication_id uuid, p_decision text, p_public text[] default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := auth.uid(); ws uuid; pub public.leaderboard_publications%rowtype;
  event_id bigint; entry_count integer; next_state text;
begin
  if actor is null or not app_private.is_platform_owner() then
    return '{"status":"not_permitted"}'::jsonb;
  end if;
  if p_publication_id is null or p_decision is null or p_decision not in ('approve', 'reject') then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  select p.workspace_id into ws from public.leaderboard_publications p where p.id=p_publication_id;
  if ws is null then return '{"status":"not_found"}'::jsonb; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f24-leaderboard:'||ws::text, 0));
  select * into pub from public.leaderboard_publications p
    where p.workspace_id=ws and p.id=p_publication_id for update;
  next_state := case p_decision when 'approve' then 'approved' else 'rejected' end;
  if pub.state <> 'pending' then
    if pub.state = next_state then
      return jsonb_build_object('status', 'already_decided', 'state', pub.state);
    end if;
    return '{"status":"conflict"}'::jsonb;
  end if;
  if next_state = 'approved' then
    if not app_private.workspace_feature_enabled(ws, 'leaderboard') then
      return '{"status":"feature_disabled"}'::jsonb;
    end if;
    if p_public is not null and p_public is distinct from
        array(select f.username from app_private.f24_first_five(ws, pub.id) f) then
      return '{"status":"names_changed"}'::jsonb;
    end if;
  end if;
  select count(*)::integer into entry_count from public.leaderboard_entries e
    where e.workspace_id=ws and e.publication_id=pub.id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor,
      case next_state when 'approved' then 'leaderboard.publication_approved' else 'leaderboard.publication_rejected' end,
      'leaderboard_publications', pub.id, ws,
      jsonb_build_object('period_month', to_char(pub.period_month, 'YYYY-MM-DD'), 'entry_count', entry_count))
    returning id into event_id;
  update public.leaderboard_publications p
    set state=next_state, decided_by=actor, decided_at=clock_timestamp(), decision_audit_event_id=event_id
    where p.workspace_id=ws and p.id=pub.id;
  if next_state = 'approved' then
    insert into public.leaderboard_current_publications(workspace_id, publication_id)
      values (ws, pub.id)
      on conflict (workspace_id) do update
        set publication_id=excluded.publication_id, replaced_at=clock_timestamp();
  end if;
  return jsonb_build_object('status', next_state);
end $$;
alter function public.decide_leaderboard_candidate(uuid, text, text[]) owner to postgres;
revoke all on function public.decide_leaderboard_candidate(uuid, text, text[]) from public, anon, service_role;
grant execute on function public.decide_leaderboard_candidate(uuid, text, text[]) to authenticated;

-- One workspace, every result. People are sent once and named by position, so a year of a large workspace stays small.
-- A name is null when that client may not be shown now; the place stays.
create function public.po_leaderboard_ledger(p_workspace_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare answer jsonb;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then
    return '{"status":"not_found"}'::jsonb;
  end if;
  with entry as materialized (
    select e.publication_id, e.client_id, e.rank, e.ahead_by from public.leaderboard_entries e
    where e.workspace_id=p_workspace_id
  ), person as materialized (
    select d.client_id, row_number() over (order by d.client_id) - 1 as i,
      app_private.f24_visible_username(p_workspace_id, d.client_id) as username
    from (select distinct client_id from entry) d
  ), placed as (
    select e.publication_id,
      jsonb_agg(p.i order by e.rank) as people,
      jsonb_agg(e.rank order by e.rank) as ranks,
      jsonb_agg(e.ahead_by order by e.rank) as rules
    from entry e join person p using (client_id) group by e.publication_id
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', to_char(app_private.f24_cairo_today(), 'YYYY-MM-DD'),
    'on', app_private.workspace_feature_enabled(p_workspace_id, 'leaderboard'),
    'since', (select to_char(w.created_at at time zone 'Africa/Cairo', 'YYYY-MM')
      from public.workspaces w where w.id=p_workspace_id),
    'current', (select c.publication_id from public.leaderboard_current_publications c
      where c.workspace_id=p_workspace_id),
    'people', coalesce((select jsonb_agg(jsonb_build_array(p.client_id, p.username) order by p.i) from person p), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'month', to_char(l.period_month, 'YYYY-MM'), 'state', l.state,
        'prepared', to_char(l.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        'decided', to_char(l.decided_at at time zone 'Africa/Cairo', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        'people', coalesce(x.people, '[]'::jsonb), 'ranks', coalesce(x.ranks, '[]'::jsonb),
        'rules', coalesce(x.rules, '[]'::jsonb),
        'out', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.username_normalized,
              'why', o->>'reason', 'days', (o->>'days')::integer) order by c.username_normalized, c.id)
            from jsonb_array_elements(l.left_out) o
            join public.clients c on c.workspace_id=p_workspace_id and c.id = (o->>'client_id')::uuid),
        'kept', l.left_out is not null)
      order by l.created_at, l.id)
      from public.leaderboard_publications l left join placed x on x.publication_id=l.id
      where l.workspace_id=p_workspace_id), '[]'::jsonb))
  into answer;
  return answer;
end $$;
alter function public.po_leaderboard_ledger(uuid) owner to postgres;
revoke all on function public.po_leaderboard_ledger(uuid) from public, anon, service_role;
grant execute on function public.po_leaderboard_ledger(uuid) to authenticated;

-- Every open workspace: what waits, what clients see, and the public five of both so the change can be drawn.
create function public.po_leaderboard_overview()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare today date := app_private.f24_cairo_today(); rows jsonb;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id, 'name', w.name,
      'on', app_private.workspace_feature_enabled(w.id, 'leaderboard'),
      'waiting', case when wait.id is not null then jsonb_build_object(
        'month', to_char(wait.period_month, 'YYYY-MM'),
        'prepared', to_char(wait.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD"T"HH24:MI:SS'),
        'five', to_jsonb(array(select f.client_id from app_private.f24_first_five(w.id, wait.id) f))) end,
      'seen', case when seen.id is not null then jsonb_build_object(
        'month', to_char(seen.period_month, 'YYYY-MM'),
        'five', to_jsonb(array(select f.client_id from app_private.f24_first_five(w.id, seen.id) f))) end,
      'before', case when wait.id is null and before.id is not null then
        to_jsonb(array(select f.client_id from app_private.f24_first_five(w.id, before.id) f)) end)
    order by w.name, w.id), '[]'::jsonb)
  into rows
  from public.workspaces w
  left join public.leaderboard_publications wait on wait.workspace_id=w.id and wait.state='pending'
  left join public.leaderboard_current_publications c on c.workspace_id=w.id
  left join public.leaderboard_publications seen on seen.workspace_id=w.id and seen.id=c.publication_id
  left join lateral (select p.id from public.leaderboard_publications p
    where p.workspace_id=w.id and p.state='approved' and p.decided_at < seen.decided_at
    order by p.decided_at desc limit 1) before on true
  where w.archived_at is null;
  return jsonb_build_object('today', to_char(today, 'YYYY-MM-DD'), 'workspaces', rows);
end $$;
alter function public.po_leaderboard_overview() owner to postgres;
revoke all on function public.po_leaderboard_overview() from public, anon, service_role;
grant execute on function public.po_leaderboard_overview() to authenticated;

-- The same facts, asked once instead of fifteen times for a client without a freeze. An entitlement that was active
-- thirteen days ago, and whose unbroken coverage from that day reaches past today, was active on each of the fourteen
-- days. Anybody else is counted day by day, as before.
create or replace function app_private.f24_eligibility_facts(ws uuid, cid uuid, as_of date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare c public.clients%rowtype; sid uuid; projected text; days integer := 0; early jsonb;
begin
  select * into c from public.clients x where x.workspace_id=ws and x.id=cid;
  if not found then return null; end if;
  sid := app_private.f24_initial_subscription(ws, cid);
  if sid is not null then
    if not exists(select 1 from public.subscriptions s
        join public.subscription_freezes f on f.workspace_id=s.workspace_id and f.subscription_id=s.id
        where s.workspace_id=ws and s.client_id=cid) then
      early := app_private.f13_project_entitlement(ws, sid, as_of - 13);
      if early->>'status' = 'active' and (early->>'coverage_end_exclusive')::date > as_of then
        projected := 'active'; days := 14;
      end if;
    end if;
    if projected is null then
      projected := app_private.f13_project_entitlement(ws, sid, as_of)->>'status';
      if projected = 'active' then days := app_private.f24_active_days(ws, sid, as_of, 14); end if;
    end if;
  end if;
  return jsonb_build_object(
    'client_id', c.id,
    'entitlement_status', projected,
    'active_days', days,
    'opted_out', exists(select 1 from public.client_leaderboard_opt_outs o
      where o.workspace_id=ws and o.client_id=cid),
    'has_username', coalesce(c.username_normalized ~ '^[a-z0-9_.]{3,20}$', false),
    'goal_type', (select g.goal_type from public.client_goal_types g
      where g.workspace_id=ws and g.client_id=cid),
    'registration_approved_at', (select min(e.approved_at) from app_private.registration_approval_events e
      where e.workspace_id=ws and e.client_id=cid),
    'overdue', coalesce((app_private.f13_client_overdue_state(ws, cid, as_of)->>'overdue')::boolean, false));
end $$;

-- The same rule, but the facts are gathered once: without the fence each condition below gathered them again.
create or replace function app_private.f24_client_rankable(ws uuid, cid uuid, as_of date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select c.approval_state='approved' and c.deactivated_at is null
      and f.facts->>'entitlement_status' = 'active'
      and (f.facts->>'active_days')::integer >= 14
      and (f.facts->>'has_username')::boolean
      and f.facts->>'goal_type' is not null
      and not (f.facts->>'overdue')::boolean
    from public.clients c
    cross join lateral (select app_private.f24_eligibility_facts(ws, cid, as_of) as facts offset 0) f
    where c.workspace_id=ws and c.id=cid), false)
$$;
