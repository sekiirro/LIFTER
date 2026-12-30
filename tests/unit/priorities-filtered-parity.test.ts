import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = join(
  process.cwd(),
  'supabase/migrations/20270329001000_priorities_filtered_parity.sql',
);
const sql = readFileSync(migrationPath, 'utf8');

describe('20270329001000_priorities_filtered_parity.sql contract', () => {
  it('defines one shared app_private.wo_priorities_feed source used by all three priority reads', () => {
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION app_private\.wo_priorities_feed\(/i,
    );
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION app_private\.wo_priorities_feed\(uuid, uuid, boolean\) FROM PUBLIC, anon, authenticated;/i,
    );

    const callers = [
      'public.read_priorities',
      'public.read_priorities_summary',
      'public.read_priorities_filtered',
    ];
    for (const fn of callers) {
      const idx = sql.indexOf(`CREATE OR REPLACE FUNCTION ${fn}(`);
      expect(idx).toBeGreaterThan(-1);
      const body = sql.slice(idx, idx + 4000);
      expect(body).toContain('app_private.wo_priorities_feed(');
    }
  });

  it('preserves exact replacement client_id join, due_on <= today payment cutoff, notice:<id> key, and event_key ASC tie order', () => {
    // Food replacements join clients via q.client_id (never n.client_id which is NULL)
    expect(sql).toContain(
      'join public.clients c on c.workspace_id = q.workspace_id and c.id = q.client_id',
    );
    // Payment cutoff matches read_priorities (due_on <= today, not today + 7)
    expect(sql).toContain('where p.due_on <= today');
    expect(sql).not.toContain('today + 7');
    // Notice event_key uses notice:<id> so set_priority_read_state works on searched rows
    expect(sql).toContain("('notice:' || n.id::text)::text");
    // Both read_priorities and read_priorities_filtered use created_at DESC, event_key ASC
    const ascOrders =
      sql.match(/order by f\.created_at desc, f\.event_key asc/gi) ?? [];
    expect(ascOrders.length).toBeGreaterThanOrEqual(4);
  });
});
