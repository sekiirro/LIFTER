-- Undo of 20270330022000: the page names no gym again and says "this gym".
begin;
drop function if exists public.my_stopped_gyms();
delete from supabase_migrations.schema_migrations where version = '20270330022000';
notify pgrst, 'reload schema';
commit;
