#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
container="supabase_db_lifter-stack-c"
old_function="$(git show d1e4cc4f^:supabase/migrations/20270106100300_s92_directory_rpc_reconcile.sql \
  | awk '/^create or replace function public[.]staff_client_directory_v2/{copy=1} /^alter function public[.]staff_client_directory_v2/{copy=0} copy' \
  | sed 's/public[.]staff_client_directory_v2/pg_temp.staff_client_directory_v2/')"
if [[ -z "$old_function" ]]; then
  echo 'Could not extract the pre-Migration-A function from d1e4cc4f^' >&2
  exit 2
fi
{
  printf '%s\n' '\set ON_ERROR_STOP on' 'begin;'
  printf '%s\n' "select jsonb_typeof('{\"search_tokens\":[],\"filters\":{},\"sort\":{\"field\":\"status\",\"direction\":\"asc\"},\"page\":{\"limit\":50,\"cursor\":null}}'::jsonb) as query_type;"
  printf '%s\n' "do \$\$ begin if jsonb_typeof('{\"search_tokens\":[],\"filters\":{},\"sort\":{\"field\":\"status\",\"direction\":\"asc\"},\"page\":{\"limit\":50,\"cursor\":null}}'::jsonb) <> 'object' then raise exception 'parity query must be a jsonb object'; end if; end \$\$;"
  printf '%s\n' "$old_function"
  printf '%s\n' "select set_config('request.jwt.claim.sub', (select s.user_id::text from public.staff_profiles s join public.workspace_memberships m on m.user_id=s.user_id where m.workspace_id='8c7b63e6-5cba-4948-b55e-cb76174b2f27' and m.revoked_at is null and s.role::text='workspace_owner' limit 1), true);"
  printf '%s\n' 'set local role authenticated;'
  cat <<'SQL'
create temporary table parity_results on commit drop as
with q as (
  select '{"search_tokens":[],"filters":{},"sort":{"field":"status","direction":"asc"},"page":{"limit":50,"cursor":null}}'::jsonb as p
), results as (
  select w.label, pg_temp.staff_client_directory_v2(w.id,q.p) as oldv,
    public.staff_client_directory_v2(w.id,q.p) as newv
  from (values
    ('8c7b63e6-5cba-4948-b55e-cb76174b2f27'::uuid,'Cairo'),
    ('564fe80e-ebe1-41d6-a4b2-fefe5887b5f3'::uuid,'s91-empty')
  ) w(id,label) cross join q
), normalized as (
  select label, oldv, newv, oldv->'clients' as oldrows, newv->'clients' as newrows
  from results
), comparisons as (
  select label, oldv->>'status' as old_status, newv->>'status' as new_status,
    jsonb_array_length(oldrows) as old_count, jsonb_array_length(newrows) as new_count,
    oldv->>'next_cursor' is not distinct from newv->>'next_cursor' as cursor_equal,
    coalesce((select jsonb_agg(value - 'urgencySourceAssignmentId' - 'urgencySourceSubmissionId' order by ord)
      from jsonb_array_elements(newrows) with ordinality e(value,ord)),'[]'::jsonb)
      = coalesce((select jsonb_agg(value order by ord)
      from jsonb_array_elements(oldrows) with ordinality e(value,ord)),'[]'::jsonb) as rows_equal
  from normalized
)
select * from comparisons;
SQL
  printf '%s\n' 'table parity_results;'
  cat <<'SQL'
DO $$
declare r record;
begin
  for r in select * from parity_results loop
    if r.old_status <> 'ok' or r.new_status <> 'ok' or not r.cursor_equal or not r.rows_equal then
      raise exception 'parity failed for %', r.label;
    end if;
    if r.label='Cairo' and r.new_count <> 50 then raise exception 'expected 50 Cairo rows, got %', r.new_count; end if;
    if r.label='s91-empty' and r.new_count <> 0 then raise exception 'expected 0 empty-workspace rows, got %', r.new_count; end if;
  end loop;
end $$;
rollback;
SQL
} | docker exec -i "$container" psql -U postgres -d postgres -X -P pager=off
