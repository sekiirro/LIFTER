import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, sql, twoWorkspaceFixture } from './harness';

const db = sql();
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;

beforeAll(async () => {
  f = await twoWorkspaceFixture();
});

afterAll(async () => db.end());

async function readNames(client: typeof f.woA.client, ids: string[]) {
  return client.rpc('get_staff_display_names', { p_target_user_ids: ids });
}

describe('F21 batched staff display-name read RPC', () => {
  it('returns same-workspace names and omits foreign-workspace IDs', async () => {
    const result = await readNames(f.woA.client, [
      f.trainerA.userId,
      f.trainerB.userId,
    ]);
    expect(result.error).toBeNull();
    expect(result.data).toEqual([
      { user_id: f.trainerA.userId, display_name: expect.any(String) },
    ]);

    const singleForeign = await f.woA.client.rpc('get_staff_display_name', {
      p_target_user_id: f.trainerB.userId,
    });
    expect(singleForeign.error?.code).toBe('42501');
  });

  it('preserves platform-owner visibility across workspaces', async () => {
    const result = await readNames(f.po.client, [
      f.trainerA.userId,
      f.trainerB.userId,
    ]);
    expect(result.error).toBeNull();
    expect(
      result.data?.map((row: { user_id: string }) => row.user_id).sort(),
    ).toEqual([f.trainerA.userId, f.trainerB.userId].sort());
  });

  it('matches the single RPC execute grants and denies anonymous callers', async () => {
    const functions = await db`
      select p.proname, p.prosecdef,
        pg_get_userbyid(p.proowner) as owner,
        p.proconfig @> array['search_path=""'] as empty_search_path,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_exec,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_exec
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('get_staff_display_name', 'get_staff_display_names')
      order by p.proname
    `;
    expect(functions).toHaveLength(2);
    expect(functions[1]).toEqual({
      ...functions[0],
      proname: 'get_staff_display_names',
    });

    const anonymous = await readNames(anonClient(), [f.trainerA.userId]);
    expect(anonymous.error?.code).toBe('42501');
  });

  it('rejects input arrays longer than 200 IDs', async () => {
    const result = await readNames(
      f.woA.client,
      Array.from({ length: 201 }, () => f.trainerA.userId),
    );
    expect(result.error?.code).toBe('22023');
  });

  it('kill-test: a dropped scope predicate exposes the foreign ID and fails the assertion', async () => {
    const mutation = await db
      .begin(async (tx) => {
        await tx`create or replace function app_private.can_read_staff_display_name(target_user_id uuid)
          returns boolean language sql stable security definer set search_path = '' as $$
            select auth.uid() is not null
          $$`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({
          sub: f.woA.userId,
          role: 'authenticated',
        })}, true)`;
        const rows = await tx`
          select user_id::text, display_name
          from public.get_staff_display_names(array[
            ${f.trainerA.userId}::uuid,
            ${f.trainerB.userId}::uuid
          ])
          order by user_id
        `;
        let assertionFailed = false;
        try {
          expect(rows.map((row) => row.user_id)).toEqual([f.trainerA.userId]);
        } catch {
          assertionFailed = true;
        }
        throw Object.assign(new Error('rollback scope mutation'), {
          assertionFailed,
          observedIds: rows.map((row) => row.user_id),
        });
      })
      .catch(
        (
          error: Error & { assertionFailed?: boolean; observedIds?: string[] },
        ) => error,
      );

    expect(mutation).toBeInstanceOf(Error);
    expect(mutation).toMatchObject({
      assertionFailed: true,
      observedIds: expect.arrayContaining([
        f.trainerA.userId,
        f.trainerB.userId,
      ]),
    });
  });
});
