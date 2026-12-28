-- Nutrition Lab package 3: allow optional boolean `trainingOnly` on nutrition meals.
-- Absent means every day; `false` is normalised away by the TS validator.
-- Existing stored documents remain valid without modification.
--
-- Rollback note:
--   Restore app_private.nutrition_validate_document(jsonb) to its previous definition
--   without the `trainingOnly` check.

create or replace function app_private.nutrition_validate_document(p_document jsonb)
returns void
language plpgsql
immutable
security definer
set search_path = ''
as $function$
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

    -- Optional trainingOnly flag (additive v1 extension; absent means every day).
    if v_meal ? 'trainingOnly'
      and jsonb_typeof(v_meal->'trainingOnly') not in ('boolean', 'null') then
      raise exception 'nutrition_invalid_meal' using errcode = '22023';
    end if;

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
end $function$;
