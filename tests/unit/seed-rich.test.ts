import { describe, expect, it } from 'vitest';
import {
  assertStackCEnvironment,
  nutritionDraftOperationKey,
  nutritionNeedsNewDraft,
  richSalesMembershipAction,
  stableUuid,
} from '../../scripts/s91/seed-rich.mjs';

describe('Stack C rich dataset helpers', () => {
  it('creates stable, valid UUIDs for deterministic request keys', () => {
    const first = stableUuid('s91:fixture:one');
    expect(first).toBe(stableUuid('s91:fixture:one'));
    expect(first).not.toBe(stableUuid('s91:fixture:two'));
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('adds a Sales membership only when the existing Sales profile lacks an active row', () => {
    expect(richSalesMembershipAction('sales', false)).toBe('insert');
    expect(richSalesMembershipAction('sales', true)).toBe('unchanged');
    expect(() => richSalesMembershipAction('trainer', false)).toThrow(
      /requires a sales staff profile/,
    );
  });

  it('compares nutrition draft version to the published source draft version', () => {
    expect(nutritionNeedsNewDraft(4, 4)).toBe(true);
    expect(nutritionNeedsNewDraft(5, 4)).toBe(false);
    expect(nutritionNeedsNewDraft(3, 4)).toBe(true);
  });

  it('keys retry-safe nutrition draft writes by the expected draft version', () => {
    expect(nutritionDraftOperationKey('plan-a', 4)).toBe(
      nutritionDraftOperationKey('plan-a', 4),
    );
    expect(nutritionDraftOperationKey('plan-a', 4)).not.toBe(
      nutritionDraftOperationKey('plan-a', 5),
    );
  });

  it('accepts only the safe-wrapper local Stack C endpoints', () => {
    expect(() =>
      assertStackCEnvironment({
        LIFTER_SUPABASE_STACK: 'c',
        SUPABASE_SAFE_CLI: 'node npx-cli.js',
        API_URL: 'http://127.0.0.1:35421',
        DB_URL: 'postgresql://postgres:fixture@127.0.0.1:35422/postgres',
      }),
    ).not.toThrow();
    expect(() =>
      assertStackCEnvironment({
        LIFTER_SUPABASE_STACK: 'C',
        SUPABASE_SAFE_CLI: 'node npx-cli.js',
        API_URL: 'https://example.test',
        DB_URL: 'postgresql://postgres@127.0.0.1:35422/postgres',
      }),
    ).toThrow(/wrong-stack Stack C API URL/);
  });

  it('rejects another stack before any fixture work starts', () => {
    expect(() =>
      assertStackCEnvironment({
        LIFTER_SUPABASE_STACK: 'D',
        SUPABASE_SAFE_CLI: 'node npx-cli.js',
        API_URL: 'http://127.0.0.1:45421',
        DB_URL: 'postgresql://postgres@127.0.0.1:45422/postgres',
      }),
    ).toThrow(/safe-wrapper environment/);
  });
});
