import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, confirm } = vi.hoisted(() => ({ rpc: vi.fn(), confirm: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'ar' }) }),
}));
vi.mock('../../../lib/auth/actor', () => ({
  getActor: async () => ({ userId: 'me' }),
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
vi.mock('../../../lib/workforce/checkins', () => ({
  confirmTrainerCheckinFollowup: confirm,
}));

import { coachDecline } from '../../../lib/trainer-portal/coach-queue.server';

const gym = {
  ws: 'w',
  unread: 0,
  open: null,
  late: null,
  checkin: null,
  plan: 1,
  food: 0,
  sources: { checkin: 'failed', plan: 'ok', food: 'ok' },
};
const summary = { status: 'ok', as_of: 't', at_least: true, gyms: [gym] };
const after = {
  status: 'ok',
  summary,
  totals: {},
  heads: {},
  day: { day: '2026-12-31', count: 2 },
  client: { id: 'c', items: [] },
};
const answered = (data: unknown) => ({ data, error: null });

beforeEach(() => rpc.mockReset());

describe('declining a food request', () => {
  const state = (s: string) =>
    answered({ status: 'ok', state: s, client: 'c', mine: true });
  const run = (states: string[], write: unknown) => {
    rpc.mockImplementation(async (name: string) =>
      name === 'coach_item_state'
        ? state(states.shift()!)
        : name === 'reject_food_replacement_request'
          ? write
          : answered(after),
    );
    return coachDecline('w', 'r');
  };
  it('declines once and calls a second press what it is', async () => {
    expect((await run(['open'], answered({ status: 'rejected' }))).result).toBe(
      'done',
    );
    const again = await run(
      ['declined', 'declined'],
      answered({ status: 'not_open' }),
    );
    expect(again.result).toBe('already_declined');
    expect(again.after?.client.id).toBe('c');
  });
  it('writes nothing for a request that is not of this gym', async () => {
    expect((await run(['gone'], answered({ status: 'rejected' }))).result).toBe(
      'not_open',
    );
    expect(rpc).not.toHaveBeenCalledWith(
      'reject_food_replacement_request',
      expect.anything(),
    );
  });
});
