-- Undo 20270312000000_food_read_authorization.sql. This opens the gap again: any coach can read hidden foods and other
-- teams' foods directly, and intake forms offer both to clients. Nothing is lost.
do $$
declare
  def text;
  one text;
begin
  -- One of these functions sets pg_trgm.similarity_threshold. The setting exists only once the extension is loaded in
  -- this connection, and using it loads it.
  perform extensions.similarity('a', 'b');
  foreach one in array array[
    'public.catalog_food_duplicate_candidates(text,text,text,text,text,text,numeric)',
    'public.catalog_resolve_food_selection(uuid)',
    'public.search_client_intake_suggestions(text,text,integer)'] loop
    def := pg_catalog.pg_get_functiondef(one::pg_catalog.regprocedure);
    def := pg_catalog.replace(def, $a$
      and f.id in (select app_private.foods_open_to_me())$a$, '');
    def := pg_catalog.replace(def, $a$ and f.id in (select app_private.foods_open_to_me()) and v.basis$a$, ' and v.basis');
    def := pg_catalog.replace(def, $a$
    or terminal_id not in (select app_private.foods_open_to_me())$a$, '');
    def := pg_catalog.replace(def, $a$
        and f.id in (select app_private.foods_open_to_me())$a$, '');
    if pg_catalog.strpos(def, 'foods_open_to_me') > 0 then
      raise exception 'food_read_authorization undo: % is not as expected', one;
    end if;
    execute def;
  end loop;
end;
$$;
alter policy foods_global_read on public.foods using ((select app_private.catalog_can_read_global()));
alter policy food_versions_global_read on public.food_versions using ((select app_private.catalog_can_read_global()));
alter policy food_catalogue_details_select on public.food_catalogue_details using ((select app_private.catalog_can_read_global()));
alter policy food_serving_units_global_read on public.food_serving_units using ((select app_private.catalog_can_read_global()));
alter policy food_lifecycle_events_global_read on public.food_lifecycle_events using ((select app_private.catalog_can_read_global()));
alter policy food_alternatives_global_read on public.food_default_alternatives using ((select app_private.catalog_can_read_global()));
create or replace view public.catalog_foods_safe with (security_barrier = true) as
  select f.id, f.current_version, f.lifecycle_state, f.created_at,
    case when (select app_private.is_platform_owner()) then f.created_by end as created_by,
    case when (select app_private.is_platform_owner()) then f.origin_workspace_id end as origin_workspace_id
  from public.foods f where (select app_private.catalog_can_read_global());
create or replace view public.catalog_food_versions_safe with (security_barrier = true) as
  select v.food_id, v.version, v.payload, v.created_at,
    case when (select app_private.is_platform_owner()) then f.created_by end as created_by,
    case when (select app_private.is_platform_owner()) then f.origin_workspace_id end as origin_workspace_id,
    v.name_ar, v.name_en, v.basis, v.product_identity_norm, v.preparation_identity_norm, v.weighing_state,
    v.kcal, v.protein_g, v.carbohydrate_g, v.fat_g, v.fiber_g
  from public.food_versions v join public.foods f on f.id = v.food_id where (select app_private.catalog_can_read_global());
create or replace view public.catalog_food_serving_units_safe with (security_barrier = true) as
  select s.food_id, s.food_version, s.basis, s.unit_key, s.label_ar, s.label_en, s.basis_qty
  from public.food_serving_units s where app_private.catalog_can_read_global();
drop function if exists app_private.foods_open_to_me();
