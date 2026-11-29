import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rpc } from '../../workers/cron/src/drain';
import { purgeExpiredPoExports } from '../../workers/cron/src/po-export-expiry';

const JOB_ID = '7f3c1e2a-9b64-4d18-8a0e-2c5d7f1b9e34';
const env = {
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'test-key',
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('PO export expiry worker error logs', () => {
  it('reports each failure class by code without the internal job UUID', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
      if (name === 'po_export_expired_artifacts')
        return [
          { job_id: JOB_ID, object_path: `${JOB_ID}/storage.csv` },
          { job_id: JOB_ID, object_path: `${JOB_ID}/mark.csv` },
          { job_id: JOB_ID, object_path: `${JOB_ID}/throw.csv` },
        ];
      if (name === 'po_export_expired_mark')
        return !String(args?.p_object_path).includes('mark');
      throw new Error('Unexpected RPC');
    }) as unknown as Rpc;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = String(input).split('/po-export-artifacts/')[1] ?? '';
        if (path.includes('throw')) throw new Error('storage unavailable');
        return new Response(null, {
          status: path.includes('storage') ? 500 : 204,
        });
      }),
    );

    await expect(purgeExpiredPoExports(env, rpc)).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith('po_export_expiry_storage_failed');
    expect(log).toHaveBeenCalledWith('po_export_expiry_mark_failed');
    expect(log).toHaveBeenCalledWith('po_export_expiry_item_failed');
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain(JOB_ID);
    expect(logged).not.toMatch(UUID);
  });
});
