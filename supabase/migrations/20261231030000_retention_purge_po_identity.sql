-- F26-REV-01: bind an active run to the authenticated Platform Owner that
-- entered through purge_retention_for_platform_owner(). Existing completed
-- run evidence remains readable with a NULL actor; newly inserted runs capture
-- the JWT subject while the authenticated wrapper's claims are still present.
alter table app_private.retention_purge_runs
  add column started_by_user_id uuid default auth.uid();

create or replace function app_private.retention_purge_context_allows(
  p_table_oid oid,
  p_operation text
) returns boolean
language sql stable security definer set search_path = '' as $$
  select current_user = 'postgres'
    and auth.uid() is not null
    and app_private.is_platform_owner()
    and exists (
      select 1 from app_private.retention_purge_runs r
      where r.run_id = case
        when nullif(current_setting('app_private.retention_purge_run_id',true),'')
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then nullif(current_setting('app_private.retention_purge_run_id',true),'')::uuid
        else null::uuid
      end
      and r.status = 'running'
      and r.started_by_user_id = auth.uid()
    )
    and exists (
      select 1 from app_private.retention_purge_allowlist a
      where a.table_oid = p_table_oid
        and case p_operation
          when 'DELETE' then a.can_delete
          when 'UPDATE' then a.can_update
          else false
        end
    )
$$;
alter function app_private.retention_purge_context_allows(oid,text) owner to postgres;

-- Invoker trigger guards call this helper for their normal deny path, so its
-- EXECUTE grant is required by those guards. The helper itself now returns
-- true only for an authenticated PO whose subject owns the locked running row.
revoke all on function app_private.retention_purge_context_allows(oid,text)
  from public,anon,authenticated,service_role;
grant execute on function app_private.retention_purge_context_allows(oid,text)
  to authenticated,anon,service_role;
