/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/priority',
  useSearchParams: () => new URLSearchParams(),
}));

const mockReadPrioritiesAction = vi.fn();
const mockReadPrioritiesSummaryAction = vi.fn();
vi.mock('../../lib/priorities/actions', () => ({
  readPrioritiesAction: (...args: unknown[]) =>
    mockReadPrioritiesAction(...args),
  readPrioritiesSummaryAction: (...args: unknown[]) =>
    mockReadPrioritiesSummaryAction(...args),
  markAllPrioritiesReadAction: vi.fn(),
  setPriorityReadStateAction: vi.fn(),
}));
vi.mock('../../lib/priorities/facts-actions', () => ({
  readPriorityClientFactsAction: vi.fn().mockResolvedValue({}),
}));

import { readFinance } from '../../lib/platform-owner/finance.server';
import {
  before,
  daysOf,
  read,
  type Book,
} from '../../components/po/finance/model';
import { emptyBook, lay } from '../../components/po/finance/port';
import { PrioritiesView } from '../../components/priorities/PrioritiesView';

const WS_A = '11111111-1111-4111-8111-111111111111';
const WS_B = '22222222-2222-4222-8222-222222222222';

function makeMockRpcClient(
  lineCount: number,
  malformedSummary = false,
  openDuesCount = 10,
  malformedOpenSummary = false,
) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client = {
    rpc: async (name: string, args: Record<string, unknown> = {}) => {
      calls.push({ name, args });
      if (name === 'po_finance_open_summary') {
        if (malformedOpenSummary) {
          return {
            data: { status: 'ok', total_dues: openDuesCount },
            error: null,
          };
        }
        return {
          data: {
            status: 'ok',
            today: '2026-12-28',
            total_dues: openDuesCount,
            workspaces: [
              { id: WS_A, name: 'Gym A', rate: 15, open: true },
              { id: WS_B, name: 'Gym B', rate: 15, open: true },
            ],
            late_by_workspace: [
              {
                ws: WS_A,
                count: 20,
                oldest_id: 'due-a-1',
                by_currency: [{ cur: 'EGP', share_minor: 30000 }],
              },
              {
                ws: WS_B,
                count: 50,
                oldest_id: 'due-b-1',
                by_currency: [
                  { cur: 'EGP', share_minor: 75000 },
                  { cur: 'USD', share_minor: 1500 },
                ],
              },
            ],
            due_by_day: [{ ws: WS_B, day: '2026-12-20', count: 50 }],
          },
          error: null,
        };
      }
      if (name === 'po_finance_open_dues') {
        const ps = Number(args.p_page_size ?? 50);
        if (!Number.isInteger(ps) || ps < 1 || ps > 100) {
          return { data: { status: 'invalid_input' }, error: null };
        }
        return {
          data: {
            status: 'ok',
            today: '2026-12-28',
            page: Number(args.p_page ?? 1),
            page_size: ps,
            total_matched: openDuesCount,
            total_pages: Math.ceil(openDuesCount / ps),
            dues: [
              {
                id: 'due-a-1',
                ws: WS_A,
                client: 'c-1',
                sub: 's-1',
                plan: 'pl-1',
                raw: 1,
                seq: 1,
                of: 2,
                why: 'new',
                pack: 'Pro',
                minor: 10000,
                share: 1500,
                cur: 'EGP',
                on: '2026-12-10',
                rev: 0,
                can: true,
              },
            ],
            clients: {
              'c-1': { name: 'Client One', ws: WS_A, since: '2026-12-01' },
            },
            plans: {},
          },
          error: null,
        };
      }
      if (name === 'po_finance_open') {
        return {
          data: {
            status: 'ok',
            workspaces: [
              { id: WS_A, name: 'Gym A', finish: 20, share: 15 },
              { id: WS_B, name: 'Gym B', finish: 20, share: 15 },
            ],
            dues: [],
            clients: {},
            plans: {},
          },
          error: null,
        };
      }
      if (name === 'po_finance_year') {
        return {
          data: { status: 'ok', first: '2026-11', money: [], pay: [] },
          error: null,
        };
      }
      if (name === 'po_payroll_month') {
        return { data: { status: 'ok', rows: [] }, error: null };
      }
      if (name === 'po_points_pay') {
        return { data: { status: 'ok', rows: [] }, error: null };
      }
      if (name === 'po_finance_people') {
        return {
          data: { status: 'ok', people: [], values: [], reviews: {} },
          error: null,
        };
      }
      if (name === 'po_finance_month_summary') {
        if (malformedSummary) {
          return {
            data: {
              status: 'ok',
              month: '2026-12',
              totals: { line_count: lineCount },
              by_workspace: [{ ws: WS_A }],
              by_day: [],
              rates: {},
            },
            error: null,
          };
        }
        return {
          data: {
            status: 'ok',
            month: '2026-12',
            totals: {
              received_egp: '500000',
              refunded_egp: '-50000',
              reversed_egp: '-10000',
              net_egp: '440000',
              commission_egp: '66000',
              line_count: lineCount,
              in_count: lineCount - 2,
              back_count: 1,
              undo_count: 1,
              waiting_fx_count: 1,
            },
            by_workspace: [
              {
                ws: WS_A,
                name: 'Gym A',
                received_egp: '300000',
                refunded_egp: '-20000',
                reversed_egp: '0',
                net_egp: '280000',
                commission_egp: '42000',
                in_count: lineCount - 102,
                line_count: lineCount - 101,
                waiting_fx_count: 0,
              },
              {
                ws: WS_B,
                name: 'Gym B',
                received_egp: '200000',
                refunded_egp: '-30000',
                reversed_egp: '-10000',
                net_egp: '160000',
                commission_egp: '24000',
                in_count: 100,
                line_count: 101,
                waiting_fx_count: 1,
              },
            ],
            by_day: [
              {
                ws: WS_A,
                day: '2026-12-05',
                received_egp: '300000',
                refunded_egp: '-20000',
                reversed_egp: '0',
                net_egp: '280000',
                commission_egp: '42000',
                in_count: lineCount - 102,
              },
              {
                ws: WS_B,
                day: '2026-12-10',
                received_egp: '200000',
                refunded_egp: '-30000',
                reversed_egp: '-10000',
                net_egp: '160000',
                commission_egp: '24000',
                in_count: 100,
              },
            ],
            waiting_fx: [
              {
                ws: WS_B,
                cur: 'USD',
                day: '2026-12-10',
                minor: 10000,
                share: 1500,
                bank_may: true,
                count: 1,
              },
            ],
            rates: { USD: '50' },
          },
          error: null,
        };
      }
      if (name === 'po_finance_month_lines') {
        const ps = Number(args.p_page_size ?? 50);
        // Exact DB contract from 20270329000000: rejects p_page_size outside 1..100!
        if (!Number.isInteger(ps) || ps < 1 || ps > 100) {
          return { data: { status: 'invalid_input' }, error: null };
        }
        return {
          data: {
            status: 'ok',
            month: '2026-12',
            page: Number(args.p_page ?? 1),
            page_size: ps,
            total_matched: lineCount,
            total_pages: Math.ceil(lineCount / ps),
            lines: [
              {
                id: 'line-1',
                k: 'in',
                ws: WS_A,
                client: 'c-1',
                sub: 's-1',
                ob: 'o-1',
                on: '2026-12-05',
                minor: 10000,
                share: 1500,
                cur: 'EGP',
                rate: '1',
                egp: '10000',
                mine: '1500',
                rev: 1,
                last: true,
                can: true,
              },
            ],
            clients: {
              'c-1': { name: 'Client One', ws: WS_A, since: '2026-12-01' },
            },
            plans: {},
          },
          error: null,
        };
      }
      if (name === 'po_finance_month') {
        return {
          data: {
            status: 'ok',
            month: '2026-12',
            lines: [],
            rates: {},
            clients: {},
            plans: {},
          },
          error: null,
        };
      }
      return { data: { status: 'invalid_input' }, error: null };
    },
  };
  return { client: client as never, calls };
}

