-- Nutrition Lab: "cycle" structure (1-14 named cycles with optional day notes).
-- single_day and seven_day documents are unchanged. create or replace keeps ownership and grants.

create or replace function app_private.nutrition_validate_document(p_document jsonb) returns void
language plpgsql immutable security definer set search_path = '' as $$
declare
  v_key text;
  v_structure text;
  v_day_type_ids text[] := '{}';
  v_seen_ids text[] := '{}';
  v_seen_days integer[] := '{}';
  v_dt jsonb;
  v_day jsonb;
  v_meal jsonb;
  v_item jsonb;
  v_alt jsonb;
  v_meals_arr jsonb;
  v_day_idx integer;
  v_qty_val text;
  v_unit jsonb;
  v_recipe_url text;
  v_host text;
  v_food_id uuid;
  v_food_ver integer;
begin
  if p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'nutrition_invalid_document' using errcode = '22023';
  end if;

  for v_key in select jsonb_object_keys(p_document) loop
    if v_key not in ('schemaVersion', 'structure', 'implicitDayTypeId', 'dayTypes', 'days', 'meals', 'title', 'notes') then
      raise exception 'nutrition_unknown_key' using errcode = '22023';
    end if;
  end loop;

  if jsonb_typeof(p_document->'schemaVersion') <> 'number' or (p_document->>'schemaVersion')::numeric <> 1 then
    raise exception 'nutrition_invalid_schema_version' using errcode = '22023';
  end if;

  v_structure := p_document->>'structure';
  if v_structure is null or v_structure not in ('single_day', 'seven_day', 'cycle') then
    raise exception 'nutrition_invalid_structure' using errcode = '22023';
  end if;

  if jsonb_typeof(p_document->'dayTypes') <> 'array' or jsonb_array_length(p_document->'dayTypes') = 0 then
    raise exception 'nutrition_invalid_day_types' using errcode = '22023';
  end if;

  for v_dt in select value from jsonb_array_elements(p_document->'dayTypes') loop
    if jsonb_typeof(v_dt) <> 'object'
      or coalesce(btrim(v_dt->>'id'), '') = ''
      or (v_dt->>'id') = any(v_day_type_ids)
      or jsonb_typeof(v_dt->'trainingDay') <> 'boolean'
      or jsonb_typeof(v_dt->'name') <> 'object'
      or coalesce(btrim(v_dt->'name'->>'ar'), '') = ''
      or coalesce(btrim(v_dt->'name'->>'en'), '') = '' then
      raise exception 'nutrition_invalid_day_type' using errcode = '22023';
    end if;
    if v_dt->'targets' is not null and jsonb_typeof(v_dt->'targets') <> 'null' then
      if jsonb_typeof(v_dt->'targets') <> 'object'
        or coalesce(v_dt->'targets'->>'kcal', '') !~ '^[0-9]+(\.[0-9]{1,3})?$'
        or coalesce(v_dt->'targets'->>'protein', '') !~ '^[0-9]+(\.[0-9]{1,3})?$'
        or coalesce(v_dt->'targets'->>'carbs', '') !~ '^[0-9]+(\.[0-9]{1,3})?$'
        or coalesce(v_dt->'targets'->>'fat', '') !~ '^[0-9]+(\.[0-9]{1,3})?$' then
        raise exception 'nutrition_invalid_targets' using errcode = '22023';
      end if;
    end if;
    v_day_type_ids := array_append(v_day_type_ids, v_dt->>'id');
  end loop;

  if v_structure = 'single_day' then
    if coalesce(btrim(p_document->>'implicitDayTypeId'), '') = ''
      or not ((p_document->>'implicitDayTypeId') = any(v_day_type_ids))
      or jsonb_typeof(p_document->'meals') <> 'array'
      or (p_document ? 'days' and jsonb_typeof(p_document->'days') <> 'null') then
      raise exception 'nutrition_invalid_single_day' using errcode = '22023';
    end if;
    v_meals_arr := p_document->'meals';
  elsif v_structure = 'cycle' then
    if jsonb_typeof(p_document->'days') is distinct from 'array'
      or jsonb_array_length(p_document->'days') not between 1 and 14
      or (p_document ? 'meals' and jsonb_typeof(p_document->'meals') <> 'null')
      or (p_document ? 'implicitDayTypeId' and jsonb_typeof(p_document->'implicitDayTypeId') <> 'null') then
      raise exception 'nutrition_invalid_cycle' using errcode = '22023';
    end if;
    v_meals_arr := '[]'::jsonb;
    for v_day in select value from jsonb_array_elements(p_document->'days') loop
      if jsonb_typeof(v_day) <> 'object'
        or jsonb_typeof(v_day->'dayIndex') is distinct from 'number'
        or (v_day->>'dayIndex') !~ '^(1[0-3]|[0-9])$'
        or (v_day->>'dayIndex')::integer >= jsonb_array_length(p_document->'days')
        or coalesce(btrim(v_day->>'dayTypeId'), '') = ''
        or not ((v_day->>'dayTypeId') = any(v_day_type_ids))
        or jsonb_typeof(v_day->'meals') is distinct from 'array'
        or (v_day ? 'note' and jsonb_typeof(v_day->'note') not in ('string', 'null'))
        or length(coalesce(v_day->>'note', '')) > 2000 then
        raise exception 'nutrition_invalid_day' using errcode = '22023';
      end if;
      v_day_idx := (v_day->>'dayIndex')::integer;
      if v_day_idx = any(v_seen_days) then
        raise exception 'nutrition_duplicate_day_index' using errcode = '22023';
      end if;
      v_seen_days := array_append(v_seen_days, v_day_idx);
      v_meals_arr := v_meals_arr || (v_day->'meals');
    end loop;
  else
    if jsonb_typeof(p_document->'days') <> 'array'
      or jsonb_array_length(p_document->'days') <> 7
      or (p_document ? 'meals' and jsonb_typeof(p_document->'meals') <> 'null')
      or (p_document ? 'implicitDayTypeId' and jsonb_typeof(p_document->'implicitDayTypeId') <> 'null') then
      raise exception 'nutrition_invalid_seven_day' using errcode = '22023';
    end if;
    v_meals_arr := '[]'::jsonb;
    for v_day in select value from jsonb_array_elements(p_document->'days') loop
      if jsonb_typeof(v_day) <> 'object'
        or jsonb_typeof(v_day->'dayIndex') <> 'number'
        or (v_day->>'dayIndex') !~ '^[0-6]$'
        or coalesce(btrim(v_day->>'dayTypeId'), '') = ''
        or not ((v_day->>'dayTypeId') = any(v_day_type_ids))
        or jsonb_typeof(v_day->'meals') <> 'array' then
        raise exception 'nutrition_invalid_day' using errcode = '22023';
      end if;
      v_day_idx := (v_day->>'dayIndex')::integer;
      if v_day_idx = any(v_seen_days) then
        raise exception 'nutrition_duplicate_day_index' using errcode = '22023';
      end if;
      v_seen_days := array_append(v_seen_days, v_day_idx);
      v_meals_arr := v_meals_arr || (v_day->'meals');
    end loop;
  end if;

  for v_meal in select value from jsonb_array_elements(v_meals_arr) loop
    if jsonb_typeof(v_meal) <> 'object'
      or coalesce(btrim(v_meal->>'id'), '') = ''
      or (v_meal->>'id') = any(v_seen_ids)
      or jsonb_typeof(v_meal->'name') <> 'object'
      or coalesce(btrim(v_meal->'name'->>'ar'), '') = ''
      or coalesce(btrim(v_meal->'name'->>'en'), '') = ''
      or jsonb_typeof(v_meal->'items') <> 'array' then
      raise exception 'nutrition_invalid_meal' using errcode = '22023';
    end if;
    v_seen_ids := array_append(v_seen_ids, v_meal->>'id');

    if v_meal ? 'recipeUrl' and jsonb_typeof(v_meal->'recipeUrl') <> 'null' then
      if jsonb_typeof(v_meal->'recipeUrl') <> 'string' then
        raise exception 'nutrition_invalid_recipe_url' using errcode = '22023';
      end if;
      v_recipe_url := v_meal->>'recipeUrl';
      if v_recipe_url !~ '^https://([^/?#]+)' then
        raise exception 'nutrition_invalid_recipe_url' using errcode = '22023';
      end if;
      v_host := lower(substring(v_recipe_url from '^https://([^/:?#]+)'));
      if v_host not in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'drive.google.com') then
        raise exception 'nutrition_invalid_recipe_url' using errcode = '22023';
      end if;
    end if;

    for v_item in select value from jsonb_array_elements(v_meal->'items') loop
      if jsonb_typeof(v_item) <> 'object'
        or coalesce(btrim(v_item->>'id'), '') = ''
        or (v_item->>'id') = any(v_seen_ids)
        or jsonb_typeof(v_item->'foodVersion') <> 'number'
        or (v_item->>'foodVersion') !~ '^[1-9][0-9]*$'
        or jsonb_typeof(v_item->'quantity') <> 'object'
        or jsonb_typeof(v_item->'alternatives') <> 'array'
        or jsonb_array_length(v_item->'alternatives') > 5 then
        raise exception 'nutrition_invalid_item' using errcode = '22023';
      end if;
      v_food_id := (v_item->>'foodId')::uuid;
      v_food_ver := (v_item->>'foodVersion')::integer;
      v_seen_ids := array_append(v_seen_ids, v_item->>'id');

      v_qty_val := v_item->'quantity'->>'value';
      if v_qty_val is null or v_qty_val !~ '^[0-9]+(\.[0-9]{1,3})?$' or v_qty_val !~ '[1-9]' then
        raise exception 'nutrition_invalid_quantity' using errcode = '22023';
      end if;
      v_unit := v_item->'quantity'->'unit';
      if jsonb_typeof(v_unit) <> 'object' then
        raise exception 'nutrition_invalid_unit' using errcode = '22023';
      end if;

      for v_alt in select value from jsonb_array_elements(v_item->'alternatives') loop
        if jsonb_typeof(v_alt) <> 'object'
          or coalesce(btrim(v_alt->>'id'), '') = ''
          or (v_alt->>'id') = any(v_seen_ids)
          or jsonb_typeof(v_alt->'foodVersion') <> 'number'
          or (v_alt->>'foodVersion') !~ '^[1-9][0-9]*$'
          or jsonb_typeof(v_alt->'quantity') <> 'object' then
          raise exception 'nutrition_invalid_alternative' using errcode = '22023';
        end if;
        v_food_id := (v_alt->>'foodId')::uuid;
        v_food_ver := (v_alt->>'foodVersion')::integer;
        v_seen_ids := array_append(v_seen_ids, v_alt->>'id');

        v_qty_val := v_alt->'quantity'->>'value';
        if v_qty_val is null or v_qty_val !~ '^[0-9]+(\.[0-9]{1,3})?$' or v_qty_val !~ '[1-9]' then
          raise exception 'nutrition_invalid_quantity' using errcode = '22023';
        end if;
        if jsonb_typeof(v_alt->'quantity'->'unit') <> 'object' then
          raise exception 'nutrition_invalid_unit' using errcode = '22023';
        end if;
      end loop;
    end loop;
  end loop;
