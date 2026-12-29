-- Undo of 20270330010100: the service key may call the three readings again, as before.
begin;
grant execute on function public.wo_home_turns(uuid), public.wo_home_month(uuid), public.wo_home_clients(uuid) to service_role;
delete from supabase_migrations.schema_migrations where version = '20270330010100';
notify pgrst, 'reload schema';
commit;
