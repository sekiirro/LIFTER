import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readStaffDisplayNames } from '../../lib/staff/display-names';

describe('readStaffDisplayNames', () => {
  it('uses the existing scope-checked RPC and deduplicates requested staff IDs', async () => {
    const first = '11111111-1111-4111-8111-111111111111';
    const second = '22222222-2222-4222-8222-222222222222';
    const rpc = vi.fn(
      async (_name: string, args: { p_target_user_id: string }) => ({
        data: args.p_target_user_id === first ? 'Trainer Amina' : 'Sales Karim',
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
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith('get_staff_display_name', {
      p_target_user_id: first,
    });
  });

  it('omits names the existing read path cannot return', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501' },
    });

    await expect(
      readStaffDisplayNames({ rpc } as unknown as SupabaseClient, [id]),
    ).resolves.toEqual({});
  });
});
