// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TourRunner,
  type TourHost,
} from '../../../components/tours/TourRunner';
import {
  newTourStep,
  type Tour,
  type TourStep,
} from '../../../lib/platform-owner/releases';

const labels = {
  next: 'Next',
  back: 'Back',
  skip: 'Skip tour',
  finish: 'Done',
  stepOf: 'Step {n} of {total}',
  clickHint: 'Press {place} to go on',
  close: 'Close',
  gone: 'Not available',
};
const step = (
  title: string,
  anchor: string | null,
  part: Partial<TourStep> = {},
): TourStep => ({
  ...newTourStep('/home', anchor),
  title: { en: title, ar: title },
  ...part,
});
const tour = (...steps: TourStep[]): Tour => ({
  id: 't',
  name: 'T',
  portal: 'client',
  steps,
  updatedAt: '',
});
const place = (name: string) => {
  const el = document.createElement('button');
  el.dataset.tour = name;
  document.body.append(el);
  return el;
};
let path = '/home';
const host: TourHost & { navigate: ReturnType<typeof vi.fn> } = {
  document: () => document,
  viewport: () => ({ width: 1000, height: 800 }),
  path: () => path,
  navigate: vi.fn((to: string) => {
    path = to;
  }),
};
const run = (t: Tour, startAt = 0) => {
  const onEnd = vi.fn();
  const onStep = vi.fn();
  render(
    <TourRunner
      tour={t}
      locale="en"
      host={host}
      labels={labels}
      onEnd={onEnd}
      onStep={onStep}
      startAt={startAt}
    />,
  );
  return { onEnd, onStep };
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The words that are leaving stay in the page for a moment: the newest title counts. */
const title = () =>
  screen.queryAllByRole('heading').at(-1)?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  path = '/home';
  host.navigate.mockClear();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(100, 100, 120, 40),
  );
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('playing a tour', () => {
  it('opens on the asked step and tells which steps were on screen', async () => {
    place('account');
    const { onStep } = run(tour(step('One', null), step('Two', 'account')), 1);
    await wait(200);
    expect(title()).toBe('Two');
    expect(onStep.mock.calls).toEqual([[1]]);
  });

  it('passes over an optional place that is gone and shows a required one in the middle', async () => {
    const { onStep, onEnd } = run(
      tour(
        step('Optional', 'gone-a', { optional: true }),
        step('Required', 'gone-b', { optional: false }),
      ),
    );
    await wait(2300);
    expect(title()).not.toBe('Optional');
    await wait(2300);
    expect(title()).toBe('Required');
    expect(onStep.mock.calls).toEqual([[1]]);
    // Nothing before it could be shown, so there is no way back that ends the tour.
    const back = screen.queryByRole('button', { name: 'Back' });
    if (back) {
      fireEvent.click(back);
      await wait(2600);
    }
    expect(onEnd).not.toHaveBeenCalled();
    expect(title()).toBe('Required');
  });

  it('says so when nothing of the tour is left', async () => {
    run(tour(step('A', 'gone-a', { optional: true })));
    await wait(2600);
    expect(screen.getByText('Not available')).toBeTruthy();
  });

  it('waits for a press only on the safe list', async () => {
    const safe = place('tab-workout');
    place('today-workout');
    const { onEnd } = run(
      tour(
        step('Safe', 'tab-workout', { waitForClick: true }),
        step('Unsafe', 'today-workout', { waitForClick: true }),
      ),
    );
    await wait(200);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(document.body.textContent).toContain('Press Workout tab to go on');
    fireEvent.click(safe);
    await wait(300);
    expect(title()).toBe('Unsafe');
    // The second one may change data: people get a button instead.
    expect(
      screen.queryAllByRole('heading').at(-1)?.parentElement?.textContent,
    ).not.toContain('to go on');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onEnd).toHaveBeenCalledWith('finished', 1);
  });

  it('keeps waiting on screen while the pressed page loads, and never jumps over a step', async () => {
    const tab = place('tab-progress');
    const { onStep } = run(
      tour(
        step('Press', 'tab-progress', { waitForClick: true }),
        step('Second', null, { path: '/progress' }),
        step('Third', null, { path: '/progress' }),
      ),
    );
    await wait(200);
    fireEvent.click(tab);
    await wait(100);
    // The page is not there yet: no Next appears, and Enter or an arrow does nothing.
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    path = '/progress';
    await wait(300);
    expect(title()).toBe('Second');
    expect(onStep.mock.calls).toEqual([[0], [1]]);
  });

  it('opens the page of a step, and Escape leaves from where it is', async () => {
    const { onEnd } = run(
      tour(step('Here', null), step('There', null, { path: '/progress' })),
    );
    await wait(100);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await wait(200);
    expect(host.navigate).toHaveBeenCalledWith('/progress');
    expect(title()).toBe('There');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onEnd).toHaveBeenCalledWith('skipped', 1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
