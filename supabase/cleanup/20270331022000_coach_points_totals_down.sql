-- Undo of 20270331022000_coach_points_totals: the three new functions go; nothing else was changed.
begin;
drop function if exists public.coach_point_lines(date, uuid, text, integer, integer, text, integer);
drop function if exists public.coach_points_months(date, date);
drop function if exists app_private.coach_point_facts(uuid, date, date);
comment on function public.coach_my_points(date, date, uuid, text, integer) is null;
delete from supabase_migrations.schema_migrations where version = '20270331022000';
notify pgrst, 'reload schema';
commit;
