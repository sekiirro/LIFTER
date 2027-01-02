/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ gym: null as string | null }));
vi.mock('next/navigation', () => {
  const router = { push: () => {}, replace: () => {}, refresh: () => {} };
  return {
    useRouter: () => router,
    usePathname: () => '/payments',
    useSearchParams: () => new URLSearchParams(),
  };
});
vi.mock('../../components/po/deck/context', async (actual) => ({
  ...(await actual<object>()),
  useDeckContext: () => (at.gym ? { ws: { id: at.gym } } : null),
}));

import { emptyBook, type Port } from '../../components/po/finance/port';
import type { Book } from '../../components/po/finance/model';
import { Steps } from '../../components/po/finance/Steps';
import { FinanceStore } from '../../components/po/finance/store';

class Quiet {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal('ResizeObserver', Quiet);
vi.stubGlobal('IntersectionObserver', Quiet);
window.matchMedia ??= ((media: string) => ({
  matches: false,
  media,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as never;
window.scrollTo = () => {};
/* The drawing on the canvas is no part of this. */
const brush: unknown = new Proxy(() => brush, {
  get: (_, name) =>
    name === Symbol.toPrimitive ? () => 0 : name === 'then' ? undefined : brush,
  set: () => true,
});
HTMLCanvasElement.prototype.getContext = (() => brush) as never;
Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
  get: () => 1200,
});

const GYM = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-12-28';
afterEach(cleanup);

/** A platform with more payments in the month than one answer carries: the page asks the server for a gym's own rows. */
function open(gym: string | null) {
  at.gym = gym;
  const page = { page: 1, totalPages: 40, totalMatched: 2000 };
  const readLines = vi.fn(async () => ({
    ...page,
    payments: [],
    refunds: [],
    clients: {},
    plans: {},
  }));
  const readDues = vi.fn(async () => ({
    ...page,
    dues: [],
    clients: {},
    plans: {},
  }));
  const book: Book = {
    ...emptyBook(TODAY),
    first: '2026-12',
    months: ['2026-12'],
    workspaces: [{ id: GYM, name: 'Gym A', finish: 1, share: 15, open: true }],
    clients: { c1: { id: 'c1', name: 'Mona Adel', ws: GYM } },
    monthSummaries: {
      '2026-12': {
        totalLines: 2001,
        totals: { gross: 1, back: 0, net: 1, share: 1, count: 2001 },
        byWorkspace: {
          [GYM]: { gross: 1, back: 0, net: 1, share: 1, count: 1500 },
        },
        byDay: [],
        waitingFx: [],
      },
    },
    openSummary: { totalDues: 1001, lateByWorkspace: {}, dueByDay: [] },
  } as unknown as Book;
  const port = { live: true, read: async () => null, readLines, readDues };
  render(
    <FinanceStore
      port={port as unknown as Port}
      start={book}
      today={TODAY}
      memory="test"
    >
      <Steps />
    </FinanceStore>,
  );
  return { readLines, readDues };
}
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 400)));

describe('Payments of a large platform', () => {
  it('asks once for the rows of the gym in the address, although every answer draws the page again', async () => {
    const { readLines, readDues } = open(GYM);
    await settle();
    expect(readLines).toHaveBeenCalledTimes(1);
    expect(readDues).toHaveBeenCalledTimes(1);
    expect(readLines.mock.calls[0]).toEqual([
      expect.objectContaining({ workspaceId: GYM, page: 1, month: '2026-12' }),
    ]);
  });
  it('asks nothing more when neither a gym nor a name is wanted', async () => {
    const { readLines } = open(null);
    await settle();
    expect(readLines).not.toHaveBeenCalled();
  });
});
