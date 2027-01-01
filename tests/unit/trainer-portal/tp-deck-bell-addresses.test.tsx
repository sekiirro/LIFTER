/** @vitest-environment happy-dom */
/* W01 condition (T02-C-frame): the owners' bell keeps its addresses (row, group, "all" -> Priorities with the query),
   and the coach's direct bell opens the exact item, falls back to Today with the query, and marks only what it opens. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getMessages } from '../../../lib/i18n';
import { NILE } from '../../../components/po/deck-showcase/ownerCases';
import { tpNotices } from '../../../components/po/deck-showcase/tpCases';
import { DeckBell } from '../../../components/po/deck/DeckBell';
import { deckCopies } from '../../../components/po/deck/copy';
import { ownerPlan } from '../../../components/po/deck/ownerPlan';
import { platformPlan, type DeckPlan } from '../../../components/po/deck/plan';
import { toUpdate } from '../../../components/po/deck/tpItems';
import { tpPlan } from '../../../components/po/deck/tpPlan';
import type { Deck } from '../../../components/po/deck/useDeck';

type PanelProps = {
  onOpenRow: (row: { key: string }) => void;
  onOpenGroup: (group: string) => void;
  onOpenAll: () => void;
};
let panel: PanelProps | null = null;

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useCompactViewport: () => false,
}));
vi.mock('../../../components/priorities/shared', async (original) => ({
  ...(await original<typeof import('../../../components/priorities/shared')>()),
  ThemeStyle: () => null,
  reducedMotion: () => true,
  useSegPill: () => ({}),
}));
vi.mock('../../../components/priorities/BellPanel', () => ({
  BellPanelView: (props: PanelProps) => {
    panel = props;
    return null;
  },
}));

let host: HTMLDivElement;
let root: Root;
const visit = vi.fn();
const markRead = vi.fn(async () => {});
const m = getMessages('en') as unknown as Record<string, string>;
const coachItems = tpNotices('twin', NILE).map((n) => toUpdate(n, m, 'en'));

const draw = (plan: DeckPlan, decisions: unknown[] = []) =>
  act(async () =>
    root.render(
      <DeckBell
        shell={
          {
            c: deckCopies.en,
            locale: 'en',
            plan,
            ws: { id: NILE, label: 'Nile Strength Club' },
            decisions,
            unread: 1,
            byId: new Map(),
            inbox: true,
            setInbox: vi.fn(),
            refresh: vi.fn(async () => {}),
            status: 'ready',
            stale: false,
            busy: false,
            markRead,
            visit,
          } as unknown as Deck
        }
      />,
    ),
  );
const last = () =>
  visit.mock.calls.at(-1)![0] as { key: string; ws?: string; href?: string };
const withQuery = (to: string, q: string) =>
  `${to}${to.includes('?') ? '&' : '?'}${q}`;

beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  panel = null;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

it.each([
  ['gym owner', ownerPlan],
  ['platform owner', platformPlan],
])(
  '%s: row, group and "all" open Priorities with the query, as before',
  async (_, plan) => {
    expect(plan.bell.direct).toBeUndefined();
    expect(plan.bell.all).toBeUndefined();
    await draw(plan);
    const to = plan.hrefOf({ key: 'priorities', ws: NILE });
    await act(async () => panel!.onOpenRow({ key: 'ev 1' }));
    expect(last()).toEqual({
      key: 'priorities',
      ws: NILE,
      href: withQuery(to, 'item=ev%201'),
    });
    await act(async () => panel!.onOpenGroup('late'));
    expect(last()).toEqual({
      key: 'priorities',
      ws: NILE,
      href: withQuery(to, 'group=late'),
    });
    await act(async () => panel!.onOpenAll());
    expect(last()).toEqual({ key: 'priorities', ws: NILE, href: to });
    expect(markRead).not.toHaveBeenCalled();
  },
);

it('coach (Today stage): a known row opens its exact item and is marked read; group and "all" go to Today', async () => {
  const plan = tpPlan('today');
  expect(plan.bell.direct).toBe(true);
  await draw(plan, coachItems);
  const unread = coachItems.find((d) => !d.read)!;
  await act(async () => panel!.onOpenRow({ key: unread.eventKey }));
  expect(last()).toEqual(
    plan.itemPlace(unread as unknown as Parameters<typeof plan.itemPlace>[0]),
  );
  expect(last().href).toBe(unread.href);
  expect(markRead).toHaveBeenCalledWith([unread.eventKey]);

  const home = plan.hrefOf({ key: 'home', ws: NILE });
  await act(async () => panel!.onOpenRow({ key: 'gone' }));
  expect(last()).toEqual({
    key: 'home',
    ws: NILE,
    href: withQuery(home, 'item=gone'),
  });
  await act(async () => panel!.onOpenGroup('late'));
  expect(last()).toEqual({
    key: 'home',
    ws: NILE,
    href: withQuery(home, 'group=late'),
  });
  await act(async () => panel!.onOpenAll());
  expect(last()).toEqual({ key: 'home', ws: NILE, href: home });
  expect(markRead).toHaveBeenCalledTimes(1);
});

it('coach (before Today): group and "all" still go to Priorities', async () => {
  const plan = tpPlan('frame');
  await draw(plan, coachItems);
  const to = plan.hrefOf({ key: 'priorities', ws: NILE });
  await act(async () => panel!.onOpenGroup('late'));
  expect(last()).toEqual({
    key: 'priorities',
    ws: NILE,
    href: withQuery(to, 'group=late'),
  });
  await act(async () => panel!.onOpenAll());
  expect(last()).toEqual({ key: 'priorities', ws: NILE, href: to });
});