end $$;

create or replace function app_private.nutrition_compute_values(
  p_document jsonb,
  p_snapshot_map jsonb,
  p_selection jsonb default null
) returns jsonb
language plpgsql immutable security definer set search_path = '' as $$
declare
  v_structure text;
  v_groups jsonb;
  v_group jsonb;
  v_day_index text;
  v_meal jsonb;
  v_meal_id text;
  v_item jsonb;
  v_item_id text;
  v_selected_alt_id text;
  v_alt jsonb;
  v_matched_alt jsonb;
  v_food_id text;
  v_food_version integer;
  v_qty_val text;
  v_unit jsonb;
  v_key text;
  v_entry jsonb;
  v_basis_qty numeric;
  v_per100 jsonb;
  v_item_kcal numeric;
  v_item_protein numeric;
  v_item_carbs numeric;
  v_item_fat numeric;
  v_meal_kcal numeric;
  v_meal_protein numeric;
  v_meal_carbs numeric;
  v_meal_fat numeric;
  v_day_kcal numeric;
  v_day_protein numeric;
  v_day_carbs numeric;
  v_day_fat numeric;
  v_total_kcal numeric := 0;
  v_total_protein numeric := 0;
  v_total_carbs numeric := 0;
  v_total_fat numeric := 0;
  v_items_out jsonb := '{}'::jsonb;
  v_meals_out jsonb := '{}'::jsonb;
  v_days_out jsonb := '{}'::jsonb;
