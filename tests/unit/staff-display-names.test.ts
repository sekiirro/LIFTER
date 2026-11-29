import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readStaffDisplayNames } from '../../lib/staff/display-names';

describe('readStaffDisplayNames', () => {
  it('uses one scope-checked RPC call and deduplicates requested staff IDs', async () => {
    const first = '11111111-1111-4111-8111-111111111111';
    const second = '22222222-2222-4222-8222-222222222222';
    const rpc = vi.fn(
      async (_name: string, args: { p_target_user_ids: string[] }) => ({
        data: args.p_target_user_ids.map((id) => ({
          user_id: id,
          display_name: id === first ? 'Trainer Amina' : 'Sales Karim',
        })),
        error: null,
      }),
    );

    await expect(
      readStaffDisplayNames({ rpc } as unknown as SupabaseClient, [
        first,
        second,
        first,
        'not-a-uuid',
      ]),
    ).resolves.toEqual({ [first]: 'Trainer Amina', [second]: 'Sales Karim' });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('get_staff_display_names', {
      p_target_user_ids: [first, second],
    });
  });

  it('omits names the existing read path cannot return', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const rpc = vi.fn().mockResolvedValue({
      data: [],
      error: { code: '42501' },
    });

    await expect(
      readStaffDisplayNames({ rpc } as unknown as SupabaseClient, [id]),
    ).resolves.toEqual({});
  });

  it('caps each request at the database RPC limit and batches larger reads', async () => {
    const rpc = vi.fn(
      async (_name: string, args: { p_target_user_ids: string[] }) => ({
        data: args.p_target_user_ids.map((id) => ({
          user_id: id,
          display_name: `Staff ${id.slice(0, 8)}`,
        })),
        error: null,
      }),
    );
    const ids = Array.from(
      { length: 250 },
      (_, index) =>
        `${String(index + 1).padStart(8, '0')}-1111-4111-8111-111111111111`,
    );

    const names = await readStaffDisplayNames(
      { rpc } as unknown as SupabaseClient,
      ids,
    );

    expect(Object.keys(names)).toHaveLength(ids.length);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(
      rpc.mock.calls.map((call) => call[1].p_target_user_ids.length),
    ).toEqual([200, 50]);
  });
});
