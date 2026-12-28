-- The foods of a plan, for whoever may open that plan.
--
-- The Nutrition Lab read the foods of a plan from the food views. Once those show a coach only the foods they may choose from
-- (20270312000000_food_read_authorization), a food that was hidden after it went into a plan, or was typed by another team, would be
-- "unavailable" there and missing from the day's total. This gives exactly those foods, and nothing else:
--   * the person must have coaching access to a workspace whose nutrition plan, published version or template holds the food,
--     or the food must be in one of LIFTER's own templates;
--   * the food must really be in it, in that version, as a food or as a replacement.
-- A list of ids alone opens nothing. The catalogue does not ask this function, so a hidden food is still never offered.
--
-- Accepted: saving a draft does not ask whether the coach may see its foods. Someone who already knows the random id of a
-- hidden food could put it in their own draft and read its name and nutrients here. Refusing the save would be worse: an undo
-- that brings back a food hidden a minute ago would stop the coach's plan from saving. Foods hold no personal data.
-- Undo: supabase/cleanup/20270311001000_nutrition_foods_in_use_down.sql
create or replace function public.nutrition_foods_in_use(p_foods jsonb)
returns table (
  food_id uuid,
  version integer,
  name_ar text,
  name_en text,
  basis text,
  product_identity_norm text,
  preparation_identity_norm text,
  weighing_state text,
  kcal numeric,
  protein_g numeric,
  carbohydrate_g numeric,
  fat_g numeric,
  fiber_g numeric,
  servings jsonb
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_mine uuid[];
begin
  if auth.uid() is null or not (select app_private.catalog_can_read_global()) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_foods is null
    or pg_catalog.jsonb_typeof(p_foods) <> 'array'
    or pg_catalog.jsonb_array_length(p_foods) > 200
    or exists (
      select 1 from pg_catalog.jsonb_array_elements(p_foods) e
      where pg_catalog.jsonb_typeof(e) <> 'object'
        or (e ->> 'id') is null
        or (e ->> 'id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or (e ->> 'version') is null
        or (e ->> 'version') !~ '^[1-9][0-9]{0,8}$'
    ) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  -- Their own workspaces first: asking has_workspace_access of every workspace took 90 ms with 234 of them.
  if (select app_private.is_platform_owner()) then
    select coalesce(pg_catalog.array_agg(w.id), '{}') into v_mine
    from public.workspaces w
    where app_private.has_workspace_access(w.id, 'coaching_work');
  else
    select coalesce(pg_catalog.array_agg(m.workspace_id), '{}') into v_mine
    from public.workspace_memberships m
    where m.user_id = auth.uid() and m.revoked_at is null
      and app_private.has_workspace_access(m.workspace_id, 'coaching_work');
  end if;

  return query
    with asked as (
      select distinct (e ->> 'id')::uuid as id, (e ->> 'version')::integer as version
      from pg_catalog.jsonb_array_elements(p_foods) e
    ),
    held as (
      select d.content as document
      from public.plan_drafts d
      join public.plan_roots r on r.workspace_id = d.workspace_id and r.id = d.plan_id
      where r.plan_kind = 'nutrition' and d.workspace_id = any (v_mine)
      union all
      select c.document from public.nutrition_plan_version_contents c where c.workspace_id = any (v_mine)
      union all
      select t.document from public.nutrition_workspace_template_versions t where t.workspace_id = any (v_mine)
      union all
      select g.document from public.nutrition_global_template_versions g
    )
    select v.food_id, v.version, v.name_ar, v.name_en, v.basis, v.product_identity_norm,
      v.preparation_identity_norm, v.weighing_state, v.kcal, v.protein_g, v.carbohydrate_g, v.fat_g, v.fiber_g,
      coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'unit_key', s.unit_key, 'label_ar', s.label_ar, 'label_en', s.label_en, 'basis_qty', s.basis_qty
        ) order by s.unit_key)
        from public.food_serving_units s
        where s.food_id = v.food_id and s.food_version = v.version
      ), '[]'::jsonb)
    from asked a
    join public.food_versions v on v.food_id = a.id and v.version = a.version
    where exists (
      select 1 from held h
      -- The text is looked through first: it is quick, and nearly every plan is put aside by it.
      where pg_catalog.strpos(h.document::text, a.id::text) > 0
        and pg_catalog.jsonb_path_exists(
          h.document,
          '$.** ? (@.foodId == $id && @.foodVersion == $version)',
          pg_catalog.jsonb_build_object('id', a.id, 'version', a.version)
        )
    );
end
$function$;
alter function public.nutrition_foods_in_use(jsonb) owner to postgres;
revoke all on function public.nutrition_foods_in_use(jsonb) from public, anon, service_role;
grant execute on function public.nutrition_foods_in_use(jsonb) to authenticated;
comment on function public.nutrition_foods_in_use(jsonb) is
  'Foods, by id and version, that are in a nutrition plan, published version or template this coach may open. For reading what is there, never for choosing.';
