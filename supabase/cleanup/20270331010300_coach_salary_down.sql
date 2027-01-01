-- Takes 20270331010300 back. No data is lost.
begin;
drop function public.coach_my_salary(date,date);
delete from supabase_migrations.schema_migrations where version = '20270331010300';
notify pgrst, 'reload schema';
commit;
