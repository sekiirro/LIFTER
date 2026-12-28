// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const { router, actions, locale } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  actions: {
    readDashboardPartsAction: vi.fn(),
    readWorkspaceHistoryAction: vi.fn(),
    readDueDayAction: vi.fn(),
  },
  locale: { now: 'en' as 'en' | 'ar' },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../../app/(app)/po-dashboard-actions', () => actions);
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: locale.now }),
}));
vi.mock('@number-flow/react', () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}));

import {
  DashboardView,
  type DashboardData,
} from '../../../components/po/overview/dashboard/DashboardView';
import {
  lineOf,
  type RosterRow,
} from '../../../lib/platform-owner/command-center-next';
import {
  buildDue,
  ready,
  unavailable,
  type ClientMix,
} from '../../../lib/platform-owner/command-center-overview';
import type { OverviewParts } from '../../../lib/platform-owner/command-center-overview.server';

const ID = '11111111-1111-4111-8111-111111111111';
const states = {
  active: 4,
  expiring: 1,
  awaiting: 0,
  pending: 0,
  frozen: 0,
  expired: 0,
  other: 0,
};
const mix = (total: number): ClientMix => ({ total, states, joined: 0 });
const row: RosterRow = {
  id: ID,
  name: 'Nile Club',
  finish: 1,
  clients: { total: 5, states },
  joined: { now: 6, previous: 10, point: 5 },
  money: {
    egpMinor: '40000',
    previousMinor: '100000',
    pointMinor: '80000',
    pendingFx: 2,
  },
  seats: { used: 5, limit: 5 },
  history: null,
};
const all = (): OverviewParts => ({
  clients: ready(mix(5)),
  reports: {
    joined: ready({
      inPeriod: 6,
      subscriptions: 6,
      previous: 10,
      previousPoint: 5,
      months: [
        { month: '2026-11', count: 10 },
        { month: '2026-12', count: 6 },
      ],
    }),
    money: ready({
      egpMinor: '40000',
      pendingFx: 2,
      previous: { egpMinor: '100000', pendingFx: 0 },
      previousPointMinor: '80000',
      currencies: [],
      splits: { workspace: [], package: [], currency: [] },
      months: [],
      collecting: { workspaces: 1, of: 1 },
    }),
  },
  due: ready(
    buildDue({
      today: '2026-12-24',
      upcoming: [],
      days: new Map(),
      upcomingTotals: [],
      overdueTotals: [],
      oldestDueOn: null,
    }),
  ),
  coaches: ready({
    coaches: 1,
    sales: 0,
    assigned: 3,
    unassigned: 2,
    average: 3,
    most: 3,
    bands: [{ min: 1, max: 10, coaches: 1 }],
  }),
  decisions: ready([]),
  roster: ready([row]),
});
const page = (
  over: Partial<DashboardData> = {},
  asOf = '2026-12-24T09:00:00Z',
): DashboardData => ({
  base: {
    period: 'this',
    asOf,
    month: '2026-12',
    previousMonth: '2026-11',
    workspaceTotal: 1,
  },
  ready: all(),
  late: {},
  ...over,
});
const wide = () => document.querySelector<HTMLElement>('.ccn-wide')!;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
beforeEach(() => {
  vi.clearAllMocks();
  locale.now = 'en';
});
afterEach(cleanup);

describe('the line a workspace is read against', () => {
  it('is what the month before had reached by now, never the calendar', () => {
    expect(lineOf(row, 'joined', true)).toBe(0.5);
    expect(lineOf(row, 'money', true)).toBe(0.8);
    expect(lineOf(row, 'joined', false)).toBe(1);
  });
  it('is unknown when the month before is not known at this moment', () => {
    const blind: RosterRow = {
      ...row,
      joined: { now: 6, previous: 10, point: null },
      money: { ...row.money!, pointMinor: null },
    };
    expect(lineOf(blind, 'joined', true)).toBeNull();
    expect(lineOf(blind, 'money', true)).toBeNull();
  });
});

