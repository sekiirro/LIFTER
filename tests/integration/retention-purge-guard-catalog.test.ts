import { afterAll, expect, it } from 'vitest';
import { sql } from './harness';

const db = sql();
afterAll(() => db.end());

it('keeps the purge-context check on every allowlisted DELETE guard', async () => {
  const missingCalls = await db`
    select distinct
      relation_ns.nspname || '.' || relation.relname as relation,
      trigger.tgname as trigger,
      function_ns.nspname || '.' || guard.proname as guard
    from app_private.retention_purge_allowlist allowlist
    join pg_catalog.pg_class relation on relation.oid = allowlist.table_oid
    join pg_catalog.pg_namespace relation_ns on relation_ns.oid = relation.relnamespace
    join pg_catalog.pg_trigger trigger
      on trigger.tgrelid = relation.oid
     and not trigger.tgisinternal
     and (trigger.tgtype::int & 2) = 2
     and (trigger.tgtype::int & 8) = 8
    join pg_catalog.pg_proc guard on guard.oid = trigger.tgfoid
    join pg_catalog.pg_namespace function_ns on function_ns.oid = guard.pronamespace
    where allowlist.can_delete
      and pg_catalog.strpos(
        pg_catalog.pg_get_functiondef(guard.oid),
        'retention_purge_context_allows'
      ) = 0
    order by relation, trigger, guard
  `;

  expect(missingCalls).toEqual([]);
});
