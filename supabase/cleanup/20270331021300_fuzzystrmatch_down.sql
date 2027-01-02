-- Takes the extension away only while nothing else calls it.
begin;
do $$ begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('app_private', 'public')
    and p.prosrc ~* 'extensions\.(levenshtein|soundex|metaphone|dmetaphone|difference|daitch)') then
    drop extension if exists fuzzystrmatch;
  end if;
end $$;
delete from supabase_migrations.schema_migrations where version = '20270331021300';
commit;
