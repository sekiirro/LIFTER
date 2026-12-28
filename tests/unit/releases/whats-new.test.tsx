// @vitest-environment jsdom
import { MotionGlobalConfig } from 'motion/react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Release } from '../../../lib/platform-owner/releases';

const mocks = vi.hoisted(() => ({ push: vi.fn(), path: '/' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => mocks.path,
}));
vi.mock('../../../components/tours/TourRunner', () => ({
  TourRunner: () => null,
  windowHost: (navigate: (path: string) => void) => ({
    navigate,
    path: () => mocks.path,
  }),
}));
vi.mock('../../../components/releases/light/Current', () => ({
  Current: () => null,
  isDark: () => false,
}));

import {
  isSafeReleasePath,
  ReleaseHost,
} from '../../../components/releases/ReleaseHost';
import {
  NewsCount,
  NewsEntry,
} from '../../../components/releases/whats-new/Entry';
import {
  AWAY,
  busy,
  keepVisit,
  readVisit,
} from '../../../components/releases/whats-new/visit';

const seen = {
  seenAt: 'x',
  dismissedAt: null,
  finishedAt: null,
  tourCompletedAt: null,
  lastStep: null,
};
const release = (id: string, more: Partial<Release> = {}): Release => ({
  id,
  version: id,
  title: { en: `Title ${id}`, ar: `عنوان ${id}` },
  summary: { en: '', ar: '' },
  status: 'published',
  publishAt: '2027-01-01T00:00:00Z',
  portals: ['trainer'],
  contentMode: 'shared',
  screens: [
    {
      id: 's',
      blocks: [
        { id: 'h', type: 'heading', text: { en: `Words ${id}`, ar: 'كلام' } },
        {
          id: 'b',
          type: 'buttons',
          primary: {
            label: { en: 'Got it', ar: 'تمام' },
            action: { kind: 'close' },
          },
          secondary: {
            label: { en: 'Later', ar: 'بعدين' },
            action: { kind: 'close' },
          },
        },
      ],
    },
  ],
  screensByPortal: {},
  audience: { scope: 'all' },
  presentation: 'modal',
  delivery: 'automatic',
  dismissal: 'once',
  tourIds: [],
  template: 'simple',
  updatedAt: '2027-01-01T00:00:00Z',
  viewerState: null,
  ...more,
});

let answer: unknown;
let sent: { id: string; event: string; step?: number }[];
let post: () => Response;
let root: Root;
let box: HTMLDivElement;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const news = (releases: Release[], tours: unknown[] = []) => ({
  state: 'ready',
  viewer: 'me',
  releases,
  tours,
});

async function show(
  portal: 'trainer' | 'client' | 'platform_owner' = 'trainer',
) {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () =>
    root.render(
      <>
        <NewsEntry />
        <NewsCount />
        <ReleaseHost portal={portal} workspaceId="w" locale="en" />
      </>,
    ),
  );
  // The panel is fetched when it is first needed.
  await act(
    async () =>
      void (await import('../../../components/releases/whats-new/WhatsNew')),
  );
  await act(async () => void (await vi.advanceTimersByTimeAsync(1200)));
}
const leave = async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
};
const ENTRY = '.wn-entry';
const press = async (text: string) => {
  const b =
    text === ENTRY
      ? document.querySelector(ENTRY)?.closest('button')
      : [...document.querySelectorAll('button')].find((x) =>
          x.textContent?.includes(text),
        );
  if (!b) throw new Error(`no button ${text}`);
  await act(async () => {
    b.click();
    await vi.advanceTimersByTimeAsync(1500);
  });
};
const opened = () =>
  document.querySelector('.ms-root [role="dialog"]')?.textContent ?? null;

