import { beforeEach, describe, expect, it, vi } from 'vitest';

type Answer = { data: unknown; error: { code?: string } | null };
const { getActor, createSessionClient, rpc } = vi.hoisted(() => ({
  getActor: vi.fn(),
  createSessionClient: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ getActor }));
vi.mock('../../../lib/supabase/server', () => ({ createSessionClient }));

import {
  PRIORITY_ORDER as DASHBOARD_ORDER,
  inOrder,
} from '../../../lib/platform-owner/command-center-next';
import {
  decisionsOf,
  loadDueDay,
  loadOverviewParts,
  loadWorkspaceHistory,
  OVERVIEW_PARTS,
  startOverview,
  type OverviewParts,
} from '../../../lib/platform-owner/command-center-overview.server';
import { inPriorityOrder } from '../../../lib/platform-owner/priority-order';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';

const [A, B] = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
];
const NOW = new Date('2026-12-24T09:00:00Z');
const zero = {
  clients: 0,
  active: 0,
  frozen: 0,
  expiring: 0,
  expired: 0,
  awaiting_activation: 0,
  pending_approvals: 0,
  new_clients: 0,
};
const point = (clients: number, egp: string, fx = 0) => ({
  clients,
  egp_minor: egp,
  fx_waiting: fx,
});
const report = {
  status: 'ok',
  counts: { distinct_clients: 3, distinct_subscriptions: 2 },
  currency_totals: [],
  workspaces: [],
  packages: [],
  months: [],
  month_counts: [
    { month: '2026-11', distinct_clients: 4, distinct_subscriptions: 4 },
    { month: '2026-12', distinct_clients: 3, distinct_subscriptions: 2 },
  ],
};
const item = (over: Partial<PoPriority>): PoPriority => ({
  eventKey: 'k',
  kind: 'registration',
  workspaceId: A,
  workspaceName: 'A',
  createdAt: '2026-12-20T08:00:00Z',
  quantity: 1,
  href: '/x',
  read: false,
  ...over,
});
const feedRow = (i: PoPriority) => ({
  event_key: i.eventKey,
  kind: i.kind,
  workspace_id: i.workspaceId,
  workspace_name: i.workspaceName,
  created_at: i.createdAt,
  quantity: i.quantity,
  href: i.href,
  read: i.read,
});

let answers: Record<string, Answer | ((args: never) => Answer)>;
const ok = (data: object): Answer => ({
  data: { status: 'ok', ...data },
  error: null,
});
const failed: Answer = { data: null, error: { code: 'XX000' } };

beforeEach(() => {
  vi.clearAllMocks();
  getActor.mockResolvedValue({ role: 'platform_owner' });
  answers = {
    po_reporting_aggregate: { data: report, error: null },
    po_platform_client_counts: ok({
      totals: { ...zero, clients: 5, active: 4, expiring: 1 },
      workspace_total: 2,
      workspaces: [
        {
          ...zero,
          workspace_id: A,
          workspace_name: 'A',
          clients: 5,
          active: 4,
          expiring: 1,
        },
      ],
    }),
    po_platform_workforce_rollup: ok({
      trainers: 2,
      sales: 1,
      clients: 5,
      assigned_clients: 3,
      unassigned_clients: 2,
      avg_clients_per_trainer: 1.5,
      median_clients_per_trainer: 1.5,
      max_clients_per_trainer: 2,
      distribution: [{ label: '1-10', min: 1, max: 10, trainers: 2 }],
      capacity: { rule: null, over_capacity_trainers: null },
    }),
    po_platform_due_calendar: ok({
      as_of: '2026-12-24',
      horizon_days: 14,
      days: [
        { due_on: '2026-12-25', currency: 'USD', count: 2, amount_minor: '20' },
        {
          due_on: '2026-12-25',
          currency: 'EGP',
          count: 130,
          amount_minor: '1300',
        },
      ],
      upcoming: [
        { currency: 'EGP', count: 130, amount_minor: '1300' },
        { currency: 'USD', count: 2, amount_minor: '20' },
      ],
      overdue: [{ currency: 'EGP', count: 1, amount_minor: '10' }],
      oldest_due_on: '2026-12-14',
      workspaces: [],
    }),
    po_platform_payment_queue: ok({
      as_of: '2026-12-24',
      filter: 'upcoming',
      items: [],
      next_cursor: null,
      totals: [],
    }),
    po_platform_month_compare: ok({
      month: '2026-12',
      previous_month: '2026-11',
      running: true,
      platform: {
        now: point(3, '500'),
        previous: point(4, '900'),
        same_point: point(2, '700'),
      },
      workspaces: [
        {
          workspace_id: A,
          now: point(3, '500', 1),
          previous: point(4, '900', 2),
          same_point: point(2, '700'),
        },
        {
          workspace_id: B,
          now: point(0, '0'),
          previous: point(0, '0'),
          same_point: point(0, '0'),
        },
      ],
    }),
    po_platform_capacity: ok({
      workspaces: [
        {
          workspace_id: A,
          seats: [
            { kind: 'clients', used: 5, limit: 5 },
            { kind: 'trainers', used: 2, limit: null },
          ],
        },
      ],
    }),
    po_read_priorities: ok({
      items: [
        feedRow(item({ eventKey: 'fx', kind: 'fx_pending' })),
        feedRow(item({ eventKey: 'reg' })),
        feedRow(item({ eventKey: 'rel', kind: 'release', workspaceId: null })),
      ],
      next_cursor: null,
      total_count: 3,
      unread_count: 3,
    }),
  };
  rpc.mockImplementation(async (name: string, args: never) => {
    const answer = answers[name] ?? failed;
    return typeof answer === 'function' ? answer(args) : answer;
  });
  const rows = [
    { id: A, name: 'A' },
    { id: B, name: 'B' },
  ];
  const query: Record<string, unknown> = {};
  for (const step of ['select', 'is', 'order', 'in', 'limit', 'range'])
    query[step] = () => query;
  query.then = (done: (value: unknown) => unknown) =>
    done({ data: rows, error: null });
  createSessionClient.mockResolvedValue({ rpc, from: () => query });
});

