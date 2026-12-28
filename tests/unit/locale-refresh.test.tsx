// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
import { LocaleRefresh } from '../../components/shell/LocaleRefresh';

let unmount: () => void;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  refresh.mockClear();
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<LocaleRefresh />));
  unmount = () => act(() => root.unmount());
});
afterEach(() => unmount());

const change = (settled?: Promise<unknown>) =>
  window.dispatchEvent(
    new CustomEvent('lifter:locale-change', {
      detail: { locale: 'ar', settled },
    }),
  );
const later = () => new Promise((done) => setTimeout(done));

it('refreshes at once for a switcher that does not animate', () => {
  change();
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('waits for the picture to settle, then refreshes once', async () => {
  let done!: () => void;
  change(new Promise<void>((resolve) => (done = resolve)));
  await later();
  expect(refresh).not.toHaveBeenCalled();
  done();
  await later();
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('refreshes once for two quick presses, and still does when the animation is cut short', async () => {
  let first!: () => void;
  change(new Promise<void>((resolve) => (first = resolve)));
  change(Promise.reject(new Error('skipped')));
  first();
  await later();
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('does nothing after the shell has gone', async () => {
  let done!: () => void;
  change(new Promise<void>((resolve) => (done = resolve)));
  unmount();
  done();
  await later();
  expect(refresh).not.toHaveBeenCalled();
});
