import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import type postgres from 'postgres';
import { sql } from './harness';

const db = sql();
afterAll(() => db.end());

const findMissingPurgeContextCalls = (connection: postgres.ISql) => connection`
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
  join pg_catalog.pg_language language on language.oid = guard.prolang
  where language.lanname = 'plpgsql'
    and pg_catalog.strpos(
      pg_catalog.pg_get_functiondef(guard.oid),
      'retention_purge_context_allows'
    ) = 0
  order by relation, trigger, guard
`;

it('checks purge context on allowlisted DELETE guards and detects a missing call', async () => {
  const allowlisted = await db`
    select pg_catalog.format('%I.%I', relation_ns.nspname, relation.relname)
      as qualified_relation
    from app_private.retention_purge_allowlist allowlist
    join pg_catalog.pg_class relation on relation.oid = allowlist.table_oid
    join pg_catalog.pg_namespace relation_ns on relation_ns.oid = relation.relnamespace
    order by relation_ns.nspname, relation.relname
    limit 1
  `;
  expect(allowlisted.length).toBeGreaterThan(0);

  const suffix = randomUUID().replaceAll('-', '');
  const functionName = `f456_mutation_delete_deny_${suffix}`;
  const triggerName = `f456_mutation_delete_deny_${suffix}`;
  const relationName = allowlisted[0]?.qualified_relation;
  expect(relationName).toBeDefined();
  if (!relationName) throw new Error('Allowlist relation missing');
  const rollback = new Error('rollback test-only purge guard mutation');

  try {
    await db.begin(async (tx) => {
      await tx.unsafe(`
        create function app_private.${functionName}()
        returns trigger
        language plpgsql
        as $$ begin raise exception 'test-only DELETE denial'; end $$
      `);
      await tx.unsafe(`
        create trigger ${triggerName}
        before delete on ${relationName}
        for each row execute function app_private.${functionName}()
      `);

      const mutationOffenders = await findMissingPurgeContextCalls(tx);
      expect(mutationOffenders).toContainEqual(
        expect.objectContaining({ trigger: triggerName }),
      );
      throw rollback;
    });
  } catch (error) {
    expect(error).toBe(rollback);
  }

  const remainingMutation = await db`
    select
      (select count(*)::int from pg_catalog.pg_trigger where tgname = ${triggerName})
        as triggers,
      (select count(*)::int from pg_catalog.pg_proc where proname = ${functionName})
        as functions
  `;
  expect(remainingMutation[0]?.triggers).toBe(0);
  expect(remainingMutation[0]?.functions).toBe(0);

  const allowlistedDeletePlpgsqlTriggers = await db`
    select trigger.oid
    from app_private.retention_purge_allowlist allowlist
    join pg_catalog.pg_trigger trigger
      on trigger.tgrelid = allowlist.table_oid
     and not trigger.tgisinternal
     and (trigger.tgtype::int & 2) = 2
     and (trigger.tgtype::int & 8) = 8
    join pg_catalog.pg_proc guard on guard.oid = trigger.tgfoid
    join pg_catalog.pg_language language on language.oid = guard.prolang
    where language.lanname = 'plpgsql'
  `;

  expect(allowlistedDeletePlpgsqlTriggers.length).toBeGreaterThan(0);
  expect(await findMissingPurgeContextCalls(db)).toEqual([]);
});