const page = async () => {
  const result = await loadOverviewParts({
    period: 'this',
    parts: OVERVIEW_PARTS,
    now: NOW,
  });
  if (result.status !== 'ok') throw new Error(result.status);
  return { base: result.base, ...(result.parts as OverviewParts) };
};

describe('the official order', () => {
  it('sorts by kind, then by the longest known wait, and puts an unknown start last', () => {
    const list = [
      item({
        eventKey: 'fx',
        kind: 'fx_pending',
        createdAt: '2020-01-01T00:00:00Z',
      }),
      item({ eventKey: 'pay', kind: 'payroll', workspaceId: null }),
      item({ eventKey: 'full', kind: 'capacity' }),
      item({ eventKey: 'small', kind: 'smaller' }),
      item({ eventKey: 'late', kind: 'overdue' }),
      item({ eventKey: 'reg-new', createdAt: '2026-12-23T00:00:00Z' }),
      item({ eventKey: 'reg-old', createdAt: '2026-12-01T00:00:00Z' }),
      item({ eventKey: 'rel', kind: 'release' }),
    ];
    const expected = [
      'reg-old',
      'reg-new',
      'late',
      'small',
      'full',
      'pay',
      'fx',
      'rel',
    ];
    expect(inPriorityOrder(list).map((i) => i.eventKey)).toEqual(expected);
    const decisions = decisionsOf([...list].reverse(), null);
    expect(decisions.map((d) => d.id)).toEqual(expected.slice(0, -1));
    // The page sorts again with its own list, so the two lists must be the same list.
    expect(inOrder([...decisions].reverse())).toEqual(decisions);
    expect([...new Set(decisions.map((d) => d.kind))]).toEqual(DASHBOARD_ORDER);
  });

  it('never shows the day a workspace was created as the day it filled up', () => {
    expect(
      decisionsOf([item({ kind: 'capacity' })], null)[0]!.since,
    ).toBeNull();
  });
});

