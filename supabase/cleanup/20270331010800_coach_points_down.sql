-- Takes 20270331010800 back. No data is lost.
begin;
drop function public.coach_my_points(date, date, uuid, text, integer);
delete from supabase_migrations.schema_migrations where version = '20270331010800';
notify pgrst, 'reload schema';
commit;
