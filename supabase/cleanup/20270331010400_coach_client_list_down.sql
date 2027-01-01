-- Takes 20270331010400 back (after 010500, which uses its two helpers). No data is lost.
begin;
drop function public.coach_client_rows(uuid,uuid[]);
drop function public.coach_client_place(uuid,jsonb,uuid,integer);
drop function app_private.coach_weeks(uuid,uuid,boolean,jsonb);
drop function app_private.coach_term(jsonb);
drop function app_private.only_keys(jsonb,text[]);
drop function app_private.coach_reads_clients(uuid);
delete from supabase_migrations.schema_migrations where version = '20270331010400';
notify pgrst, 'reload schema';
commit;
