-- Opening a workspace with everything it needs in one step, writing one down for later, and getting its owner in.

/* ------------------------------------------------------------------ its address */

-- Free, or else the next one that is.
create function app_private.free_address(p_slug text) returns text
language sql stable security definer set search_path = '' as $$
  with stem as (select left(p_slug, 46) as s), used as (select w.slug from public.workspaces w, stem where w.slug = p_slug or w.slug like replace(replace(stem.s, '\', '\\'), '_', '\_') || '%')
  select case when not exists (select 1 from used where slug = p_slug) then p_slug else
    (select rtrim(stem.s, '-') || '-' || n from stem, generate_series(2, 999) n where not exists (select 1 from used where slug = rtrim(stem.s, '-') || '-' || n) order by n limit 1) end
$$;
create function public.po_workspace_address(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$' then return jsonb_build_object('status', 'invalid_input'); end if;
  return jsonb_build_object('status', 'ok', 'free', app_private.free_address(p_slug) = p_slug, 'next', app_private.free_address(p_slug));
end $$;

/* ------------------------------------------------------------------ people who run workspaces */

create function public.po_workspace_owners(p_query text default '', p_limit integer default 6) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_words text[] := regexp_split_to_array(app_private.fold_name(left(coalesce(p_query, ''), 120)), '\s+');
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'people', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'joined', q.joined, 'runs', q.runs, 'many', q.many) order by q.place)
    from (
      select s.user_id as id, s.display_name as name, u.email_confirmed_at is not null as joined, r.runs, r.many,
        row_number() over (order by lower(s.display_name) collate "und-x-icu", s.user_id) as place
      from public.staff_profiles s join auth.users u on u.id = s.user_id
      cross join lateral (select count(*)::integer as many, coalesce((array_agg(w.name order by m.granted_at, w.id))[1:3], '{}') as runs
        from public.workspace_memberships m join public.workspaces w on w.id = m.workspace_id where m.user_id = s.user_id and m.revoked_at is null) r
      where s.role = 'workspace_owner' and not app_private.staff_is_leaving(s.user_id)
        and not exists (select 1 from unnest(v_words) x where x <> '' and strpos(app_private.fold_name(s.display_name || ' ' || coalesce(u.email, '')), x) = 0)
      order by lower(s.display_name) collate "und-x-icu", s.user_id limit least(greatest(coalesce(p_limit, 6), 1), 20)) q), '[]'::jsonb));
end $$;

/* ------------------------------------------------------------------ written down for later */

create table app_private.workspace_drafts (
  id uuid primary key,
  written_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  sketch jsonb not null check (jsonb_typeof(sketch) = 'object' and octet_length(sketch::text) <= 600000),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspace_drafts_writer on app_private.workspace_drafts (written_by, updated_at desc);
alter table app_private.workspace_drafts owner to postgres;
alter table app_private.workspace_drafts enable row level security;
alter table app_private.workspace_drafts force row level security;
create policy workspace_drafts_postgres_only on app_private.workspace_drafts to postgres using (true) with check (true);
revoke all on app_private.workspace_drafts from public, anon, authenticated, service_role;

create function public.po_workspace_drafts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status', 'ok', 'drafts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'revision', d.revision, 'sketch', d.sketch, 'updated_at', d.updated_at) order by d.updated_at desc, d.id)
    from app_private.workspace_drafts d where d.written_by = auth.uid()), '[]'::jsonb));
