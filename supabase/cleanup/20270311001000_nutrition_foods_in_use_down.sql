-- Undo 20270311001000. First put back the reader that asks the food views, or a plan with a hidden food cannot be counted.
begin;
drop function if exists public.nutrition_foods_in_use(jsonb);
delete from supabase_migrations.schema_migrations where version = '20270311001000';
commit;
