/** @vitest-environment happy-dom */
/* W01, 2026-12-31: the closed bell after it was opened once. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { trainerNews } from '../../../components/po/deck/trainerNews';
import { tpPlan } from '../../../components/po/deck/tpPlan';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const item = (id: string, read: boolean) =>
  ({
    eventKey: id,
    read,
    workspaceId: 'a',
    kind: 'food_replacement_open',
    createdAt: '2026-12-30T08:00:00Z',
  }) as never;

async function run(
  first: { list: never[]; unread: number },
  later: number,
  readAll: boolean,
) {
  vi.useFakeTimers();
  let unread = first.unread;
  const useNews = trainerNews({
    count: async () => ({ unread, kinds: {} }),
    list: async () => first.list,
    markRead: async () => true,
  });
  let now: ReturnType<typeof useNews>;
  const plan = tpPlan('frame');
  const boot = { workspaces: [{ id: 'a', label: 'A' }], userId: 'u' } as never;
  const Bell = ({ open }: { open: boolean }) => {
    now = useNews({ open, boot, place: '/', plan, ws: 'a', port: {} as never });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const draw = (open: boolean) =>
    act(async () => {
      root.render(createElement(Bell, { open }));
      await vi.advanceTimersByTimeAsync(10);
    });
  await draw(false);
  const before = now!.unread;
  await draw(true);
  const opened = now!.unread;
  if (readAll)
    await act(async () => {
      await now.markAllRead!();
    });
  await draw(false);
  unread = later;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(61_000);
  });
  const after = now!.unread;
  await act(async () => root.unmount());
  vi.useRealTimers();
  return { before, opened, after };
}

it('three new notices after everything was read: the closed bell says 3', async () => {
  expect(
    await run(
      { list: [item('1', false), item('2', false)], unread: 2 },
      3,
      true,
    ),
  ).toEqual({ before: 2, opened: 2, after: 3 });
});
it('more unread than the list holds: opening does not shrink the number', async () => {
  expect(
    await run(
      { list: [item('1', false), item('2', false)], unread: 80 },
      80,
      false,
    ),
  ).toEqual({ before: 80, opened: 80, after: 80 });
});
