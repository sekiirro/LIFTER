-- One workspace read as one thing, and changed as one thing: seats, LIFTER's percentage, packages, owner, features and look.
-- Nothing here writes a rule again. Every part goes through the function that already owns it, all in one transaction.

/* ------------------------------------------------------------------ inviting an owner */

-- Somebody who has no account yet cannot be made an owner inside a transaction: the account and the email belong to the sign-in
-- service. The wish is written here together with the workspace, and carried out right after. If that fails it waits and is tried again.
create table app_private.workspace_owner_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 80),
  email text not null check (char_length(email) between 3 and 254 and email = lower(btrim(email))),
  -- waiting: to be carried out. failed: tried, and it did not work. invited: they have an account and are awaited, and the one before
  -- them stays until then. done. dropped: somebody else was chosen first.
  state text not null default 'waiting' check (state in ('waiting', 'failed', 'invited', 'done', 'dropped')),
  problem text check (problem in ('email_taken', 'not_sent', 'unavailable')),
  replaces uuid references public.staff_profiles(user_id) on delete restrict,
  user_id uuid references public.staff_profiles(user_id) on delete restrict,
  attempts integer not null default 0,
  claimed_at timestamptz,
  created_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create unique index workspace_owner_requests_one_open on app_private.workspace_owner_requests (workspace_id) where state in ('waiting', 'failed', 'invited');
create index workspace_owner_requests_user on app_private.workspace_owner_requests (user_id) where state = 'invited';
alter table app_private.workspace_owner_requests owner to postgres;
alter table app_private.workspace_owner_requests enable row level security;
alter table app_private.workspace_owner_requests force row level security;
create policy workspace_owner_requests_postgres_only on app_private.workspace_owner_requests to postgres using (true) with check (true);
revoke all on app_private.workspace_owner_requests from public, anon, authenticated, service_role;

/* ------------------------------------------------------------------ reading */

-- An account's invitation, as the Team page tells it. Null once they have joined.
create function app_private.staff_invitation(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when u.email_confirmed_at is null then jsonb_build_object('sent_at', i.sent_at, 'times', coalesce(i.times, 0)) end
  from auth.users u
  left join lateral (select max(s.sent_at) as sent_at, count(*)::integer as times from app_private.staff_invitation_sends s
    where s.target_user_id = u.id and s.failed_at is null) i on true
  where u.id = p_user_id
$$;

-- The parts that can be changed, each as it is now. `stamps` says the same in a few letters: whoever saves a part says which
-- version of it they were looking at.
create function app_private.po_workspace_parts(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'limits', (select jsonb_build_object('clients', l.max_clients, 'coaches', l.max_trainers, 'sales', l.max_sales)
      from (select 1) one left join public.workspace_limits l on l.workspace_id = p_id),
    'rate', jsonb_build_object('agreed', app_private.workspace_rate(p_id), 'all', coalesce((select jsonb_agg(x.r order by x.r) from (
        select distinct v.commission_rate_bp as r from public.package_offers o
        join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
        where o.workspace_id = p_id and o.available) x), '[]'::jsonb)),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('offer', o.id, 'version', v.id, 'en', v.name_en, 'ar', v.name_ar,
        'days', o.duration_days, 'months', o.duration_months, 'price_minor', v.price_minor::text, 'currency', v.currency,
        'market', p.market, 'type', p.type, 'tier', o.tier_rank, 'rate', v.commission_rate_bp)
        order by p.market = 'International', p.type = 'Promotional', o.tier_rank, o.duration_days, o.id)
      from public.package_offers o
      join public.packages p on p.id = o.package_id
      join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
      where o.workspace_id = p_id and o.available), '[]'::jsonb),
    'off', coalesce((select jsonb_agg(f.feature_id order by f.feature_id) from public.workspace_features f
      where f.workspace_id = p_id and not f.enabled), '[]'::jsonb),
    'look', app_private.po_workspace_mark(p_id),
    'owner', (select jsonb_build_object('id', m.user_id, 'name', s.display_name, 'email', u.email, 'invite', app_private.staff_invitation(m.user_id))
      from public.workspace_memberships m join public.staff_profiles s on s.user_id = m.user_id join auth.users u on u.id = m.user_id
      where m.workspace_id = p_id and m.revoked_at is null and s.role = 'workspace_owner' and not app_private.staff_is_leaving(m.user_id)
        -- Who is still on the way in is told separately.
        and not exists (select 1 from app_private.workspace_owner_requests r where r.workspace_id = p_id and r.state = 'invited' and r.user_id = m.user_id)
      order by m.granted_at, m.user_id limit 1),
    'next_owner', (select jsonb_build_object('request', r.id, 'name', r.name, 'email', r.email, 'state', r.state, 'problem', r.problem,
        'since', r.created_at, 'id', r.user_id, 'invite', case when r.user_id is not null then app_private.staff_invitation(r.user_id) end)
      from app_private.workspace_owner_requests r where r.workspace_id = p_id and r.state in ('waiting', 'failed', 'invited')))
