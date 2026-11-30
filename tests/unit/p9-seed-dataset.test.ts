import { describe, expect, it } from 'vitest';
import {
  assertLocalDatabaseUrl,
  assertLocalUrl,
  parseArgs,
} from '../../scripts/p9/seed-dataset.mjs';

describe('P9 dataset loader guardrails', () => {
  it('accepts each supported state with a declared stack', () => {
    expect(parseArgs(['--stack', 'C', '--state', 'empty'])).toEqual({
      stack: 'C',
      state: 'empty',
    });
  });

  it('rejects missing, duplicate, and unsupported arguments', () => {
    expect(() => parseArgs(['--state', 'empty'])).toThrow('--stack');
    expect(() =>
      parseArgs(['--stack', 'C', '--stack', 'B', '--state', 'empty']),
    ).toThrow('Unexpected');
    expect(() => parseArgs(['--stack', 'C', '--state', 'huge'])).toThrow(
      '--state',
    );
  });

  it('refuses remote and wrong-stack database URLs', () => {
    expect(() => assertLocalUrl('https://example.supabase.co', 'C')).toThrow(
      'Refusing non-local',
    );
    expect(() => assertLocalUrl('http://127.0.0.1:54321', 'C')).toThrow(
      'wrong-stack',
    );
    expect(() => assertLocalUrl('http://127.0.0.1:35421', 'C')).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl('postgres://db.example.com:5432/postgres', 'C'),
    ).toThrow('Refusing non-local');
    expect(() =>
      assertLocalDatabaseUrl(
        'postgres://postgres@127.0.0.1:35422/postgres',
        'C',
      ),
    ).not.toThrow();
  });
});
