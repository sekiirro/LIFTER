// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const ask = vi.hoisted(() => ({ summary: vi.fn(), items: vi.fn() }));
vi.mock('../../lib/priorities/actions', () => ({
  readPrioritiesSummaryAction: ask.summary,
  readPrioritiesAction: ask.items,
  markAllPrioritiesReadAction: vi.fn(),
  setPriorityReadStateAction: vi.fn(),
}));
import {
  invalidatePriorities,
  usePriorities,
} from '../../lib/priorities/store';

const View = ({ ws, mode }: { ws: string; mode: 'count' | 'full' }) => {
  const { ownerKindCounts } = usePriorities(ws, { mode });
  return <p>{JSON.stringify(ownerKindCounts)}</p>;
};
const settle = () => act(() => vi.advanceTimersByTimeAsync(50));
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  ask.summary.mockResolvedValue({
    status: 'ok',
    summary: {
      totalCount: 2,
      unreadCount: 1,
      kindCounts: { approval: 2 },
      ownerKindCounts: { approval: 1 },
    },
  });
  ask.items.mockResolvedValue({
    status: 'ok',
    page: { items: [], nextCursor: null, unreadCount: 1, totalCount: 2 },
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('one load asks for the numbers once, whoever needs them', async () => {
  const frame = render(<View ws="one" mode="count" />);
  await settle();
  render(<View ws="one" mode="full" />);
  await settle();
  act(() => void window.dispatchEvent(new Event('focus')));
  await settle();
  expect(ask.summary).toHaveBeenCalledTimes(1);
  expect(frame.container.textContent).toBe('{"approval":1}');
});

it('something settled on a page asks again at once, and so does coming back later', async () => {
  render(<View ws="two" mode="count" />);
  await settle();
  act(() => invalidatePriorities('two'));
  await settle();
  expect(ask.summary).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  act(() => void window.dispatchEvent(new Event('focus')));
  await settle();
  expect(ask.summary).toHaveBeenCalledTimes(3);
});

it('a failed answer is not kept for the next one', async () => {
  ask.summary.mockResolvedValueOnce({ status: 'unavailable' });
  render(<View ws="three" mode="count" />);
  await settle();
  act(() => void window.dispatchEvent(new Event('focus')));
  await settle();
  expect(ask.summary).toHaveBeenCalledTimes(2);
});
