-- Files of the page back first, then this: the page needs these functions.
-- Undo of 20270330005000_wo_priorities_board.sql. It only added functions; read marks it wrote are the feed's own and stay valid.
BEGIN;
DROP FUNCTION IF EXISTS public.set_priorities_read(uuid, text[]);
DROP FUNCTION IF EXISTS public.read_priorities_people(uuid, text, text, integer, text, boolean);
DROP FUNCTION IF EXISTS public.read_priorities_board(uuid, text, boolean, text);
DROP FUNCTION IF EXISTS app_private.wo_priorities_person(uuid, text, uuid, uuid, text);
DROP FUNCTION IF EXISTS app_private.wo_priorities_rows(uuid, uuid, text, boolean);
DELETE FROM supabase_migrations.schema_migrations WHERE version = '20270330005000';
COMMIT;
NOTIFY pgrst, 'reload schema';