begin
  if p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'nutrition_invalid_document' using errcode = '22023';
  end if;
  if p_snapshot_map is null or jsonb_typeof(p_snapshot_map) <> 'object' then
    raise exception 'nutrition_invalid_snapshot_map' using errcode = '22023';
  end if;
  if p_selection is not null and jsonb_typeof(p_selection) <> 'object' then
    raise exception 'nutrition_invalid_selection' using errcode = '22023';
  end if;

  v_structure := p_document->>'structure';
  if v_structure = 'single_day' then
    v_groups := jsonb_build_array(
      jsonb_build_object('dayIndex', 0, 'meals', coalesce(p_document->'meals', '[]'::jsonb))
    );
  elsif v_structure in ('seven_day', 'cycle') then
    select coalesce(
      jsonb_agg(d order by (d->>'dayIndex')::integer asc),
      '[]'::jsonb
    )
    into v_groups
    from jsonb_array_elements(coalesce(p_document->'days', '[]'::jsonb)) as d;
  else
    raise exception 'nutrition_invalid_structure' using errcode = '22023';
  end if;

  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_day_index := (v_group->>'dayIndex');
    v_day_kcal := 0;
    v_day_protein := 0;
    v_day_carbs := 0;
    v_day_fat := 0;

    for v_meal in select value from jsonb_array_elements(coalesce(v_group->'meals', '[]'::jsonb)) loop
      v_meal_id := v_meal->>'id';
      v_meal_kcal := 0;
      v_meal_protein := 0;
      v_meal_carbs := 0;
      v_meal_fat := 0;

      for v_item in select value from jsonb_array_elements(coalesce(v_meal->'items', '[]'::jsonb)) loop
        v_item_id := v_item->>'id';
        v_selected_alt_id := null;
        if p_selection is not null and p_selection ? v_item_id then
          v_selected_alt_id := p_selection->>v_item_id;
        end if;

        if v_selected_alt_id is not null then
          v_matched_alt := null;
          for v_alt in select value from jsonb_array_elements(coalesce(v_item->'alternatives', '[]'::jsonb)) loop
            if v_alt->>'id' = v_selected_alt_id then
              v_matched_alt := v_alt;
              exit;
            end if;
          end loop;
          if v_matched_alt is null then
            raise exception 'nutrition_alternative_not_found' using errcode = '22023';
          end if;
          v_food_id := v_matched_alt->>'foodId';
          v_food_version := (v_matched_alt->>'foodVersion')::integer;
          v_qty_val := v_matched_alt->'quantity'->>'value';
          v_unit := v_matched_alt->'quantity'->'unit';
        else
          v_food_id := v_item->>'foodId';
          v_food_version := (v_item->>'foodVersion')::integer;
          v_qty_val := v_item->'quantity'->>'value';
          v_unit := v_item->'quantity'->'unit';
        end if;

        v_key := app_private.nutrition_snapshot_map_key(v_food_id, v_food_version, v_unit);
        v_entry := p_snapshot_map -> v_key;
        if v_entry is null or jsonb_typeof(v_entry) <> 'object' then
          raise exception 'nutrition_missing_snapshot_entry' using errcode = '22023';
        end if;

        if (v_unit->>'kind') = 'basis' then
          if (v_entry->>'kind') <> 'basis' or (v_entry->>'basis') <> (v_unit->>'value') then
            raise exception 'nutrition_cross_basis_unit' using errcode = '22023';
          end if;
          v_basis_qty := app_private.nutrition_parse_exact_decimal(v_qty_val);
          v_per100 := v_entry->'per100';
        else
          if (v_entry->>'kind') <> 'serving'
            or (v_entry->>'unitKey') <> (v_unit->>'unitKey')
            or (v_entry->'snapshot'->'serving'->>'servingId') <> (v_unit->>'unitKey') then
            raise exception 'nutrition_invalid_serving_snapshot' using errcode = '22023';
          end if;
          v_basis_qty := app_private.nutrition_parse_exact_decimal(v_qty_val)
            * app_private.nutrition_parse_exact_decimal(v_entry->'snapshot'->'serving'->>'basisQuantity');
          v_per100 := v_entry->'snapshot';
        end if;

        v_item_kcal := app_private.nutrition_parse_exact_decimal(v_per100->>'kcal') * v_basis_qty * 0.01::numeric;
        v_item_protein := app_private.nutrition_parse_exact_decimal(v_per100->>'protein') * v_basis_qty * 0.01::numeric;
        v_item_carbs := app_private.nutrition_parse_exact_decimal(v_per100->>'carbs') * v_basis_qty * 0.01::numeric;
        v_item_fat := app_private.nutrition_parse_exact_decimal(v_per100->>'fat') * v_basis_qty * 0.01::numeric;

        v_items_out := jsonb_set(
          v_items_out,
          array[v_item_id],
          jsonb_build_object(
            'kcal', v_item_kcal::text,
            'protein', v_item_protein::text,
            'carbs', v_item_carbs::text,
            'fat', v_item_fat::text
          ),
          true
        );

        v_meal_kcal := v_meal_kcal + v_item_kcal;
        v_meal_protein := v_meal_protein + v_item_protein;
        v_meal_carbs := v_meal_carbs + v_item_carbs;
        v_meal_fat := v_meal_fat + v_item_fat;
      end loop;

      v_meals_out := jsonb_set(
        v_meals_out,
        array[v_meal_id],
        jsonb_build_object(
          'kcal', v_meal_kcal::text,
          'protein', v_meal_protein::text,
          'carbs', v_meal_carbs::text,
          'fat', v_meal_fat::text
        ),
        true
      );

      v_day_kcal := v_day_kcal + v_meal_kcal;
      v_day_protein := v_day_protein + v_meal_protein;
      v_day_carbs := v_day_carbs + v_meal_carbs;
      v_day_fat := v_day_fat + v_meal_fat;
    end loop;

    v_days_out := jsonb_set(
      v_days_out,
      array[v_day_index],
      jsonb_build_object(
        'kcal', v_day_kcal::text,
        'protein', v_day_protein::text,
        'carbs', v_day_carbs::text,
        'fat', v_day_fat::text
      ),
      true
    );

    v_total_kcal := v_total_kcal + v_day_kcal;
    v_total_protein := v_total_protein + v_day_protein;
    v_total_carbs := v_total_carbs + v_day_carbs;
    v_total_fat := v_total_fat + v_day_fat;
  end loop;

  return jsonb_build_object(
    'schemaVersion', 1,
    'algorithmVersion', 1,
    'items', v_items_out,
    'meals', v_meals_out,
    'days', v_days_out,
    'totals', jsonb_build_object(
      'kcal', v_total_kcal::text,
      'protein', v_total_protein::text,
      'carbs', v_total_carbs::text,
      'fat', v_total_fat::text
    )
  );