describe('P0 PO Finance large-month correctness', () => {
  it('uses full po_finance_month at 1,999 and 2,000 lines, and bounded <=100 page_size at 2,001 lines', async () => {
    const c1999 = makeMockRpcClient(1999);
    const s1999 = await readFinance(c1999.client, ['2026-12'], true);
    expect(s1999).not.toBeNull();
    expect(c1999.calls.some((c) => c.name === 'po_finance_month')).toBe(true);

    const c2000 = makeMockRpcClient(2000);
    const s2000 = await readFinance(c2000.client, ['2026-12'], true);
    expect(s2000).not.toBeNull();
    expect(c2000.calls.some((c) => c.name === 'po_finance_month')).toBe(true);

    const c2001 = makeMockRpcClient(2001);
    const s2001 = await readFinance(c2001.client, ['2026-12'], true);
    // MUST NOT return null (previously failed because BOUNDED_INITIAL_PAGE_SIZE=200 > 100!)
    expect(s2001).not.toBeNull();
    const linesCall = c2001.calls.find(
      (c) => c.name === 'po_finance_month_lines',
    );
    expect(linesCall).toBeDefined();
    expect(Number(linesCall!.args.p_page_size)).toBeLessThanOrEqual(100);

    // Per-workspace totals for WS_B (which has ZERO lines on page 1) MUST be exact, not 0!
    const book: Book = lay(emptyBook('2026-12-28'), s2001!);
    const viewAll = read(book, '2026-12', null);
    expect(viewAll.gross).toBe(500000);
    expect(viewAll.back).toBe(60000);
    expect(viewAll.net).toBe(440000);
    expect(viewAll.share).toBe(66000);
    expect(viewAll.count).toBe(1999);

    const viewB = read(book, '2026-12', WS_B);
    expect(viewB.gross).toBe(200000);
    expect(viewB.back).toBe(40000);
    expect(viewB.net).toBe(160000);
    expect(viewB.share).toBe(24000);
    expect(viewB.count).toBe(100);
    // Pending FX on WS_B (beyond page 1) MUST be present
    expect(viewB.waiting.length).toBe(1);
    expect(viewB.waiting[0]!.cur).toBe('USD');
    expect(viewB.waiting[0]!.minor).toBe(10000);

    // Daily time series MUST reflect full-month server share, not just page 1!
    const daysB = daysOf(viewB);
    expect(daysB[daysB.length - 1]!.sum).toBe(24000);

    // Partial-month comparison (until = 2026-12-06 excludes WS_B's Dec 10 revenue!)
    const partialAll = read(book, '2026-12', null, '2026-12-06');
    expect(partialAll.net).toBe(280000);
    expect(partialAll.share).toBe(42000);

    // Prior-month comparison via before() on bounded month (WS_B has 0 lines on page 1 but count=100!)
    const bookWithPrev: Book = {
      ...book,
      first: '2026-11',
      months: ['2026-11', '2026-12'],
      monthSummaries: {
        ...book.monthSummaries,
        '2026-11': {
          ...book.monthSummaries!['2026-12']!,
          byDay: book.monthSummaries!['2026-12']!.byDay.map((d) => ({
            ...d,
            day: d.day.replace('2026-12', '2026-11'),
          })),
        },
      },
    };
    const prevB = before(bookWithPrev, '2026-12', WS_B);
    expect(prevB).not.toBeNull();
    expect(prevB!.net).toBe(160000);
    expect(prevB!.share).toBe(24000);
  });

  it('rejects malformed bounded summary instead of silently defaulting missing required fields to 0', async () => {
    const malformed = makeMockRpcClient(2001, true);
    const slice = await readFinance(malformed.client, ['2026-12'], true);
    expect(slice).toBeNull();
  });

  it('uses full po_finance_open at 999 and 1,000 dues, and bounded po_finance_open_summary + po_finance_open_dues (<=100) at 1,001 dues with exact multi-workspace late totals', async () => {
    const c999 = makeMockRpcClient(100, false, 999);
    const s999 = await readFinance(c999.client, ['2026-12'], true);
    expect(s999).not.toBeNull();
    expect(c999.calls.some((c) => c.name === 'po_finance_open')).toBe(true);

    const c1000 = makeMockRpcClient(100, false, 1000);
    const s1000 = await readFinance(c1000.client, ['2026-12'], true);
    expect(s1000).not.toBeNull();
    expect(c1000.calls.some((c) => c.name === 'po_finance_open')).toBe(true);

    const c1001 = makeMockRpcClient(100, false, 1001);
    const s1001 = await readFinance(c1001.client, ['2026-12'], true);
    expect(s1001).not.toBeNull();
    expect(c1001.calls.some((c) => c.name === 'po_finance_open')).toBe(false);
    const duesCall = c1001.calls.find((c) => c.name === 'po_finance_open_dues');
    expect(duesCall).toBeDefined();
    expect(Number(duesCall!.args.p_page_size)).toBeLessThanOrEqual(100);

    // WS_B has ZERO dues on page 1, yet lateSummary MUST report exact count=50, oldestId='due-b-1', EGP=75000, USD=1500!
    const book: Book = lay(emptyBook('2026-12-28'), s1001!);
    const viewAll = read(book, '2026-12', null);
    expect(viewAll.lateSummary?.count).toBe(70);
    const viewB = read(book, '2026-12', WS_B);
    expect(viewB.lateSummary?.count).toBe(50);
    expect(viewB.lateSummary?.oldestId).toBe('due-b-1');
    expect(viewB.lateSummary?.byCurrency).toEqual([
      { cur: 'EGP', share: 75000 },
      { cur: 'USD', share: 1500 },
    ]);

    // Malformed open summary MUST fail explicitly (return null)
    const badOpen = makeMockRpcClient(100, false, 1001, true);
    expect(await readFinance(badOpen.client, ['2026-12'], true)).toBeNull();
  });
});

