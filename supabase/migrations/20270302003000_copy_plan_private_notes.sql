-- Copying one client's nutrition plan to another client takes the food with it and nothing about the first person.
-- Until now "copy from an existing plan" carried their private notes, their plan's title and their targets along.
-- A copy for the same client is unchanged, and so is every workout plan.

-- Only what is listed here travels, so a field added to the document later stays behind until somebody decides about it.
create function app_private.nutrition_for_other_client(p_node jsonb, p_person text[], p_in text default null, p_place bigint default 1)
returns jsonb language sql immutable set search_path = '' as $$
  select case pg_catalog.jsonb_typeof(p_node)
    when 'object' then (
      select coalesce(pg_catalog.jsonb_object_agg(field.k, case
          when field.k in ('title', 'notes', 'note', 'targets') then 'null'::jsonb
          -- A meal or a day called after the person gets a plain name.
          when field.k = 'name' and p_in in ('meals', 'dayTypes') and exists (
            select 1 from pg_catalog.regexp_split_to_table(
                app_private.normalize_ar_en_v1(pg_catalog.concat_ws(' ', field.v ->> 'ar', field.v ->> 'en')), '[[:space:][:punct:]،؛؟]+') as said(word),
              pg_catalog.unnest(p_person) as person(word)
            where said.word = person.word or said.word ~ ('^(و|ف)?(ال|لل|ل|ب|ك)?' || person.word || '$')
          ) then case p_in
            when 'meals' then pg_catalog.jsonb_build_object('ar', 'وجبة ' || p_place, 'en', 'Meal ' || p_place)
            else pg_catalog.jsonb_build_object('ar', 'يوم ' || p_place, 'en', 'Day ' || p_place) end
          else app_private.nutrition_for_other_client(field.v, p_person, field.k) end), '{}'::jsonb)
      from pg_catalog.jsonb_each(p_node) as field(k, v)
      where field.k in ('schemaVersion', 'structure', 'title', 'notes', 'dayTypes', 'implicitDayTypeId', 'meals', 'days',
        'id', 'name', 'ar', 'en', 'trainingDay', 'targets', 'dayIndex', 'dayTypeId', 'note', 'recipeUrl', 'trainingOnly', 'items',
        'foodId', 'foodVersion', 'quantity', 'value', 'unit', 'kind', 'unitKey', 'alternatives'))
    when 'array' then (
      select coalesce(pg_catalog.jsonb_agg(app_private.nutrition_for_other_client(entry.v, p_person, p_in, entry.n) order by entry.n), '[]'::jsonb)
      from pg_catalog.jsonb_array_elements(p_node) with ordinality as entry(v, n))
    else p_node end
$$;
revoke all on function app_private.nutrition_for_other_client(jsonb, text[], text, bigint) from public, anon, authenticated, service_role;

-- One clause in the existing function, right after the copy is sanitised. It is added by text, so nothing else in the
-- function can drift, and the migration stops when the function is not the one that was reviewed.
do $$
declare body text := pg_catalog.pg_get_functiondef('public.copy_plan_to_draft(uuid,uuid,text,uuid,uuid,integer)'::regprocedure);
  anchor constant text := '  v_copied_content := app_private.f19_sanitize_copied_content(v_source_content);';
begin
  if pg_catalog.array_length(pg_catalog.string_to_array(body, anchor), 1) <> 2 then
    raise exception 'copy_plan_to_draft is not the reviewed version';
  end if;
  execute replace(body, anchor, anchor || $add$

  if p_create_mode = 'existing_plan' and v_plan_kind = 'nutrition' then
    v_copied_content := coalesce((
      select app_private.nutrition_for_other_client(
        app_private.nutrition_template_remap_ids(v_copied_content, app_private.nutrition_template_collect_ids(v_copied_content)),
        array(select word from pg_catalog.regexp_split_to_table(app_private.normalize_ar_en_v1(c.name), '[^[:alnum:]]+') as word
          where pg_catalog.length(word) >= 3))
      from public.plan_roots r join public.clients c on c.workspace_id = r.workspace_id and c.id = r.client_id
      where r.workspace_id = p_workspace_id and r.id = p_source_id and r.client_id <> p_target_client_id), v_copied_content);
  end if;$add$);
end $$;
