// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, place } = vi.hoisted(() => ({
  rpc: vi.fn(),
  place: { ws: 'a', arrival: 'open' },
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({
  getActor: async () => ({ userId: 'me' }),
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams({ workspace: place.ws }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'en', dir: 'ltr' }),
}));
vi.mock('../../../components/po/deck/context', () => ({
  useDeckPage: () => ({
    arrival: place.arrival,
    byId: new Map(),
    guard: (run: () => void) => run(),
    visit: vi.fn(),
    inWorkspace: (ws: string) => ({ key: 'mywork', ws }),
    href: (to: { ws?: string }) => `/me?workspace=${to.ws}`,
  }),
}));

import { GET } from '../../../app/api/coach-my-work/route';
import { LiveMe, type First } from '../../../components/tp/me/finance/LiveMe';
import {
  payOf,
  pointsOf,
  salariesOf,
} from '../../../components/tp/me/finance/read';
import { cairoDateAt } from '../../../lib/time/cairo-calendar';
import type { PointsMonth } from '../../../lib/trainer-portal/points-totals';

const month = (m: string, more: Partial<PointsMonth> = {}): PointsMonth => ({
  month: m,
  net: '0.00',
  up: '0.00',
  down: '0.00',
  count: 0,
  ups: 0,
  downs: 0,
  closed: false,
  salaryMonth: null,
  gyms: [],
  reasons: [],
  days: [],
  pending: [],
  ...more,
});

