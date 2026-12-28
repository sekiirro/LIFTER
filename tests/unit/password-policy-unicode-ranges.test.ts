import { execFileSync } from 'node:child_process';
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// These tests start real programs. On a busy computer that alone can take longer than the 5 s meant for a unit test.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

it('runtime Unicode version equals the immutable DB migration pin', () => {
  const header = readFileSync(
    'supabase/migrations/20261031123000_signup_password_parity.sql',
    'utf8',
  ).split('\n')[0]!;
  const pinned = header.match(/Unicode (\d+\.\d+)/)?.[1];
  expect(pinned).toBeDefined();
  expect(
    process.versions.unicode,
    'runtime drift requires architect review',
  ).toBe(pinned);
});

it('DB integer ranges exhaustively match the runtime Unicode password categories', () => {
  expect(() =>
    execFileSync(process.execPath, [
      'scripts/generate-password-unicode-ranges.mjs',
      '--check',
    ]),
  ).not.toThrow();
});