describe('P1 WO Priorities beyond first 50 items', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((q: string) => ({
        matches: false,
        media: q,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });
  afterEach(() => {
    cleanup();
  });

  it('PrioritiesView renders global server counts and finds a match beyond item #50 before pressing Load more', async () => {
    // Page 1 has 50 read approvals; item #51 (only returned when server filters by search/kind/unread) is an unread review for "Zara Late"
    const page1Items = Array.from({ length: 50 }, (_, idx) => ({
      key: `approval:c-${idx + 1}`,
      kind: 'approval' as const,
      workspaceId: WS_A,
      sourceRef: `c-${idx + 1}`,
      createdAt: `2026-12-28T10:${String(idx % 60).padStart(2, '0')}:00Z`,
      dueAt: null,
      readAt: '2026-12-28T11:00:00Z',
      readState: 'read' as const,
      workState: 'open' as const,
      activities: [],
      display: {
        name: `Client ${idx + 1}`,
        href: `/registration-approvals/c-${idx + 1}`,
      },
    }));
    const item51 = {
      key: 'review:c-51',
      kind: 'review' as const,
      workspaceId: WS_A,
      sourceRef: 'c-51',
      createdAt: '2026-12-20T08:00:00Z',
      dueAt: '2026-12-21T08:00:00Z',
      readAt: null,
      readState: 'unread' as const,
      workState: 'open' as const,
      activities: [],
      display: {
        name: 'Zara Late',
        href: `/clients/00000000-0000-4000-8000-000000000051?workspace=${WS_A}`,
      },
    };
    mockReadPrioritiesSummaryAction.mockResolvedValue({
      status: 'ok',
      summary: {
        totalCount: 51,
        unreadCount: 1,
        kindCounts: { approval: 50, review: 1 },
      },
    });
    mockReadPrioritiesAction.mockImplementation(
      async (input: {
        search?: string | null;
        unreadOnly?: boolean;
        kind?: string | null;
      }) => {
        if (input.search && input.search.toLowerCase().includes('nosuch')) {
          return {
            status: 'ok',
            page: {
              items: [],
              nextCursor: null,
              totalCount: 51,
              unreadCount: 1,
              matchedCount: 0,
            },
          };
        }
        if (
          input.unreadOnly ||
          input.kind === 'review' ||
          (input.search && input.search.toLowerCase().includes('zara'))
        ) {
          return {
            status: 'ok',
            page: {
              items: [item51],
              nextCursor: null,
              totalCount: 51,
              unreadCount: 1,
              matchedCount: 1,
            },
          };
        }
        return {
          status: 'ok',
          page: {
            items: page1Items,
            nextCursor: 'cursor-2',
            totalCount: 51,
            unreadCount: 1,
            matchedCount: 51,
          },
        };
      },
    );

    const { container, findByText } = render(
      <PrioritiesView workspaceId={WS_A} />,
    );
    // Initial page 1 renders Client 1
    expect(await findByText('Client 1')).toBeTruthy();

    // Search for "Zara Late" (item #51, NOT in page 1!) BEFORE ever clicking Load more
    const searchInput = container.querySelector('input[type="search"]');
    expect(searchInput).not.toBeNull();
    fireEvent.change(searchInput!, { target: { value: 'Zara Late' } });

    // Server-side search MUST return and render item #51 ("Zara Late")!
    expect(await findByText('Zara Late')).toBeTruthy();

    // Missing match must NOT look like an empty workspace (search toolbar stays mounted!)
    fireEvent.change(searchInput!, { target: { value: 'NoSuchClient999' } });
    await waitFor(() => {
      expect(mockReadPrioritiesAction).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'NoSuchClient999' }),
      );
    });
    expect(container.querySelector('input[type="search"]')).not.toBeNull();
  });
});
