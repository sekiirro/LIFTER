-- Takes 20270328003000 out again.
alter table app_private.retention_purge_allowlist alter column table_oid type oid using table_oid::oid;
