-- Takes 20270331010500 back (before 010400, whose helpers it uses). No data is lost.
begin;
drop function public.coach_client_file(uuid,uuid);
drop function public.coach_client_has_checkin(uuid,uuid,uuid);
drop function public.coach_client_terms(uuid,uuid,uuid,uuid);
drop function public.coach_client_readings(uuid,uuid,date,date);
drop function public.coach_client_answers(uuid,uuid,uuid[]);
drop function app_private.coach_authors(uuid,uuid,uuid[]);
drop function app_private.reading_authors(jsonb);
delete from supabase_migrations.schema_migrations where version = '20270331010500';
notify pgrst, 'reload schema';
commit;
