-- Takes 20270331010100 back. No data is lost.
begin;
drop function public.coach_overdue_forms(uuid,text,text,integer);
delete from supabase_migrations.schema_migrations where version = '20270331010100';
notify pgrst, 'reload schema';
commit;
