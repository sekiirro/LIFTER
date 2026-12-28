-- Nutrition Lab package 1: catalogue details, lab catalogue RPC, owner-only
-- food importer, and ranked Arabic/English food search.
--
-- Rollback note:
--   DROP FUNCTION IF EXISTS app_private.nutrition_lab_import_food(jsonb, uuid);
--   DROP FUNCTION IF EXISTS public.nutrition_lab_catalogue(text);
--   Restore public.catalog_search to call app_private.catalog_search_pre_cutover for kind = 'food'.
--   DROP TABLE IF EXISTS public.food_catalogue_details;
--   DROP FUNCTION IF EXISTS app_private.normalize_search_text_v2(text);

create or replace function app_private.normalize_search_text_v2(input_text text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.regexp_replace(
        pg_catalog.lower(
          pg_catalog.translate(
            pg_catalog.regexp_replace(
              pg_catalog.translate(
                normalize(input_text, NFKD),
                E'\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9\u066b\u066a\u066c',
                '01234567890123456789.%'
              ),
              '[' || pg_catalog.chr(768) || '-' || pg_catalog.chr(879) ||
              pg_catalog.chr(1600) ||
              pg_catalog.chr(1611) || '-' || pg_catalog.chr(1631) ||
              pg_catalog.chr(1648) || ']',
              '',
              'g'
            ),
            E'\u0623\u0625\u0622\u0671\u0629\u0649\u0624\u0626',
            E'\u0627\u0627\u0627\u0627\u0647\u064a\u0648\u064a'
          )
        ),
        '[^a-z0-9\u0600-\u06ff.%]+',
        ' ',
        'g'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

comment on function app_private.normalize_search_text_v2(text) is
  'Search normalizer: folds Arabic-Indic/Persian digits, Arabic spelling variants (alef/ta-marbuta/ya/hamza), diacritics, tatweel, and punctuation without altering v1 generated columns.';
-- `catalog_search` runs as the person asking, as it does with the first normalizer.
revoke all on function app_private.normalize_search_text_v2(text) from public, anon;
grant execute on function app_private.normalize_search_text_v2(text) to authenticated;

create table if not exists public.food_catalogue_details (
  food_id uuid primary key references public.foods(id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  aliases text[] not null default '{}',
  search_text_norm text not null default '',
  brand_ar text,
  brand_en text,
  variant text,
  food_group text check (
    food_group is null or food_group in (
      'poultry', 'red-meat', 'processed-meat', 'fish', 'seafood', 'egg',
      'milk', 'yogurt', 'cheese', 'legume', 'protein-supplement',
      'rice-grain', 'pasta', 'bread', 'cereal', 'starchy-veg',
      'vegetable', 'fruit', 'dried-fruit', 'nut-seed', 'oil-fat',
      'snack', 'sweet', 'sauce', 'beverage', 'dish'
    )
  ),
  family text,
  state text not null check (state in ('raw', 'cooked', 'dry', 'drained', 'ready')),
  practical_step numeric(12, 3),
  practical_min numeric(12, 3),
  practical_typical numeric(12, 3),
  practical_max numeric(12, 3),
  contains_flags jsonb check (contains_flags is null or jsonb_typeof(contains_flags) = 'object'),
  diet_flags jsonb check (diet_flags is null or jsonb_typeof(diet_flags) = 'object'),
  popularity smallint check (popularity is null or popularity in (1, 2, 3)),
  trust text not null default 'verified' check (trust in ('verified', 'estimated', 'hidden')),
  trust_note jsonb check (trust_note is null or jsonb_typeof(trust_note) = 'object'),
  search_weight smallint not null default 20 check (search_weight between 0 and 100),
  exact_only boolean not null default false,
  product_line text,
  source jsonb check (source is null or jsonb_typeof(source) = 'object'),
  check_meta jsonb check (check_meta is null or jsonb_typeof(check_meta) = 'object'),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint food_catalogue_details_practical_check check (
    (practical_step is null and practical_min is null and practical_typical is null and practical_max is null)
    or (
      practical_step is not null and practical_min is not null
      and practical_typical is not null and practical_max is not null
      and practical_step > 0 and practical_min > 0
      and practical_min <= practical_typical and practical_typical <= practical_max
    )
  )
);

comment on column public.food_catalogue_details.trust is
  'verified: shown as is. estimated: shown with a note, the values depend on a recipe. hidden: never offered to a coach or a client (search, swaps, suggestions); saved plans keep their own copy.';
comment on column public.food_catalogue_details.search_weight is
  'How often coaches reach for the food, 0 to 100. Editorial, orders results only.';
comment on column public.food_catalogue_details.exact_only is
  'Offered only when it is asked for by name.';

create index if not exists food_catalogue_details_group_popularity_idx
  on public.food_catalogue_details (food_group, popularity desc nulls last);

create index if not exists food_catalogue_details_family_idx
  on public.food_catalogue_details (family)
  where family is not null;

alter table public.food_catalogue_details enable row level security;
alter table public.food_catalogue_details force row level security;

revoke all on table public.food_catalogue_details from public, anon, authenticated;
grant select on table public.food_catalogue_details to authenticated;

drop policy if exists food_catalogue_details_select on public.food_catalogue_details;
create policy food_catalogue_details_select
  on public.food_catalogue_details
  for select
  to authenticated
  using ((select app_private.catalog_can_read_global()));

create or replace function public.nutrition_lab_catalogue(p_known_version text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_version text;
  v_foods jsonb;
begin
  if not app_private.catalog_can_read_global() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  select pg_catalog.substr(
    pg_catalog.encode(
      extensions.digest(
        pg_catalog.convert_to(
          coalesce(
            pg_catalog.string_agg(
              f.id::text || ':' || f.current_version::text || ':' || f.lifecycle_revision::text || ':' ||
              coalesce(extract(epoch from d.updated_at)::text, '0') || ':' ||
              coalesce(s.sig, ''),
              '|' order by f.id
            ),
            'empty'
          ),
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    ),
    1,
    24
  )
  into v_version
  from public.foods f
  join public.food_versions v
    on v.food_id = f.id and v.version = f.current_version
  left join public.food_catalogue_details d
    on d.food_id = f.id
  left join lateral (
    select pg_catalog.string_agg(
      u.unit_key || '=' || u.basis_qty::text || ':' || coalesce(u.label_ar, '') || ':' || coalesce(u.label_en, ''),
      ',' order by u.basis_qty, u.unit_key
    ) as sig
    from public.food_serving_units u
    where u.food_id = f.id and u.food_version = f.current_version
  ) s on true
  where f.lifecycle_state = 'active'
    and d.trust is distinct from 'hidden'
    -- A food someone typed in has not been checked: only its own team is offered it, and is told so.
    and (
      d.food_id is not null
      or f.created_by = (select auth.uid())
      or app_private.has_workspace_access(f.origin_workspace_id, 'coaching_work')
    );

  if p_known_version is not null and p_known_version = v_version then
    return jsonb_build_object('version', v_version, 'unchanged', true);
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      jsonb_build_object(
        'id', f.id,
        'version', f.current_version,
        'slug', d.slug,
        'names', jsonb_build_object(
          'ar', coalesce(nullif(pg_catalog.btrim(v.name_ar), ''), v.name_en, ''),
          'en', coalesce(nullif(pg_catalog.btrim(v.name_en), ''), v.name_ar, '')
        ),
        'aliases', coalesce(pg_catalog.to_jsonb(d.aliases), '[]'::jsonb),
        'brand', case
          when d.food_id is not null and (d.brand_ar is not null or d.brand_en is not null)
            then jsonb_build_object(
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
        'per100', jsonb_build_object(
          'kcal', v.kcal::double precision,
          'protein', v.protein_g::double precision,
          'carbs', v.carbohydrate_g::double precision,
          'fat', v.fat_g::double precision,
          'fiber', case when v.fiber_g is null then null else v.fiber_g::double precision end
        ),
        'servings', coalesce(s.servings, '[]'::jsonb),
        'practical', case
          when d.practical_step is not null
            then jsonb_build_object(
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
          when d.food_id is null then jsonb_build_object(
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
      order by coalesce(d.search_weight, 0) desc, coalesce(v.name_en, v.name_ar, ''), f.id
    ),
    '[]'::jsonb
  )
  into v_foods
  from public.foods f
  join public.food_versions v
    on v.food_id = f.id and v.version = f.current_version
  left join public.food_catalogue_details d
    on d.food_id = f.id
  left join lateral (
    select pg_catalog.jsonb_agg(
      jsonb_build_object(
        'unitKey', u.unit_key,
        'ar', coalesce(nullif(pg_catalog.btrim(u.label_ar), ''), u.label_en, u.unit_key),
        'en', coalesce(nullif(pg_catalog.btrim(u.label_en), ''), u.label_ar, u.unit_key),
        'quantity', u.basis_qty::double precision
      )
      order by u.basis_qty, u.unit_key
    ) as servings
    from public.food_serving_units u
    where u.food_id = f.id and u.food_version = f.current_version
  ) s on true
  where f.lifecycle_state = 'active'
    and d.trust is distinct from 'hidden'
    -- A food someone typed in has not been checked: only its own team is offered it, and is told so.
    and (
      d.food_id is not null
      or f.created_by = (select auth.uid())
      or app_private.has_workspace_access(f.origin_workspace_id, 'coaching_work')
    );

  return jsonb_build_object(
    'version', v_version,
    'foods', v_foods
  );
end;
$$;

revoke all on function public.nutrition_lab_catalogue(text) from public, anon, service_role;
grant execute on function public.nutrition_lab_catalogue(text) to authenticated;

-- Owner-only catalogue food importer. NOT granted to any app role.
-- Does not consume catalog_addition_limits and never mutates existing food_versions.
create or replace function app_private.nutrition_lab_import_food(
  p_entry jsonb,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_name_ar text;
  v_name_en text;
  v_basis text;
  v_state text;
  v_weighing_state text;
  v_kcal numeric(7, 1);
  v_protein numeric(7, 2);
  v_carbs numeric(7, 2);
  v_fat numeric(7, 2);
  v_fiber numeric(7, 2);
  v_product_norm text;
  v_prep_norm text;
  v_aliases text[];
  v_brand_ar text;
  v_brand_en text;
  v_variant text;
  v_group text;
  v_family text;
  v_p_step numeric(12, 3);
  v_p_min numeric(12, 3);
  v_p_typ numeric(12, 3);
  v_p_max numeric(12, 3);
  v_contains jsonb;
  v_diet jsonb;
  v_popularity smallint;
  v_trust text;
  v_note jsonb;
  v_weight smallint;
  v_exact boolean;
  v_line text;
  v_source jsonb;
  v_check jsonb;
  v_search_norm text;
  v_servings jsonb;
  v_payload jsonb;
  v_existing_food_id uuid;
  v_existing_version integer;
  v_existing_lifecycle text;
  v_existing_fv public.food_versions%rowtype;
  v_existing_detail public.food_catalogue_details%rowtype;
  v_existing_servings jsonb;
  v_new_servings_sig jsonb;
  v_food_id uuid;
  v_new_version integer;
  v_core_changed boolean := false;
  v_detail_changed boolean := false;
  v_srv jsonb;
  v_idx integer := 0;
  v_unit_key text;
  v_srv_qty numeric(12, 3);
  v_srv_ar text;
  v_srv_en text;
  v_has_ref boolean := false;
  v_seen_keys text[] := '{}';
  v_clean_servings jsonb := '[]'::jsonb;
begin
  if p_entry is null or jsonb_typeof(p_entry) <> 'object' then
    raise exception 'invalid_catalogue_entry' using errcode = '22023';
  end if;
  if p_actor_id is null then
    raise exception 'import_actor_required' using errcode = '22023';
  end if;

  v_slug := pg_catalog.btrim(coalesce(p_entry->>'id', ''));
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'invalid_slug: %', v_slug using errcode = '22023';
  end if;

  v_name_ar := nullif(pg_catalog.btrim(coalesce(p_entry->'names'->>'ar', '')), '');
  v_name_en := nullif(pg_catalog.btrim(coalesce(p_entry->'names'->>'en', '')), '');
  if v_name_ar is null and v_name_en is null then
    raise exception 'missing_names: %', v_slug using errcode = '22023';
  end if;
  if pg_catalog.char_length(coalesce(v_name_ar, '')) > 120 or pg_catalog.char_length(coalesce(v_name_en, '')) > 120 then
    raise exception 'name_too_long: %', v_slug using errcode = '22023';
  end if;

  v_basis := p_entry->>'basis';
  if v_basis not in ('g', 'ml') then
    raise exception 'invalid_basis: %', v_slug using errcode = '22023';
  end if;

  v_state := p_entry->>'state';
  if v_state not in ('raw', 'cooked', 'dry', 'drained', 'ready') then
    raise exception 'invalid_state: %', v_slug using errcode = '22023';
  end if;

  v_weighing_state := coalesce(
    nullif(p_entry->>'weighingState', ''),
    case v_state
      when 'raw' then 'raw'
      when 'dry' then 'raw'
      when 'cooked' then 'cooked'
      when 'drained' then 'cooked'
      else 'not_applicable'
    end
  );
  if v_weighing_state not in ('raw', 'cooked', 'not_applicable') then
    raise exception 'invalid_weighing_state: %', v_slug using errcode = '22023';
  end if;

  v_kcal := pg_catalog.round((p_entry->'per100'->>'kcal')::numeric, 1);
  v_protein := pg_catalog.round((p_entry->'per100'->>'protein')::numeric, 2);
  v_carbs := pg_catalog.round((p_entry->'per100'->>'carbs')::numeric, 2);
  v_fat := pg_catalog.round((p_entry->'per100'->>'fat')::numeric, 2);
  v_fiber := case
    when jsonb_typeof(p_entry->'per100'->'fiber') = 'number'
      then pg_catalog.round((p_entry->'per100'->>'fiber')::numeric, 2)
    else null
  end;

  if v_kcal < 0 or v_protein < 0 or v_carbs < 0 or v_fat < 0
     or (v_fiber is not null and v_fiber < 0)
     or (v_protein + v_carbs + v_fat) > 100 then
    raise exception 'invalid_macros: %', v_slug using errcode = '22023';
  end if;

  v_product_norm := app_private.normalize_catalog_food_identity_v1(v_slug);
  v_prep_norm := app_private.normalize_catalog_food_identity_v1(v_state);

  -- Build deduplicated flat alias list from { ar: [], en: [] } or array.
  if jsonb_typeof(p_entry->'aliases') = 'object' then
    select coalesce(pg_catalog.array_agg(distinct a order by a), '{}')
    into v_aliases
    from (
      select pg_catalog.btrim(x) as a
      from jsonb_array_elements_text(coalesce(p_entry->'aliases'->'ar', '[]'::jsonb)) as t(x)
      union all
      select pg_catalog.btrim(x) as a
      from jsonb_array_elements_text(coalesce(p_entry->'aliases'->'en', '[]'::jsonb)) as t(x)
    ) s
    where a <> ''
      and a is distinct from v_name_ar
      and a is distinct from v_name_en;
  elsif jsonb_typeof(p_entry->'aliases') = 'array' then
    select coalesce(pg_catalog.array_agg(distinct a order by a), '{}')
    into v_aliases
    from (
      select pg_catalog.btrim(x) as a
      from jsonb_array_elements_text(p_entry->'aliases') as t(x)
    ) s
    where a <> ''
      and a is distinct from v_name_ar
      and a is distinct from v_name_en;
  else
    v_aliases := '{}';
  end if;

  if jsonb_typeof(p_entry->'brand') = 'object' then
    v_brand_ar := nullif(pg_catalog.btrim(coalesce(p_entry->'brand'->>'ar', '')), '');
    v_brand_en := nullif(pg_catalog.btrim(coalesce(p_entry->'brand'->>'en', '')), '');
  end if;
  v_variant := nullif(pg_catalog.btrim(coalesce(p_entry->>'variant', '')), '');
  v_group := nullif(pg_catalog.btrim(coalesce(p_entry->>'group', '')), '');
  v_family := nullif(pg_catalog.btrim(coalesce(p_entry->>'family', '')), '');

  if jsonb_typeof(p_entry->'practical') = 'object' then
    v_p_step := pg_catalog.round((p_entry->'practical'->>'step')::numeric, 3);
    v_p_min := pg_catalog.round((p_entry->'practical'->>'min')::numeric, 3);
    v_p_typ := pg_catalog.round((p_entry->'practical'->>'typical')::numeric, 3);
    v_p_max := pg_catalog.round((p_entry->'practical'->>'max')::numeric, 3);
  end if;

  v_contains := case when jsonb_typeof(p_entry->'contains') = 'object' then p_entry->'contains' else null end;
  v_diet := case when jsonb_typeof(p_entry->'diet') = 'object' then p_entry->'diet' else null end;
  v_popularity := case when jsonb_typeof(p_entry->'popularity') = 'number' then (p_entry->>'popularity')::smallint else null end;
  v_trust := coalesce(p_entry->>'trust', 'verified');
  if v_trust not in ('verified', 'estimated', 'hidden') then
    raise exception 'invalid_trust: %', v_slug using errcode = '22023';
  end if;
  v_note := case when jsonb_typeof(p_entry->'note') = 'object' then p_entry->'note' else null end;
  if v_trust = 'estimated' and v_note is null then
    raise exception 'missing_note: %', v_slug using errcode = '22023';
  end if;
  v_weight := coalesce((p_entry->>'weight')::smallint, 20);
  v_exact := coalesce((p_entry->>'exact')::boolean, false);
  v_line := nullif(pg_catalog.btrim(coalesce(p_entry->>'line', '')), '');
  v_source := case when jsonb_typeof(p_entry->'source') = 'object' then p_entry->'source' else null end;
  v_check := case when jsonb_typeof(p_entry->'check') = 'object' then p_entry->'check' else null end;

  v_search_norm := app_private.normalize_search_text_v2(
    pg_catalog.concat_ws(
      ' ',
      v_name_ar,
      v_name_en,
      v_brand_ar,
      v_brand_en,
      v_variant,
      pg_catalog.array_to_string(v_aliases, ' ')
    )
  );

  -- Build servings list (always ensuring a 100 g / 100 ml reference serving exists).
  v_servings := coalesce(p_entry->'servings', '[]'::jsonb);
  if jsonb_typeof(v_servings) <> 'array' then
    raise exception 'invalid_servings: %', v_slug using errcode = '22023';
  end if;

  for v_srv in select value from jsonb_array_elements(v_servings) loop
    v_idx := v_idx + 1;
    v_srv_qty := pg_catalog.round((v_srv->>'quantity')::numeric, 3);
    v_srv_ar := nullif(pg_catalog.btrim(coalesce(v_srv->>'ar', '')), '');
    v_srv_en := nullif(pg_catalog.btrim(coalesce(v_srv->>'en', '')), '');
    if v_srv_qty is null or v_srv_qty <= 0 or (v_srv_ar is null and v_srv_en is null) then
      raise exception 'invalid_serving_entry: %', v_slug using errcode = '22023';
    end if;
    v_unit_key := nullif(pg_catalog.btrim(coalesce(v_srv->>'unitKey', '')), '');
    if v_unit_key is null then
      v_unit_key := pg_catalog.regexp_replace(
        pg_catalog.lower(coalesce(v_srv_en, 'serving')),
        '[^a-z0-9]+',
        '_',
        'g'
      );
      v_unit_key := pg_catalog.btrim(v_unit_key, '_');
      if v_unit_key = '' then
        v_unit_key := 'serving_' || v_idx::text;
      end if;
    end if;
    if v_unit_key = any(v_seen_keys) then
      v_unit_key := v_unit_key || '_' || v_idx::text;
    end if;
    v_seen_keys := pg_catalog.array_append(v_seen_keys, v_unit_key);
    if v_unit_key = 'reference' or v_srv_qty = 100 then
      v_has_ref := true;
    end if;
    v_clean_servings := v_clean_servings || jsonb_build_array(
      jsonb_build_object(
        'unit_key', v_unit_key,
        'label_ar', v_srv_ar,
        'label_en', v_srv_en,
        'basis_qty', v_srv_qty
      )
    );
  end loop;

  if not v_has_ref then
    v_clean_servings := jsonb_build_array(
      jsonb_build_object(
        'unit_key', 'reference',
        'label_ar', case when v_basis = 'ml' then '100 مل' else '100 جم' end,
        'label_en', case when v_basis = 'ml' then '100 ml' else '100 g' end,
        'basis_qty', 100.000::numeric(12, 3)
      )
    ) || v_clean_servings;
  end if;

  v_payload := jsonb_strip_nulls(
    jsonb_build_object(
      'name_ar', v_name_ar,
      'name_en', v_name_en,
      'basis', v_basis,
      'product_identity_norm', v_product_norm,
      'preparation_identity_norm', v_prep_norm,
      'weighing_state', v_weighing_state,
      'kcal', v_kcal,
      'protein_g', v_protein,
      'carbohydrate_g', v_carbs,
      'fat_g', v_fat,
      'fiber_g', v_fiber
    )
  );

  select d.food_id, f.current_version, f.lifecycle_state
  into v_existing_food_id, v_existing_version, v_existing_lifecycle
  from public.food_catalogue_details d
  join public.foods f on f.id = d.food_id
  where d.slug = v_slug
  for update of f, d;

  if not found then
    v_food_id := pg_catalog.gen_random_uuid();
    insert into public.foods (id, created_by, origin_workspace_id, current_version, lifecycle_state)
    values (v_food_id, p_actor_id, null, 1, 'active');

    -- Imported catalogue entries must not consume creator/platform daily addition limits.
    delete from public.catalog_addition_limits where food_id = v_food_id;

    insert into public.food_versions (
      food_id, version, payload, created_by, name_ar, name_en, basis,
      product_identity_norm, preparation_identity_norm, weighing_state,
      kcal, protein_g, carbohydrate_g, fat_g, fiber_g
    ) values (
      v_food_id, 1, v_payload, p_actor_id, v_name_ar, v_name_en, v_basis,
      v_product_norm, v_prep_norm, v_weighing_state,
      v_kcal, v_protein, v_carbs, v_fat, v_fiber
    );

    insert into public.food_serving_units (
      food_id, food_version, basis, unit_key, label_ar, label_en, basis_qty
    )
    select
      v_food_id, 1, v_basis,
      s->>'unit_key', s->>'label_ar', s->>'label_en', (s->>'basis_qty')::numeric(12, 3)
    from jsonb_array_elements(v_clean_servings) as s;

    perform app_private.reserve_catalog_food_keys(v_food_id, 1);

    insert into public.food_catalogue_details (
      food_id, slug, aliases, search_text_norm, brand_ar, brand_en, variant,
      food_group, family, state, practical_step, practical_min, practical_typical,
      practical_max, contains_flags, diet_flags, popularity, trust, trust_note,
      search_weight, exact_only, product_line, source, check_meta, updated_at
    ) values (
      v_food_id, v_slug, v_aliases, v_search_norm, v_brand_ar, v_brand_en, v_variant,
      v_group, v_family, v_state, v_p_step, v_p_min, v_p_typ,
      v_p_max, v_contains, v_diet, v_popularity, v_trust, v_note,
      v_weight, v_exact, v_line, v_source, v_check,
      pg_catalog.clock_timestamp()
    );

    return jsonb_build_object(
      'action', 'created',
      'slug', v_slug,
      'food_id', v_food_id,
      'version', 1
    );
  end if;

  -- Existing food: compare versioned nutrition fields + servings and detail fields.
  select * into v_existing_fv
  from public.food_versions
  where food_id = v_existing_food_id and version = v_existing_version;

  select * into v_existing_detail
  from public.food_catalogue_details
  where food_id = v_existing_food_id;

  select coalesce(
    pg_catalog.jsonb_agg(
      jsonb_build_object(
        'unit_key', u.unit_key,
        'label_ar', u.label_ar,
        'label_en', u.label_en,
        'basis_qty', u.basis_qty
      )
      order by u.unit_key
    ),
    '[]'::jsonb
  )
  into v_existing_servings
  from public.food_serving_units u
  where u.food_id = v_existing_food_id and u.food_version = v_existing_version;

  select coalesce(
    pg_catalog.jsonb_agg(
      jsonb_build_object(
        'unit_key', s->>'unit_key',
        'label_ar', s->>'label_ar',
        'label_en', s->>'label_en',
        'basis_qty', (s->>'basis_qty')::numeric(12, 3)
      )
      order by s->>'unit_key'
    ),
    '[]'::jsonb
  )
  into v_new_servings_sig
  from jsonb_array_elements(v_clean_servings) as s;

  v_core_changed := (
    v_existing_fv.name_ar is distinct from v_name_ar
    or v_existing_fv.name_en is distinct from v_name_en
    or v_existing_fv.basis is distinct from v_basis
    or v_existing_fv.weighing_state is distinct from v_weighing_state
    or v_existing_fv.kcal is distinct from v_kcal
    or v_existing_fv.protein_g is distinct from v_protein
    or v_existing_fv.carbohydrate_g is distinct from v_carbs
    or v_existing_fv.fat_g is distinct from v_fat
    or v_existing_fv.fiber_g is distinct from v_fiber
    or v_existing_servings is distinct from v_new_servings_sig
  );

  v_detail_changed := (
    v_existing_detail.aliases is distinct from v_aliases
    or v_existing_detail.search_text_norm is distinct from v_search_norm
    or v_existing_detail.brand_ar is distinct from v_brand_ar
    or v_existing_detail.brand_en is distinct from v_brand_en
    or v_existing_detail.variant is distinct from v_variant
    or v_existing_detail.food_group is distinct from v_group
    or v_existing_detail.family is distinct from v_family
    or v_existing_detail.state is distinct from v_state
    or v_existing_detail.practical_step is distinct from v_p_step
    or v_existing_detail.practical_min is distinct from v_p_min
    or v_existing_detail.practical_typical is distinct from v_p_typ
    or v_existing_detail.practical_max is distinct from v_p_max
    or v_existing_detail.contains_flags is distinct from v_contains
    or v_existing_detail.diet_flags is distinct from v_diet
    or v_existing_detail.popularity is distinct from v_popularity
    or v_existing_detail.trust is distinct from v_trust
    or v_existing_detail.trust_note is distinct from v_note
    or v_existing_detail.search_weight is distinct from v_weight
    or v_existing_detail.exact_only is distinct from v_exact
    or v_existing_detail.product_line is distinct from v_line
    or v_existing_detail.source is distinct from v_source
    or v_existing_detail.check_meta is distinct from v_check
  );

  if not v_core_changed and not v_detail_changed and v_existing_lifecycle = 'active' then
    return jsonb_build_object(
      'action', 'unchanged',
      'slug', v_slug,
      'food_id', v_existing_food_id,
      'version', v_existing_version
    );
  end if;

  if v_core_changed then
    v_new_version := v_existing_version + 1;

    insert into public.food_versions (
      food_id, version, payload, created_by, name_ar, name_en, basis,
      product_identity_norm, preparation_identity_norm, weighing_state,
      kcal, protein_g, carbohydrate_g, fat_g, fiber_g
    ) values (
      v_existing_food_id, v_new_version, v_payload, p_actor_id, v_name_ar, v_name_en, v_basis,
      v_product_norm, v_prep_norm, v_weighing_state,
      v_kcal, v_protein, v_carbs, v_fat, v_fiber
    );

    insert into public.food_serving_units (
      food_id, food_version, basis, unit_key, label_ar, label_en, basis_qty
    )
    select
      v_existing_food_id, v_new_version, v_basis,
      s->>'unit_key', s->>'label_ar', s->>'label_en', (s->>'basis_qty')::numeric(12, 3)
    from jsonb_array_elements(v_clean_servings) as s;

    update public.foods
    set current_version = v_new_version,
        lifecycle_state = 'active',
        lifecycle_revision = lifecycle_revision + 1
    where id = v_existing_food_id;

    delete from public.catalog_addition_limits where food_id = v_existing_food_id;

    perform app_private.reserve_catalog_food_keys(v_existing_food_id, v_new_version);

    update public.food_catalogue_details
    set aliases = v_aliases,
        search_text_norm = v_search_norm,
        brand_ar = v_brand_ar,
        brand_en = v_brand_en,
        variant = v_variant,
        food_group = v_group,
        family = v_family,
        state = v_state,
        practical_step = v_p_step,
        practical_min = v_p_min,
        practical_typical = v_p_typ,
        practical_max = v_p_max,
        contains_flags = v_contains,
        diet_flags = v_diet,
        popularity = v_popularity,
        trust = v_trust,
        trust_note = v_note,
        search_weight = v_weight,
        exact_only = v_exact,
        product_line = v_line,
        source = v_source,
        check_meta = v_check,
        updated_at = pg_catalog.clock_timestamp()
    where food_id = v_existing_food_id;

    return jsonb_build_object(
      'action', 'versioned',
      'slug', v_slug,
      'food_id', v_existing_food_id,
      'version', v_new_version
    );
  end if;

  -- Only catalogue details (or lifecycle reactivation) changed; keep current immutable food version.
  if v_existing_lifecycle <> 'active' then
    update public.foods
    set lifecycle_state = 'active',
        lifecycle_revision = lifecycle_revision + 1
    where id = v_existing_food_id;
    delete from public.catalog_addition_limits where food_id = v_existing_food_id;
  end if;

  update public.food_catalogue_details
  set aliases = v_aliases,
      search_text_norm = v_search_norm,
      brand_ar = v_brand_ar,
      brand_en = v_brand_en,
      variant = v_variant,
      food_group = v_group,
      family = v_family,
      state = v_state,
      practical_step = v_p_step,
      practical_min = v_p_min,
      practical_typical = v_p_typ,
      practical_max = v_p_max,
      contains_flags = v_contains,
      diet_flags = v_diet,
      popularity = v_popularity,
      trust = v_trust,
      trust_note = v_note,
      search_weight = v_weight,
      exact_only = v_exact,
      product_line = v_line,
      source = v_source,
      check_meta = v_check,
      updated_at = pg_catalog.clock_timestamp()
  where food_id = v_existing_food_id;

  return jsonb_build_object(
    'action', 'details_updated',
    'slug', v_slug,
    'food_id', v_existing_food_id,
    'version', v_existing_version
  );
end;
$$;

revoke all on function app_private.nutrition_lab_import_food(jsonb, uuid) from public, anon, authenticated, service_role;

-- Update public.catalog_search (SECURITY INVOKER preserved!) to rank food results
-- by exact name, starts-with, alias, word-prefix, contains; then popularity;
-- with Arabic-Indic digit & spelling normalization.
create or replace function public.catalog_search(
  kind text,
  query text default null,
  filters jsonb default '{}'::jsonb,
  cursor text default null,
  workspace_id uuid default null
)
returns table(
  result_id uuid,
  result_workspace_id uuid,
  result_version integer,
  result_payload jsonb,
  result_created_by uuid,
  result_origin_workspace_id uuid
)
language plpgsql
stable
set search_path = ''
as $function$
declare
  page_limit integer := 50;
  cursor_id uuid;
  normalized_query text;
  normalized_query_v2 text;
  muscle_filter text;
  equipment_filter jsonb;
  basis_filter text;
  cursor_rank integer;
  cursor_pop integer;
  -- Foods still waiting for a check, or left out of new choices, are only for the platform owner.
  see_hidden boolean := kind = 'food' and app_private.is_platform_owner();
begin
  if kind = 'variation' then
    return query select * from app_private.catalog_search_variation(query, filters, "cursor", workspace_id);
    return;
  end if;
  if kind in ('exercise', 'food') then
    if not app_private.catalog_can_read_global() then
      raise exception using errcode = '42501', message = 'not_permitted';
    end if;
    if kind = 'exercise' and workspace_id is not null and not app_private.is_platform_owner()
      and not app_private.has_workspace_access(workspace_id, 'coaching_work') then
      raise exception using errcode = '42501', message = 'not_permitted';
    end if;
  elsif kind = 'workspace_exercise' then
    if workspace_id is null or not app_private.has_workspace_access(workspace_id, 'coaching_work') then
      raise exception using errcode = '42501', message = 'not_permitted';
    end if;
  else
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;

  if kind = 'food' then
    if filters is null or jsonb_typeof(filters) <> 'object' then
      raise exception using errcode = '22023', message = 'invalid_filters';
    end if;
    if filters ? 'page_size' then
      if filters->>'page_size' !~ '^[0-9]+$' then
        raise exception using errcode = '22023', message = 'invalid_page_size';
      end if;
      page_limit := least(greatest((filters->>'page_size')::integer, 1), 50);
    end if;
    if "cursor" is not null then
      if "cursor" !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        raise exception using errcode = '22023', message = 'invalid_cursor';
      end if;
      cursor_id := "cursor"::uuid;
    end if;
    normalized_query_v2 := nullif(app_private.normalize_search_text_v2(coalesce(query, '')), '');
    basis_filter := filters->>'basis';

    if normalized_query_v2 is null and basis_filter is null then
      return query
        with page as materialized (
          select f.id, f.current_version, f.created_by, f.origin_workspace_id
          from public.catalog_foods_safe f
          left join public.food_catalogue_details d on d.food_id = f.id
          where f.lifecycle_state = 'active'
            and (see_hidden or d.trust is distinct from 'hidden')
            and (cursor_id is null or f.id > cursor_id)
          order by f.id
          limit page_limit
        )
        select page.id, null::uuid, v.version, v.payload, page.created_by, page.origin_workspace_id
        from page
        join public.food_versions v on v.food_id = page.id and v.version = page.current_version
        order by page.id;
      return;
    end if;

    if cursor_id is not null and normalized_query_v2 is not null then
      select scored.match_rank, scored.pop_score
      into cursor_rank, cursor_pop
      from (
        select
          f.id,
          case
            when n.ar_norm = normalized_query_v2 or n.en_norm = normalized_query_v2 then 0
            when n.ar_norm like normalized_query_v2 || '%' or n.en_norm like normalized_query_v2 || '%' then 1
            when exists (
              select 1 from pg_catalog.unnest(coalesce(d.aliases, '{}'::text[])) as al(val)
              where app_private.normalize_search_text_v2(al.val) = normalized_query_v2
            ) then 2
            when (' ' || n.ar_norm) like '% ' || normalized_query_v2 || '%'
              or (' ' || n.en_norm) like '% ' || normalized_query_v2 || '%'
              or (' ' || coalesce(d.search_text_norm, '')) like '% ' || normalized_query_v2 || '%' then 3
            when n.ar_norm like '%' || normalized_query_v2 || '%'
              or n.en_norm like '%' || normalized_query_v2 || '%'
              or coalesce(d.search_text_norm, '') like '%' || normalized_query_v2 || '%' then 4
            else 99
          end as match_rank,
          coalesce(d.search_weight, 0)::integer as pop_score
        from public.catalog_foods_safe f
        join public.food_versions v on v.food_id = f.id and v.version = f.current_version
        left join public.food_catalogue_details d on d.food_id = f.id
        cross join lateral (
          select
            app_private.normalize_search_text_v2(coalesce(v.payload->>'name_ar', '')) as ar_norm,
            app_private.normalize_search_text_v2(coalesce(v.payload->>'name_en', '')) as en_norm
        ) n
        where f.id = cursor_id and f.lifecycle_state = 'active'
      ) scored;
    end if;

    return query
      with candidates as materialized (
        select
          f.id,
          v.version,
          v.payload,
          f.created_by,
          f.origin_workspace_id,
          coalesce(d.search_weight, 0)::integer as pop_score,
          case
            when normalized_query_v2 is null then 0
            when n.ar_norm = normalized_query_v2 or n.en_norm = normalized_query_v2 then 0
            when n.ar_norm like normalized_query_v2 || '%' or n.en_norm like normalized_query_v2 || '%' then 1
            when exists (
              select 1 from pg_catalog.unnest(coalesce(d.aliases, '{}'::text[])) as al(val)
              where app_private.normalize_search_text_v2(al.val) = normalized_query_v2
            ) then 2
            when (' ' || n.ar_norm) like '% ' || normalized_query_v2 || '%'
              or (' ' || n.en_norm) like '% ' || normalized_query_v2 || '%'
              or (' ' || coalesce(d.search_text_norm, '')) like '% ' || normalized_query_v2 || '%' then 3
            else 4
          end as match_rank
        from public.catalog_foods_safe f
        join public.food_versions v on v.food_id = f.id and v.version = f.current_version
        left join public.food_catalogue_details d on d.food_id = f.id
        cross join lateral (
          select
            app_private.normalize_search_text_v2(coalesce(v.payload->>'name_ar', '')) as ar_norm,
            app_private.normalize_search_text_v2(coalesce(v.payload->>'name_en', '')) as en_norm
        ) n
        where f.lifecycle_state = 'active'
          and (see_hidden or d.trust is distinct from 'hidden')
          and (basis_filter is null or v.basis = basis_filter)
          and (
            normalized_query_v2 is null
            or n.ar_norm like '%' || normalized_query_v2 || '%'
            or n.en_norm like '%' || normalized_query_v2 || '%'
            or coalesce(d.search_text_norm, '') like '%' || normalized_query_v2 || '%'
          )
      )
      select c.id, null::uuid, c.version, c.payload, c.created_by, c.origin_workspace_id
      from candidates c
      where (
        cursor_id is null
        or (
          normalized_query_v2 is null and c.id > cursor_id
        )
        or (
          normalized_query_v2 is not null
          and cursor_rank is not null
          and (
            c.match_rank > cursor_rank
            or (c.match_rank = cursor_rank and c.pop_score < cursor_pop)
            or (c.match_rank = cursor_rank and c.pop_score = cursor_pop and c.id > cursor_id)
          )
        )
        or (
          normalized_query_v2 is not null and cursor_rank is null and c.id > cursor_id
        )
      )
      order by
        case when normalized_query_v2 is null then 0 else c.match_rank end asc,
        case when normalized_query_v2 is null then 0 else -c.pop_score end asc,
        c.id asc
      limit page_limit;
    return;
  end if;

  if kind = 'exercise' and workspace_id is not null then
    if filters is null or jsonb_typeof(filters) <> 'object' then
      raise exception using errcode = '22023', message = 'invalid_filters';
    end if;
    if filters ? 'page_size' then
      if filters->>'page_size' !~ '^[0-9]+$' then
        raise exception using errcode = '22023', message = 'invalid_page_size';
      end if;
      page_limit := least(greatest((filters->>'page_size')::integer, 1), 50);
    end if;
    if "cursor" is not null then
      if "cursor" !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        raise exception using errcode = '22023', message = 'invalid_cursor';
      end if;
      cursor_id := "cursor"::uuid;
    end if;
    normalized_query := nullif(app_private.normalize_ar_en_v1(coalesce(query, '')), '');
    muscle_filter := filters->>'primary_muscle_code';
    equipment_filter := filters->'equipment_codes';
    if equipment_filter is not null and jsonb_typeof(equipment_filter) <> 'array' then
      raise exception using errcode = '22023', message = 'invalid_equipment_codes';
    end if;

    return query
      with page as materialized (
        select e.id, e.current_version
        from public.exercises e
        join public.exercise_versions v on v.exercise_id = e.id and v.version = e.current_version
        left join public.exercise_overrides o on o.workspace_id = $5 and o.exercise_id = e.id
        left join public.exercise_override_versions ov on ov.workspace_id = o.workspace_id
          and ov.exercise_id = o.exercise_id and ov.version = o.current_version
        where e.lifecycle_state = 'active'
          and (normalized_query is null
            or v.name_norm_ar_v1 like '%' || normalized_query || '%'
            or v.name_norm_en_v1 like '%' || normalized_query || '%'
            or app_private.normalize_ar_en_v1(coalesce(nullif(ov.payload->>'name_en', ''), v.payload->>'name_en', '')) like '%' || normalized_query || '%'
            or app_private.normalize_ar_en_v1(coalesce(nullif(ov.payload->>'name_ar', ''), v.payload->>'name_ar', '')) like '%' || normalized_query || '%'
            or (v.name_norm_ar_v1 = '' and v.name_norm_en_v1 = '' and v.payload::text ilike '%' || query || '%'))
          and (muscle_filter is null or v.payload->>'primary_muscle_code' = muscle_filter)
          and (equipment_filter is null or coalesce(v.payload->'equipment_codes' ?| array(select jsonb_array_elements_text(equipment_filter)), false))
          and (cursor_id is null or e.id > cursor_id)
        order by e.id
        limit page_limit
      )
      select page.id, null::uuid, page.current_version,
        v.payload || jsonb_build_object('effective_fields', app_private.catalog_effective_exercise_fields($5, page.id)),
        null::uuid, null::uuid
      from page
      join public.exercise_versions v on v.exercise_id = page.id and v.version = page.current_version
      order by page.id;
    return;
  end if;

  return query select * from app_private.catalog_search_pre_cutover(kind, query, filters, "cursor", workspace_id);
end;
$function$;
