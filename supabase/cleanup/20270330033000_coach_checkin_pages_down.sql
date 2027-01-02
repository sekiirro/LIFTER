-- Takes 20270330033000 back. The files go first (Check-ins and My work of the coach ask these), then this. No data is lost.
begin;
drop function public.coach_my_work(uuid,date);
drop function public.coach_checkin_open(uuid,uuid,boolean,text);
drop function public.coach_checkin_page(uuid,boolean,text,text,text,integer,integer);
drop function app_private.is_coach_of(uuid);
drop function app_private.coach_checkins(uuid,uuid,date,date,text);
delete from supabase_migrations.schema_migrations where version = '20270330033000';
notify pgrst, 'reload schema';
commit;
