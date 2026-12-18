import type postgres from 'postgres';
import { describe, expect, it } from 'vitest';
import {
  diffCatalog,
  type Catalog,
  type CatalogEntry,
} from '../integration/support/catalog-snapshot';
import { cleanupFixtures } from '../integration/support/fixture-cleanup';
import {
  guardedPolicies,
  policyStatements,
} from '../integration/support/policy-guard';
import {
  cleanupAllowed,
  DB_TIMEOUTS,
  hardenDbUrl,
  listMutantFiles,
  mutatesSharedSchema,
  TEST_TIMEOUT_MS,
} from '../integration/support/safety';
import { readdirSync, readFileSync } from 'node:fs';

const untouchable = new Proxy(() => {}, {
  get: () => {
    throw new Error('database touched');
  },
  apply: () => {
    throw new Error('database touched');
  },
}) as unknown as postgres.Sql;

describe('fixture cleanup stack guard', () => {
  it.each([
    [{ LIFTER_SUPABASE_STACK: 'c' }],
    [{ LIFTER_SUPABASE_STACK: 'c', CI: 'true' }],
    [{ LIFTER_SUPABASE_STACK: 'a' }],
    [{}],
  ])('refuses %o without touching the database', async (env) => {
    expect(cleanupAllowed(env)).toBe(false);
    const report = await cleanupFixtures(
      untouchable,
      { runId: 'run', userIds: new Set(['user']) },
      env,
    );
    expect(report.skipped).toBe('cleanup skipped: protected stack');
  });

  it('allows B, D, E, S96 and the CI throwaway stack', () => {
    for (const LIFTER_SUPABASE_STACK of ['b', 'd', 'e', 's96'])
      expect(cleanupAllowed({ LIFTER_SUPABASE_STACK })).toBe(true);
    expect(cleanupAllowed({ LIFTER_SUPABASE_STACK: 'a', CI: 'true' })).toBe(
      true,
    );
  });
});

describe('server-side timeouts', () => {
  it('stay below the test timeout and ride on the URL once', () => {
    for (const value of Object.values(DB_TIMEOUTS))
      expect(value).toBeLessThan(TEST_TIMEOUT_MS);
    const url = hardenDbUrl('postgresql://u:p@127.0.0.1:25422/postgres');
    expect(new URL(url).searchParams.get('options')).toContain(
      '-c statement_timeout=25000',
    );
    expect(hardenDbUrl(url)).toBe(url);
  });
});

describe('mutant phase membership', () => {
  it('detects DDL and ignores imports and comments', () => {
    expect(mutatesSharedSchema('await db`alter policy p on t`')).toBe(true);
    expect(mutatesSharedSchema('await db`grant select on t to anon`')).toBe(
      true,
    );
    expect(mutatesSharedSchema('// drop trigger x on y\nit()')).toBe(false);
  });

  it('includes the known mutant files', () => {
    expect(listMutantFiles()).toEqual(
      expect.arrayContaining(
        [
          'workforce-p7-channels',
          'workout-negative-matrix',
          'function-drift-guard',
          'client-trainer-assignment',
          'packages-c5-teardown',
        ].map((name) => `tests/integration/${name}.test.ts`),
      ),
    );
  });
});

describe('drift detection', () => {
  const entry = (create: string, table: string | null): CatalogEntry => ({
    rank: 1,
    table,
    create: [create],
    drop: [],
  });

  it('reports changed, removed and added objects', () => {
    const expected: Catalog = {
      a: entry('1', 'public.t'),
      b: entry('1', 'public.t'),
    };
    const actual: Catalog = {
      a: entry('2', 'public.t'),
      c: entry('1', 'public.t'),
      // A table the test created itself is not drift.
      d: entry('1', 'public.scratch'),
    };
    expect(diffCatalog(expected, actual).map((c) => [c.key, c.kind])).toEqual([
      ['a', 'changed'],
      ['c', 'added'],
      ['b', 'removed'],
    ]);
  });
});

describe('migration policy sources', () => {
  it('finds a source for every guarded policy', () => {
    const migrations = readdirSync('supabase/migrations')
      .filter((file) => file.endsWith('.sql'))
      .sort()
      .map((file) => readFileSync(`supabase/migrations/${file}`, 'utf8'));
    for (const [table, policy] of guardedPolicies)
      expect(
        policyStatements(migrations, table, policy)[0],
        `${policy} on ${table}`,
      ).toMatch(/^create\s+policy/i);
  });
});