beforeEach(() => {
  MotionGlobalConfig.skipAnimations = true;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  window.sessionStorage.clear();
  window.matchMedia ??= ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as never;
  mocks.push.mockReset();
  mocks.path = '/';
  sent = [];
  post = () => json({ state: 'ok' });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'POST')
        return json(
          answer,
          (answer as { state: string }).state === 'failed' ? 503 : 200,
        );
      sent.push(JSON.parse(String(init.body)));
      return post();
    }),
  );
});
afterEach(async () => {
  await leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what opens by itself', () => {
  it('is one a visit, what must be finished first, and the rest waits in the list', async () => {
    answer = news([
      release('new', { publishAt: '2027-02-01T00:00:00Z' }),
      release('must', {
        dismissal: 'until_finished',
        viewerState: { ...seen, dismissedAt: 'x' },
      }),
    ]);
    await show();
    expect(opened()).toContain('Words must');
    await press('Got it');
    expect(opened()).toBeNull();
    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));
    expect(opened()).toBeNull();
    expect(sent.map((x) => `${x.id} ${x.event}`)).toEqual([
      'must seen',
      'must finished',
    ]);
    // The page is loaded again a moment later: still the same visit.
    await leave();
    await show();
    expect(opened()).toBeNull();
    // Half an hour away is a new one.
    await leave();
    vi.setSystemTime(Date.now() + AWAY + 1000);
    answer = news([release('new', { publishAt: '2027-02-01T00:00:00Z' })]);
    await show();
    expect(opened()).toContain('Words new');
  });

  it('closed with Later is not finished, and comes back in the next visit when it must be read', async () => {
    answer = news([release('must', { dismissal: 'until_finished' })]);
    await show();
    await press('Later');
    expect(sent.map((x) => x.event)).toEqual(['seen', 'dismissed']);
    await leave();
    vi.setSystemTime(Date.now() + AWAY + 1000);
    answer = news([
      release('must', {
        dismissal: 'until_finished',
        viewerState: { ...seen, dismissedAt: 'x' },
      }),
    ]);
    await show();
    expect(opened()).toContain('Words must');
  });

  it('waits while somebody types, and never opens one that waits in the list or is older than the person', async () => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    answer = news([release('a')]);
    await show();
    expect(opened()).toBeNull();
    field.blur();
    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    expect(opened()).toContain('Words a');
    await leave();
    window.sessionStorage.clear();
    answer = news([
      release('quiet', { delivery: 'history' }),
      release('old', { viewerState: { ...seen, seenAt: null, before: true } }),
    ]);
    await show();
    expect(opened()).toBeNull();
    expect(document.querySelector('.wn-count')?.textContent).toContain('1');
  });

  it('knows the pages of a client that must not be covered', () => {
    expect(busy('client', '/forms/123')).toBe(true);
    expect(busy('client', '/plans/1/print')).toBe(true);
    expect(busy('client', '/home')).toBe(false);
    expect(busy('trainer', '/forms/123')).toBe(false);
  });

  it('counts visits for each person', () => {
    keepVisit('a', true);
    expect(readVisit('a').opened).toBe(true);
    expect(readVisit('b').opened).toBe(false);
  });
});

describe('the entry and the panel', () => {
  it('is not there at all where the workspace switched updates off, nor for the platform owner', async () => {
    answer = { state: 'off' };
    await show('client');
    expect(document.querySelector('.wn-entry')).toBeNull();
    await leave();
    await show('platform_owner');
    expect(document.querySelector('.wn-entry')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('counts what is new, and reading one takes it off', async () => {
    answer = news([
      release('a', { delivery: 'history' }),
      release('b', { delivery: 'history' }),
      release('c', { delivery: 'history', viewerState: seen }),
    ]);
    await show();
    expect(document.querySelector('.wn-count')?.textContent).toContain('2');
    await press(ENTRY);
    await press('Title a');
    expect(document.querySelector('.wn')?.textContent).toContain('Words a');
    expect(document.querySelector('.wn-count')?.textContent).toContain('1');
    expect(sent).toEqual([{ id: 'a', event: 'seen' }]);
  });

  it('says so when it cannot load, and tries again', async () => {
    answer = { state: 'failed' };
    await show();
    await press(ENTRY);
    expect(document.querySelector('.wn')?.textContent).toContain(
      'Updates did not load',
    );
    answer = news([release('a', { delivery: 'history' })]);
    await press('Try again');
    expect(document.querySelector('.wn')?.textContent).toContain('Title a');
  });

  it('sends again what did not arrive', async () => {
    answer = news([release('a')]);
    post = () => json({}, 503);
    await show();
    post = () => json({ state: 'ok' });
    await act(async () => void (await vi.advanceTimersByTimeAsync(2500)));
    expect(sent.filter((x) => x.event === 'seen')).toHaveLength(2);
  });
});

describe('how far somebody has read', () => {
  const parts = (id: string) => {
    const r = release(id, { delivery: 'history' });
    return {
      ...r,
      viewerState: { ...seen, before: false },
      screens: ['1', '2', '3'].map((n) => ({
        id: n,
        blocks: [
          {
            id: 'h' + n,
            type: 'heading' as const,
            text: { en: `Part ${n}`, ar: 'جزء' },
          },
          {
            id: 'b' + n,
            type: 'buttons' as const,
            primary: {
              label: { en: 'Next', ar: 'التالي' },
              action: { kind: 'next' as const },
            },
            secondary: null,
          },
        ],
      })),
    };
  };
  const steps = () =>
    sent.filter((x) => x.event === 'last_step').map((x) => x.step);

  it('arrives in the order it happened, however slow the first message is', async () => {
    answer = news([parts('a')]);
    await show();
    await press(ENTRY);
    await press('Title a');
    let free = () => {};
    post = () =>
      new Promise<Response>((go) => {
        free = () => go(json({ state: 'ok' }));
      }) as never;
    await press('Next');
    await press('Next');
    expect(steps()).toEqual([1]);
    post = () => json({ state: 'ok' });
    await act(async () => {
      free();
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(steps()).toEqual([1, 2]);
  });
});

it('follows only pages of this app', () => {
  expect(isSafeReleasePath('/home')).toBe(true);
  for (const bad of [
    '//evil.example/path',
    'https://evil.example/path',
    '/\\evil.example',
    'home',
  ])
    expect(isSafeReleasePath(bad)).toBe(false);
});