end $$;

create or replace function app_private.f18_guard_nutrition_document_ids()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day jsonb;
  v_meal jsonb;
  v_item jsonb;
  v_alt jsonb;
  v_meals jsonb;
begin
  if jsonb_typeof(new.document) <> 'object' then
    raise exception 'nutrition_invalid_document' using errcode = '22023';
  end if;

  if new.document->>'structure' = 'single_day' then
    v_meals := coalesce(new.document->'meals', '[]'::jsonb);
    for v_meal in select value from jsonb_array_elements(v_meals) loop
      for v_item in select value from jsonb_array_elements(coalesce(v_meal->'items', '[]'::jsonb)) loop
        if not app_private.f18_is_canonical_uuid_v4(v_item->>'id') then
          raise exception 'nutrition_invalid_document' using errcode = '22023';
        end if;
        for v_alt in select value from jsonb_array_elements(coalesce(v_item->'alternatives', '[]'::jsonb)) loop
          if not app_private.f18_is_canonical_uuid_v4(v_alt->>'id') then
            raise exception 'nutrition_invalid_document' using errcode = '22023';
          end if;
        end loop;
      end loop;
    end loop;
  elsif new.document->>'structure' in ('seven_day', 'cycle') then
    for v_day in select value from jsonb_array_elements(coalesce(new.document->'days', '[]'::jsonb)) loop
      for v_meal in select value from jsonb_array_elements(coalesce(v_day->'meals', '[]'::jsonb)) loop
        for v_item in select value from jsonb_array_elements(coalesce(v_meal->'items', '[]'::jsonb)) loop
          if not app_private.f18_is_canonical_uuid_v4(v_item->>'id') then
            raise exception 'nutrition_invalid_document' using errcode = '22023';
          end if;
          for v_alt in select value from jsonb_array_elements(coalesce(v_item->'alternatives', '[]'::jsonb)) loop
            if not app_private.f18_is_canonical_uuid_v4(v_alt->>'id') then
              raise exception 'nutrition_invalid_document' using errcode = '22023';
            end if;
          end loop;
        end loop;
      end loop;
    end loop;
  else
    raise exception 'nutrition_invalid_document' using errcode = '22023';
  end if;
  return new;
