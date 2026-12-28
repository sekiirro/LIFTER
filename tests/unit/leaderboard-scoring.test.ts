import { describe, expect, it } from 'vitest';
import { rankLeaderboard } from '../../lib/leaderboard/ranking';
import type { LeaderboardScoreInputs } from '../../lib/leaderboard/score-inputs';
import {
  compareCandidates,
  scoreCandidate,
} from '../../lib/leaderboard/scoring';

function inputs(
  clientId: string,
  patch: Partial<LeaderboardScoreInputs> = {},
): LeaderboardScoreInputs {
  return {
    clientId,
    clientCode: clientId,
    workoutAdherence: 5,
    dietAdherence: 5,
    normalizedProgress: 0.5,
    achievedAt: '2026-11-10T10:00:00.000Z',
    ...patch,
  };
}

describe('T017/T019 50/50 composite (FR-015-FR-017)', () => {
  it('weights the adherence mean and goal-relative progress equally', () => {
    expect(
      scoreCandidate(
        inputs('a', {
          workoutAdherence: 10,
          dietAdherence: 10,
          normalizedProgress: 0,
        }),
      ).composite,
    ).toBe(0.5);
    expect(
      scoreCandidate(
        inputs('a', {
          workoutAdherence: 0,
          dietAdherence: 0,
          normalizedProgress: 1,
        }),
      ).composite,
    ).toBe(0.5);
    const mixed = scoreCandidate(
      inputs('a', {
        workoutAdherence: 8,
        dietAdherence: 6,
        normalizedProgress: 0.4,
      }),
    );
    expect(mixed.adherence).toBe(7);
    expect(mixed.composite).toBeCloseTo(0.5 * 0.7 + 0.5 * 0.4, 12);
  });

  it('rejects inputs outside the spec 023 0-10 scale or [0,1] progress', () => {
    for (const patch of [
      { workoutAdherence: 11 },
      { dietAdherence: -1 },
      { workoutAdherence: 10.5 },
      { normalizedProgress: 1.01 },
      { normalizedProgress: Number.NaN },
      { achievedAt: '10/11/2026' },
      { clientCode: '' },
    ])
      expect(() => scoreCandidate(inputs('a', patch))).toThrow(RangeError);
  });
});

describe('T017 FR-021 tie-breaks', () => {
  it('orders equal scores by higher adherence, then earlier achievement date, then client code', () => {
    // Equal composite (0.5): adherence 10/progress 0 vs adherence 0/progress 1.
    const highAdherence = scoreCandidate(
      inputs('high', {
        workoutAdherence: 10,
        dietAdherence: 10,
        normalizedProgress: 0,
      }),
    );
    const lowAdherence = scoreCandidate(
      inputs('low', {
        workoutAdherence: 0,
        dietAdherence: 0,
        normalizedProgress: 1,
      }),
    );
    expect(compareCandidates(highAdherence, lowAdherence)).toBeLessThan(0);

    const earlier = scoreCandidate(
      inputs('x', { achievedAt: '2026-11-01T10:00:00.000Z' }),
    );
    const later = scoreCandidate(
      inputs('y', { achievedAt: '2026-11-20T10:00:00.000Z' }),
    );
    expect(compareCandidates(earlier, later)).toBeLessThan(0);

    const codeA = scoreCandidate(inputs('id-2', { clientCode: 'C-001' }));
    const codeB = scoreCandidate(inputs('id-1', { clientCode: 'C-002' }));
    expect(compareCandidates(codeA, codeB)).toBeLessThan(0);
  });
});

