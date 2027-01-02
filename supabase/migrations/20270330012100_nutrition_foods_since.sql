-- W02-G-content, the owner's decision D (2026-12-29): foods are searched on the device, and only what changed is sent.
-- Reads only: no table, no stored row, no rule about who is offered what changes.
--
-- The device keeps the list in parts (a food's part follows from its id) with a fingerprint of each, and sends those.
-- Back come only the parts that differ for THIS person: a food that is new, changed, hidden, gone, or no longer shared
-- with them changes its part's fingerprint, so nothing has to be recorded about the past and no state is too old.
-- One answer carries about 600 foods; "more" says to ask again with the fingerprints that came.
-- Who is offered what, and what is said about a food, is nutrition_lab_catalogue's, word for word; an older app still
-- reads that one. The answer is text: the app hands it on to the device without opening it.
create function public.nutrition_foods_since(p_have jsonb default null)
returns text language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  asked integer := 0;
  answer text;
begin
  if not app_private.catalog_can_read_global() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  -- What the device says it has is only ever compared. Anything unexpected means: it has nothing.
  if pg_catalog.jsonb_typeof(p_have) = 'object' and p_have ->> 'v' = '1'
    and pg_catalog.jsonb_typeof(p_have -> 'parts') = 'array' then
    asked := pg_catalog.jsonb_array_length(p_have -> 'parts');
    if asked not in (1, 2, 4, 8, 16, 32, 64, 128, 256, 512) then asked := 0; end if;
  end if;

  with origins as materialized (
    select distinct f.origin_workspace_id as id from public.foods f where f.lifecycle_state = 'active'
      and not exists (select 1 from public.food_catalogue_details d where d.food_id = f.id)
  ), teams as materialized (
    -- Asked once for each team, not once for each food.
    select o.id from origins o where app_private.has_workspace_access(o.id, 'coaching_work')
  ), offered as materialized (
    select f.id, f.current_version, f.lifecycle_revision, d.updated_at,
      coalesce(d.search_weight, 0) as weight, coalesce(v.name_en, v.name_ar, '') as name
    from public.foods f
    join public.food_versions v on v.food_id = f.id and v.version = f.current_version
    left join public.food_catalogue_details d on d.food_id = f.id
    where f.lifecycle_state = 'active' and d.trust is distinct from 'hidden'
      and (d.food_id is not null or f.created_by = actor
        or exists (select 1 from teams t where t.id is not distinct from f.origin_workspace_id))
  ), size as materialized (
    -- About 75 foods to a part, always a power of two. The device's own number stays while it is still reasonable.
    select case when asked > 0 and c.n <= asked * 200 and (asked = 1 or c.n >= asked * 25) then asked
      else least(512, pg_catalog.power(2, greatest(0, pg_catalog.ceil(pg_catalog.log(2::numeric, greatest(c.n, 1) / 100.0))))::integer) end as parts
    from (select pg_catalog.count(*) as n from offered) c
  ), placed as materialized (
    select o.id, (('x' || pg_catalog.substr(pg_catalog.md5(o.id::text), 1, 7))::bit(28)::integer % s.parts) as part,
      o.id::text || ':' || o.current_version || ':' || o.lifecycle_revision || ':' || coalesce(extract(epoch from o.updated_at)::text, '0') || ':' || coalesce(u.sig, '') as sig,
      row_number() over (order by o.weight desc, o.name, o.id) - 1 as place
    from offered o cross join size s
    left join lateral (select pg_catalog.string_agg(x.unit_key || '=' || x.basis_qty::text || ':' || coalesce(x.label_ar, '') || ':' || coalesce(x.label_en, ''), ',' order by x.basis_qty, x.unit_key) as sig
      from public.food_serving_units x where x.food_id = o.id and x.food_version = o.current_version) u on true
  ), parts as materialized (
    select g.part, coalesce(pg_catalog.substr(pg_catalog.md5(pg_catalog.string_agg(p.sig, '|' order by p.id)), 1, 16), 'empty') as print, pg_catalog.count(p.id) as foods
    from size s cross join lateral pg_catalog.generate_series(0, s.parts - 1) as g(part) left join placed p on p.part = g.part group by g.part
  ), differ as materialized (
    select p.*, pg_catalog.sum(p.foods) over (order by p.part) - p.foods as before from parts p cross join size s
    where s.parts <> asked or p.print is distinct from (p_have -> 'parts' ->> p.part)
  ), sent as materialized (select d.part, d.print from differ d where d.before < 600),
  arranged as materialized (
    -- The order of the whole list, which decides ties: for each food by id, its place.
    select coalesce(pg_catalog.jsonb_agg(p.place order by p.id), '[]'::jsonb) as places from placed p
  ), rows as materialized (
          select k.part, pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', f.id,
        'version', f.current_version,
        'slug', d.slug,
        'names', pg_catalog.jsonb_build_object(
          'ar', coalesce(nullif(pg_catalog.btrim(v.name_ar), ''), v.name_en, ''),
          'en', coalesce(nullif(pg_catalog.btrim(v.name_en), ''), v.name_ar, '')
        ),
        'aliases', coalesce(pg_catalog.to_jsonb(d.aliases), '[]'::jsonb),
        'brand', case
          when d.food_id is not null and (d.brand_ar is not null or d.brand_en is not null)
            then pg_catalog.jsonb_build_object(
              'ar', coalesce(d.brand_ar, d.brand_en, ''),
              'en', coalesce(d.brand_en, d.brand_ar, '')
            )
          else null
        end,
        'group', d.food_group,
        'family', d.family,
        'state', coalesce(
          d.state,
          case v.weighing_state
            when 'raw' then 'raw'
            when 'cooked' then 'cooked'
            else 'ready'
          end
        ),
        'basis', v.basis,
        'per100', pg_catalog.jsonb_build_object(
          'kcal', v.kcal::double precision,
          'protein', v.protein_g::double precision,
          'carbs', v.carbohydrate_g::double precision,
          'fat', v.fat_g::double precision,
          'fiber', case when v.fiber_g is null then null else v.fiber_g::double precision end
        ),
        'servings', coalesce(s.servings, '[]'::jsonb),
        'practical', case
          when d.practical_step is not null
            then pg_catalog.jsonb_build_object(
              'step', d.practical_step::double precision,
              'min', d.practical_min::double precision,
              'typical', d.practical_typical::double precision,
              'max', d.practical_max::double precision
            )
          else null
        end,
        'contains', d.contains_flags,
        'diet', d.diet_flags,
        'popularity', d.popularity,
        'trust', coalesce(d.trust, 'estimated'),
        'note', case
          when d.food_id is null then pg_catalog.jsonb_build_object(
            'ar', 'أكلة ضافها فريقك. القيم متراجعتش.',
            'en', 'Added by your team. The values were not checked.'
          )
          else d.trust_note
        end,
        'weight', coalesce(d.search_weight, 20),
        'exact', coalesce(d.exact_only, false),
        'line', d.product_line,
        'origin', case
          when d.source->>'kind' in ('usda', 'egypt-nni', 'manufacturer', 'label') then d.source->>'kind'
          when d.source is not null then 'database'
        end
      )
          order by f.id) as foods
          from sent t join placed k on k.part = t.part join public.foods f on f.id = k.id
          join public.food_versions v on v.food_id = f.id and v.version = f.current_version
          left join public.food_catalogue_details d on d.food_id = f.id
          left join lateral (
            select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('unitKey', u.unit_key,
                'ar', coalesce(nullif(pg_catalog.btrim(u.label_ar), ''), u.label_en, u.unit_key),
                'en', coalesce(nullif(pg_catalog.btrim(u.label_en), ''), u.label_ar, u.unit_key),
                'quantity', u.basis_qty::double precision) order by u.basis_qty, u.unit_key) as servings
            from public.food_serving_units u where u.food_id = f.id and u.food_version = f.current_version
          ) s on true
          group by k.part
  )
  select (pg_catalog.jsonb_build_object('v', 1, 'size', s.parts,
      'more', (select pg_catalog.count(*) from differ) > (select pg_catalog.count(*) from sent),
      'parts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('part', t.part, 'print', t.print, 'foods', coalesce(r.foods, '[]'::jsonb)) order by t.part)
        from sent t left join lateral (
          select w.foods from rows w where w.part = t.part
        ) r on true), '[]'::jsonb))
    || (select case when p_have ->> 'order' is distinct from pg_catalog.substr(pg_catalog.md5(a.places::text), 1, 16)
        then pg_catalog.jsonb_build_object('order', pg_catalog.substr(pg_catalog.md5(a.places::text), 1, 16), 'places', a.places)
        else '{}'::jsonb end from arranged a))::text
    into answer from size s;
  return answer;
end;
$$;
revoke all on function public.nutrition_foods_since(jsonb) from public, anon, service_role;
grant execute on function public.nutrition_foods_since(jsonb) to authenticated;
notify pgrst, 'reload schema';
