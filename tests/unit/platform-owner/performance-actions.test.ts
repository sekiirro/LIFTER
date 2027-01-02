import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ actor: vi.fn(), rpc: vi.fn(), again: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: m.again }));
vi.mock('../../../lib/auth/actor', () => ({ getActor: m.actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc: m.rpc }),
}));
import * as act from '../../../app/(app)/(gated)/team/performance-actions';
import {
  getCurrentCairoMonth,
  isValidMonth,
} from '../../../lib/workforce/finalize';

const ID = '11111111-1111-4111-8111-111111111111',
  KEY = '22222222-2222-4222-8222-222222222222',
  AT = { ws: ID, month: '2026-11' };
const book = {
  status: 'ok',
  now: '2026-12-27T10:00:00Z',
  ws: ID,
  month: '2026-11',
  this_month: '2026-12',
  trend_from: '2026-11',
  trend_until: '2026-12',
  workspaces: {},
  checkins: [],
  trend: [],
  strikes: [],
  results: [],
  weights: [],
  points: [],
  parts: [],
  funnel: [],
  closed: {},
  refunds: [],
};
/** The writing answers this; the reading after it always works. */
let said: { data: unknown; error: { code?: string; message?: string } | null };
const wrote = () =>
  m.rpc.mock.calls.filter(
    ([name]) =>
      name !== 'po_performance_read' && name !== 'po_trainer_same_month',
  );
beforeEach(() => {
  vi.clearAllMocks();
  said = { data: { status: 'ok' }, error: null };
  m.actor.mockResolvedValue({ role: 'platform_owner', userId: ID });
  m.rpc.mockImplementation(async (name: string) =>
    name === 'po_performance_read'
      ? { data: book, error: null }
      : name === 'po_trainer_same_month'
        ? { data: false, error: null }
        : said,
  );
});
const part = (more = {}) => ({
  of: 'feedback' as const,
  good: 3,
  bad: 1,
  plus: 100,
  minus: -150,
  after: 2,
  ...more,
});
const ALL: [string, () => Promise<unknown>][] = [
  ['yes', () => act.agreeAction(AT, [ID])],
  ['no', () => act.refuseAction(AT, ID, 'No call')],
  ['a dispute', () => act.doubtAction(AT, ID, 'client_unreachable', KEY)],
  ['its answer', () => act.settleAction(AT, ID, 'valid', null, null, KEY)],
  ['results', () => act.writeResultsAction(AT, ID, [part()], KEY)],
  [
    'a late plan',
    () => act.strikeAction(AT, ID, 'void', 'duplicate', null, KEY),
  ],
  ['a refund', () => act.refundAction(AT, ID, [], KEY)],
  ['closing', () => act.closeMonthAction(AT)],
];

