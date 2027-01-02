-- Back to the plan of 20270331010400.
begin;
alter function public.coach_client_place(uuid, jsonb, uuid, integer) reset enable_nestloop;
delete from supabase_migrations.schema_migrations where version = '20270331021200';
commit;
