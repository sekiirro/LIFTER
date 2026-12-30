-- Adding people by hand and from a sheet (W02-B-add).
--   1. public.manual_client_create_once: manual_client_create with a key, so a lost answer can be asked for again
--   2. public.manual_client_known: which numbers, addresses and usernames are in use, asked before anything is saved
-- Nothing that exists is changed: manual_client_create, the import preview, their rights and every price stay as they are.

-- ── 1. Once ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- Which request made which client, and a fingerprint of what was asked. No name, no number, no password; kept a month.
create table app_private.manual_client_requests (
  request_key uuid primary key,
  workspace_id uuid not null,
  client_id uuid not null unique,
  actor_user_id uuid not null references public.staff_profiles (user_id) on delete cascade,
  asked bytea not null check (octet_length(asked) = 32),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  foreign key (workspace_id, client_id) references public.clients (workspace_id, id) on delete cascade
);
create index manual_client_requests_created on app_private.manual_client_requests (created_at);
create index manual_client_requests_actor on app_private.manual_client_requests (actor_user_id);
alter table app_private.manual_client_requests owner to postgres;
alter table app_private.manual_client_requests enable row level security;
alter table app_private.manual_client_requests force row level security;
revoke all on app_private.manual_client_requests from public, anon, authenticated, service_role;
comment on table app_private.manual_client_requests is
  'Which client one request to add somebody made. Asking again with the same key gives the same client. No personal data; a row is dropped after 30 days.';

-- p_spare: other usernames, tried one after another when the asked one is in use (one LIFTER proposed, nobody typed it).
create function public.manual_client_create_once(p_request_key uuid, request jsonb, p_spare text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  ws uuid;
  f jsonb;
  print bytea;
  made app_private.manual_client_requests%rowtype;
  answer jsonb;
  spare text;
begin
  if actor is null or coalesce(app_private.current_staff_role()::text, '') not in ('platform_owner', 'workspace_owner') then
    return '{"status":"not_permitted"}'::jsonb;
  end if;
  if p_request_key is null or jsonb_typeof(request) is distinct from 'object'
    or jsonb_typeof(request->'fields') is distinct from 'object'
    or cardinality(coalesce(p_spare, '{}')) > 5 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  begin
    ws := (request->>'workspace_id')::uuid;
  exception when invalid_text_representation then
    return '{"status":"invalid_input"}'::jsonb;
  end;
  if ws is null
    or not app_private.f12_actor_allowed(ws, 'approve_registration', false)
    or not app_private.has_workspace_access(ws, 'approve_registration') then
    return '{"status":"not_permitted"}'::jsonb;
  end if;
  f := request->'fields';
  -- Everything that was asked except the password. The language of the page is not part of the person.
  print := extensions.digest(jsonb_build_object(
    'key', p_request_key, 'ws', ws, 'package', lower(request->>'package_version_id'), 'parts', request->'installments',
    'name', f->>'name', 'born', f->>'date_of_birth', 'email', lower(f->>'email'), 'phone', f->>'phone',
    'username', lower(normalize(f->>'username', NFKC)), 'telegram', f->>'telegram_username')::text, 'sha256');
  -- Two requests with one key wait for each other: the second finds what the first has done.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('manual-client:' || p_request_key::text, 0));
  select * into made from app_private.manual_client_requests r where r.request_key = p_request_key;
  if found then
    -- Somebody else's key, another gym or other details: one answer, which names nobody.
    if made.actor_user_id is distinct from actor or made.workspace_id is distinct from ws or made.asked is distinct from print then
      return '{"status":"key_used"}'::jsonb;
    end if;
    return (select jsonb_build_object('status', 'ok', 'client_id', c.id, 'username', c.username_normalized, 'again', true,
        'password_kept', coalesce(u.encrypted_password = extensions.crypt(f->>'password', u.encrypted_password), false))
      from public.clients c left join auth.users u on u.id = c.auth_user_id
      where c.workspace_id = made.workspace_id and c.id = made.client_id);
  end if;
  answer := public.manual_client_create(request);
  foreach spare in array coalesce(p_spare, '{}') loop
    -- A name of the gym is refused as invalid, not as in use.
    exit when answer->>'field' is distinct from 'username' and answer->>'status' is distinct from 'invalid_input';
    answer := public.manual_client_create(jsonb_set(request, '{fields,username}', to_jsonb(spare)));
  end loop;
  if answer->>'status' = 'ok' then
    insert into app_private.manual_client_requests (request_key, workspace_id, client_id, actor_user_id, asked)
      values (p_request_key, ws, (answer->>'client_id')::uuid, actor, print);
    delete from app_private.manual_client_requests r where r.request_key in (
      select o.request_key from app_private.manual_client_requests o
      where o.created_at < pg_catalog.now() - interval '30 days' order by o.created_at limit 50 for update skip locked);
    answer := answer || jsonb_build_object('again', false, 'password_kept', true,
      'username', (select c.username_normalized from public.clients c
        where c.workspace_id = ws and c.id = (answer->>'client_id')::uuid));
  end if;
  return answer;