end $$;
-- `p_revision`: the one it was read as, 0 for a new one. Written in another window meanwhile: nothing is lost, both are told.
create function public.po_workspace_draft_save(p_id uuid, p_revision integer, p_sketch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d app_private.workspace_drafts%rowtype;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_id is null or p_revision is null or p_revision < 0 or jsonb_typeof(p_sketch) is distinct from 'object' or octet_length(p_sketch::text) > 600000 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.workspace.drafts:' || auth.uid()::text, 0));
  -- Opened already: there is nothing left to write down.
  if exists (select 1 from app_private.workspace_openings o where o.id = p_id) then return jsonb_build_object('status', 'opened'); end if;
  select * into d from app_private.workspace_drafts where id = p_id;
  if found and d.written_by <> auth.uid() then return jsonb_build_object('status', 'invalid_input'); end if;
  if not found then
    if (select count(*) from app_private.workspace_drafts where written_by = auth.uid()) >= 30 then return jsonb_build_object('status', 'too_many'); end if;
    delete from app_private.workspace_drafts where updated_at < now() - interval '180 days';
    insert into app_private.workspace_drafts (id, written_by, sketch) values (p_id, auth.uid(), p_sketch);
    return jsonb_build_object('status', 'ok', 'revision', 1);
  end if;
  if d.sketch = p_sketch then return jsonb_build_object('status', 'ok', 'revision', d.revision); end if;
  if d.revision <> p_revision then return jsonb_build_object('status', 'changed_elsewhere', 'revision', d.revision, 'sketch', d.sketch); end if;
  update app_private.workspace_drafts set sketch = p_sketch, revision = revision + 1, updated_at = now() where id = p_id;
  return jsonb_build_object('status', 'ok', 'revision', d.revision + 1);
end $$;
create function public.po_workspace_draft_drop(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  delete from app_private.workspace_drafts where id = p_id and written_by = auth.uid();
  return jsonb_build_object('status', 'ok');
end $$;

/* ------------------------------------------------------------------ opening one */

-- The key of the request is the workspace's own id, so asking twice can never open two.
create table app_private.workspace_openings (
  id uuid primary key references public.workspaces(id) on delete restrict,
  asked jsonb not null,
  opened_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  opened_at timestamptz not null default now()
);
alter table app_private.workspace_openings owner to postgres;
alter table app_private.workspace_openings enable row level security;
alter table app_private.workspace_openings force row level security;
create policy workspace_openings_postgres_only on app_private.workspace_openings to postgres using (true) with check (true);
revoke all on app_private.workspace_openings from public, anon, authenticated, service_role;

-- Only `name` and `slug` are needed. Everything else may be there: clients, coaches, sales, rate, packages, off, look, owner.
create function public.po_workspace_create(p_id uuid, p_sketch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_slug text; v_more text; v_rate integer; v_opening app_private.workspace_openings%rowtype; v_broken text;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_id is null or jsonb_typeof(p_sketch) is distinct from 'object'
    or exists (select 1 from jsonb_object_keys(p_sketch) x where x not in ('name', 'slug', 'clients', 'coaches', 'sales', 'rate', 'packages', 'off', 'look', 'owner')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  v_name := btrim(regexp_replace(coalesce(p_sketch->>'name', ''), '\s+', ' ', 'g'));
  v_slug := coalesce(p_sketch->>'slug', '');
  if char_length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]]' then return jsonb_build_object('status', 'invalid_name'); end if;
  if v_slug !~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$' then return jsonb_build_object('status', 'invalid_address'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.workspace.open:' || p_id::text, 0));
  select * into v_opening from app_private.workspace_openings where id = p_id;
  if found then
    -- The first try worked and only its answer was lost. If something was changed since, the page keeps that as not saved yet.
    if v_opening.opened_by <> auth.uid() then return jsonb_build_object('status', 'invalid_input'); end if;
    return jsonb_build_object('status', 'ok', 'again', true, 'same', v_opening.asked = p_sketch, 'deal', public.po_workspace_deal(p_id));
  end if;
  begin
    if p_sketch->'owner' is not null and p_sketch->'owner' <> 'null'::jsonb then perform app_private.po_hold_people(p_id, p_sketch->'owner'); end if;
    insert into public.workspaces (id, name, slug, created_by) values (p_id, v_name, v_slug, auth.uid());
    insert into app_private.workspace_openings (id, asked, opened_by) values (p_id, p_sketch, auth.uid());
    perform app_private.po_put_limits(p_id, '{"clients":null,"coaches":null,"sales":null}', jsonb_strip_nulls(jsonb_build_object('clients', p_sketch->'clients', 'coaches', p_sketch->'coaches', 'sales', p_sketch->'sales')));
    v_rate := app_private.po_put_rate(p_id, coalesce(p_sketch->'rate', '500'::jsonb));
    if jsonb_typeof(p_sketch->'off') = 'array' then perform app_private.po_put_features(p_id, p_sketch->'off'); end if;
    if jsonb_typeof(p_sketch->'packages') = 'array' then perform app_private.po_put_packages(p_id, p_sketch->'packages', v_rate); end if;
    if jsonb_typeof(p_sketch->'look') = 'object' then perform app_private.po_put_look(p_id, v_name, p_sketch->'look', null); end if;
    if jsonb_typeof(p_sketch->'owner') = 'object' then perform app_private.po_put_owner(p_id, p_sketch->'owner'); end if;
    delete from app_private.workspace_drafts where id = p_id and written_by = auth.uid();
  exception
    when unique_violation then
      get stacked diagnostics v_broken = constraint_name;
      if v_broken = 'workspaces_slug_key' then return jsonb_build_object('status', 'address_taken', 'next', app_private.free_address(v_slug)); end if;
      if v_broken = 'workspaces_pkey' then return jsonb_build_object('status', 'invalid_input'); end if;
      raise;
    when sqlstate 'P0D01' then
      get stacked diagnostics v_more = pg_exception_detail;
      return jsonb_build_object('status', case when sqlerrm = 'changed_elsewhere' then 'invalid_input' else sqlerrm end) || v_more::jsonb;
    when invalid_text_representation then return jsonb_build_object('status', 'invalid_input');
    when serialization_failure or deadlock_detected then return jsonb_build_object('status', 'busy');
  end;
  return jsonb_build_object('status', 'ok', 'again', false, 'same', true, 'deal', public.po_workspace_deal(p_id));