$$;
create function app_private.po_workspace_stamps(p_parts jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'clients', coalesce(p_parts#>>'{limits,clients}', 'none'),
    'coaches', coalesce(p_parts#>>'{limits,coaches}', 'none'),
    'sales', coalesce(p_parts#>>'{limits,sales}', 'none'),
    'rate', left(md5((p_parts->'rate')::text), 12),
    -- A new percentage on its own is not another set of packages.
    'packages', left(md5((select coalesce(jsonb_agg(x - 'rate' - 'version'), '[]'::jsonb) from jsonb_array_elements(p_parts->'packages') x)::text), 12),
    'off', left(md5((p_parts->'off')::text), 12),
    'look', left(md5(((p_parts->'look') - 'logo')::text), 12),
    'logo', coalesce(p_parts#>>'{look,logo}', 'none'),
    'owner', left(md5(concat_ws('|', p_parts#>>'{owner,id}', p_parts#>>'{next_owner,request}')), 12))
$$;
alter function app_private.staff_invitation(uuid) owner to postgres;
alter function app_private.po_workspace_parts(uuid) owner to postgres;
alter function app_private.po_workspace_stamps(jsonb) owner to postgres;
revoke all on function app_private.staff_invitation(uuid), app_private.po_workspace_parts(uuid), app_private.po_workspace_stamps(jsonb)
  from public, anon, authenticated, service_role;

-- Everything the page shows about one workspace, and what it needs to change it.
create function public.po_workspace_deal(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_fact app_private.po_workspace_fact; v_parts jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into v_fact from app_private.po_workspace_facts(array[p_workspace_id], date_trunc('month', statement_timestamp() at time zone 'Africa/Cairo')::date);
  if v_fact.id is null then return jsonb_build_object('status', 'not_found'); end if;
  v_parts := app_private.po_workspace_parts(p_workspace_id);
  return jsonb_build_object('status', 'ok', 'as_of', statement_timestamp(), 'row', app_private.po_workspace_row(v_fact)) || v_parts
    || jsonb_build_object('seen', app_private.po_workspace_stamps(v_parts),
      'team', (select jsonb_object_agg(k.key, jsonb_build_object('n', t.n, 'names', t.names)) from (values ('coaches', 'trainer'), ('sales', 'sales')) k(key, role)
        cross join lateral (select count(*)::integer as n, coalesce((array_agg(s.display_name order by m.granted_at, m.user_id))[1:8], '{}') as names
          from public.workspace_memberships m join public.staff_profiles s on s.user_id = m.user_id
          where m.workspace_id = p_workspace_id and m.revoked_at is null and s.role::text = k.role) t));
end $$;
alter function public.po_workspace_deal(uuid) owner to postgres;
revoke all on function public.po_workspace_deal(uuid) from public, anon, service_role;
grant execute on function public.po_workspace_deal(uuid) to authenticated;

/* ------------------------------------------------------------------ the parts, one by one */

-- What stops a save, said once for all of them. The whole save is taken back.
create function app_private.po_stop(p_why text, p_more jsonb default '{}'::jsonb) returns void
language plpgsql set search_path = '' as $$ begin raise exception using errcode = 'P0D01', message = p_why, detail = p_more::text; end $$;

create function app_private.po_put_limits(p_id uuid, p_now jsonb, p_change jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_to jsonb := p_now; k text; v_used integer; v_answer jsonb;
begin
  foreach k in array array['clients', 'coaches', 'sales'] loop
    if not p_change ? k then continue; end if;
    if jsonb_typeof(p_change->k) not in ('null', 'number') or p_change->>k !~ '^[1-9][0-9]{0,5}$' then perform app_private.po_stop('invalid_input'); end if;
    v_to := v_to || jsonb_build_object(k, p_change->k);
    -- Seats somebody of the team sits on cannot be taken away here either.
    if k <> 'clients' and p_change->>k is not null then
      select count(*)::integer into v_used from public.workspace_memberships m join public.staff_profiles s on s.user_id = m.user_id
        where m.workspace_id = p_id and m.revoked_at is null and s.role::text = case k when 'coaches' then 'trainer' else 'sales' end;
      if (p_change->>k)::integer < v_used then perform app_private.po_stop('seats_taken', jsonb_build_object('part', k, 'used', v_used)); end if;
    end if;
  end loop;
  if v_to = p_now then return; end if;
  v_answer := public.po_set_workspace_limits(p_id, (v_to->>'clients')::integer, (v_to->>'coaches')::integer, (v_to->>'sales')::integer);
  if v_answer->>'status' = 'review_required' then
    perform app_private.po_stop('seats_taken', jsonb_build_object('part', 'clients', 'used', v_answer->'used'));
  elsif v_answer->>'status' <> 'ok' then perform app_private.po_stop('invalid_input'); end if;
end $$;

-- `p_off`: everything that should be switched off. What others need goes on first and off last.
create function app_private.po_put_features(p_id uuid, p_off jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  if jsonb_typeof(p_off) is distinct from 'array' or exists (select 1 from jsonb_array_elements_text(p_off) o where o not in ('registration_links',
    'installments', 'freezes', 'refunds', 'intake_forms', 'nutrition_planner', 'workout_planner', 'check_ins', 'progress_tracking', 'leaderboard', 'client_tours')) then
    perform app_private.po_stop('invalid_input');
  end if;
  for x in select f.id, not p_off ? f.id as wanted from (values ('registration_links', 0), ('intake_forms', 0), ('progress_tracking', 0), ('installments', 1),
      ('check_ins', 1), ('leaderboard', 1), ('freezes', 0), ('refunds', 0), ('nutrition_planner', 0), ('workout_planner', 0), ('client_tours', 0)) f(id, deep)
    order by not p_off ? f.id desc, case when p_off ? f.id then -f.deep else f.deep end loop
    if app_private.workspace_feature_enabled(p_id, x.id) is distinct from x.wanted then perform public.po_set_workspace_feature(p_id, x.id, x.wanted); end if;
  end loop;
  -- One that needs another cannot be on without it. Asked for anyway, nothing is changed.
  if exists (select 1 from unnest(array['registration_links', 'installments', 'freezes', 'refunds', 'intake_forms', 'nutrition_planner', 'workout_planner',
      'check_ins', 'progress_tracking', 'leaderboard', 'client_tours']) o where app_private.workspace_feature_enabled(p_id, o) = (p_off ? o)) then
    perform app_private.po_stop('invalid_input');
  end if;
end $$;

-- Colour, corners and background, and the logo that goes with them. `p_logo`: null leaves it, 'drop' takes it off, a number is the
-- branding draft that already holds the new one.
create function app_private.po_put_look(p_id uuid, p_name text, p_look jsonb, p_logo jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_look jsonb; v_draft app_private.branding_drafts%rowtype; v_colour text; v_revision bigint; v_answer jsonb;
begin
  if p_look is not null and (coalesce(p_look->>'color', '') !~ '^#[0-9A-F]{6}$' or coalesce(p_look->>'preset', '') !~ '^[a-z0-9-]{1,40}$'
    or p_look->>'corner' is null or p_look->>'tone' is null) then perform app_private.po_stop('invalid_input'); end if;
  if p_logo is not null and p_logo <> '"drop"'::jsonb and p_logo::text !~ '^[0-9]{1,15}$' then perform app_private.po_stop('invalid_input'); end if;
  v_look := public.po_workspace_look(p_id);
  v_colour := coalesce(p_look->>'color', v_look#>>'{theme,color}', v_look->>'brand_color', '#0071E3');
  if p_look is not null then
    v_answer := public.po_workspace_look_publish(p_id, jsonb_build_object('theme', v_look->'theme', 'login', v_look->'login', 'images', (
        select coalesce(jsonb_object_agg(i.key, i.value->'stamp'), '{}'::jsonb) from jsonb_each(v_look->'images') i where i.key not in ('logo', 'banner'))),
      jsonb_build_object('preset_id', p_look->>'preset', 'color', v_colour, 'corner_style', p_look->>'corner', 'background_tone', p_look->>'tone'), null, '{}', '{}');
    if v_answer->>'status' <> 'ok' then perform app_private.po_stop('changed_elsewhere', '{"parts":["look"]}'); end if;
  end if;
  -- The registration page takes its name, colour and logo from the branding, so it moves together with the theme.
  select * into v_draft from app_private.branding_drafts d where d.workspace_id = p_id for update;
  v_revision := coalesce(v_draft.revision, 0);
  if p_logo is not null and p_logo <> '"drop"'::jsonb and (v_revision <> p_logo::text::bigint or jsonb_typeof(v_draft.fields->'logo') is distinct from 'object') then
    perform app_private.po_stop('changed_elsewhere', '{"parts":["logo"]}');
  end if;
  if p_logo = '"drop"'::jsonb and v_draft.fields ? 'logo' then v_revision := public.branding_asset_detach(p_id, 'logo', v_revision); end if;
  v_revision := public.branding_draft_save(p_id, v_revision, jsonb_build_object('color', v_colour,
    'name', jsonb_build_object('ar', coalesce(nullif(btrim(v_draft.fields#>>'{name,ar}'), ''), p_name), 'en', coalesce(nullif(btrim(v_draft.fields#>>'{name,en}'), ''), p_name)),
    'bannerAlt', jsonb_build_object('ar', coalesce(nullif(btrim(v_draft.fields#>>'{bannerAlt,ar}'), ''), p_name), 'en', coalesce(nullif(btrim(v_draft.fields#>>'{bannerAlt,en}'), ''), p_name))));
  perform public.branding_publish(p_id, v_revision);
end $$;

-- A new percentage is a new version of every package, sold now or put away. The versions people already subscribed to are never touched.
create function app_private.po_put_rate(p_id uuid, p_rate jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_to integer; v_was integer := app_private.workspace_rate(p_id);
begin
  if jsonb_typeof(p_rate) is distinct from 'number' or p_rate::text !~ '^[0-9]{1,5}$' or p_rate::text::integer > 10000 then perform app_private.po_stop('invalid_input'); end if;
  v_to := p_rate::text::integer;
  insert into app_private.workspace_terms (workspace_id, commission_rate_bp, updated_by) values (p_id, v_to, auth.uid())
    on conflict (workspace_id) do update set commission_rate_bp = excluded.commission_rate_bp, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'workspace_terms.changed', 'workspace_terms', p_id, p_id, jsonb_build_object('before', v_was, 'after', v_to));
  return v_to;
end $$;
create function app_private.po_spread_rate(p_id uuid, p_rate integer) returns void
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in select o.package_id, o.duration_months, o.duration_days, o.tier_rank, v.* from public.package_offers o
      join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
      where o.workspace_id = p_id and v.commission_rate_bp <> p_rate order by o.id loop
    perform public.publish_package_version_with_description(p_id, x.package_id, x.duration_months, x.duration_days, x.tier_rank,
      x.name_ar, x.name_en, x.price_minor, x.currency, p_rate, x.description_ar, x.description_en);
  end loop;
end $$;

-- `p_list` is everything it should sell from now on. One that is known by its offer keeps its place unless its length or currency
-- says otherwise; a new one takes the first free place of its length. What is no longer in the list is put away, never deleted.
create function app_private.po_put_packages(p_id uuid, p_list jsonb, p_rate integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x record; v_src record; v_offer record; v_days integer; v_months smallint; v_market text; v_type text; v_tier smallint; v_en text; v_ar text;
  v_category uuid; v_keep uuid[] := '{}'; v_places text[] := '{}'; v_place text; v_id uuid; v_plan jsonb := '[]'; v_pass integer;
begin
  if jsonb_typeof(p_list) is distinct from 'array' or jsonb_array_length(p_list) > 60 then perform app_private.po_stop('invalid_input'); end if;
  -- First the ones that stay where they are, then the ones that need a place.
  for v_pass in 1..2 loop
    for x in select e.value as v, e.ordinality::integer as i from jsonb_array_elements(p_list) with ordinality e order by e.ordinality loop
      select null::uuid as offer, null::smallint as tier_rank, null::integer as duration_days, null::text as market, null::text as type, null::uuid as version,
        null::integer as commission_rate_bp, null::text as description_ar, null::text as description_en into v_src;
      if x.v->>'offer' is not null then
        v_id := (x.v->>'offer')::uuid;
        select o.id as offer, o.tier_rank, o.duration_days, p.market, p.type, v.id as version, v.commission_rate_bp, v.description_ar, v.description_en into v_src
          from public.package_offers o join public.packages p on p.id = o.package_id
          join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
          where o.workspace_id = p_id and o.id = v_id;
        if not found then perform app_private.po_stop('changed_elsewhere', '{"parts":["packages"]}'); end if;
      elsif x.v->>'from' is not null then
        v_id := (x.v->>'from')::uuid;
        -- Copied from another workspace: what it is, never what it earned or whom it was sold to.
        select null::uuid as offer, o.tier_rank, o.duration_days, p.market, p.type, v.id as version, null::integer as commission_rate_bp, v.description_ar, v.description_en into v_src
          from public.package_versions v join public.package_offers o on o.workspace_id = v.workspace_id and o.id = v.offer_id
          join public.packages p on p.id = o.package_id where v.id = v_id;
      end if;
      v_en := btrim(coalesce(nullif(btrim(coalesce(x.v->>'en', '')), ''), x.v->>'ar', ''));
      v_ar := btrim(coalesce(nullif(btrim(coalesce(x.v->>'ar', '')), ''), x.v->>'en', ''));
      if char_length(v_en) not between 1 and 120 or char_length(v_ar) not between 1 and 120 or v_en ~ '[[:cntrl:]]' or v_ar ~ '[[:cntrl:]]'
        or coalesce(x.v->>'price_minor', '') !~ '^[1-9][0-9]{0,11}$' or coalesce(x.v->>'currency', '') not in ('EGP', 'USD', 'SAR')
        or coalesce(x.v->>'days', '') !~ '^[1-9][0-9]{0,3}$' then
        perform app_private.po_stop('invalid_package', jsonb_build_object('at', x.i));
      end if;
      v_days := (x.v->>'days')::integer;
      v_market := case when x.v->>'currency' <> 'EGP' or v_src.market = 'International' then 'International' else 'Egypt' end;
      v_type := coalesce(v_src.type, 'Year-round');
      if (v_pass = 1) = (v_src.offer is not null and v_src.market = v_market and v_src.duration_days = v_days) then
        if v_pass = 1 then v_tier := v_src.tier_rank; else
          select t.n into v_tier from generate_series(1, 3) t(n)
            where not (concat_ws('|', v_market, v_type, v_days, t.n) = any (v_places)) order by t.n <> coalesce(v_src.tier_rank, 1), t.n limit 1;
          if v_tier is null then perform app_private.po_stop('no_place', jsonb_build_object('at', x.i, 'days', v_days, 'market', v_market)); end if;
        end if;
        v_place := concat_ws('|', v_market, v_type, v_days, v_tier);
        if v_place = any (v_places) then perform app_private.po_stop('invalid_package', jsonb_build_object('at', x.i)); end if;
        v_places := v_places || v_place;
        v_plan := v_plan || jsonb_build_object('market', v_market, 'type', v_type, 'days', v_days, 'tier', v_tier, 'en', v_en, 'ar', v_ar,
          'price', x.v->>'price_minor', 'currency', x.v->>'currency', 'rate', coalesce(p_rate, v_src.commission_rate_bp, app_private.workspace_rate(p_id)),
          'd_en', coalesce(v_src.description_en, ''), 'd_ar', coalesce(v_src.description_ar, ''));
      end if;
    end loop;
  end loop;
  for x in select e.value as v from jsonb_array_elements(v_plan) with ordinality e order by e.ordinality loop
    v_category := public.create_package_category(p_id, x.v->>'market', x.v->>'type');
    v_days := (x.v->>'days')::integer;
    -- A place that was used before keeps the way its length was written.
    select o.duration_months into v_offer from public.package_offers o where o.workspace_id = p_id and o.package_id = v_category
      and o.duration_days = v_days and o.tier_rank = (x.v->>'tier')::smallint;
    v_months := case when found then v_offer.duration_months when v_days % 30 = 0 and v_days / 30 in (1, 3, 6, 8, 12) then v_days / 30 end;
    v_id := public.publish_package_version_with_description(p_id, v_category, v_months, v_days, (x.v->>'tier')::smallint, x.v->>'ar', x.v->>'en',
      (x.v->>'price')::bigint, x.v->>'currency', (x.v->>'rate')::integer, x.v->>'d_ar', x.v->>'d_en');
    select v.offer_id into v_id from public.package_versions v where v.workspace_id = p_id and v.id = v_id;
    perform public.set_package_offer_available(p_id, v_id, true);
    v_keep := v_keep || v_id;
  end loop;
  for x in select o.id from public.package_offers o where o.workspace_id = p_id and o.available and not o.id = any (v_keep) order by o.id loop
    perform public.set_package_offer_available(p_id, x.id, false);
  end loop;
end $$;

/* ------------------------------------------------------------------ the owner */

-- Takes the one before away once the invited one is in. Also called by the sign-in service itself, so nobody has to be looking.
create function app_private.po_finish_owner(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r app_private.workspace_owner_requests%rowtype;
begin
  select * into r from app_private.workspace_owner_requests where id = p_request for update;
  if r.state is distinct from 'invited' then return; end if;
  if r.replaces is not null and exists (select 1 from public.workspace_memberships m where m.workspace_id = r.workspace_id and m.user_id = r.replaces and m.revoked_at is null)
    and exists (select 1 from public.workspace_memberships m where m.workspace_id = r.workspace_id and m.user_id = r.user_id and m.revoked_at is null) then
    perform 1 from app_private.f3_platform_owner_state where singleton for update;
    update public.workspace_memberships set revoked_at = now(), revoked_by = r.created_by
      where workspace_id = r.workspace_id and user_id = r.replaces and revoked_at is null;
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (r.created_by, 'staff.membership_revoked', 'workspace_memberships', r.replaces, r.workspace_id, jsonb_build_object('role', 'workspace_owner', 'replaced_by', r.user_id));
  end if;
  update app_private.workspace_owner_requests set state = 'done', settled_at = now() where id = r.id;
end $$;
create function app_private.finish_owner_on_join() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  -- Joining must always work. What goes wrong here is put right the next time the page is read.
  begin
    for x in select r.id from app_private.workspace_owner_requests r where r.user_id = new.id and r.state = 'invited' loop perform app_private.po_finish_owner(x.id); end loop;
  exception when others then null; end;
  return null;
end $$;
create trigger workspace_owner_joined after update of email_confirmed_at on auth.users for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function app_private.finish_owner_on_join();

-- `p_to`: {"id": …} somebody who already runs a workspace, {"name": …, "email": …} somebody new, or "keep": the invitation is taken back.
create function app_private.po_put_owner(p_id uuid, p_to jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_parts jsonb := app_private.po_workspace_parts(p_id); v_old uuid := (v_parts#>>'{owner,id}')::uuid; v_new uuid; v_name text; v_email text;
  v_role public.staff_role; v_answer jsonb; r app_private.workspace_owner_requests%rowtype;
begin
  if p_to <> '"keep"'::jsonb then
    if jsonb_typeof(p_to) is distinct from 'object' then perform app_private.po_stop('invalid_input'); end if;
    if p_to->>'id' is not null then v_new := (p_to->>'id')::uuid; else
      v_name := app_private.normalize_staff_display_name(coalesce(p_to->>'name', ''));
      v_email := lower(btrim(coalesce(p_to->>'email', '')));
      if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or char_length(v_email) > 254 then perform app_private.po_stop('owner_email'); end if;
      -- Known after all, only not picked from the list.
      select u.id, s.role into v_new, v_role from auth.users u left join public.staff_profiles s on s.user_id = u.id where lower(u.email) = v_email;
      if v_new is not null and v_role is distinct from 'workspace_owner' then perform app_private.po_stop('owner_email_taken'); end if;
      if v_new is null and (char_length(v_name) < 2 or not app_private.staff_display_name_is_valid(v_name)) then perform app_private.po_stop('owner_name'); end if;
    end if;
    if v_new is not null and (app_private.staff_is_leaving(v_new) or not exists (select 1 from public.staff_profiles s where s.user_id = v_new and s.role = 'workspace_owner')) then
      perform app_private.po_stop('owner_gone');
    end if;
  end if;
  -- Whoever was on the way in no longer is, unless they are the one chosen now.
  select * into r from app_private.workspace_owner_requests q where q.workspace_id = p_id and q.state in ('waiting', 'failed', 'invited') for update;
  if found then
    update app_private.workspace_owner_requests set state = 'dropped', settled_at = now() where id = r.id;
    if r.state = 'invited' and r.user_id is distinct from v_new and v_old is not null then
      v_answer := public.po_revoke_membership(r.user_id, p_id);
      if v_answer->>'status' not in ('ok', 'not_found') then perform app_private.po_stop('owner_gone'); end if;
    end if;
  end if;
  if p_to = '"keep"'::jsonb then return; end if;
  if v_new is null then
    insert into app_private.workspace_owner_requests (workspace_id, name, email, replaces, created_by) values (p_id, v_name, v_email, v_old, auth.uid());
    return;
  end if;
  if v_new is not distinct from v_old then return; end if;
  v_answer := public.po_grant_membership(v_new, p_id, gen_random_uuid());
  if v_answer->>'status' = 'workspace_missing' then perform app_private.po_stop('workspace_stopped'); end if;
  if v_answer->>'status' <> 'ok' then perform app_private.po_stop('owner_gone'); end if;
  if v_old is not null then
    v_answer := public.po_revoke_membership(v_old, p_id);
    if v_answer->>'status' <> 'ok' then perform app_private.po_stop('owner_gone'); end if;
  end if;
end $$;

-- Changing people takes the same locks as the Team page, in the same order, before the workspace itself is held.
create function app_private.po_hold_people(p_id uuid, p_to jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare x uuid;
begin
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  for x in select distinct q.id from (
      select m.user_id as id from public.workspace_memberships m join public.staff_profiles s on s.user_id = m.user_id
        where m.workspace_id = p_id and m.revoked_at is null and s.role = 'workspace_owner'
      union all select u.id from auth.users u where u.id::text = p_to->>'id' or lower(u.email) = lower(btrim(p_to->>'email'))) q order by 1 loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f11.staff_deletion_target:' || x::text, 0));
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.staff.governance:' || x::text, 0));
  end loop;
end $$;

do $$ declare f text; begin
  foreach f in array array['po_stop(text,jsonb)', 'po_put_limits(uuid,jsonb,jsonb)', 'po_put_features(uuid,jsonb)', 'po_put_look(uuid,text,jsonb,jsonb)', 'po_put_rate(uuid,jsonb)',
    'po_spread_rate(uuid,integer)', 'po_put_packages(uuid,jsonb,integer)', 'po_finish_owner(uuid)', 'finish_owner_on_join()', 'po_put_owner(uuid,jsonb)', 'po_hold_people(uuid,jsonb)'] loop
    execute format('alter function app_private.%s owner to postgres', f);
    execute format('revoke all on function app_private.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;

/* ------------------------------------------------------------------ saving */

-- `p_change` holds only the parts that were changed, each as it should become: clients, coaches, sales, rate, packages, off, look, logo, owner.
-- `p_seen` says what each of them was when it was being looked at. All of it is saved, or none of it.
-- `p_try` true says whether it would work and keeps nothing: asked before a logo is sent.
create function public.po_workspace_save(p_workspace_id uuid, p_seen jsonb, p_change jsonb, p_try boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_parts jsonb; v_stamps jsonb; v_other text[]; v_name text; v_more text; v_rate integer; k text;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_workspace_id is null or jsonb_typeof(p_seen) is distinct from 'object' or jsonb_typeof(p_change) is distinct from 'object' or (p_change = '{}'::jsonb and not p_try)
    or exists (select 1 from jsonb_object_keys(p_change) x where x not in ('clients', 'coaches', 'sales', 'rate', 'packages', 'off', 'look', 'logo', 'owner')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  begin
    if p_change ? 'owner' then perform app_private.po_hold_people(p_workspace_id, p_change->'owner'); end if;
    select w.name into v_name from public.workspaces w where w.id = p_workspace_id for no key update;
    if not found then return jsonb_build_object('status', 'not_found'); end if;
    if p_change ? 'owner' and exists (select 1 from public.workspaces w where w.id = p_workspace_id and (w.suspended_at is not null or w.archived_at is not null)) then
      perform app_private.po_stop('workspace_stopped');
    end if;
    v_parts := app_private.po_workspace_parts(p_workspace_id);
    v_stamps := app_private.po_workspace_stamps(v_parts);
    select array_agg(x order by x) into v_other from jsonb_object_keys(p_change) x
      where v_stamps->>x is distinct from p_seen->>x and not app_private.po_is_already(v_parts, x, p_change->x);
    if v_other is not null then perform app_private.po_stop('changed_elsewhere', jsonb_build_object('parts', to_jsonb(v_other))); end if;
    if p_change ?| array['clients', 'coaches', 'sales'] then perform app_private.po_put_limits(p_workspace_id, v_parts->'limits', p_change); end if;
    if p_change ? 'off' then perform app_private.po_put_features(p_workspace_id, p_change->'off'); end if;
    if p_change ? 'rate' then v_rate := app_private.po_put_rate(p_workspace_id, p_change->'rate'); end if;
    if p_change ? 'packages' then perform app_private.po_put_packages(p_workspace_id, p_change->'packages', v_rate); end if;
    if v_rate is not null then perform app_private.po_spread_rate(p_workspace_id, v_rate); end if;
    if p_change ?| array['look', 'logo'] then perform app_private.po_put_look(p_workspace_id, v_name, p_change->'look', p_change->'logo'); end if;
    if p_change ? 'owner' then perform app_private.po_put_owner(p_workspace_id, p_change->'owner'); end if;
    if p_try then perform app_private.po_stop('ok'); end if;
  exception
    when sqlstate 'P0D01' then
      get stacked diagnostics v_more = pg_exception_detail;
      return jsonb_build_object('status', sqlerrm) || v_more::jsonb
        || case when sqlerrm = 'changed_elsewhere' then jsonb_build_object('deal', public.po_workspace_deal(p_workspace_id)) else '{}'::jsonb end;
    when invalid_text_representation then return jsonb_build_object('status', 'invalid_input');
    when serialization_failure or deadlock_detected then return jsonb_build_object('status', 'busy');
  end;
  return jsonb_build_object('status', 'ok', 'deal', public.po_workspace_deal(p_workspace_id));
end $$;
alter function public.po_workspace_save(uuid, jsonb, jsonb, boolean) owner to postgres;
revoke all on function public.po_workspace_save(uuid, jsonb, jsonb, boolean) from public, anon, service_role;
grant execute on function public.po_workspace_save(uuid, jsonb, jsonb, boolean) to authenticated;

-- It already is what is being asked for: the answer to the first try was lost on the way, or two people wanted the same.
create function app_private.po_is_already(p_parts jsonb, p_part text, p_to jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case p_part
    when 'clients' then p_parts#>'{limits,clients}' = p_to when 'coaches' then p_parts#>'{limits,coaches}' = p_to when 'sales' then p_parts#>'{limits,sales}' = p_to
    when 'rate' then p_parts#>'{rate,agreed}' = p_to and jsonb_array_length(p_parts#>'{rate,all}') < 2
    when 'off' then p_parts->'off' = (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from (select distinct jsonb_array_elements_text(p_to) as x) q)
    when 'look' then p_parts#>>'{look,color}' = p_to->>'color' and p_parts#>>'{look,corner}' = p_to->>'corner' and p_parts#>>'{look,tone}' = p_to->>'tone'
    when 'logo' then p_to = '"drop"'::jsonb and p_parts#>>'{look,logo}' is null
    when 'owner' then coalesce(p_parts#>>'{owner,id}' = p_to->>'id' and p_parts->'next_owner' = 'null'::jsonb, false)
      or coalesce(p_parts#>>'{next_owner,email}' = lower(btrim(p_to->>'email')), false) or (p_to = '"keep"'::jsonb and p_parts->'next_owner' = 'null'::jsonb)
    when 'packages' then (
      select coalesce(jsonb_agg(q order by q), '[]'::jsonb) from (select jsonb_build_array(x->>'en', x->>'ar', x->>'days', x->>'price_minor', x->>'currency') as q from jsonb_array_elements(p_parts->'packages') x) a)
      = (select coalesce(jsonb_agg(q order by q), '[]'::jsonb) from (select jsonb_build_array(btrim(coalesce(nullif(btrim(x->>'en'), ''), x->>'ar')), btrim(coalesce(nullif(btrim(x->>'ar'), ''), x->>'en')),
        x->>'days', x->>'price_minor', x->>'currency') as q from jsonb_array_elements(p_to) x) b)
    else false end
$$;
alter function app_private.po_is_already(jsonb, text, jsonb) owner to postgres;
revoke all on function app_private.po_is_already(jsonb, text, jsonb) from public, anon, authenticated, service_role;
