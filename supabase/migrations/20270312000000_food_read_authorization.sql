-- Who may read a food, decided in one place and asked at every door.
--
-- Until now the food tables, their "safe" views and three functions only asked "is this a coach?". So any coach could read
-- a hidden food, and a food another team had typed in, by calling the database directly; and the search in a client's
-- intake form offered both to every client. The pages never showed them.
--
-- The rule:
--   * the platform owner reads every food;
--   * a checked food is open, unless it is hidden;
--   * a food a team typed in, that nobody has checked, is for whoever typed it and for that team;
--   * a food without a team can only come from the platform owner (catalog_food_writer_authorized), so it is open to read.
-- Which foods a coach is offered in a plan is decided by nutrition_lab_catalogue, as before; it is a little narrower.
--
-- Needs 20270311001000_nutrition_foods_in_use.sql first: a plan keeps a food that was hidden later, and the plan reader
-- asks for it there. Without that function such a food would drop out of the plan's total, so this stops.
-- The food library's migration does not need this one, nor this one that.
-- Undo: supabase/cleanup/20270312000000_food_read_authorization_down.sql

do $$
begin
  if pg_catalog.to_regprocedure('public.nutrition_foods_in_use(jsonb)') is null then
    raise exception 'food_read_authorization: apply 20270311001000_nutrition_foods_in_use.sql first';
  end if;
end;
$$;

create function app_private.foods_open_to_me()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select f.id
  from public.foods f
  left join public.food_catalogue_details d on d.food_id = f.id
  where (select app_private.is_platform_owner())
    or (d.food_id is not null and d.trust is distinct from 'hidden')
    or (d.food_id is null and (
      f.origin_workspace_id is null
      or f.created_by = (select auth.uid())
      or f.origin_workspace_id in (
        -- Their own workspaces first: asking has_workspace_access of every workspace took 90 ms a query.
        select m.workspace_id from public.workspace_memberships m
        where m.user_id = (select auth.uid()) and m.revoked_at is null
          and app_private.has_workspace_access(m.workspace_id, 'coaching_work')
      )
    ))
$$;
revoke all on function app_private.foods_open_to_me() from public, anon;
grant execute on function app_private.foods_open_to_me() to authenticated;
comment on function app_private.foods_open_to_me() is
  'The only rule for which foods this person may read. Used by the food policies, the safe views and the food searches.';

-- Tables. The question "is this a coach?" stays; the set is worked out once for a query, not once for a row.
alter policy foods_global_read on public.foods
  using ((select app_private.catalog_can_read_global()) and id in (select app_private.foods_open_to_me()));
alter policy food_versions_global_read on public.food_versions
  using ((select app_private.catalog_can_read_global()) and food_id in (select app_private.foods_open_to_me()));
alter policy food_catalogue_details_select on public.food_catalogue_details
  using ((select app_private.catalog_can_read_global()) and food_id in (select app_private.foods_open_to_me()));
alter policy food_serving_units_global_read on public.food_serving_units
  using ((select app_private.catalog_can_read_global()) and food_id in (select app_private.foods_open_to_me()));
alter policy food_lifecycle_events_global_read on public.food_lifecycle_events
  using ((select app_private.catalog_can_read_global()) and food_id in (select app_private.foods_open_to_me()));
alter policy food_alternatives_global_read on public.food_default_alternatives
  using ((select app_private.catalog_can_read_global())
    and food_id in (select app_private.foods_open_to_me())
    and alternative_food_id in (select app_private.foods_open_to_me()));

-- Views belong to the database owner, so the policies above do not reach them. Their columns stay as they are;
-- catalog_food_export_safe is made of the first two and follows them.
create or replace view public.catalog_foods_safe with (security_barrier = true) as
  select f.id, f.current_version, f.lifecycle_state, f.created_at,
    case when (select app_private.is_platform_owner()) then f.created_by end as created_by,
    case when (select app_private.is_platform_owner()) then f.origin_workspace_id end as origin_workspace_id
  from public.foods f
  where (select app_private.catalog_can_read_global()) and f.id in (select app_private.foods_open_to_me());

create or replace view public.catalog_food_versions_safe with (security_barrier = true) as
  select v.food_id, v.version, v.payload, v.created_at,
    case when (select app_private.is_platform_owner()) then f.created_by end as created_by,
    case when (select app_private.is_platform_owner()) then f.origin_workspace_id end as origin_workspace_id,
    v.name_ar, v.name_en, v.basis, v.product_identity_norm, v.preparation_identity_norm, v.weighing_state,
    v.kcal, v.protein_g, v.carbohydrate_g, v.fat_g, v.fiber_g
  from public.food_versions v join public.foods f on f.id = v.food_id
  where (select app_private.catalog_can_read_global()) and f.id in (select app_private.foods_open_to_me());

create or replace view public.catalog_food_serving_units_safe with (security_barrier = true) as
  select s.food_id, s.food_version, s.basis, s.unit_key, s.label_ar, s.label_en, s.basis_qty
  from public.food_serving_units s
  where (select app_private.catalog_can_read_global()) and s.food_id in (select app_private.foods_open_to_me());

-- Functions that read with the owner's rights. One line is added to each; if a function no longer looks as expected, the
-- migration stops instead of leaving a door open.
do $$
declare
  def text;
  change record;
begin
  -- One of these functions sets pg_trgm.similarity_threshold. The setting exists only once the extension is loaded in
  -- this connection, and using it loads it.
  perform extensions.similarity('a', 'b');
  for change in
    select * from (values
      ('public.catalog_food_duplicate_candidates(text,text,text,text,text,text,numeric)',
       $a$join public.foods f on f.id = k.food_id and f.lifecycle_state = 'active' and f.current_version = k.version$a$,
       $b$join public.foods f on f.id = k.food_id and f.lifecycle_state = 'active' and f.current_version = k.version
      and f.id in (select app_private.foods_open_to_me())$b$, 1),
      ('public.catalog_food_duplicate_candidates(text,text,text,text,text,text,numeric)',
       $a$where f.lifecycle_state = 'active' and v.basis = p_basis$a$,
       $b$where f.lifecycle_state = 'active' and f.id in (select app_private.foods_open_to_me()) and v.basis = p_basis$b$, 2),
      ('public.catalog_resolve_food_selection(uuid)',
       $a$if cycle_found or terminal_state <> 'active' then return null; end if;$a$,
       $b$if cycle_found or terminal_state <> 'active'
    or terminal_id not in (select app_private.foods_open_to_me()) then return null; end if;$b$, 1),
      ('public.search_client_intake_suggestions(text,text,integer)',
       $a$on fv.food_id = f.id and fv.version = f.current_version
      where f.lifecycle_state = 'active'$a$,
       $b$on fv.food_id = f.id and fv.version = f.current_version
      where f.lifecycle_state = 'active'
        and f.id in (select app_private.foods_open_to_me())$b$, 1)
    ) as c(signature, was, becomes, times)
  loop
    def := pg_catalog.pg_get_functiondef(change.signature::pg_catalog.regprocedure);
    if (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, change.was, '')))
        / pg_catalog.length(change.was) <> change.times then
      raise exception 'food_read_authorization: % is not as expected', change.signature;
    end if;
    execute pg_catalog.replace(def, change.was, change.becomes);
  end loop;
end;
$$;