describe('GET /api/coach-my-work', () => {
  const ws = '11111111-1111-4111-8111-111111111111';
  const ask = (q: string) => GET(new Request(`http://lab/api/x?${q}`));
  beforeEach(() => rpc.mockReset());
  it('refuses a gym or a month it cannot read', async () => {
    expect((await ask(`workspace=1&month=2026-12`)).status).toBe(400);
    expect((await ask(`workspace=${ws}&month=2026-13`)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it('tells a gym that is not yours from one that failed', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    expect((await ask(`workspace=${ws}&month=2026-12`)).status).toBe(403);
    rpc.mockResolvedValueOnce({ data: { status: 'ok' }, error: null });
    expect((await ask(`workspace=${ws}&month=2026-12`)).status).toBe(503);
    expect(rpc).toHaveBeenLastCalledWith('coach_my_work', {
      p_workspace_id: ws,
      p_month: '2026-12-01',
    });
  });
});

describe('the answers in the shapes of the page', () => {
  it('begins with the first month that has something, and always keeps the running one', () => {
    expect(
      pointsOf([
        month('2026-10'),
        month('2026-11', { net: '-1.50', down: '-1.50', count: 2, downs: 2 }),
        month('2026-12'),
      ]).map((m) => [m.month, m.net]),
    ).toEqual([
      ['2026-11', -3],
      ['2026-12', 0],
    ]);
    expect(pointsOf([month('2026-11'), month('2026-12')])).toHaveLength(1);
  });
  it('puts the salaries oldest first: the server answers newest first', () => {
    expect(
      salariesOf([
        { month: '2026-12', status: 'failed' },
        { month: '2026-11', status: 'failed' },
      ]).map((p) => p.month),
    ).toEqual(['2026-11', '2026-12']);
  });
  it('says no value for points the server has not named', () => {
    const p = payOf({
      month: '2026-12',
      status: 'ok',
      basic: '10000.00',
      currency: 'EGP',
      approved: false,
      approvedTotal: null,
      incentives: null,
      deductions: null,
      pointsFrom: '2026-11',
      pointsAmount: null,
      adjustments: [],
    });
    expect(p.pointsAmount).toBeNull();
    expect(p.pointsStatus).toBe('waiting');
    expect(p).not.toHaveProperty('pointsExpected');
  });
});

describe('the page', () => {
  const work = (ws: string, late: number) => ({
    ws,
    checkin: late,
    food: 0,
    plan: 0,
    late,
    month: { sent: 0, done: 0 },
  });
  const first = (who: string, at = Date.now()): First => ({
    who,
    ws: 'a',
    at,
    now: cairoDateAt(new Date()),
    from: '2026-01',
    to: '2026-12',
    points: [month('2026-12')],
    pay: [],
    work: work('a', 2),
  });
  const answers = new Map<string, (x: unknown) => void>();
  beforeEach(() => {
    Object.assign(place, { ws: 'a', arrival: 'open' });
    answers.clear();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('fetch', (url: string) => {
      const ws = new URL(url, 'http://lab').searchParams.get('workspace')!;
      return new Promise((done) =>
        answers.set(ws, (x) =>
          done(new Response(JSON.stringify(x), { status: x ? 200 : 403 })),
        ),
      );
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const card = () => {
    const el = document
      .querySelector('[data-tour="tp-my-workload"]')!
      .cloneNode(true) as HTMLElement;
    el.querySelectorAll('style').forEach((s) => s.remove());
    return el.textContent!;
  };

  it('puts a late answer under the gym it was asked for', async () => {
    const f = first('one');
    const page = render(<LiveMe first={f} />);
    Object.assign(place, { ws: 'b', arrival: 'switch' });
    page.unmount();
    render(<LiveMe first={f} />);
    await waitFor(() => expect(answers.has('b')).toBe(true));
    cleanup();
    Object.assign(place, { ws: 'a' });
    render(<LiveMe first={f} />);
    await act(async () => answers.get('b')!(work('b', 9)));
    expect(card()).toContain('out of 2');
    expect(card()).not.toContain('out of 9');
  });
  it('shows a gym that is no longer theirs as no work, not as a fault', async () => {
    const f = first('two');
    render(<LiveMe first={f} />).unmount();
    Object.assign(place, { ws: 'b', arrival: 'switch' });
    render(<LiveMe first={f} />);
    await waitFor(() => expect(answers.has('b')).toBe(true));
    await act(async () => answers.get('b')!(null));
    expect(screen.getByText('You have no work in this gym')).toBeTruthy();
  });
  it('opens the newest salary when the salaries only come on the second try', async () => {
    render(<LiveMe first={{ ...first('five'), pay: null }} />);
    vi.stubGlobal('fetch', async () =>
      Response.json([
        {
          month: '2026-12',
          status: 'ok',
          basic: '10000.00',
          currency: 'EGP',
          approved: false,
          approvedTotal: null,
          incentives: null,
          deductions: null,
          pointsFrom: '2026-11',
          pointsAmount: null,
          adjustments: [],
        },
      ]),
    );
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('[data-tour="tp-my-pay"] button')!
        .click(),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /^December( 2026)? salary$/ }),
      ).toBeTruthy(),
    );
  });
  it('starts again for another person', () => {
    render(<LiveMe first={first('three')} />).unmount();
    Object.assign(place, { arrival: 'switch' });
    render(<LiveMe first={{ ...first('four', 1), work: null }} />);
    expect(card()).toContain('could not be loaded');
  });
  it('N2: shows pre-approval estimated salary for closed ready month and keeps missing-rate subtotal separate', () => {
    const fReady = {
      ...first('n2-ready'),
      pay: [
        {
          month: '2026-12',
          status: 'ok' as const,
          basic: '10000.00',
          currency: 'EGP',
          approved: false,
          approvedTotal: null,
          incentives: '250.00',
          deductions: '100.00',
          pointsFrom: '2026-12',
          pointsStatus: 'ready' as const,
          pointsAmount: null,
          pointsExpected: '500.00',
          adjustments: [],
        },
      ],
    };
    const { unmount } = render(<LiveMe first={fReady} />);
    expect(
      screen.getByText('Estimated salary · Not approved yet'),
    ).toBeTruthy();
    const payCard = document.querySelector('[data-tour="tp-my-pay"]')!;
    expect(payCard.textContent).toContain('+500');
    unmount();

    const fNoRate = {
      ...first('n2-norate'),
      pay: [
        {
          month: '2026-12',
          status: 'ok' as const,
          basic: '10000.00',
          currency: 'EGP',
          approved: false,
          approvedTotal: null,
          incentives: '0.00',
          deductions: '0.00',
          pointsFrom: '2026-12',
          pointsStatus: 'no_value' as const,
          pointsAmount: null,
          pointsExpected: null,
          adjustments: [],
        },
      ],
    };
    render(<LiveMe first={fNoRate} />);
    expect(
      screen.queryByText('Estimated salary · Not approved yet'),
    ).toBeNull();
    const noRateCard = document.querySelector('[data-tour="tp-my-pay"]')!;
    expect(noRateCard.textContent).toContain(
      'So far, without the points value',
    );
    expect(noRateCard.textContent).toContain(
      'The value of a point is not set yet',
    );
  });
});
