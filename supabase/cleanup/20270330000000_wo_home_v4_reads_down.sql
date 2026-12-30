-- Rollback for 20270330000000_wo_home_v4_reads.sql
-- Drops only the three new Home v4 read RPCs (nothing was replaced).

DROP FUNCTION IF EXISTS public.wo_home_turns(uuid);
DROP FUNCTION IF EXISTS public.wo_home_month(uuid);
DROP FUNCTION IF EXISTS public.wo_home_clients(uuid);
delete from supabase_migrations.schema_migrations where version = '20270330000000';
