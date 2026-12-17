import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertLocalStackTarget,
  getStackConfig,
  loadSelectedStackEnv,
  selectStack,
} from '../../scripts/local-stack.mjs';
import { localSupabaseContainer } from '../integration/local-docker';

describe('isolated local Supabase stack contract', () => {
  it('requires local selection and supports explicit local profiles in CI', () => {
    const ciEnv = { CI: 'true' } as Parameters<typeof selectStack>[0];
    const ciWithA = { ...ciEnv, LIFTER_SUPABASE_STACK: 'a' };

    expect(() => selectStack({})).toThrow(/Set LIFTER_SUPABASE_STACK/);
    expect(() => selectStack(ciEnv)).toThrow(/Set LIFTER_SUPABASE_STACK/);
    expect(selectStack(ciWithA)).toBe('a');
    expect(selectStack({ LIFTER_SUPABASE_STACK: 'a' })).toBe('a');
    expect(selectStack({ LIFTER_SUPABASE_STACK: 'b' })).toBe('b');
    expect(selectStack({ LIFTER_SUPABASE_STACK: 'c' })).toBe('c');
    expect(selectStack({ LIFTER_SUPABASE_STACK: 'd' })).toBe('d');
    expect(selectStack({ LIFTER_SUPABASE_STACK: 'e' })).toBe('e');
    expect(selectStack({ LIFTER_SUPABASE_STACK: 's96' })).toBe('s96');
    expect(() => selectStack({ LIFTER_SUPABASE_STACK: '' })).toThrow(
      /Set LIFTER_SUPABASE_STACK/,
    );
    for (const invalid of ['remote', 'B', 'f']) {
      expect(() => selectStack({ LIFTER_SUPABASE_STACK: invalid })).toThrow(
        'Unsupported local Supabase stack',
      );
    }
  });

  it('binds S96 to its external isolated workdir and port block', () => {
    const root = mkdtempSync(join(tmpdir(), 'lifter-stack-s96-'));
    const previousWorkdir = process.env.LIFTER_SUPABASE_WORKDIR;
    try {
      const supabase = join(root, 'supabase');
      mkdirSync(supabase, { recursive: true });
      const config = getStackConfig('b')
        .configText.replace('lifter-stack-b', 'lifter-stack-s96')
        .replaceAll('25421', '26420')
        .replaceAll('25422', '26421')
        .replaceAll('25420', '26422')
        .replaceAll('25423', '26423')
        .replaceAll('25424', '26424')
        .replaceAll('25425', '26425')
        .replaceAll('25426', '26426')
        .replaceAll('25427', '26427')
        .replaceAll('25428', '26428')
        .replaceAll('25429', '26429');
      writeFileSync(join(supabase, 'config.toml'), config);
      process.env.LIFTER_SUPABASE_WORKDIR = root;

      const stack = getStackConfig('s96');
      expect(stack.projectId).toBe('lifter-stack-s96');
      expect(stack.ports).toEqual([
        26420, 26421, 26422, 26423, 26424, 26425, 26426, 26427, 26428, 26429,
      ]);
      expect(new Set(stack.ports).size).toBe(stack.ports.length);
      expect(stack.workdir).toBe(root);
      expect(stack.envFile).toBe(join(root, '.env.s96'));
    } finally {
      if (previousWorkdir === undefined)
        delete process.env.LIFTER_SUPABASE_WORKDIR;
      else process.env.LIFTER_SUPABASE_WORKDIR = previousWorkdir;
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('requires an explicit selector even when endpoint variables are present', () => {
    expect(() =>
      selectStack({
        API_URL: 'http://127.0.0.1:25421',
        DB_URL: 'postgres://postgres:postgres@127.0.0.1:25422/postgres',
      }),
    ).toThrow(/Set LIFTER_SUPABASE_STACK/);
    expect(
      selectStack({
        LIFTER_SUPABASE_STACK: 'b',
        API_URL: 'http://127.0.0.1:25421',
        DB_URL: 'postgres://postgres:postgres@127.0.0.1:25422/postgres',
      }),
    ).toBe('b');
  });

  it('uses the supplied root for the explicitly selected profile', () => {
    const root = mkdtempSync(join(tmpdir(), 'lifter-stack-root-'));
    try {
      const b = join(root, 'supabase-stack-b', 'supabase');
      mkdirSync(b, { recursive: true });
      const config = getStackConfig('b')
        .configText.replaceAll('25421', '29521')
        .replaceAll('25422', '29522');
      writeFileSync(join(b, 'config.toml'), config);
      const env = {
        NODE_ENV: 'test' as const,
        LIFTER_SUPABASE_STACK: 'b',
        API_URL: 'http://127.0.0.1:29521',
        DB_URL: 'postgres://postgres:postgres@127.0.0.1:29522/postgres',
      };

      expect(loadSelectedStackEnv(env, root)).toBe('b');
      expect(selectStack(env)).toBe('b');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('explains that missing C profiles must be provisioned in the lane worktree', () => {
    const root = mkdtempSync(join(tmpdir(), 'lifter-stack-c-missing-'));
    try {
      const expectedPath = join(
        root,
        'supabase-stack-c',
        'supabase',
        'config.toml',
      );
      expect(() => getStackConfig('c', root)).toThrow(
        /Expected profile config at .*supabase-stack-c.*config\.toml.*must be provisioned locally in the lane's worktree/,
      );
      expect(expectedPath).toContain('supabase-stack-c');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('binds stack B to its separate project and complete port block', () => {
    const stackA = getStackConfig('a');
    const stackB = getStackConfig('b');

    expect(stackA.projectId).toBe('lifter');
    expect(stackB.projectId).toBe('lifter-stack-b');
    expect(stackB.envFile).toContain('.env.stack-b');
    expect(stackB.ports).toEqual([
      25421, 25422, 25420, 25423, 25424, 25425, 25426, 25427, 25428, 25429,
    ]);
    expect(new Set(stackB.ports).size).toBe(stackB.ports.length);

    expect(stackA.ports.filter((port) => stackB.ports.includes(port))).toEqual(
      [],
    );
  });

  it('requires a loopback API and database target matching the selected stack', () => {
    expect(
      assertLocalStackTarget({
        stack: 'b',
        apiUrl: 'http://127.0.0.1:25421',
        dbUrl: 'postgres://postgres:postgres@127.0.0.1:25422/postgres',
      }).projectId,
    ).toBe('lifter-stack-b');

    for (const [apiUrl, dbUrl] of [
      [
        'https://project.supabase.co',
        'postgres://postgres:postgres@127.0.0.1:25422/postgres',
      ],
      [
        'http://192.168.1.20:25421',
        'postgres://postgres:postgres@127.0.0.1:25422/postgres',
      ],
      [
        'http://127.0.0.1:25421',
        'postgres://postgres:postgres@db.example.test:25422/postgres',
      ],
      [
        'http://127.0.0.1:25421',
        'postgres://postgres:postgres@127.0.0.1:54322/postgres',
      ],
      [
        'http://127.0.0.1:54321',
        'postgres://postgres:postgres@127.0.0.1:54322/postgres',
      ],
    ]) {
      expect(() =>
        assertLocalStackTarget({ stack: 'b', apiUrl, dbUrl }),
      ).toThrow('Local Supabase target required');
    }
  });

  it('requires Storage and Mailpit readiness in the B profile without connecting', () => {
    const stackB = getStackConfig('b');

    expect(stackB.configText).toMatch(/\[storage\]\s*\nenabled\s*=\s*true/);
    expect(stackB.configText).toMatch(/\[inbucket\]\s*\nenabled\s*=\s*true/);
    expect(stackB.configText).toContain('port = 25424');
    expect(stackB.configText).toContain('smtp_port = 25425');
    expect(stackB.configText).toContain('pop3_port = 25426');
  });

  it('names local Docker containers from the selected stack project', () => {
    const previous = process.env.LIFTER_SUPABASE_STACK;
    try {
      process.env.LIFTER_SUPABASE_STACK = 'b';
      expect(localSupabaseContainer('db')).toBe('supabase_db_lifter-stack-b');
      process.env.LIFTER_SUPABASE_STACK = 'a';
      expect(localSupabaseContainer('auth')).toBe('supabase_auth_lifter');
    } finally {
      if (previous === undefined) delete process.env.LIFTER_SUPABASE_STACK;
      else process.env.LIFTER_SUPABASE_STACK = previous;
    }
  });
});