describe('who may', () => {
  it.each(ALL)('nobody but the platform owner: %s', async (_, press) => {
    for (const actor of [
      null,
      ...['workspace_owner', 'trainer', 'sales'].map((role) => ({
        role,
        activeWorkspaceIds: [ID],
      })),
    ]) {
      m.actor.mockResolvedValue(actor);
      expect(await press()).toEqual({ ok: false, why: 'denied' });
    }
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it('nobody else reads it, and nothing is recorded for them', async () => {
    m.actor.mockResolvedValue({ role: 'workspace_owner' });
    expect(await act.readBookAction(ID, '2026-11', true)).toEqual({
      status: 'denied',
    });
    expect(await act.readSaidAction(ID, ID, ID, 'en')).toEqual({
      status: 'failed',
    });
    expect(m.rpc).not.toHaveBeenCalled();
  });
});

describe('what is sent', () => {
  it('amounts leave as exact decimals', async () => {
    await act.settleAction(AT, ID, 'additionalPenalty', 120, ' Twice ', KEY);
    expect(wrote()).toEqual([
      [
        'resolve_workforce_checkin_dispute',
        {
          p_workspace_id: ID,
          p_dispute_id: ID,
          p_outcome: 'additionalPenalty',
          p_additional_amount: '1.20',
          p_idempotency_key: KEY,
          p_reason: 'Twice',
        },
      ],
    ]);
  });
  it('results carry the revision they follow, and only the part that changed', async () => {
    expect(await act.writeResultsAction(AT, ID, [part()], KEY)).toMatchObject({
      ok: true,
    });
    expect(wrote()).toEqual([
      [
        'record_monthly_quality',
        {
          p_workspace_id: ID,
          p_trainer_id: ID,
          p_month: '2026-11',
          p_category: 'feedback',
          p_positive_count: 3,
          p_negative_count: 1,
          p_positive_weight: '1.00',
          p_negative_weight: '-1.50',
          p_idempotency_key: `${KEY}:feedback`,
          p_expected_revision: 2,
        },
      ],
    ]);
  });
  it('a refund nobody caused takes nothing from anybody', async () => {
    await act.refundAction(AT, ID, [], KEY);
    expect(wrote()[0]![1]).toMatchObject({
      request: { staff_fault: false, staff_deductions: [] },
    });
    m.rpc.mockClear();
    await act.refundAction(AT, ID, [{ person: KEY, c: 50 }], KEY);
    expect(wrote()[0]![1]).toMatchObject({
      request: {
        staff_fault: true,
        staff_deductions: [{ staff_user_id: KEY, points: '-0.50' }],
      },
    });
  });
});

describe('what is refused before it is sent', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['no without a reason', () => act.refuseAction(AT, ID, '  ')],
    ['a reason too long', () => act.refuseAction(AT, ID, 'x'.repeat(501))],
    ['yes to nothing', () => act.agreeAction(AT, [])],
    [
      'more to take off without an amount',
      () => act.settleAction(AT, ID, 'additionalPenalty', null, 'x', KEY),
    ],
    [
      'nothing to take off',
      () => act.settleAction(AT, ID, 'additionalPenalty', 0, 'x', KEY),
    ],
    [
      'an amount for an answer that takes none',
      () => act.settleAction(AT, ID, 'valid', 50, null, KEY),
    ],
    [
      'results below zero',
      () => act.writeResultsAction(AT, ID, [part({ good: -1 })], KEY),
    ],
    [
      'half a result',
      () => act.writeResultsAction(AT, ID, [part({ good: 1.5 })], KEY),
    ],
    [
      'the same part twice',
      () => act.writeResultsAction(AT, ID, [part(), part()], KEY),
    ],
    [
      'a late plan moved to nobody',
      () => act.strikeAction(AT, ID, 'reattribute', 'wrong_trainer', null, KEY),
    ],
    [
      'the same person twice',
      () =>
        act.refundAction(
          AT,
          ID,
          [
            { person: ID, c: 1 },
            { person: ID, c: 1 },
          ],
          KEY,
        ),
    ],
    [
      'a month that is still running',
      () => act.closeMonthAction({ ...AT, month: getCurrentCairoMonth() }),
    ],
    [
      'a month to come',
      () => act.closeMonthAction({ ...AT, month: '2999-01' }),
    ],
  ])('%s', async (_, press) => {
    expect(await press()).toEqual({ ok: false, why: 'invalid' });
    expect(wrote()).toEqual([]);
  });
});

describe('what comes back', () => {
  it('a refusal says why and still brings what is true now', async () => {
    for (const [error, why] of [
      [{ code: '40001' }, 'stale'],
      [{ code: '42501' }, 'denied'],
      [{ message: 'p7_ledger_immutable' }, 'closed'],
      [{ code: 'XX000' }, 'failed'],
    ] as const) {
      said = { data: null, error };
      expect(await act.writeResultsAction(AT, ID, [part()], KEY)).toMatchObject(
        { ok: false, why, book: { month: '2026-11' } },
      );
    }
  });
  it('answered elsewhere is not a success', async () => {
    said = { data: { status: 'already_resolved' }, error: null };
    expect(
      await act.settleAction(AT, ID, 'valid', null, null, KEY),
    ).toMatchObject({ ok: false, why: 'stale' });
    said = { data: { status: 'something_new' }, error: null };
    expect(
      await act.settleAction(AT, ID, 'valid', null, null, KEY),
    ).toMatchObject({ ok: false, why: 'failed' });
  });
  it('closing fixes points and pays nobody', async () => {
    said = {
      data: { status: 'finalized', waiting: 2, unsettled: 1 },
      error: null,
    };
    expect(await act.closeMonthAction(AT)).toMatchObject({
      ok: true,
      waiting: 2,
      unsettled: 1,
    });
    expect(wrote().map(([name]) => name)).toEqual(['p7_finalize_month']);
    expect(m.again.mock.calls.flat()).toContain('/payroll');
  });
});

describe('the Cairo month', () => {
  it('turns at midnight in Cairo', () => {
    expect(getCurrentCairoMonth(new Date('2026-10-31T21:59:59Z'))).toBe(
      '2026-10',
    );
    expect(getCurrentCairoMonth(new Date('2026-10-31T22:00:00Z'))).toBe(
      '2026-11',
    );
    expect(['2026-01', '2026-13', '', null].map(isValidMonth)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});

describe('a month before the workspace', () => {
  it('is answered with its first month', async () => {
    m.rpc.mockImplementation(async (_: string, a: { p_month?: string }) => ({
      data: {
        ...book,
        month: a.p_month?.slice(0, 7),
        workspaces: { [ID]: { first: '2026-12', open: 0 } },
      },
      error: null,
    }));
    expect(await act.readBookAction(ID, '2026-11', false)).toMatchObject({
      status: 'ok',
      book: { month: '2026-12' },
    });
    expect(
      m.rpc.mock.calls.filter(([name]) => name === 'po_performance_read'),
    ).toHaveLength(2);
  });
});