end $$;
comment on function public.manual_client_create_once(uuid, jsonb, text[]) is
  'manual_client_create, at most once per key. The same key and the same details again: the same client, nothing written.';

-- ── 2. Before saving ─────────────────────────────────────────────────────────────────────────────────────────────
-- For each person, what is in use: 'here' in this gym, 'taken' elsewhere. Never whose it is. The same facts the
-- import preview gives, for a whole sheet at once, and with the gym told apart.
create function public.manual_client_known(p_workspace_id uuid, p_people jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  if auth.uid() is null or p_workspace_id is null
    or coalesce(app_private.current_staff_role()::text, '') not in ('platform_owner', 'workspace_owner')
    or not app_private.has_workspace_access(p_workspace_id, 'approve_registration') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) not between 1 and 500
    or exists (select 1 from jsonb_array_elements(p_people) p(v)
      where jsonb_typeof(p.v) is distinct from 'object' or octet_length(p.v::text) > 1000) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return (
    with people as (
      select p.n, lower(btrim(p.v->>'email')) as email, p.v->>'phone' as phone,
        lower(normalize(btrim(p.v->>'username'), NFKC)) as username
      from jsonb_array_elements(p_people) with ordinality p(v, n)
    )
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'email', case when e.id is not null then case when e.workspace_id = p_workspace_id then 'here' else 'taken' end
          when nullif(p.email, '') is not null and (
            exists (select 1 from auth.users u where u.email = p.email and not u.is_sso_user)
            or exists (select 1 from app_private.account_identifier_claims k where k.email_key = p.email)) then 'taken' end,
        'phone', case when f.id is not null then case when f.workspace_id = p_workspace_id then 'here' else 'taken' end
          when nullif(p.phone, '') is not null
            and exists (select 1 from app_private.account_identifier_claims k where k.phone_key = p.phone) then 'taken' end,
        'username', case when nullif(p.username, '') is not null and (
            exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.username_normalized = p.username)
            or exists (select 1 from public.workspaces w where w.id = p_workspace_id
              and regexp_replace(p.username, '[\s_.-]+', '', 'g') in (
                regexp_replace(lower(normalize(w.slug, NFKC)), '[\s_.-]+', '', 'g'),
                regexp_replace(lower(normalize(w.name, NFKC)), '[\s_.-]+', '', 'g')))) then 'taken' end
      )) order by p.n)
    from people p
    left join public.clients e on e.email_normalized = nullif(p.email, '')
    left join public.clients f on f.phone_e164 = nullif(p.phone, '')
  );
end $$;
comment on function public.manual_client_known(uuid, jsonb) is
  'Read-only: which e-mails, phones and usernames of these people are in use, in this gym or elsewhere. Never whose.';

do $$ declare f text; begin
  foreach f in array array['public.manual_client_create_once(uuid,jsonb,text[])', 'public.manual_client_known(uuid,jsonb)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
