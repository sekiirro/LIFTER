import { describe, expect, it } from 'vitest';
import {
  changeOf,
  edgeOf,
  layout,
  movesOf,
  pathOf,
  publicOf,
  settledOf,
  stateOf,
  type Ledger,
  type Result,
} from '../../components/po/leaderboard/model';
import { passes } from '../../components/po/leaderboard/shape';
import { copyOf, words } from '../../components/po/leaderboard/copy';
import { ledgerFrom, overviewFrom } from '../../lib/platform-owner/leaderboard';

const month = (
  m: string,
  names: (string | null)[],
  more: Partial<Result> = {},
): Result => ({
  id: m,
  month: m,
  state: 'approved',
  prepared: `${m}-20T10:00:00`,
  decided: `${m}-21T10:00:00`,
  out: null,
  reasons: true,
  entries: names.map((name, i) => ({ id: name ?? `x${i}`, name, rank: i + 1 })),
  ...more,
});
const book = (...results: Result[]): Ledger => ({
  since: '2026-08',
  on: true,
  results,
});

describe('the public names', () => {
  it('are the first five that may be shown, and the threshold follows the last of them', () => {
    const r = month('2026-12', ['a', null, 'c', 'd', null, 'f', 'g', 'h']);
    expect(publicOf(r).map((e) => e.name)).toEqual(['a', 'c', 'd', 'f', 'g']);
    expect(edgeOf(r)).toBe(7);
    const { slots } = layout(
      8,
      [[1, 8]],
      { top: 50, row: 40, line: 60, fold: 40 },
      7,
    );
    const line = slots.findIndex((s) => s.kind === 'line');
    expect(slots[line - 1]).toMatchObject({ kind: 'row', rank: 7, h: 50 });
    expect(slots[line + 1]).toMatchObject({ kind: 'row', rank: 8, h: 40 });
  });
  it('ends after the last one when there are fewer than five', () => {
    expect(edgeOf(month('2026-12', ['a', 'b']))).toBe(2);
    expect(edgeOf(month('2026-12', [null]))).toBe(0);
  });
  it('says who came in and who left', () => {
    const { enter, leave } = changeOf(
      month('2026-12', ['b', 'z', 'a', 'c', 'd', 'e']),
      month('2026-11', ['a', 'b', 'c', 'd', 'e']),
    );
    expect(enter.map((e) => e.name)).toEqual(['z']);
    expect(leave.map((e) => e.name)).toEqual(['e']);
    expect(movesOf(['b', 'z'], ['a', 'b'])).toEqual({
      from: [1, null],
      lost: [0],
      had: 2,
    });
  });
});

describe('a decision nobody answered', () => {
  it('is told by the state the database is in now', () => {
    const at = (state: Result['state']) =>
      book(month('2026-11', ['a']), month('2026-12', ['a', 'b'], { state }));
    for (const [state, v, answer] of [
      ['approved', 'approve', 'done'],
      ['rejected', 'reject', 'done'],
      ['waiting', 'approve', 'unsaved'],
      ['waiting', 'reject', 'unsaved'],
      ['rejected', 'approve', 'conflict'],
      ['approved', 'reject', 'conflict'],
    ] as const)
      expect(settledOf(at(state), '2026-12', v), `${state} ${v}`).toBe(answer);
    expect(settledOf(at('approved'), 'gone', 'approve')).toBe('failed');
  });

  it('has its own words in both languages, and never says that nothing changed', () => {
    for (const ar of [false, true]) {
      const c = copyOf(ar ? 'ar' : 'en');
      for (const k of ['lost', 'lostStill', 'check', 'checking'] as const)
        expect(c[k], k).toBeTruthy();
      expect(c.lost).not.toBe(c.failed);
      expect(c.lost).not.toMatch(/nothing changed|مفيش حاجة اتغيرت/i);
    }
  });
});

describe('one client through the months', () => {
  it('leaves a gap where there was no result, and says when the client was not in it', () => {
    const l = book(
      month('2026-08', ['a', 'b']),
      month('2026-10', ['b']),
      month('2026-11', ['b', 'a']),
    );
    expect(
      pathOf(l, 'a', '2026-11').map((s) => [s.month, s.rank, !!s.result]),
    ).toEqual([
      ['2026-08', 1, true],
      ['2026-09', null, false],
      ['2026-10', null, true],
      ['2026-11', 2, true],
    ]);
  });
  it('calls only the result approved last visible, and none while switched off', () => {
    const l = book(month('2026-10', ['a']), month('2026-11', ['a']));
    expect(stateOf(l, '2026-11', '2026-12-26')).toBe('visible');
    expect(stateOf(l, '2026-10', '2026-12-26')).toBe('past');
    expect(stateOf({ ...l, on: false }, '2026-11', '2026-12-26')).toBe('past');
    expect(stateOf(l, '2026-12', '2026-12-26')).toBe('open');
    expect(stateOf(l, '2026-09', '2026-12-26')).toBe('missed');
  });
});