end;
$$;

create or replace function app_private.f23_nutrition_item_path(p_document jsonb, p_item_id text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare d integer; m integer; i integer; v_items jsonb;
begin
  if p_document is null or jsonb_typeof(p_document) <> 'object' or p_item_id is null then
    return null;
  end if;
  if p_document->>'structure' = 'single_day' then
    if jsonb_typeof(p_document->'meals') = 'array' then
      for m in 0 .. jsonb_array_length(p_document->'meals') - 1 loop
        v_items := p_document #> array['meals', m::text, 'items'];
        if jsonb_typeof(v_items) = 'array' then
          for i in 0 .. jsonb_array_length(v_items) - 1 loop
            if v_items->i->>'id' = p_item_id then
              return array['meals', m::text, 'items', i::text];
            end if;
          end loop;
        end if;
      end loop;
    end if;
  elsif p_document->>'structure' in ('seven_day', 'cycle') then
    if jsonb_typeof(p_document->'days') = 'array' then
      for d in 0 .. jsonb_array_length(p_document->'days') - 1 loop
        if jsonb_typeof(p_document #> array['days', d::text, 'meals']) = 'array' then
          for m in 0 .. jsonb_array_length(p_document #> array['days', d::text, 'meals']) - 1 loop
            v_items := p_document #> array['days', d::text, 'meals', m::text, 'items'];
            if jsonb_typeof(v_items) = 'array' then
              for i in 0 .. jsonb_array_length(v_items) - 1 loop
                if v_items->i->>'id' = p_item_id then
                  return array['days', d::text, 'meals', m::text, 'items', i::text];
                end if;
              end loop;
            end if;
          end loop;
        end if;
      end loop;
    end if;
  end if;
  return null;
end $$;