describe('the dashboard', () => {
  it('shows the first cohort and original currencies before a second month exists', () => {
    const parts = all();
    const { joined, money } = parts.reports;
    if (joined.status !== 'ready' || money.status !== 'ready')
      throw Error('fixture');
    joined.data.months = [{ month: '2026-12', count: 6 }];
    joined.data.previous = null;
    joined.data.previousPoint = null;
    money.data.months = [{ month: '2026-12', egpMinor: '40000', pendingFx: 2 }];
    money.data.previous = null;
    money.data.previousPointMinor = null;
    money.data.currencies = ['EGP', 'USD'].map((currency) => {
      const egp = currency === 'EGP';
      const net = egp ? '40000' : '12345';
      return {
        currency,
        net,
        collected: net,
        reversals: '0',
        refunds: '0',
        commissions: '0',
        convertedEgp: egp ? net : null,
        pendingFx: egp ? 0 : 2,
      };
    });
    render(<DashboardView page={page({ ready: parts })} />);
    expect(wide().querySelectorAll('.ccn-people i')).toHaveLength(6);
    expect(wide().querySelector('.ccn-cohort')?.textContent).toContain(
      '6 subscriptions started',
    );
    expect(wide().querySelectorAll('.ccn-currency-net li')).toHaveLength(2);
    expect(wide().querySelector('.ccn-currency-net')?.textContent).toContain(
      'USD',
    );
    expect(wide().querySelector('[data-tour="po-fx"] a')).not.toBeNull();
  });

  it('judges the month by the same day and time of the month before', () => {
    render(<DashboardView page={page()} />);
    // 60% against 50% by now is ahead; 40% against 80% is behind, whatever the date.
    expect(wide().querySelector('.ccn-figure em')).toMatchObject({
      textContent: '60% of November',
      dataset: { side: 'ahead' },
    });
    expect(wide().querySelector('.ccn-dial em')?.textContent).toBe(
      'Behind November',
    );
    expect(wide().querySelector('.ccn-dial-tag')?.textContent).toBe(
      'November by now',
    );
  });

  it('claims no pace when that moment is not known', () => {
    const parts = all();
    if (parts.reports.money.status === 'ready')
      parts.reports.money.data.previousPointMinor = null;
    if (parts.reports.joined.status === 'ready')
      parts.reports.joined.data.previousPoint = null;
    render(<DashboardView page={page({ ready: parts })} />);
    expect(wide().querySelector('.ccn-dial-tag')).toBeNull();
    expect(wide().querySelector('.ccn-dial em')).toBeNull();
    expect(
      wide().querySelector<HTMLElement>('.ccn-figure em')?.dataset.side,
    ).toBeUndefined();
  });

  it('sends what waits for a rate to the report of its month, and offers no rate entry', () => {
    render(<DashboardView page={page()} />);
    const link = wide().querySelector('[data-tour="po-fx"] a');
    expect(link?.textContent).toBe('Open reports');
    expect(link?.getAttribute('href')).toBe('/reports?month=2026-12');
    expect(document.body.textContent).not.toMatch(/add rates/i);
  });

  it('opens unassigned clients with exactly that filter', () => {
    render(<DashboardView page={page()} />);
    expect(wide().querySelector('.ccn-uncoached a')?.getAttribute('href')).toBe(
      '/clients?coach=none',
    );
  });

  it('keeps room for a part on its way and shows it when it lands', async () => {
    const { clients, ...rest } = all();
    let land: (slot: OverviewParts['clients']) => void = () => {};
    const late = new Promise<OverviewParts['clients']>((done) => {
      land = done;
    });
    render(
      <DashboardView page={page({ ready: rest, late: { clients: late } })} />,
    );
    expect(wide().querySelector('.ccn-wait')).not.toBeNull();
    expect(document.querySelector('.ccn-lost')).toBeNull();
    await act(async () => land(clients));
    expect(wide().querySelector('.ccn-lead strong')?.textContent).toBe('5');
    expect(wide().querySelector('.ccn-wait')).toBeNull();
  });

  it('leaves the old numbers up until every new one has arrived', async () => {
    const { rerender } = render(<DashboardView page={page()} />);
    const rest: Partial<OverviewParts> = all();
    delete rest.clients;
    let land: (slot: OverviewParts['clients']) => void = () => {};
    const late = new Promise<OverviewParts['clients']>((done) => {
      land = done;
    });
    const next = page(
      { ready: rest, late: { clients: late } },
      '2026-12-24T10:00:00Z',
    );
    rerender(<DashboardView page={next} />);
    const total = () => wide().querySelector('.ccn-lead strong')?.textContent;
    expect(total()).toBe('5');
    expect(document.querySelector('.ccn')?.getAttribute('aria-busy')).toBe(
      'true',
    );
    await act(async () => land(ready(mix(9))));
    expect(total()).toBe('9');
    expect(document.querySelector('.ccn')?.getAttribute('aria-busy')).toBe(
      'false',
    );
  });

  it('asks again for the failed part only, and keeps the rest', async () => {
    render(
      <DashboardView
        page={page({ ready: { ...all(), coaches: unavailable } })}
      />,
    );
    actions.readDashboardPartsAction.mockResolvedValue({
      status: 'ok',
      base: page().base,
      parts: { coaches: all().coaches },
    });
    const button = screen.getByRole('button', { name: 'Try again' });
    await act(async () => fireEvent.click(button));
    expect(actions.readDashboardPartsAction).toHaveBeenCalledExactlyOnceWith({
      period: 'this',
      parts: ['coaches'],
    });
    expect(router.refresh).not.toHaveBeenCalled();
    expect(document.querySelector('.ccn-lost')).toBeNull();
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('stays as it was when asking again fails too', async () => {
    render(
      <DashboardView
        page={page({ ready: { ...all(), coaches: unavailable } })}
      />,
    );
    actions.readDashboardPartsAction.mockRejectedValue(new Error('offline'));
    const button = screen.getByRole('button', { name: 'Try again' });
    await act(async () => fireEvent.click(button));
    expect(button.isConnected).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(wide().querySelector('.ccn-lead strong')?.textContent).toBe('5');
  });

  it('never takes a failed count of workspaces for an empty platform', () => {
    const data = page({ ready: { ...all(), roster: unavailable } });
    data.base = { ...data.base, workspaceTotal: null };
    render(<DashboardView page={data} />);
    expect(document.querySelector('.ccn-start')).toBeNull();
    expect(wide().querySelector('.ccn-lead')?.textContent).toBe('5clients');
  });

  it('reads the months of a workspace when it is opened, and offers another try', async () => {
    actions.readWorkspaceHistoryAction.mockResolvedValueOnce(null);
    await act(async () => {
      render(<DashboardView page={page()} start={ID} />);
    });
    const sheet = document.querySelector('dialog')!;
    expect(sheet.open).toBe(true);
    expect(sheet.textContent).toContain('Joins by month didn’t load.');
    actions.readWorkspaceHistoryAction.mockResolvedValue([
      { month: '2026-12', count: 6 },
    ]);
    await act(async () =>
      fireEvent.click(sheet.querySelector('.ccn-retry button')!),
    );
    expect(sheet.querySelector('.ccn-cols')).not.toBeNull();
    expect(sheet.querySelector('footer a')?.getAttribute('href')).toBe(
      `/workspaces/${ID}`,
    );
  });

  it('writes the same facts in Egyptian Arabic with Western digits', () => {
    locale.now = 'ar';
    render(<DashboardView page={page()} />);
    expect(wide().querySelector('.ccn-dial em')?.textContent).toBe(
      'متأخر عن نوفمبر',
    );
    expect(wide().querySelector('[data-tour="po-fx"] a')?.textContent).toBe(
      'افتح صفحة الفلوس',
    );
    expect(document.body.textContent).not.toMatch(/[٠-٩]/);
  });
});
