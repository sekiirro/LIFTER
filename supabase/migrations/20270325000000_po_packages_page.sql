-- Packages of one workspace, for the Platform Owner: one read with every version and the people on each, and four writes that are whole or
-- not at all. Nothing is replaced and no rule changes: prices still go out through publish_package_version_with_description, availability
-- through set_package_offer_available, selling days through set_package_promotion_period, level names through set_package_tier_name_override.

create function app_private.po_packages_wall(p_workspace_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) or p_workspace_id is null
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id)
    or not app_private.has_workspace_access(p_workspace_id, 'set_package_pricing') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
end $$;

-- Who holds which version. A subscription stands on the last terms written for it: its own, a renewal's or an upgrade's.
-- `last_day` is the last day they are covered. Refunded, deleted, stopped and rejected people hold nothing.
create function app_private.po_package_people(p_workspace_id uuid)
returns table (id uuid, name text, state text, version_id uuid, last_day date, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with today as (select (statement_timestamp() at time zone 'Africa/Cairo')::date as d),
  held as (
    select c.id, c.name, s.id as sid, coalesce(t.package_version_id, s.package_version_id) as version_id,
      app_private.f13_project_entitlement(p_workspace_id, s.id, today.d) as e
    from public.subscriptions s cross join today
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
    left join lateral (
      select x.package_version_id from (
        select r.package_version_id, r.expected_revision, r.recorded_at, r.id from public.subscription_renewals r
          where r.workspace_id = s.workspace_id and r.client_id = s.client_id and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = s.id
        union all
        select u.package_version_id, u.expected_revision, u.recorded_at, u.id from public.subscription_upgrades u
          where u.workspace_id = s.workspace_id and u.client_id = s.client_id and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = s.id
      ) x order by x.expected_revision desc, x.recorded_at desc, x.id desc limit 1) t on true
    where s.workspace_id = p_workspace_id and s.kind = 'initial'
      and c.approval_state = 'approved' and c.deactivated_at is null and c.deletion_state = 'active'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id
  )
  select h.id, coalesce(h.name, ''), case h.e->>'status' when 'expired' then 'ended' when 'awaiting_activation' then 'ready' when 'future' then 'ready' when 'frozen' then 'frozen' else 'on' end,
    h.version_id, (h.e->>'effective_end_exclusive')::date - 1, null::timestamptz
  from held h where h.e->>'status' in ('active', 'frozen', 'future', 'expired', 'awaiting_activation')
  union all
  select c.id, coalesce(c.name, ''), 'waiting', c.package_version_id, null, null
  from public.clients c where c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval' and c.deactivated_at is null and c.deletion_state = 'active'
  union all
  -- A link has nobody's name yet: it carries the name of whoever sent it.
  select l.id, coalesce(sp.display_name, ''), 'link', l.package_version_id, null,
    case when l.opened_at < l.expires_at then greatest(l.expires_at, l.opened_at + interval '30 minutes') else l.expires_at end
  from public.registration_links l left join public.staff_profiles sp on sp.user_id = l.created_by
  where l.workspace_id = p_workspace_id and app_private.registration_link_is_valid(l.expires_at, l.opened_at, l.consumed_at, statement_timestamp())
$$;

create function public.po_packages_page(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.po_packages_wall(p_workspace_id);
  return (
    with people as materialized (select * from app_private.po_package_people(p_workspace_id))
    select jsonb_build_object(
      'status', 'ok',
      'today', (statement_timestamp() at time zone 'Africa/Cairo')::date,
      'rate', app_private.workspace_rate(p_workspace_id),
      'levels', (select jsonb_agg(jsonb_build_object('tier', n.tier_rank, 'locale', n.locale, 'name', n.name)) from public.get_package_tier_names(p_workspace_id) n),
      -- The last day is kept as the day after it; it is told as the day itself.
      'groups', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'market', p.market, 'type', p.type, 'from', d.starts_at, 'to', d.ends_at - 1))
        from public.packages p left join public.package_promotion_periods d on d.workspace_id = p.workspace_id and d.package_id = p.id
        where p.workspace_id = p_workspace_id and p.market is not null and p.type is not null), '[]'::jsonb),
      'offers', coalesce((select jsonb_agg(jsonb_build_object(
          'id', o.id, 'group', o.package_id, 'tier', o.tier_rank, 'days', o.duration_days, 'months', o.duration_months, 'on', o.available, 'current', o.current_version_id,
          'versions', (select jsonb_agg(jsonb_build_object('id', v.id, 'n', v.version, 'at', v.published_at, 'en', v.name_en, 'ar', v.name_ar,
              'gets_en', v.description_en, 'gets_ar', v.description_ar, 'minor', v.price_minor::text, 'currency', v.currency, 'bp', v.commission_rate_bp) order by v.version desc)
            from public.package_versions v where v.workspace_id = o.workspace_id and v.offer_id = o.id),
          'people', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'is', x.state, 'v', v.version, 'end', coalesce(to_jsonb(x.last_day), to_jsonb(x.ends_at)))
              order by x.last_day nulls last, x.id)
            from people x join public.package_versions v on v.workspace_id = o.workspace_id and v.id = x.version_id and v.offer_id = o.id), '[]'::jsonb))
          order by o.duration_days, o.tier_rank, o.id)
        from public.package_offers o join public.packages p on p.id = o.package_id
        where o.workspace_id = p_workspace_id and o.current_version_id is not null and p.market is not null and p.type is not null), '[]'::jsonb)));
