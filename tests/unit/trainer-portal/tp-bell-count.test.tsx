/** @vitest-environment happy-dom */
/* T02-C-frame, 2026-12-31: the closed bell's number around a mark (W01's repair). */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { trainerNews } from '../../../components/po/deck/trainerNews';
import { tpPlan } from '../../../components/po/deck/tpPlan';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const item = (id: string) =>
  ({
    eventKey: id,
    read: false,
    workspaceId: 'a',
    kind: 'food_replacement_open',
    createdAt: '2026-12-30T08:00:00Z',
  }) as never;

function setup(source: Parameters<typeof trainerNews>[0]) {
  const useNews = trainerNews(source);
  const box: { now?: ReturnType<typeof useNews> } = {};
  const plan = tpPlan('frame');
  const boot = { workspaces: [{ id: 'a', label: 'A' }], userId: 'u' } as never;
  const Bell = ({ open }: { open: boolean }) => {
    box.now = useNews({
      open,
      boot,
      place: '/',
      plan,
      ws: 'a',
      port: {} as never,
    });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const draw = (open: boolean) =>
    act(async () => {
      root.render(createElement(Bell, { open }));
      await vi.advanceTimersByTimeAsync(10);
    });
  return { box, draw, root };
}

it('an answer asked before a mark and landing after it does not bring the dot back', async () => {
  vi.useFakeTimers();
  let hold: ((v: { unread: number; kinds: object }) => void) | null = null;
  let slow = false;
  const { box, draw, root } = setup({
    count: () =>
      slow
        ? new Promise((r) => {
            hold = r as never;
          })
        : Promise.resolve({ unread: 1, kinds: {} }),
    list: async () => [item('1')],
    markRead: async () => true,
  });
  await draw(true);
  expect(box.now!.unread).toBe(1);
  await draw(false);
  slow = true;
  /* The minute's question leaves, the server still counts the update. */
  await act(async () => {
    await vi.advanceTimersByTimeAsync(61_000);
  });
  await act(async () => {
    await box.now!.markRead(['1']);
  });
  expect(box.now!.unread).toBe(0);
  await act(async () => {
    hold!({ unread: 1, kinds: {} });
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(box.now!.unread).toBe(0);
  await act(async () => root.unmount());
  vi.useRealTimers();
});

it('a mark the server refused counts again', async () => {
  vi.useFakeTimers();
  const read = new Set<string>();
  const { box, draw, root } = setup({
    count: async () => ({ unread: 2 - read.size, kinds: {} }),
    list: async () => [item('1'), item('2')],
    markRead: async (k) => {
      if (k === '2') return false;
      read.add(k);
      return true;
    },
  });
  await draw(true);
  await act(async () => {
    await box.now!.markRead(['1', '2']);
  });
  expect(box.now!.unread).toBe(1);
  await act(async () => root.unmount());
  vi.useRealTimers();
});
