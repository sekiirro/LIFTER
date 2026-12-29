-- Undo of 20270330013000. Encrypted copies in browsers can never be opened again after this.
begin;
drop function public.device_draft_place(text, uuid);
drop function public.device_draft_key(text, uuid, uuid);
drop table app_private.device_draft_secrets;
delete from supabase_migrations.schema_migrations where version = '20270330013000';
notify pgrst, 'reload schema';
commit;
