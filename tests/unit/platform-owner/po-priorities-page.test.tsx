/** @vitest-environment happy-dom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decisionHref } from '../../../lib/platform-owner/decision-href';
import { parsePriorityDetails } from '../../../lib/platform-owner/priority-details';
import {
  isOpenDecision,
  PRIORITY_ORDER,
} from '../../../lib/platform-owner/priority-order';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import type { Priorities } from '../../../components/po/priorities/context';

const NOW = Date.parse('2026-12-24T08:00:00+02:00');
const api = vi.hoisted(() => ({
  readPriorityDetailsAction: vi.fn(),
  approveClientsAction: vi.fn(),
  recordPaymentsAction: vi.fn(),
  approveSalariesAction: vi.fn(),
  changeSeatsAction: vi.fn(),
}));
const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const seen = vi.hoisted(() => ({ page: null as unknown }));
vi.mock('../../../app/(app)/po-priority-decisions', () => api);
vi.mock('../../../components/po/deck/context', () => ({
  useDeckContext: () => deck.value,
}));
vi.mock('../../../components/po/priorities/TheLine', async () => {
  const { usePriorities } =
    await import('../../../components/po/priorities/context');
  return {
    TheLine: () => {
      seen.page = usePriorities();
      return null;
    },
  };
});
import { itemsFrom } from '../../../components/po/priorities/live-model';
import { LivePriorities } from '../../../components/po/priorities/LivePriorities';

const feedItem = (
  kind: PoPriority['kind'],
  key: string,
  quantity: number,
  more: Partial<PoPriority> = {},
): PoPriority => ({
  eventKey: key,
  kind,
  workspaceId: 'w1',
  workspaceName: 'Nile Gym',
  createdAt: '2026-12-20T08:00:00Z',
  waitingSince: '2026-12-20T08:00:00Z',
  quantity,
  href: '/registration-approvals?workspace=w1',
  read: false,
  ...more,
});
const client = (id: string, name: string) => ({
  client_id: id,
  name,
  package: 'Transform 12',
  since: '2026-12-22T08:00:00+02:00',
  amount_minor: '360000',
  currency: 'EGP',
});
const payment = (id: string, seq: number, after: string | null) => ({
  obligation_id: id,
  client_id: 'c9',
  subscription_id: 's9',
  name: 'Karim',
  package: 'Strength Base',
  seq,
  amount_minor: '180000',
  currency: 'EGP',
  due_on: '2026-12-12',
  days: 12,
  revision: 0,
  previous_event_id: null,
  after,
});
const answer = (items: unknown[], at = NOW + 100) =>
  parsePriorityDetails({
    status: 'ok',
    as_of: new Date(at).toISOString(),
    items,
  })!;
const REG = {
  event_key: 'registration:w1',
  kind: 'registration',
  quantity: 3,
  rows: [client('a', 'Salma'), client('b', 'Omar'), client('c', 'Nour')],
};
const LATE = {
  event_key: 'overdue:w1',
  kind: 'overdue',
  quantity: 2,
  rows: [payment('p2', 2, null), payment('p3', 3, 'p2')],
};
const FULL = {
  event_key: 'capacity:w1:e1',
  kind: 'capacity',
  quantity: 1,
  seats: [{ kind: 'clients', used: 60, limit: 60 }],
};
const FEED = [
  feedItem('registration', 'registration:w1', 3),
  feedItem('overdue', 'overdue:w1', 2),
  feedItem('capacity', 'capacity:w1:e1', 1, { waitingSince: null }),
];
const none = new Set<string>();

describe('what the page says is waiting', () => {
  it('counts the owner’s decisions and nothing else', () => {
    expect(PRIORITY_ORDER.filter(isOpenDecision)).toEqual([
      'registration',
      'overdue',
      'smaller',
      'capacity',
      'payroll',
    ]);
  });

  it('sends each decision to the place it is taken', () => {
    const to = (kind: PoPriority['kind'], workspaceId: string | null = 'w1') =>
      decisionHref(
        { kind, workspaceId, href: '/there' },
        '2026-11-30T23:30:00Z',
      );
    expect(to('registration')).toBe('/there');
    expect(to('overdue')).toBe('/payments?workspace=w1&status=overdue');
    expect(to('capacity')).toBe('/workspaces/w1?section=capacity');
    // Half past one in the morning in Cairo, so already December.
    expect(to('fx_pending')).toBe('/reports?workspace=w1&month=2026-12');
    expect(to('payroll', null)).toBe('/there');
  });

  it('reads one damaged item as unreadable instead of losing the page', () => {
    const d = answer([REG, { ...LATE, rows: [{ name: 'no amount' }] }]);
    expect(d.items.map((i) => i.eventKey)).toEqual(['registration:w1']);
    expect(d.damaged).toEqual(['overdue:w1']);
    const items = itemsFrom({ items: FEED, asOf: NOW }, d, none);
    const late = items.find((i) => i.kind === 'overdue')!;
    expect(late).toMatchObject({ n: 2, rows: [] });
    // Not in a newer answer at all: it was settled in between.
    expect(items.some((i) => i.kind === 'capacity')).toBe(false);
    expect(parsePriorityDetails({ status: 'ok' })).toBeNull();
    expect(parsePriorityDetails(null)).toBeNull();
  });

  it('never invents a start, a rate day or an amount', () => {
    const fx = {
      event_key: 'fx:w1:USD:EGP',
      kind: 'fx_pending',
      quantity: 11,
      currency: 'USD',
      lines: 12,
      refunds: 1,
      rates: 2,
      rate_day: '2026-12-20',
      in_reports: 9,
    };
    const feed = {
      asOf: NOW,
      items: [FEED[2]!, feedItem('fx_pending', 'fx:w1:USD:EGP', 11)],
    };
    const [full, rate] = itemsFrom(feed, answer([FULL, fx]), none);
    expect(full!.since).toBeNull();
    expect(rate).toMatchObject({ count: 11, lines: 12, rateDay: null });
    const [bare] = itemsFrom(feed, null, none);
    expect(bare).toMatchObject({ kind: 'capacity', seats: [], since: null });
  });
});

describe('deciding', () => {
  let root: Root;
  let host: HTMLElement;
  const page = () => seen.page as Priorities;
  const refresh = vi.fn();
  const markRead = vi.fn();
  const feed = (items: PoPriority[], asOf = NOW, more = {}) => {
    deck.value = {
      asOf,
      decisions: items,
      refresh,
      markRead,
      byId: new Map([['w1', { id: 'w1', label: 'Nile Gym' }]]),
      status: 'ready',
      stale: false,
      busy: false,
      ...more,
    };
  };
  /* As React streams it: `then` answers but gives nothing to chain on. */
  const first = Object.assign(Object.create(Promise.prototype), {
    then: (tell: (v: unknown) => void) => void tell(answer([REG, LATE, FULL])),
  }) as Promise<ReturnType<typeof answer>>;
  const draw = () =>
    act(async () => {
      root.render(<LivePriorities details={first} />);
      await new Promise((r) => setTimeout(r, 0));
    });
  const ok = (rows: Record<string, string>[], id: string) =>
    rows.map((r) => ({ id: r[id]!, refused: null }));
  const of = (kind: string) => page().items.find((i) => i.kind === kind)!;
  const settle = (kind: string, ids: string[], on = '2026-12-24') =>
    act(() => page().settle!(of(kind), ids, on));

  beforeEach(async () => {
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    root = createRoot(host);
    feed(FEED);
    await draw();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.clearAllMocks();
    for (const f of Object.values(api)) f.mockReset();
  });

  it('shows names and counts together, as of the older reading', () => {
    expect(page().status).toBe('ready');
    expect(page().now).toBe(NOW);
    expect(of('registration')).toMatchObject({ n: 3 });
    expect(api.readPriorityDetailsAction).not.toHaveBeenCalled();
  });

  it('keeps who was refused, says who and why, and removes who went through', async () => {
    api.approveClientsAction.mockImplementation((_w, rows) =>
      Promise.resolve([
        ...ok(rows.slice(0, 1), 'clientId'),
        { id: rows[1].clientId, refused: 'intake' },
      ]),
    );
    await settle('registration', ['a', 'b']);
    const [ws, rows, on] = api.approveClientsAction.mock.calls[0]!;
    expect([ws, on]).toEqual(['w1', '2026-12-24']);
    expect(rows[0]).toMatchObject({ amountMinor: '360000', currency: 'EGP' });
    expect(page().last).toMatchObject({
      n: 1,
      missed: { name: 'Omar', more: 0, reason: 'intake' },
    });
    const left = of('registration');
    expect('rows' in left && left.rows.map((r) => r.id)).toEqual(['b', 'c']);
    expect(left).toMatchObject({ n: 2 });
    expect(refresh).toHaveBeenCalled();
  });

  it('asks again with the same key after a lost answer, and with a new one after any answer', async () => {
    const keys: string[] = [];
    const say = (refused: string | null, lost = false) =>
      api.approveClientsAction.mockImplementationOnce((_w, rows) => {
        keys.push(rows[0].requestKey);
        return lost
          ? Promise.reject(new Error('offline'))
          : Promise.resolve([{ id: 'a', refused }]);
      });
    say(null, true);
    await settle('registration', ['a']);
    expect(page().last).toMatchObject({ n: 0, missed: { reason: 'unsure' } });
    say('changed');
    await settle('registration', ['a']);
    say(null);
    await settle('registration', ['a']);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('acts once however often it is pressed', async () => {
    let done!: (v: unknown) => void;
    api.approveClientsAction.mockReturnValue(new Promise((r) => (done = r)));
    await act(async () => {
      const item = of('registration');
      const a = page().settle!(item, ['a'], '2026-12-24');
      const b = page().settle!(item, ['a'], '2026-12-24');
      done([{ id: 'a', refused: null }]);
      await Promise.all([a, b]);
    });
    expect(api.approveClientsAction).toHaveBeenCalledTimes(1);
  });

  it('records a plan’s payments in order and explains the one that has to wait', async () => {
    api.recordPaymentsAction.mockResolvedValue([
      { id: 'p3', refused: 'changed' },
    ]);
    await settle('overdue', ['p3']);
    expect(page().last!.missed!.reason).toBe('earlier');
    api.recordPaymentsAction.mockImplementation((_w, rows) =>
      Promise.resolve(ok(rows, 'obligationId')),
    );
    await settle('overdue', ['p3', 'p2']);
    expect(
      api.recordPaymentsAction.mock.calls[1]![1].map(
        (r: { seq: number }) => r.seq,
      ),
    ).toEqual([2, 3]);
    expect(of('overdue')).toBeUndefined();
  });

  it('puts a limit back, and says so when it could not be changed', async () => {
    api.changeSeatsAction.mockResolvedValue(null);
    await act(async () => {
      expect(await page().seats!(of('capacity'), 'clients', 70)).toBe(true);
    });
    expect(of('capacity')).toBeUndefined();
    await act(async () => page().last!.undo!());
    expect(
      api.changeSeatsAction.mock.calls.map(([x]) => [x.from, x.to]),
    ).toEqual([
      [60, 70],
      [70, 60],
    ]);
    expect(of('capacity')).toBeDefined();
    expect(page().last).toBeNull();
    api.changeSeatsAction.mockResolvedValue('changed');
    await act(async () => {
      expect(await page().seats!(of('capacity'), 'clients', 70)).toBe(false);
    });
    expect(page().last!.missed!.reason).toBe('changed');
    expect(of('capacity')).toBeDefined();
  });

  it('keeps the last good names when a refresh fails, and says how old they are', async () => {
    api.readPriorityDetailsAction.mockResolvedValue(null);
    feed(
      [...FEED, feedItem('registration', 'registration:w2', 1)],
      NOW + 60_000,
    );
    await draw();
    expect(page().stale).toBe(true);
    expect(page().now).toBe(NOW + 100);
    expect(page().rowsFailed('registration:w1')).toBe(false);
    expect(page().rowsFailed('registration:w2')).toBe(true);
    api.readPriorityDetailsAction.mockResolvedValue(
      answer([REG, LATE, FULL], NOW + 120_000),
    );
    await act(() => page().retryRows('registration:w2'));
    expect(page().stale).toBe(false);
  });

  it('fails as a page only when there is nothing to show', async () => {
    await act(async () => root.unmount());
    root = createRoot(host);
    feed([], NOW, { asOf: null, status: 'error' });
    await draw();
    expect(page().status).toBe('failed');
  });
});
