import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  readWoHomeClients,
  readWoHomeMonth,
  readWoHomeTurns,
  readWoHomeV4,
} from '../../lib/owner-operations/home-v4';

const homeV4Sql = readFileSync(
  join(
    process.cwd(),
    'supabase/migrations/20270330000000_wo_home_v4_reads.sql',
  ),
  'utf8',
);
const sevenDaySql = readFileSync(
  join(
    process.cwd(),
    'supabase/migrations/20270330001000_ending_soon_7_days.sql',
  ),
  'utf8',
);

describe('Home v4 SQL contracts (20270330000000 & 20270330001000)', () => {
  it('defines three bounded SECURITY DEFINER RPCs with O(N) payable_now and active-only ends', () => {
    for (const fn of [
      'public.wo_home_turns(p_workspace_id uuid)',
      'public.wo_home_month(p_workspace_id uuid)',
      'public.wo_home_clients(p_workspace_id uuid)',
    ]) {
      expect(homeV4Sql).toContain(`CREATE OR REPLACE FUNCTION ${fn}`);
    }
    // O(N) window function replaces correlated NOT EXISTS for payable_now
    expect(homeV4Sql).toContain('bool_and(coalesce(lp.kind');
    expect(homeV4Sql).toContain('prev_all_collected');
    // Unsubmitted check-ins excluded with documented rationale
    expect(homeV4Sql).toContain('Unsubmitted client check-ins wait for the client');
    // Active-only ending people (frozen excluded)
    expect(homeV4Sql).toContain("where ap.sub_status = 'active'");
    // Rounded running-total differences for zero piastre drift
    expect(homeV4Sql).toContain('cum_rounded - coalesce(lag(cum_rounded)');
  });

  it('wires scan-once short-lock drain into cron and preserves client 72h/24h reminders', () => {
    expect(sevenDaySql).toContain(
      'CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_notices_scan(',
    );
    expect(sevenDaySql).toContain(
      'CREATE OR REPLACE FUNCTION app_private.f23_subscription_expiry_notices_process_one(',
    );
    expect(sevenDaySql).toContain(
      'CREATE OR REPLACE PROCEDURE app_private.f23_subscription_expiry_notices_drain_proc(',
    );
    expect(sevenDaySql).toContain(
      'CREATE OR REPLACE PROCEDURE app_private.f23_subscription_expiry_schedule_drain()',
    );
    expect(sevenDaySql).toContain(
      "'call app_private.f23_subscription_expiry_schedule_drain();'",
    );
    // API runner stays bounded to 250 for 8s PostgREST timeout safety
    const pubIdx = sevenDaySql.indexOf(
      'CREATE OR REPLACE FUNCTION public.run_subscription_expiry_notices()',
    );
    expect(pubIdx).toBeGreaterThan(-1);
    expect(sevenDaySql.slice(pubIdx, pubIdx + 500)).toContain(
      'f23_subscription_expiry_notices_run(null, 250)',
    );
    // Client reminders remain at 72h and 24h
    expect(sevenDaySql).toContain("expiry_at - interval '72 hours'");
    expect(sevenDaySql).toContain("expiry_at - interval '24 hours'");
  });

  it('readWoHomeV4 server readers handle ok, not_permitted, and unavailable cleanly', async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === 'wo_home_turns')
        return { data: { status: 'ok', as_of: '2026-12-28T00:00:00Z', today: '2026-12-28', you: { count: 0, approvals: 0, payments: 0, works: 0, registrations: [], installments: [], own_work: [] }, coaches: { total_coaches: 0, unassigned_clients: 0, waiting_total: 0, more: { coaches: 0, waiting: 0 }, items: [] } }, error: null };
      if (name === 'wo_home_month')
        return { data: { status: 'not_permitted' }, error: null };
      return { data: null, error: { code: '50000' } };
    });

    const res = await readWoHomeV4({ rpc }, '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14');
    expect(res.turns.status).toBe('ok');
    expect(res.month.status).toBe('not_permitted');
    expect(res.clients.status).toBe('unavailable');

    const deniedRpc = vi.fn(async () => ({ data: null, error: { code: '42501' } }));
    expect((await readWoHomeTurns({ rpc: deniedRpc }, 'ws')).status).toBe('not_permitted');
    expect((await readWoHomeMonth({ rpc: deniedRpc }, 'ws')).status).toBe('not_permitted');
    expect((await readWoHomeClients({ rpc: deniedRpc }, 'ws')).status).toBe('not_permitted');
  });
});
