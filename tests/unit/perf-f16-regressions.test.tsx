/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/payments',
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

import { loadPriorities, usePriorities } from '../../lib/priorities/store';

const WS = '99990000-0000-4000-8000-000000001200';

describe('F16 regression tests — Priorities store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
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
