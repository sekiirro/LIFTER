import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  assertExistingWorkspace,
  assertBe16FixtureSqlEnvironment,
  assertFixtureActor,
  assertStackC,
} from '../../scripts/s91/seed-be16.mjs';

const CANONICAL_CAIRO_ID = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const TYPO_CAIRO_ID = '8c7b63e6-5cba-4948-b55c-cb76174b2f27';

const stackCEnv = {
  LIFTER_SUPABASE_STACK: 'c',
  SUPABASE_SAFE_CLI: 'node npx-cli.js',
  API_URL: 'http://127.0.0.1:35421',
};

describe('BE-16 fixture adapter guard', () => {
  it('allows only the sanctioned Stack C API and canonical Cairo workspace', () => {
    expect(() => assertStackC(stackCEnv, CANONICAL_CAIRO_ID)).not.toThrow();
  });

  it.each([
    ['other stack', { ...stackCEnv, LIFTER_SUPABASE_STACK: 'b' }],
    ['unsafe CLI', { ...stackCEnv, SUPABASE_SAFE_CLI: 'supabase' }],
    ['other API port', { ...stackCEnv, API_URL: 'http://127.0.0.1:54321' }],
  ])('denies %s', (_name, env) => {
    expect(() => assertStackC(env)).toThrow();
  });

  it('denies any workspace outside canonical P9 Cairo Studio (including typo b55c)', () => {
    expect(() =>
      assertStackC(stackCEnv, '00000000-0000-4000-8000-000000000001'),
    ).toThrow(/outside P9 Cairo Studio/u);
    expect(() => assertStackC(stackCEnv, TYPO_CAIRO_ID)).toThrow(
      /outside P9 Cairo Studio/u,
    );
  });

  it('limits fixture SQL installation to safe local Stack B/C wrappers', () => {
    const base = {
      LIFTER_SUPABASE_STACK: 'b',
      SUPABASE_SAFE_CLI: 'node npx-cli.js',
      API_URL: 'http://127.0.0.1:25421',
      DB_URL: 'postgres://postgres:local@127.0.0.1:25422/postgres',
    };
    expect(assertBe16FixtureSqlEnvironment(base)).toBe('B');
    expect(
      assertBe16FixtureSqlEnvironment({
        ...base,
        LIFTER_SUPABASE_STACK: 'c',
        API_URL: 'http://127.0.0.1:35421',
        DB_URL: 'postgres://postgres:local@127.0.0.1:35422/postgres',
      }),
    ).toBe('C');
    expect(() =>
      assertBe16FixtureSqlEnvironment({
        ...base,
        LIFTER_SUPABASE_STACK: 'production',
      }),
    ).toThrow();
    expect(() =>
      assertBe16FixtureSqlEnvironment({
        ...base,
        DB_URL: 'postgres://postgres@remote.example:25422/postgres',
      }),
    ).toThrow();
  });

  it('refuses to create a workspace when the canonical workspace is absent or mismatched', () => {
    expect(() => assertExistingWorkspace(null)).toThrow(
      /refusing to create.*workspace/iu,
    );
    expect(() =>
      assertExistingWorkspace({ id: TYPO_CAIRO_ID, name: 'P9 Cairo Studio' }),
    ).toThrow(/identity mismatch/iu);
    expect(() =>
      assertExistingWorkspace({
        id: CANONICAL_CAIRO_ID,
        name: 'Wrong Workspace',
      }),
    ).toThrow(/identity mismatch/iu);
    expect(() =>
      assertExistingWorkspace({
        id: CANONICAL_CAIRO_ID,
        name: 'P9 Cairo Studio',
      }),
    ).not.toThrow();
  });

  it('pins the adapter and dataset helper to canonical b55e without workspace creation', () => {
    const adapterSource = readFileSync('scripts/s91/seed-be16.mjs', 'utf8');
    const datasetSource = readFileSync('scripts/p9/seed-dataset.mjs', 'utf8');
    expect(adapterSource).toContain(CANONICAL_CAIRO_ID);
    expect(adapterSource).not.toContain(TYPO_CAIRO_ID);
    expect(adapterSource).not.toMatch(
      /\.from\(['"]workspaces['"]\)\s*\.insert\(/u,
    );
    expect(datasetSource).toContain(CANONICAL_CAIRO_ID);
    expect(datasetSource).not.toContain(TYPO_CAIRO_ID);
    expect(adapterSource).toContain(
      "process.argv[2] === '--install-fixture-sql'",
    );
  });

  it('denies caller IDs outside the two sanctioned fixture identities', () => {
    expect(() =>
      assertFixtureActor(
        'workspace_owner',
        '00000000-0000-4000-8000-000000000001',
      ),
    ).toThrow(/unapproved BE-16 fixture actor/u);
    expect(() =>
      assertFixtureActor('trainer', 'ce576953-cf57-4aff-b68e-2c774dc8cc39'),
    ).toThrow();
  });
});
