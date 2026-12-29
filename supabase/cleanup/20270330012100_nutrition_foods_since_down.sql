-- Takes the read of changed foods away again. Put the app back first: the newer one asks for it.
begin;
drop function public.nutrition_foods_since(jsonb);
delete from supabase_migrations.schema_migrations where version = '20270330012100';
notify pgrst, 'reload schema';
commit;
