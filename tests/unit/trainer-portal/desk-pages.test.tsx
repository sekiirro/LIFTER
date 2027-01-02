/** @vitest-environment happy-dom */
/** Check-ins as a coach works through them, above all where a reply is late, lost or not what was hoped for. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'en', dir: 'ltr' }),
}));

import { Checkins } from '../../../components/tp/desk/Checkins';
import {
  Denied,
  type CheckinPort,
  type Page,
  type Row,
} from '../../../components/tp/desk/port';
import { BUSY } from '../../../components/tp/desk/samples/people';
import { sheetOf } from '../../../components/tp/desk/samples/sheets';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const row = (id: string): Row => BUSY.find((r) => r.id === id)!;
const pageOf = (rows: Row[]): Page => ({
  rows,
  total: rows.length,
  totals: { gym: rows.length, mine: 1, late: 1, today: 0, later: 0, none: 0 },
});
const ROWS = [row('abdo'), row('mahmoud'), row('heba')];
const port = (over: Partial<CheckinPort> = {}): CheckinPort => ({
  read: vi.fn(async () => pageOf(ROWS)),
  one: vi.fn(async () => ({ ended: 'taken' as const, client: 'p9' })),
  open: vi.fn(async (r) => ({ ...sheetOf(r.id, r.week ?? 1), phone: null })),
  review: vi.fn(async () => ({ how: 'done' as const })),
  state: vi.fn(async () => 'open' as const),
  ...over,
});
let root: Root, box: HTMLElement;
const start = { open: null, mine: false, find: '', from: null } as {
  open: string | null;
  mine: boolean;
  find: string;
  from: string | null;
};
const show = async (
  p: CheckinPort,
  s = {},
  first: Page | null = pageOf(ROWS),
) => {
  await act(async () =>
    root.render(
      createElement(Checkins, {
        port: p,
        first,
        start: { ...start, ...s },
        file: (c: string) => `/clients/${c}`,
        today: (id: string, done: boolean) => `/?item=${id}&done=${done}`,
      }),
    ),
  );
  await wait(20);
};
const wait = (ms: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const click = async (sel: string, ms = 60) => {
  await act(async () => box.querySelector<HTMLElement>(sel)!.click());
  await wait(ms);
};
const text = () => box.textContent ?? '';
const opened = () => new URL(location.href).searchParams.get('open');

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/trainer-check-ins');
  Element.prototype.animate ??= vi.fn() as never;
  Element.prototype.getAnimations ??= () => [];
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.useRealTimers();
  push.mockReset();
});

describe('check-ins', () => {
  it('no answer is read before a press, and one press reads one', async () => {
    const p = port();
    await show(p);
    expect(p.open).not.toHaveBeenCalled();
    await click('[data-desk-row="mahmoud"]');
    expect(p.open).toHaveBeenCalledTimes(1);
    expect(text()).toContain('كتفي');
    expect(opened()).toBe('mahmoud');
  });
  it('a link in an address opens once, also when React draws twice', async () => {
    const p = port();
    await show(p, { open: 'heba' });
    expect(p.open).toHaveBeenCalledTimes(1);
  });
  it('a lost reply is asked about, and a lost answer to that may be asked again', async () => {
    const state = vi
        .fn<CheckinPort['state']>()
        .mockRejectedValueOnce(new Error('net'))
        .mockResolvedValueOnce('done'),
      p = port({
        review: vi.fn(async () => Promise.reject(new Error('net'))),
        state,
      });
    await show(p);
    await click('[data-desk-row="mahmoud"]');
    await click('.tdk-main');
    expect(text()).toContain('No reply came back');
    await click('.tdk-foot .tdk-go');
    expect(text()).toContain('No reply came back');
    await click('.tdk-foot .tdk-go');
    await wait(1400);
    expect(p.review).toHaveBeenCalledTimes(1);
    expect(opened()).toBe('heba');
  });
  it('three presses are one review; then the server is asked how many are left', async () => {
    const p = port();
    await show(p);
    await click('[data-desk-row="mahmoud"]');
    await act(async () => {
      const b = box.querySelector<HTMLElement>('.tdk-main')!;
      b.click();
      b.click();
      b.click();
    });
    await wait(1400);
    expect(p.review).toHaveBeenCalledTimes(1);
    expect(p.read).toHaveBeenCalledTimes(1);
  });
  it('says what the server said of a cover, not what was hoped', async () => {
    const p = port({
      review: vi.fn(async () => ({
        how: 'done' as const,
        cover: {
          status: 'none' as const,
          points: 0,
          reason: 'answers_not_opened',
        },
      })),
    });
    await show(p);
    await click('[data-desk-row="abdo"]');
    expect(text()).toContain('This is cover, 0.5 point if accepted.');
    await click('.tdk-main');
    expect(text()).toContain(
      'عبدالرحمن’s check-in is recorded. It did not count as cover: opening it first was not recorded.',
    );
  });
  it('somebody else was first: nothing is counted for me and the way on is there', async () => {
    const p = port({ review: vi.fn(async () => ({ how: 'taken' as const })) });
    await show(p);
    await click('[data-desk-row="abdo"]');
    await click('.tdk-main');
    expect(text()).toContain('Another coach reviewed it first.');
  });
  it('it was reviewed between the list and the press: said at once, nothing to press for it', async () => {
    const p = port({
      open: vi.fn(async (r) => ({
        ...sheetOf(r.id, r.week ?? 1),
        ended: 'taken' as const,
      })),
    });
    await show(p);
    await click('[data-desk-row="abdo"]');
    expect(text()).toContain('Another coach reviewed it first.');
    expect(box.querySelector('.tdk-main')).toBeNull();
  });
  it('a list that cannot be refreshed stays, and says that it is old', async () => {
    const p = port({
      read: vi.fn(async () => Promise.reject(new Error('503'))),
    });
    await show(p);
    await click('[data-desk-row="mahmoud"]');
    await click('.tdk-main', 1500);
    expect(box.querySelectorAll('[data-desk-row]')).toHaveLength(2);
    expect(text()).toContain('The list could not be refreshed');
  });
  it('without a first answer a failure is a failure, never an empty list', async () => {
    const p = port({
      read: vi.fn(async () => Promise.reject(new Error('503'))),
    });
    await show(p, {}, null);
    expect(text()).toContain('could not be read');
    expect(text()).not.toContain('No check-in is waiting');
  });
  it('the gym was taken away: nothing of it stays on the list', async () => {
    const p = port({ read: vi.fn(async () => Promise.reject(new Denied())) });
    await show(p, {}, null);
    expect(text()).toContain('You no longer have access to this gym');
  });
  it('a link to a reviewed one says so and leads to the file', async () => {
    const p = port();
    await show(p, { open: 'elsewhere' });
    expect(text()).toContain('already reviewed');
    expect(box.querySelector('a[href="/clients/p9"]')).not.toBeNull();
    expect(p.open).not.toHaveBeenCalled();
  });
  it('a notice pressed while the page is here opens the new one', async () => {
    const p = port();
    await show(p, { open: 'heba' });
    await show(p, { open: 'abdo' });
    expect(opened()).toBe('abdo');
    expect(p.open).toHaveBeenCalledTimes(2);
  });
  it('from Today it goes back to the same place, only after the server said yes', async () => {
    const p = port();
    await show(p, { open: 'mahmoud', from: 'today' });
    await click('.tdk-main', 300);
    expect(push).not.toHaveBeenCalled();
    await wait(900);
    expect(push).toHaveBeenCalledExactlyOnceWith('/?item=mahmoud&done=true');
  });
  it('is the same on the server and in the browser', async () => {
    const el = createElement(Checkins, {
      port: port(),
      first: pageOf(ROWS),
      start,
      file: (c: string) => c,
      today: () => '',
    });
    const html = renderToString(el);
    expect(html).toContain('Overdue');
    expect(html).not.toContain('كتفي');
  });
});