end $$;

-- The same words and money, written the same way.
create function app_private.po_package_same(v public.package_versions, p jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select v.name_en = p->>'en' and v.name_ar = p->>'ar' and v.description_en = p->>'gets_en' and v.description_ar = p->>'gets_ar'
    and v.price_minor::text = p->>'minor' and v.currency = p->>'currency' and v.commission_rate_bp::text = p->>'bp'
$$;
create function app_private.po_package_terms_ok(p jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select jsonb_typeof(p) is not distinct from 'object' and not exists (select 1 from unnest(array['en', 'ar', 'gets_en', 'gets_ar', 'minor', 'currency', 'bp']) k where jsonb_typeof(p->k) is distinct from 'string')
    and (select count(*) from jsonb_object_keys(p)) = 7
    and p->>'minor' ~ '^[1-9][0-9]{0,11}$' and p->>'bp' ~ '^[0-9]{1,5}$' and p->>'en' !~ '[[:cntrl:]]' and p->>'ar' !~ '[[:cntrl:]]'
$$;

-- `p_seen`: the version that was in force when the change was begun. If another one is in force by now nothing goes out, and it says which.
-- Asked twice with the same terms, the second answer is the first one's.
create function public.po_package_publish(p_workspace_id uuid, p_offer_id uuid, p_seen uuid, p_terms jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.package_offers%rowtype; v public.package_versions%rowtype; v_id uuid;
begin
  perform app_private.po_packages_wall(p_workspace_id);
  if p_offer_id is null or p_seen is null or not coalesce(app_private.po_package_terms_ok(p_terms), false) then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into o from public.package_offers q where q.workspace_id = p_workspace_id and q.id = p_offer_id;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  -- The lock publishing itself takes, taken first, so the check and the publication are one step.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('packages:' || o.workspace_id::text || ':' || o.package_id::text || ':' || o.duration_days::text || ':' || o.tier_rank::text, 0));
  select * into o from public.package_offers q where q.id = p_offer_id for update;
  select * into v from public.package_versions q where q.workspace_id = o.workspace_id and q.id = o.current_version_id;
  if app_private.po_package_same(v, p_terms) then return jsonb_build_object('status', 'ok', 'version', v.id, 'again', v.id <> p_seen); end if;
  if o.current_version_id is distinct from p_seen then return jsonb_build_object('status', 'changed_elsewhere', 'version', o.current_version_id); end if;
  begin
    v_id := public.publish_package_version_with_description(o.workspace_id, o.package_id, o.duration_months, o.duration_days, o.tier_rank,
      p_terms->>'ar', p_terms->>'en', (p_terms->>'minor')::bigint, p_terms->>'currency', (p_terms->>'bp')::integer, p_terms->>'gets_ar', p_terms->>'gets_en');
  exception when sqlstate '22023' or check_violation then return jsonb_build_object('status', 'invalid_input');
  end;
  return jsonb_build_object('status', 'ok', 'version', v_id, 'again', false);
end $$;

-- A new package with its first terms, on sale or not, in one step: it is there as asked, or not at all.
create function public.po_package_create(p_workspace_id uuid, p_market text, p_type text, p_tier integer, p_days integer, p_months integer, p_on boolean, p_terms jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_group uuid; o public.package_offers%rowtype; v public.package_versions%rowtype; v_id uuid;
begin
  perform app_private.po_packages_wall(p_workspace_id);
  if p_market is null or p_market not in ('Egypt', 'International') or p_type is null or p_type not in ('Year-round', 'Promotional')
    or p_tier is null or p_tier not between 1 and 3 or p_days is null or p_days not between 1 and 3650 or p_on is null
    or (p_months is not null and (p_months not in (1, 3, 6, 8, 12) or p_days <> p_months * 30))
    or not coalesce(app_private.po_package_terms_ok(p_terms), false) then return jsonb_build_object('status', 'invalid_input'); end if;
  -- A refusal takes everything back with it, the group too.
  begin
    v_group := public.create_package_category(p_workspace_id, p_market, p_type);
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('packages:' || p_workspace_id::text || ':' || v_group::text || ':' || p_days::text || ':' || p_tier::text, 0));
    select * into o from public.package_offers q where q.workspace_id = p_workspace_id and q.package_id = v_group and q.duration_days = p_days and q.tier_rank = p_tier;
    if found then
      select * into v from public.package_versions q where q.workspace_id = o.workspace_id and q.id = o.current_version_id;
      -- The first try worked and only its answer was lost.
      if v.version = 1 and v.published_by = auth.uid() and o.available = p_on and app_private.po_package_same(v, p_terms) and v.published_at > now() - interval '10 minutes' then
        return jsonb_build_object('status', 'ok', 'offer', o.id, 'again', true);
      end if;
      return jsonb_build_object('status', 'taken', 'offer', o.id);
    end if;
    -- 30, 90, 180, 240 and 360 days are written as months, whichever way they were asked for.
    v_id := public.publish_package_version_with_description(p_workspace_id, v_group, (case when p_days in (30, 90, 180, 240, 360) then p_days / 30 end)::smallint, p_days, p_tier::smallint,
      p_terms->>'ar', p_terms->>'en', (p_terms->>'minor')::bigint, p_terms->>'currency', (p_terms->>'bp')::integer, p_terms->>'gets_ar', p_terms->>'gets_en');
    select q.offer_id into v_id from public.package_versions q where q.workspace_id = p_workspace_id and q.id = v_id;
    if p_on then perform public.set_package_offer_available(p_workspace_id, v_id, true); end if;
  exception when sqlstate '22023' or check_violation then return jsonb_build_object('status', 'invalid_input');
  end;
  return jsonb_build_object('status', 'ok', 'offer', v_id, 'again', false);
end $$;

-- Selling starts at the terms that were seen; stopping needs no such promise.
create function public.po_package_sale(p_workspace_id uuid, p_offer_id uuid, p_seen uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.package_offers%rowtype;
begin
  perform app_private.po_packages_wall(p_workspace_id);
  if p_offer_id is null or p_on is null then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into o from public.package_offers q where q.workspace_id = p_workspace_id and q.id = p_offer_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_on and o.current_version_id is distinct from p_seen then return jsonb_build_object('status', 'changed_elsewhere', 'version', o.current_version_id); end if;
  perform public.set_package_offer_available(p_workspace_id, p_offer_id, p_on);
  return jsonb_build_object('status', 'ok');
end $$;

-- `p_to` is the last day itself. The promotional group is made if the workspace never had one.
create function public.po_package_days(p_workspace_id uuid, p_market text, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_group uuid;
begin
  perform app_private.po_packages_wall(p_workspace_id);
  if p_market is null or p_market not in ('Egypt', 'International') or p_from > p_to
    or not coalesce(isfinite(p_from) and p_from between '2000-01-01' and '2200-01-01', true) or not coalesce(isfinite(p_to) and p_to between '2000-01-01' and '2200-01-01', true) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  v_group := public.create_package_category(p_workspace_id, p_market, 'Promotional');
  perform public.set_package_promotion_period(p_workspace_id, v_group, p_from, p_to + 1);
  return jsonb_build_object('status', 'ok');
end $$;

-- All six names or none. One that did not change is not written, so a name that follows the platform goes on following it.
create function public.po_package_levels(p_workspace_id uuid, p_names jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  perform app_private.po_packages_wall(p_workspace_id);
  if jsonb_typeof(p_names) is distinct from 'array' or jsonb_array_length(p_names) not between 1 and 6 then return jsonb_build_object('status', 'invalid_input'); end if;
  if exists (select 1 from jsonb_array_elements(p_names) e where jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'name') is distinct from 'string'
      or coalesce(e->>'tier', '') !~ '^[123]$' or coalesce(e->>'locale', '') not in ('ar', 'en')
      or char_length(btrim(e->>'name')) not between 1 and 120 or e->>'name' ~ '[[:cntrl:]]' or e->>'name' !~ '[^[:space:]]') then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('packages.levels:' || p_workspace_id::text, 0));
  for x in select (e->>'tier')::smallint as tier, e->>'locale' as locale, btrim(e->>'name') as name, n.name as now
      from jsonb_array_elements(p_names) e left join public.get_package_tier_names(p_workspace_id) n on n.tier_rank = (e->>'tier')::smallint and n.locale = e->>'locale'
      order by 1, 2 loop
    if x.name is distinct from x.now then perform public.set_package_tier_name_override(p_workspace_id, x.tier, x.locale, x.name); end if;
  end loop;
  return jsonb_build_object('status', 'ok');
end $$;

do $$
declare f text;
begin
  foreach f in array array['app_private.po_packages_wall(uuid)', 'app_private.po_package_people(uuid)', 'app_private.po_package_same(public.package_versions,jsonb)', 'app_private.po_package_terms_ok(jsonb)',
    'public.po_packages_page(uuid)', 'public.po_package_publish(uuid,uuid,uuid,jsonb)', 'public.po_package_create(uuid,text,text,integer,integer,integer,boolean,jsonb)',
    'public.po_package_sale(uuid,uuid,uuid,boolean)', 'public.po_package_days(uuid,text,date,date)', 'public.po_package_levels(uuid,jsonb)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if f like 'public.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