describe('the overview page', () => {
  it('joins every workspace with its month, its seats and its people', async () => {
    const { base, roster, reports, decisions } = await page();
    if (roster.status !== 'ready') throw new Error('roster');
    expect(roster.data.map((row) => row.id)).toEqual([A, B]);
    expect(roster.data[0]).toMatchObject({
      clients: { total: 5 },
      joined: { now: 3, previous: 4, point: 2 },
      // Two lines of the earlier month have no rate, so it is not a total to measure against.
      money: {
        egpMinor: '500',
        previousMinor: null,
        pointMinor: null,
        pendingFx: 1,
      },
      seats: { used: 5, limit: 5 },
    });
    // Answered and empty is zero; it is not the same as unknown.
    expect(roster.data[1]).toMatchObject({
      clients: { total: 0 },
      joined: { now: 0, previous: null },
      seats: null,
    });
    expect(roster.data[1]).not.toHaveProperty('seatsFailed');
    expect(base.workspaceTotal).toBe(2);
    expect(reports).toMatchObject({
      joined: {
        status: 'ready',
        data: { inPeriod: 3, previous: 4, previousPoint: 2 },
      },
      money: { status: 'ready', data: { previousPointMinor: '700' } },
    });
    expect(
      decisions.status === 'ready' && decisions.data.map((d) => d.kind),
    ).toEqual(['approvals', 'fx']);
  });

  it('compares with the month before only when that month is known at this moment', async () => {
    const compare = answers.po_platform_month_compare as {
      data: { platform: Record<string, unknown> };
    };
    compare.data.platform.same_point = point(2, '700', 1);
    const waiting = (await page()).reports;
    expect(waiting).toMatchObject({
      joined: { data: { previousPoint: 2 } },
      money: { data: { previousPointMinor: null } },
    });
    answers.po_platform_month_compare = failed;
    const lost = (await page()).reports;
    expect(lost).toMatchObject({
      joined: { status: 'ready', data: { previousPoint: null } },
      money: { status: 'ready', data: { previousPointMinor: null } },
    });
  });

  it('counts every payment of a day, past the rows it could name', async () => {
    const { due: slot } = await page();
    if (slot.status !== 'ready') throw new Error('due');
    const due = slot.data;
    expect(due.loadedThrough).toBeNull();
    expect(due.days).toHaveLength(15);
    expect(due.days[1]).toMatchObject({
      date: '2026-12-25',
      count: 132,
      items: [],
      totals: [{ currency: 'EGP' }, { currency: 'USD' }],
    });
    expect(due.overdue).toMatchObject({ count: 1, oldestDays: 10 });
  });

  it.each([
    ['po_platform_client_counts', 'clients'],
    ['po_platform_workforce_rollup', 'coaches'],
    ['po_platform_due_calendar', 'due'],
    ['po_reporting_aggregate', 'reports'],
    ['po_read_priorities', 'decisions'],
  ] as const)('keeps the rest when %s fails', async (name, part) => {
    answers[name] = failed;
    const parts = await page();
    const status = {
      clients: parts.clients.status,
      coaches: parts.coaches.status,
      due: parts.due.status,
      reports: parts.reports.money.status,
      decisions: parts.decisions.status,
      roster: parts.roster.status,
    };
    expect(status).toEqual({
      ...Object.fromEntries(OVERVIEW_PARTS.map((key) => [key, 'ready'])),
      [part]: 'unavailable',
    });
  });

  it('says unknown, not zero and not unlimited, for the comparison and the seats', async () => {
    answers.po_platform_month_compare = failed;
    answers.po_platform_capacity = failed;
    const { roster } = await page();
    if (roster.status !== 'ready') throw new Error('roster');
    expect(roster.data[0]).toMatchObject({
      joined: null,
      money: null,
      seats: null,
      seatsFailed: true,
    });
  });

  it('never takes workspaces it could not count for an empty platform', async () => {
    const client = await createSessionClient();
    createSessionClient.mockResolvedValue({
      ...client,
      from: () => {
        const query: Record<string, unknown> = {};
        for (const step of ['select', 'is', 'order', 'in', 'limit', 'range'])
          query[step] = () => query;
        query.then = (done: (value: unknown) => unknown) =>
          done({ data: null, error: { code: 'XX000' } });
        return query;
      },
    });
    const { base, roster, clients } = await page();
    expect(base.workspaceTotal).toBeNull();
    expect(roster.status).toBe('unavailable');
    expect(clients.status).toBe('ready');
  });

  it('names the seats that ran out and sends each decision to its own place', () => {
    const seat = (
      kind: 'clients' | 'trainers',
      used: number,
      limit: number,
    ) => ({
      kind,
      used,
      limit,
    });
    const list = decisionsOf(
      [
        item({ eventKey: 'full', kind: 'capacity', quantity: 1 }),
        item({ eventKey: 'late', kind: 'overdue', quantity: 4 }),
        item({
          eventKey: 'fx',
          kind: 'fx_pending',
          createdAt: '2026-11-30T23:30:00Z',
        }),
        item({
          eventKey: 'pay',
          kind: 'payroll',
          workspaceId: null,
          quantity: 12,
          href: '/payroll',
        }),
      ],
      new Map([[A, [seat('clients', 3, 30), seat('trainers', 5, 5)]]]),
    );
    expect(Object.fromEntries(list.map((d) => [d.id, d]))).toMatchObject({
      full: {
        href: `/workspaces/${A}?section=capacity`,
        full: [{ kind: 'trainers', limit: 5 }],
      },
      late: { href: `/payments?workspace=${A}&status=overdue`, count: 4 },
      // Half past eleven at night in London is already December in Cairo.
      fx: { href: `/reports?workspace=${A}&month=2026-12` },
      // One month to approve, for twelve people.
      pay: { href: '/payroll', count: 1 },
    });
  });

  it('reads only the part that is asked for again', async () => {
    const result = await loadOverviewParts({
      period: 'this',
      parts: ['coaches'],
      now: NOW,
    });
    expect(result.status === 'ok' && Object.keys(result.parts)).toEqual([
      'coaches',
    ]);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      'po_platform_workforce_rollup',
    ]);
  });

  it('hands over quick parts while a slow one is still being read', async () => {
    let finish: (answer: Answer) => void = () => {};
    const slow = new Promise<Answer>((done) => {
      finish = done;
    });
    const quick = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string, args: never) =>
      name === 'po_platform_client_counts' ? slow : quick(name, args),
    );
    const started = await startOverview({ period: 'this', now: NOW });
    if (started.status !== 'ok') throw new Error(started.status);
    expect((await started.parts.coaches)?.status).toBe('ready');
    expect((await started.parts.reports)?.money.status).toBe('ready');
    const first = await Promise.race([
      started.parts.clients,
      Promise.resolve('waiting'),
    ]);
    expect(first).toBe('waiting');
    finish(failed);
    expect((await started.parts.clients)?.status).toBe('unavailable');
  });

  it('reads the months of one workspace when it is opened', async () => {
    expect(
      await loadWorkspaceHistory({ workspaceId: A, period: 'this', now: NOW }),
    ).toEqual([
      { month: '2026-11', count: 4 },
      { month: '2026-12', count: 3 },
    ]);
    for (const [, args] of rpc.mock.calls)
      expect(args).toMatchObject({ p_workspace_id: A });
    answers.po_reporting_aggregate = failed;
    expect(
      await loadWorkspaceHistory({ workspaceId: A, period: 'this', now: NOW }),
    ).toBeNull();
  });

  it('makes the same number of reads for two workspaces and for two hundred', async () => {
    await page();
    const calls = rpc.mock.calls.map(([name]) => name as string).sort();
    expect(calls).toEqual([
      'po_platform_capacity',
      'po_platform_client_counts',
      'po_platform_due_calendar',
      'po_platform_month_compare',
      'po_platform_payment_queue',
      'po_platform_workforce_rollup',
      'po_read_priorities',
      'po_reporting_aggregate',
      'po_reporting_aggregate',
    ]);
  });

  it('asks the database nothing for anyone but the Platform Owner', async () => {
    for (const actor of [
      null,
      { role: 'workspace_owner' },
      { role: 'platform_owner', deleted: true },
    ]) {
      getActor.mockResolvedValue(actor);
      expect(await startOverview({ period: 'this', now: NOW })).toEqual({
        status: 'not_permitted',
      });
      expect(
        await loadWorkspaceHistory({ workspaceId: A, period: 'this' }),
      ).toBeNull();
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('payments of one day', () => {
  it('starts after the day before and stops where the day ends', async () => {
    const due = (id: string, due_on: string) => ({
      obligation_id: id,
      workspace_id: A,
      workspace_name: 'A',
      client_id: B,
      client_name: null,
      subscription_id: B,
      seq: 1,
      amount_minor: '10',
      currency: 'EGP',
      due_on,
      days_overdue: 0,
    });
    answers.po_platform_payment_queue = ok({
      as_of: '2026-12-24',
      filter: 'upcoming',
      items: [due(A, '2026-12-24'), due(B, '2026-12-25')],
      next_cursor: { due_on: '2026-12-25', id: B },
      totals: [],
    });
    const result = await loadDueDay({ day: '2026-12-24', today: '2026-12-24' });
    expect(result).toMatchObject([{ id: A, clientName: '—' }]);
    expect(rpc.mock.calls[0]![1]).toMatchObject({
      p_status: 'upcoming',
      p_cursor_due: '2026-12-23',
      p_horizon_days: 1,
    });
    expect(
      await loadDueDay({ day: '2026-12-20', today: '2026-12-24' }),
    ).toBeNull();
  });
});
