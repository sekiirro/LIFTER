-- Back to 20270330020000. Files first: the window for adding people asks these functions. Everybody who was added stays.
begin;
drop function public.manual_client_create_once(uuid, jsonb, text[]);
drop function public.manual_client_known(uuid, jsonb);
drop table app_private.manual_client_requests;
delete from supabase_migrations.schema_migrations where version = '20270330021000';
notify pgrst, 'reload schema';
commit;
