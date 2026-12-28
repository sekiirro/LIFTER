-- Undo 20270312001000_food_library.sql. Foods, versions and history stay. Spellings and brands of team foods, and the
-- marks on corrected foods, are lost: run it only on a database where that is accepted.
drop function if exists public.food_library_judge(uuid, text, uuid);
drop function if exists public.food_library_save(uuid, integer, uuid, uuid, jsonb, jsonb);
drop function if exists app_private.food_library_admit(uuid, text, jsonb);
drop function if exists public.food_library_record(uuid);
drop function if exists public.food_library_desk();
drop function if exists app_private.food_library_entry(uuid);
drop function if exists app_private.food_library_may_see(uuid);
drop function if exists app_private.food_weighing_of(text);
drop table if exists public.food_team_details;
do $$
declare def text := pg_catalog.pg_get_functiondef('app_private.nutrition_lab_import_food(jsonb,uuid)'::regprocedure);
  a integer; b integer;
begin
  a := strpos(def, $a$  if v_existing_lifecycle <> 'active' or exists ($a$);
  b := strpos(def, '  -- Existing food: compare versioned nutrition fields');
  if a > 0 and b > a then execute left(def, a - 1) || substr(def, b); end if;
end;
$$;
do $$
declare def text := pg_catalog.pg_get_functiondef('app_private.catalog_write_audit(uuid,text,text,uuid,uuid,jsonb)'::regprocedure);
begin execute pg_catalog.replace(def, $a$ 'catalog.food_judged',$a$, ''); exception when others then raise; end;
$$;
do $$
declare def text := pg_catalog.pg_get_functiondef('app_private.catalog_write_audit(uuid,text,text,uuid,uuid,jsonb)'::regprocedure);
begin execute pg_catalog.replace(def, $a$, 'catalog.food_judged'))$a$, '))'); end;
$$;
alter table public.food_catalogue_details
  drop constraint if exists food_catalogue_details_corrected_check,
  drop column if exists corrected_version, drop column if exists corrected_at,
  drop column if exists corrected_by, drop column if exists shown_as;
