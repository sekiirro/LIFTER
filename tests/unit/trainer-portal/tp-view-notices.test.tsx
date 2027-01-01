/** @vitest-environment happy-dom */
/* T02-C-frame, Lab 5 patch: `view=notices` (the old /priority's) opens the coach's bell once per arrival. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ path: '/', search: '' }));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'en', dir: 'ltr' }),
  useCompactViewport: () => false,
}));

import { platformPlan } from '../../../components/po/deck/plan';
import { tpPlan } from '../../../components/po/deck/tpPlan';
import { useDeck, type Deck } from '../../../components/po/deck/useDeck';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const boot = {
  userId: 'u',
  profile: { name: 'Salma' },
  workspaces: [{ id: 'a', label: 'A' }],
  total: 1,
  home: 'a',
  prefs: { rail: false, slots: [], pins: [] },
  facts: new Promise(() => {}),
} as never;
const port = {
  decisions: async () => null,
  useNews: () => ({
    decisions: [],
    waits: new Map(),
    clients: null,
    unread: 0,
    asOf: null,
    status: 'ready',
    stale: false,
    busy: false,
    refresh: async () => {},
    markRead: async () => {},
  }),
  markRead: async () => false,
  findWorkspaces: async () => [],
  resolveWorkspace: async () => null,
  findClients: async () => [],
  signOut: async () => true,
} as never;

let host: HTMLDivElement;
let root: Root;
const box: { deck?: Deck } = {};
/* The hook's answer is kept outside for the assertions, as the other frame tests do. */
function frameInto(into: { deck?: Deck }) {
  return function Frame({ plan }: { plan: Parameters<typeof useDeck>[3] }) {
    into.deck = useDeck(boot, port, '', plan);
    return null;
  };
}
const Frame = frameInto(box);
async function arrive(search: string, plan = tpPlan('today')) {
  nav.search = search;
  window.history.replaceState(
    null,
    '',
    `${nav.path}${search ? `?${search}` : ''}`,
  );
  await act(async () => root.render(createElement(Frame, { plan })));
}
const navType = (type: string) =>
  vi
    .spyOn(performance, 'getEntriesByType')
    .mockReturnValue([{ type } as unknown as PerformanceEntry]);

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  box.deck = undefined;
});

it('an arrival at view=notices opens the bell once and the word leaves the address', async () => {
  navType('navigate');
  await arrive('workspace=a&view=notices');
  expect(box.deck!.inbox).toBe(true);
  expect(window.location.search).toBe('?workspace=a');
  /* Closed, and the page draws again with the same address: it stays closed. */
  await act(async () => box.deck!.setInbox(false));
  await arrive('workspace=a&view=notices');
  expect(box.deck!.inbox).toBe(false);
});

it('a reload or a step back to it does not open the bell', async () => {
  navType('reload');
  await arrive('workspace=a&view=notices');
  expect(box.deck!.inbox).toBe(false);
  expect(window.location.search).toBe('?workspace=a');
});

it('back_forward on the first load does not open it either', async () => {
  navType('back_forward');
  await arrive('workspace=a&view=notices');
  expect(box.deck!.inbox).toBe(false);
});

it('a later arrival by a step back (popstate) does not open it; one by a link does', async () => {
  navType('navigate');
  await arrive('workspace=a');
  expect(box.deck!.inbox).toBe(false);
  /* The step goes to an entry that still asks for the bell. */
  window.history.replaceState(null, '', '/clients?workspace=a&view=notices');
  window.dispatchEvent(new PopStateEvent('popstate'));
  nav.path = '/clients';
  await arrive('workspace=a&view=notices');
  expect(box.deck!.inbox).toBe(false);
  nav.path = '/';
  await arrive('workspace=a&view=notices&item=followup%3Ax');
  expect(box.deck!.inbox).toBe(true);
  expect(window.location.search).toBe('?workspace=a&item=followup%3Ax');
});

it('a step the frame holds (no new place) does not stop the next arrival by a link', async () => {
  navType('navigate');
  nav.path = '/clients';
  await arrive('workspace=a');
  /* Back, held while the frame asks about unsaved work: the address returns, the place never changes. */
  window.history.replaceState(null, '', '/?workspace=a');
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.history.replaceState(null, '', '/clients?workspace=a');
  nav.path = '/';
  await arrive('workspace=a&view=notices');
  expect(box.deck!.inbox).toBe(true);
  nav.path = '/';
});

it('plans without the setting ignore the address', async () => {
  navType('navigate');
  await arrive('workspace=a&view=notices', platformPlan);
  expect(box.deck!.inbox).toBe(false);
  expect(window.location.search).toBe('?workspace=a&view=notices');
});
