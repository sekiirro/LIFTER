import { expect, it, vi } from 'vitest';
import {
  captureStoragePolicies,
  restoreStoragePolicies,
} from '../../scripts/backup/lib/storage.mjs';
import type { StoragePolicy } from '../../scripts/backup/lib/storage.mjs';

const policy: StoragePolicy = {
  schemaname: 'storage',
  tablename: 'objects',
  policyname: 'authenticated read',
  permissive: 'PERMISSIVE',
  roles: ['authenticated'],
  cmd: 'SELECT',
  qual: `(bucket_id = 'branding-staging'::text)`,
  with_check: null,
};

function policySql(catalogs: Record<string, unknown>[][] = []) {
  let read = 0;
  const statements: string[] = [];
  const sql = vi.fn(async (parts: TemplateStringsArray) => {
    const query = parts.join(' ').toLowerCase();
    if (query.includes('pg_policies'))
      return catalogs[Math.min(read++, catalogs.length - 1)] ?? [];
    throw new Error(`Unexpected query: ${query}`);
  });
  const unsafe = vi.fn(async (statement: string) => {
    statements.push(statement);
    return [];
  });
  return Object.assign(sql, { unsafe, statements });
}

it('captures every Storage policy definition and its comparison fields', async () => {
  const sql = policySql([[policy]]);
  await expect(captureStoragePolicies(sql as never)).resolves.toEqual([policy]);
});

it('drops and recreates the captured Storage policy before comparing the full set', async () => {
  const sql = policySql([[policy], [policy]]);
  await expect(restoreStoragePolicies(sql as never, [policy])).resolves.toEqual(
    [policy],
  );
  expect(sql.unsafe).toHaveBeenCalledWith(
    expect.stringContaining('DROP POLICY'),
  );
  expect(sql.unsafe).toHaveBeenCalledWith(
    expect.stringContaining('CREATE POLICY'),
  );
});

it('fails verification when a restored policy is missing or altered', async () => {
  const sql = policySql([[policy], [{ ...policy, qual: 'false' }]]);
  await expect(
    restoreStoragePolicies(sql as never, [policy]),
  ).rejects.toMatchObject({ code: 'STORAGE_POLICIES_MISMATCH' });
});
