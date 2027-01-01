-- Takes 20270331011100 back. No data is lost.
begin;
drop function public.coach_checkin_queue(uuid, text, text[], text, text, integer, uuid);
drop function public.coach_item_state(uuid, text, uuid);
delete from supabase_migrations.schema_migrations where version = '20270331011100';
notify pgrst, 'reload schema';
commit;