describe('T020 current-month ranking with incumbents (S55-PO-6 Q12)', () => {
  it('ranks ALL eligible clients 1..n with rank, client and deciding rule only (PO 2026-11-14, FR-024)', () => {
    const ranked = rankLeaderboard(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, index) =>
        inputs(id, { normalizedProgress: index / 10 }),
      ),
      [],
    );
    expect(ranked).toHaveLength(7);
    expect(ranked.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(ranked.map((row) => row.clientId)).toEqual([
      'g',
      'f',
      'e',
      'd',
      'c',
      'b',
      'a',
    ]);
    for (const row of ranked)
      expect(Object.keys(row).sort()).toEqual(['aheadBy', 'clientId', 'rank']);
  });

  it('lists only the eligible clients when fewer than five exist', () => {
    expect(rankLeaderboard([inputs('a'), inputs('b')], [])).toHaveLength(2);
    expect(rankLeaderboard([], ['a'])).toEqual([]);
  });

  it('keeps a past winner until a new candidate scores strictly higher', () => {
    const incumbents = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const winners = incumbents.map((id) =>
      inputs(id, { normalizedProgress: 0.5 }),
    );
    // Equal score with better tie-break data still does not displace.
    const equal = inputs('new-equal', {
      normalizedProgress: 0.5,
      achievedAt: '2026-11-01T10:00:00.000Z',
      clientCode: '0000',
    });
    const keep = rankLeaderboard([...winners, equal], incumbents);
    expect(
      keep
        .slice(0, 5)
        .map((row) => row.clientId)
        .sort(),
    ).toEqual([...incumbents].sort());
    // The challenger stays in the full ranking, just below the Top 5.
    expect(keep[4]!.aheadBy).toBe('kept');
    expect(keep[5]).toMatchObject({ rank: 6, clientId: 'new-equal' });

    const higher = inputs('new-higher', { normalizedProgress: 0.9 });
    const weaker = winners.map((row, index) =>
      index === 4 ? { ...row, normalizedProgress: 0.1 } : row,
    );
    const replaced = rankLeaderboard([...weaker, higher], incumbents);
    expect(replaced[0]).toMatchObject({ rank: 1, clientId: 'new-higher' });
    expect(replaced.slice(0, 5).map((row) => row.clientId)).not.toContain('w5');
    // The displaced past winner is still ranked, first below the Top 5.
    expect(replaced).toHaveLength(6);
    expect(replaced[5]).toMatchObject({ rank: 6, clientId: 'w5' });
  });

  it('re-scores incumbents on current-month data and re-orders them', () => {
    const ranked = rankLeaderboard(
      [
        inputs('w1', { normalizedProgress: 0.1 }),
        inputs('w2', { normalizedProgress: 0.9 }),
      ],
      ['w1', 'w2'],
    );
    expect(ranked).toEqual([
      { rank: 1, clientId: 'w2', aheadBy: 'score' },
      { rank: 2, clientId: 'w1', aheadBy: null },
    ]);
  });

  it('keeps past winners in the Top 5 over higher-ranked tie-breaks below it', () => {
    // Six equal scores: the five past winners hold ranks 1-5 even though the
    // challenger would win the FR-021 tie-break (earlier input, smaller code).
    const incumbents = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const ranked = rankLeaderboard(
      [
        inputs('aaa-challenger', {
          achievedAt: '2026-11-01T10:00:00.000Z',
          clientCode: '0000',
        }),
        ...incumbents.map((id) => inputs(id)),
      ],
      incumbents,
    );
    expect(
      ranked
        .map((row) => row.clientId)
        .slice(0, 5)
        .sort(),
    ).toEqual(incumbents);
    expect(ranked.at(-1)).toMatchObject({
      rank: 6,
      clientId: 'aaa-challenger',
    });
  });

  it('names the FR-021 key that decided each pair, in the order it is read', () => {
    const ranked = rankLeaderboard(
      [
        inputs('code', { clientCode: 'C-009' }),
        inputs('first', { clientCode: 'C-001' }),
        inputs('late', { achievedAt: '2026-11-20T10:00:00.000Z' }),
        inputs('answers', {
          workoutAdherence: 10,
          dietAdherence: 10,
          normalizedProgress: 0,
        }),
        inputs('progress', {
          workoutAdherence: 0,
          dietAdherence: 0,
          normalizedProgress: 1,
        }),
        inputs('best', { normalizedProgress: 1 }),
      ],
      [],
    );
    const by = Object.fromEntries(ranked.map((r) => [r.clientId, r.aheadBy]));
    expect(by.best).toBe('score');
    expect(by.answers).toBe('adherence');
    expect(by.first).toBe('registration');
    expect(by.code).toBe('date');
    expect(ranked.at(-1)!.aheadBy).toBeNull();
    expect(ranked.map((r) => r.aheadBy)).not.toContain('kept');
  });

  it('rejects duplicate candidates instead of double-ranking a client', () => {
    expect(() => rankLeaderboard([inputs('a'), inputs('a')], [])).toThrow(
      RangeError,
    );
  });
});
