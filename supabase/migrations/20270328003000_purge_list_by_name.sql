-- The tables the retention purge may touch were kept by their internal number. A database restored from a dump gives its tables new numbers,
-- so the list then pointed at nothing, or at another table. regclass keeps the same number, but a dump writes it as the table's name.
alter table app_private.retention_purge_allowlist alter column table_oid type regclass using table_oid::regclass;