end $$;

/* ------------------------------------------------------------------ getting the owner in */

-- Taken by one caller at a time. A caller that disappears gives it up after a minute.
create function public.po_owner_request_take(p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app_private.workspace_owner_requests%rowtype;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select * into r from app_private.workspace_owner_requests q where q.workspace_id = p_workspace_id and q.state in ('waiting', 'failed') for update;
  if not found then return jsonb_build_object('status', 'nothing'); end if;
  if r.claimed_at > now() - interval '60 seconds' then return jsonb_build_object('status', 'busy'); end if;
  update app_private.workspace_owner_requests set claimed_at = now(), attempts = attempts + 1 where id = r.id;
  return jsonb_build_object('status', 'ok', 'request', r.id, 'name', r.name, 'email', r.email);
end $$;
-- `p_problem` null: the account is there and its email left.
create function public.po_owner_request_settle(p_request uuid, p_user_id uuid, p_problem text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app_private.workspace_owner_requests%rowtype; v_user uuid := p_user_id; v_answer jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_problem is not null and p_problem not in ('email_taken', 'not_sent', 'unavailable') then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into r from app_private.workspace_owner_requests where id = p_request;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  perform app_private.po_hold_people(r.workspace_id, jsonb_build_object('email', r.email));
  select * into r from app_private.workspace_owner_requests where id = p_request for update;
  if r.state not in ('waiting', 'failed') then return jsonb_build_object('status', 'ok'); end if;
  -- Became an owner somewhere else a moment ago: then they are simply added here.
  if p_problem = 'email_taken' then
    select u.id into v_user from auth.users u join public.staff_profiles s on s.user_id = u.id
      where lower(u.email) = r.email and s.role = 'workspace_owner' and not app_private.staff_is_leaving(u.id);
    if v_user is not null then
      v_answer := public.po_grant_membership(v_user, r.workspace_id, r.id);
      if v_answer->>'status' = 'ok' then p_problem := null; else v_user := null; end if;
    end if;
  end if;
  -- An account without its email is still theirs: it is invited again from where it stopped.
  if v_user is not null and exists (select 1 from public.workspace_memberships m where m.workspace_id = r.workspace_id and m.user_id = v_user and m.revoked_at is null) then
    update app_private.workspace_owner_requests set user_id = v_user, state = 'invited', problem = null, claimed_at = null where id = r.id;
    -- Nobody to wait for, or already in: finished.
    if r.replaces is null or exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then perform app_private.po_finish_owner(r.id); end if;
    return jsonb_build_object('status', 'ok');
  end if;
  update app_private.workspace_owner_requests set state = 'failed', problem = coalesce(p_problem, 'unavailable'), claimed_at = null where id = r.id;
  return jsonb_build_object('status', 'ok');
end $$;
-- Puts right what the sign-in service could not finish when somebody joined.
create function public.po_owner_requests_heal() returns integer
language plpgsql security definer set search_path = '' as $$
declare x record; n integer := 0;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  for x in select r.id from app_private.workspace_owner_requests r join auth.users u on u.id = r.user_id where r.state = 'invited' and u.email_confirmed_at is not null loop
    perform app_private.po_finish_owner(x.id); n := n + 1;
  end loop;
  return n;
end $$;

do $$ declare f text; begin
  execute 'alter function app_private.free_address(text) owner to postgres';
  execute 'revoke all on function app_private.free_address(text) from public, anon, authenticated, service_role';
  foreach f in array array['po_workspace_address(text)', 'po_workspace_owners(text,integer)', 'po_workspace_drafts()', 'po_workspace_draft_save(uuid,integer,jsonb)', 'po_workspace_draft_drop(uuid)',
    'po_workspace_create(uuid,jsonb)', 'po_owner_request_take(uuid)', 'po_owner_request_settle(uuid,uuid,text)', 'po_owner_requests_heal()'] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
