import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** The names of a person's own stopped gyms (20270330022000). Everything is made inside a transaction that is taken back. */
const db = sql();
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';

type Tx = TransactionSql;
const undo = new Error('undo');
async function inRollback(fn: (tx: Tx) => Promise<void>) {
  await expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
}
const mine = (tx: Tx, user: string | null) =>
  tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims', ${
      user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'
    }, true)`;
    await sp`set local role authenticated`;
    const rows = await sp<{ id: string; name: string }[]>`
      select * from public.my_stopped_gyms()`;
    await sp`reset role`;
    return [...rows].map((row) => ({ ...row }));
  });
async function gym(tx: Tx, name: string, members: string[]) {
  const id = randomUUID();
  await tx`insert into public.workspaces (id, name, slug, created_by)
    values (${id}, ${name}, ${`t-${id}`}, ${PLATFORM_OWNER})`;
  for (const user of members)
    await tx`insert into public.workspace_memberships (workspace_id, user_id, granted_by)
      values (${id}, ${user}, ${PLATFORM_OWNER})`;
  return id;
}
const stop = (tx: Tx, id: string) =>
  tx`update public.workspaces set suspended_at = now() where id = ${id}`;

beforeAll(ownerGym);
afterAll(() => db.end());

describe('my_stopped_gyms', () => {
  it('tells an owner and a coach the names of their own stopped gyms, and nothing else', () =>
    inRollback(async (tx) => {
      const both = await gym(tx, 'Both Of Us', [OWNER, COACH]);
      const other = await gym(tx, 'Not Yours', []);
      await gym(tx, 'Still Open', [OWNER]);
      expect(await mine(tx, OWNER)).toEqual([]);
      await stop(tx, both);
      await stop(tx, other);
      const row = [{ id: both, name: 'Both Of Us' }];
      expect(await mine(tx, OWNER)).toEqual(row);
      expect(await mine(tx, COACH)).toEqual(row);
      expect(await mine(tx, PLATFORM_OWNER)).toEqual([]);
      expect(await mine(tx, randomUUID())).toEqual([]);
      expect(await mine(tx, null)).toEqual([]);
    }));

  it('forgets a gym the person was taken out of', () =>
    inRollback(async (tx) => {
      const id = await gym(tx, 'Left Behind', [COACH]);
      await stop(tx, id);
      expect(await mine(tx, COACH)).toHaveLength(1);
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.workspace_memberships
        set revoked_at = now(), revoked_by = ${PLATFORM_OWNER}
        where workspace_id = ${id} and user_id = ${COACH}`;
      expect(await mine(tx, COACH)).toEqual([]);
    }));

  it('takes nothing from the caller and runs for signed-in people only', async () => {
    const [fn] = await db<
      {
        args: string;
        anon: boolean;
        service: boolean;
        own: boolean;
        safe: boolean;
      }[]
    >`
      select pg_get_function_identity_arguments(p.oid) as args,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('service_role', p.oid, 'execute') as service,
        has_function_privilege('authenticated', p.oid, 'execute') as own,
        p.prosecdef and p.proconfig @> array['search_path=""'] as safe
      from pg_proc p where p.oid = 'public.my_stopped_gyms()'::regprocedure`;
    expect(fn).toEqual({
      args: '',
      anon: false,
      service: false,
      own: true,
      safe: true,
    });
  });
});
