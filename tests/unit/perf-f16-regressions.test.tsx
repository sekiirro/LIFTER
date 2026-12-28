/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  fireEvent,
  waitFor,
  act,
  cleanup,
} from '@testing-library/react';
import React from 'react';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/payments',
  useSearchParams: () => new URLSearchParams(),
}));

const mockReadPaymentsPageAction = vi.fn();
vi.mock('../../app/(app)/(gated)/(finance)/payments/actions', () => ({
  readPaymentsPageAction: (...args: unknown[]) =>
    mockReadPaymentsPageAction(...args),
}));

const mockReadHomePaymentsPageAction = vi.fn();
vi.mock('../../app/(app)/home-actions', () => ({
  readHomePaymentsPageAction: (...args: unknown[]) =>
    mockReadHomePaymentsPageAction(...args),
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

import { PaymentsBoard } from '../../components/payments-wo/PaymentsBoard';
import { PaymentsList } from '../../components/home/PaymentsList';
import { homeCopy } from '../../components/home/home-copy';
import { getMessages } from '../../lib/i18n';
import type {
  WorkspacePaymentQueueItem,
  WorkspacePaymentsLedgerPageResult,
} from '../../lib/registration-approval/read';
import type { LedgerRow } from '../../lib/registration-approval/ledger';
import { loadPriorities, usePriorities } from '../../lib/priorities/store';

const WS = '99990000-0000-4000-8000-000000001200';

function makeRow(i: number): LedgerRow {
  return {
    client_id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    subscription_id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    name: `Client ${i}`,
    approval_state: 'approved',
    registered_at: `2026-12-01T10:${String(i % 60).padStart(2, '0')}:00Z`,
    package_name: 'Standard 90d',
    price_minor: '100000',
    currency: 'EGP',
    obligations: [
      {
        obligation_id: `20000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        seq: 1,
        amount_minor: '50000',
        currency: 'EGP',
        due_on: '2026-12-15',
        paid: false,
        collected_on: null,
        revision: 0,
        tail_event_id: null,
        refunded_minor: '0',
        cancelled: false,
        payable: true,
      },
    ],
    upgrades: [],
    events: [],
  };
}

function makeQueueItem(i: number): WorkspacePaymentQueueItem {
  return {
    client_id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    subscription_id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    name: `Client ${i}`,
    approval_state: 'approved',
    payment_status: 'installment',
    package_name: 'Standard 90d',
    price_minor: '100000',
    currency: 'EGP',
    unpaid_by_currency: [{ currency: 'EGP', unpaid_minor: '50000' }],
  };
}

function makePage(
  page: number,
  totalMatched = 45,
): WorkspacePaymentsLedgerPageResult {
  const start = (page - 1) * 20 + 1;
  const count = Math.min(20, totalMatched - (page - 1) * 20);
  return {
    today: '2026-12-28',
    page,
    pageSize: 20,
    totalMatched,
    totalPages: Math.ceil(totalMatched / 20),
    filteredOutstanding: [{ currency: 'EGP', amount_minor: '2250000' }],
    packages: ['Standard 90d'],
    currencies: ['EGP'],
    summary: {
      currencies: [
        {
          currency: 'EGP',
          outstanding: '2250000',
          overdue: '2250000',
          collected: '0',
          clients: totalMatched,
          overdueClients: totalMatched,
          percent: 0,
        },
      ],
      approved: totalMatched,
      fullyPaid: 0,
      installments: totalMatched,
      paidShare: 0,
      overdueCount: totalMatched,
      soonCount: 0,
      timeline: Array.from({ length: 31 }, () => 0),
      tabs: {
        all: totalMatched,
        installment: totalMatched,
        paid: 0,
        refunded: 0,
        notApproved: 0,
      },
      quick: {
        overdue: totalMatched,
        soon: 0,
        noDue: 0,
        pending: 0,
        rejected: 0,
      },
    },
    rows: Array.from({ length: count }, (_, idx) => makeRow(start + idx)),
  };
}

describe('F16 regression tests — PaymentsBoard, Home PaymentsList & Priorities store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
  });

  it('PaymentsBoard debounces search instead of firing on every keystroke', async () => {
    vi.useFakeTimers();
    mockReadPaymentsPageAction.mockResolvedValue(makePage(1, 5));
    const page1 = makePage(1, 45);
    const { container } = render(
      <PaymentsBoard
        today="2026-12-28"
        rows={page1.rows}
        initialPage={page1}
        workspaces={[{ id: WS, name: 'Test Gym' }]}
        workspaceId={WS}
        initialTab="all"
        locale="en"
      />,
    );
    const input = container.querySelector('input[type="search"], input');
    expect(input).not.toBeNull();
    fireEvent.change(input!, { target: { value: 'a' } });
    fireEvent.change(input!, { target: { value: 'ab' } });
    fireEvent.change(input!, { target: { value: 'abc' } });
    expect(mockReadPaymentsPageAction).toHaveBeenCalledTimes(0);
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(mockReadPaymentsPageAction).toHaveBeenCalledTimes(1);
    expect(mockReadPaymentsPageAction.mock.calls[0]?.[0]?.search).toBe('abc');
    vi.useRealTimers();
  });

  it('PaymentsBoard surfaces an explicit error state and clears stale rows when a filter fetch fails', async () => {
    mockReadPaymentsPageAction.mockResolvedValueOnce(null);
    const page1 = makePage(1, 45);
    const { container, findByRole, queryByText } = render(
      <PaymentsBoard
        today="2026-12-28"
        rows={page1.rows}
        initialPage={page1}
        workspaces={[{ id: WS, name: 'Test Gym' }]}
        workspaceId={WS}
        initialTab="all"
        locale="en"
      />,
    );
    const tabs = container.querySelectorAll(
      '[role="group"] button[aria-pressed]',
    );
    // Status tab index 2 = 'paid'
    fireEvent.click(tabs[2]!);
    const alert = await findByRole('alert');
    expect(alert).toBeTruthy();
    // Stale row from the previous 'all' filter must NOT remain displayed as matching 'paid'
    expect(queryByText('Client 1')).toBeNull();
  });

  it('PaymentsBoard supports global filtered position and seamless cross-page detail navigation', async () => {
    const page1 = makePage(1, 45);
    const page2 = makePage(2, 45);
    mockReadPaymentsPageAction.mockResolvedValueOnce(page2);
    const { container, findByText } = render(
      <PaymentsBoard
        today="2026-12-28"
        rows={page1.rows}
        initialPage={page1}
        workspaces={[{ id: WS, name: 'Test Gym' }]}
        workspaceId={WS}
        initialTab="all"
        locale="en"
      />,
    );
    // Select row 20 (the last row on page 1)
    const row20 = await findByText('Client 20');
    fireEvent.click(row20);
    // Detail panel should show global position 20 / 45 and enable Next across page boundary
    const nextBtn = container.ownerDocument.querySelector(
      'button[aria-label*="Next" i]',
    );
    expect(nextBtn).not.toBeNull();
    expect((nextBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(nextBtn!);
    await waitFor(() => {
      expect(mockReadPaymentsPageAction).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
      );
    });
    // After page 2 arrives, row 21 (first row of page 2) is automatically selected
    expect(await findByText('Client 21')).toBeTruthy();
  });

  it('Home PaymentsList performs debounced full-workspace server search when totalCount > initial items', async () => {
    vi.useFakeTimers();
    const initial8 = Array.from({ length: 8 }, (_, idx) =>
      makeQueueItem(idx + 1),
    );
    mockReadHomePaymentsPageAction.mockResolvedValue({
      page: 1,
      pageSize: 8,
      totalMatched: 1,
      totalPages: 1,
      items: [makeQueueItem(999)],
    });
    const copy = homeCopy('en', getMessages('en'));
    const { container, getByText } = render(
      <PaymentsList
        items={initial8}
        totalCount={1200}
        workspaceId={WS}
        locale="en"
        copy={copy}
      />,
    );
    // Zero extra fetch on mount (hydrated from SSR)
    expect(mockReadHomePaymentsPageAction).toHaveBeenCalledTimes(0);
    const input = container.querySelector('input[type="search"]');
    expect(input).not.toBeNull();
    fireEvent.change(input!, { target: { value: 'Client 9' } });
    fireEvent.change(input!, { target: { value: 'Client 999' } });
    expect(mockReadHomePaymentsPageAction).toHaveBeenCalledTimes(0);
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(mockReadHomePaymentsPageAction).toHaveBeenCalledTimes(1);
    expect(mockReadHomePaymentsPageAction.mock.calls[0]?.[0]?.search).toBe(
      'Client 999',
    );
    vi.useRealTimers();
    await waitFor(() => {
      expect(getByText('Client 999')).toBeTruthy();
    });
  });

  it('Priorities store does NOT auto-drain cursor pages beyond page 1', async () => {
    mockReadPrioritiesAction.mockResolvedValue({
      status: 'ok',
      page: {
        items: [
          {
            key: 'approval:1',
            kind: 'approval',
            workspaceId: WS,
            sourceRef: '1',
            createdAt: '2026-12-28T10:00:00Z',
            dueAt: null,
            readAt: null,
            readState: 'unread',
            workState: 'open',
            activities: [],
            display: { name: 'Client 1', href: '/registration-approvals/1' },
          },
        ],
        nextCursor: 'cursor-page-2',
        totalCount: 870,
        unreadCount: 870,
      },
    });
    await loadPriorities(WS);
    expect(mockReadPrioritiesAction).toHaveBeenCalledTimes(1);
  });

  it('usePriorities in count-only mode (closed bell) never fetches priority items', async () => {
    mockReadPrioritiesSummaryAction.mockResolvedValue({
      status: 'ok',
      summary: {
        totalCount: 870,
        unreadCount: 12,
        kindCounts: { approval: 12 },
      },
    });
    function ClosedBellProbe() {
      const s = usePriorities(WS, { mode: 'count' });
      return <span data-testid="cnt">{s.unreadCount}</span>;
    }
    const { getByTestId } = render(<ClosedBellProbe />);
    await waitFor(() => {
      expect(mockReadPrioritiesSummaryAction).toHaveBeenCalled();
    });
    expect(mockReadPrioritiesAction).not.toHaveBeenCalled();
    expect(getByTestId('cnt').textContent).toBe('12');
  });
});
