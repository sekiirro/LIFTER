import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20270128100300_w3_error_observability.sql',
  'utf8',
);

describe('W3 SQL error response contract', () => {
  it('logs unexpected SQLSTATE and message while retaining unavailable fallback', () => {
    expect(migration).toContain(
      "raise log 'f12_u3_operation failed: SQLSTATE=% MESSAGE=%', SQLSTATE, SQLERRM",
    );
    expect(migration).toContain(
      "raise log 'publish_workspace_form failed: SQLSTATE=% MESSAGE=%', SQLSTATE, SQLERRM",
    );
    expect(
      migration.match(/return jsonb_build_object\('status','unavailable'\)/g),
    ).toHaveLength(2);
  });

  it('maps only known business reason codes from exception messages', () => {
    for (const status of [
      'not_permitted',
      'missing_intake',
      'invalid_translation',
    ]) {
      expect(migration).toContain(`SQLERRM='${status}'`);
      expect(migration).toContain(`jsonb_build_object('status','${status}')`);
    }
  });
});