it('finds where a ribbon passes through the threshold', () => {
  const s = { y0: 0, y1: 100, a: 1, b: 1, x0: 0, x1: 100, to: 100 };
  expect(passes(s, 50)).toBeCloseTo(50, 1);
  expect(passes(s, 120)).toBeNull();
  expect(passes({ ...s, y1: 0 }, 50)).toBeNull();
});

it('agrees with its numbers in both languages', () => {
  const en = words('en', '2026-12-26'),
    ar = words('ar', '2026-12-26');
  expect([1, 5].map(en.left)).toEqual(['1 day', '5 days']);
  expect([1, 2, 5, 14].map(ar.left)).toEqual([
    'يوم واحد',
    'يومين',
    '5 أيام',
    '14 يوم',
  ]);
  expect([1, 2, -3, 11].map(ar.places)).toEqual([
    'طلع مركز واحد',
    'طلع مركزين',
    'نزل 3 مراكز',
    'طلع 11 مركز',
  ]);
  expect([-1, 2].map(en.places)).toEqual(['Down 1 place', 'Up 2 places']);
  expect(en.month('2025-12')).toBe('December 2025');
  expect(en.month('2026-11')).toBe('November');
});

describe('reading the database', () => {
  const raw = {
    status: 'ok',
    today: '2026-12-26',
    on: true,
    since: '2024-01',
    current: null,
    people: [
      ['i1', 'mona'],
      ['i2', null],
      ['i3', 'nour'],
    ],
    results: [
      {
        id: 'p',
        month: '2026-12',
        state: 'pending',
        prepared: '2026-12-26T09:00:00.12',
        decided: null,
        people: [2, 0, 1],
        ranks: [1, 3, 4],
        rules: ['kept', 'score', null],
        out: [{ id: 'i9', name: null, why: 'username', days: null }],
        kept: true,
      },
    ],
  };
  it('keeps an erased place empty instead of moving anybody up', () => {
    const { ledger } = ledgerFrom(raw)!;
    expect(ledger.since).toBe('2026-12');
    expect(ledger.results[0]!.entries).toEqual([
      { id: 'i3', name: 'nour', rank: 1, tie: 'kept' },
      { id: 'gone-2', name: null, rank: 2 },
      { id: 'i1', name: 'mona', rank: 3 },
      { id: 'i2', name: null, rank: 4 },
    ]);
    expect(ledger.results[0]!.out).toEqual([
      { id: 'i9', name: null, why: 'username' },
    ]);
  });
  it('refuses anything it does not understand', () => {
    const bad = (x: object) =>
      ledgerFrom({ ...raw, results: [{ ...raw.results[0], ...x }] });
    expect(bad({ state: 'draft' })).toBeNull();
    expect(bad({ ranks: [1, 1, 2] })).toBeNull();
    expect(bad({ people: [2, 0, 7] })).toBeNull();
    expect(bad({ rules: ['because', 'score', null] })).toBeNull();
    expect(ledgerFrom(null)).toBeNull();
    expect(overviewFrom({ today: 'x', workspaces: [] })).toBeNull();
  });
  it('sorts workspaces by what their month needs', () => {
    const w = (id: string, x: object) => ({
      id,
      name: id,
      on: true,
      waiting: null,
      seen: null,
      before: null,
      ...x,
    });
    const seen = (m: string) => ({ month: m, five: ['a', 'b'] });
    const r = overviewFrom({
      today: '2026-12-26',
      workspaces: [
        w('new', {}),
        w('old', { seen: seen('2026-11') }),
        w('done', { seen: seen('2026-12'), before: ['b'] }),
        w('wait', {
          waiting: {
            month: '2026-12',
            prepared: '2026-12-26T09:00:00',
            five: ['b'],
          },
          seen: seen('2026-11'),
        }),
        w('off', { on: false, seen: seen('2026-12') }),
      ],
    })!;
    expect(r.rows.map((x) => x.kind)).toEqual([
      'open',
      'open',
      'done',
      'wait',
      'off',
    ]);
    expect(r.rows[3]!.moves).toEqual({ from: [1], lost: [0], had: 2 });
    expect(r.rows[2]!.moves).toEqual({ from: [null, 0], lost: [], had: 1 });
  });
});
