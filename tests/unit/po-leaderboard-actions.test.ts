import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  decideLeaderboardCandidate: vi.fn(),
  generateLeaderboardCandidateFromSpec023: vi.fn(),
}));
const read = vi.hoisted(() => ({
  readLedger: vi.fn(),
  readLeaderboards: vi.fn(),
  namesOf: vi.fn(),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => null }) }));
vi.mock('../../lib/auth/actor', () => ({
  getActor: async () => ({ role: 'platform_owner' }),
}));
vi.mock('../../lib/leaderboard/service', () => service);
vi.mock('../../lib/platform-owner/leaderboard.server', () => read);

import {
  decideMonthAction,
  prepareMonthAction,
} from '../../app/(app)/po-leaderboard';

const WS = '11111111-1111-4111-8111-111111111111',
  RESULT = '22222222-2222-4222-8222-222222222222',
  NOW = { today: '2026-12-27', ledger: {} };

beforeEach(() => {
  vi.resetAllMocks();
  read.readLedger.mockResolvedValue(NOW);
});

describe('a decision', () => {
  it('claims an outcome only when it was recorded, and always brings the state it left behind', async () => {
    for (const [status, answer] of [
      ['approved', 'done'],
      ['rejected', 'done'],
      ['already_decided', 'taken'],
      ['conflict', 'conflict'],
      ['names_changed', 'changed'],
      ['feature_disabled', 'off'],
      ['not_found', 'failed'],
      ['invalid_input', 'failed'],
      ['not_permitted', 'failed'],
      ['unavailable', 'failed'],
    ] as const) {
      service.decideLeaderboardCandidate.mockResolvedValue(status);
      expect(
        await decideMonthAction(WS, RESULT, 'approve', ['mona']),
        status,
      ).toEqual({ answer, read: NOW });
    }
  });

  it('sends the names that were on the screen with an approval, and none with a rejection', async () => {
    service.decideLeaderboardCandidate.mockResolvedValue('approved');
    await decideMonthAction(WS, RESULT, 'approve', ['mona', 'nour']);
    await decideMonthAction(WS, RESULT, 'reject', ['mona', 'nour']);
    expect(
      service.decideLeaderboardCandidate.mock.calls.map((c) => c.slice(1)),
    ).toEqual([
      [RESULT, 'approve', ['mona', 'nour']],
      [RESULT, 'reject', undefined],
    ]);
  });

  it('never reaches the database with anything malformed', async () => {
    const bad = [
      ['x', RESULT, 'approve', []],
      [WS, 'x', 'approve', []],
      [WS, RESULT, 'maybe', []],
      [WS, RESULT, 'approve', null],
      [WS, RESULT, 'approve', ['a', 'b', 'c', 'd', 'e', 'f']],
      [WS, RESULT, 'approve', [{}]],
    ] as unknown as Parameters<typeof decideMonthAction>[];
    for (const args of bad)
      expect(await decideMonthAction(...args)).toEqual({
        answer: 'failed',
        read: null,
      });
    expect(service.decideLeaderboardCandidate).not.toHaveBeenCalled();
  });
});

describe('preparing a month', () => {
  it('never claims success on failure', async () => {
    for (const [status, answer] of [
      ['created', 'done'],
      ['replayed', 'done'],
      ['pending_exists', 'taken'],
      ['feature_disabled', 'off'],
      ['inputs_unresolved', 'failed'],
      ['ineligible_client', 'failed'],
      ['invalid_input', 'failed'],
      ['not_permitted', 'failed'],
      ['unavailable', 'failed'],
    ] as const) {
      service.generateLeaderboardCandidateFromSpec023.mockResolvedValue(status);
      expect(await prepareMonthAction(WS), status).toEqual({
        answer,
        read: NOW,
      });
    }
    expect(await prepareMonthAction('x')).toEqual({
      answer: 'failed',
      read: null,
    });
  });

  it('says who is not ranked and why when nobody qualifies', async () => {
    const left = [{ id: 'c1', why: 'username' }],
      named = [{ id: 'c1', name: null, why: 'username' }];
    service.generateLeaderboardCandidateFromSpec023.mockImplementation(
      async (_a, _w, tell) => {
        tell(left);
        return 'no_eligible_clients';
      },
    );
    read.namesOf.mockResolvedValue(named);
    expect(await prepareMonthAction(WS)).toEqual({
      answer: 'nobody',
      read: null,
      out: named,
    });
    expect(read.namesOf).toHaveBeenCalledWith(WS, left);
  });
});
