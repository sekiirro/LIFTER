/** @vitest-environment jsdom */
/* The shared Clients list as a coach has it: what it asks for, over which address, and what stands in a row. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
/* Any of the owners' actions that is called is a fault, whatever it would have answered. */
const owners = vi.hoisted(() => ({ called: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav,
  usePathname: () => '/clients',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('next/link', () => ({
  /* What only Next understands never reaches the <a>. */
  default: ({
    children,
    ...props
  }: React.ComponentProps<'a'> & { prefetch?: boolean; scroll?: boolean }) => {
    delete props.prefetch;
    delete props.scroll;
    return createElement('a', props, children);
  },
}));
const refuse = vi.hoisted(
  () => (names: string[]) =>
    Object.fromEntries(
      names.map((n) => [
        n,
        async () => {
          owners.called.push(n);
          throw new Error(`${n} is the owners'`);
        },
      ]),
    ),
);
vi.mock('../../../app/(app)/clients/actions', () =>
  refuse([
    'openClientsAction',
    'clientRowsAction',
    'exportSelectedClientsAction',
    'loadClientsDirectoryAction',
    'loadClientFilterOptionsAction',
    'loadClientTrainerFacetsAction',
    'reassignClientTrainerAction',
    'saveClientTablePreferencesAction',
    'resetClientTablePreferencesAction',
  ]),
);
vi.mock('../../../app/(app)/po-clients', () =>
  refuse(['clientsCsvAction', 'countClientsAction']),
);
const keep = vi.hoisted(() => vi.fn(async () => ({ status: 'ok' })));
vi.mock('../../../app/(app)/coach-list-actions', () => ({
  keepCoachLayoutAction: keep,
  resetCoachLayoutAction: keep,
}));

import {
  CoachDirectory,
  CoachList,
} from '../../../components/tp/clients/CoachDirectory';
import {
  MOST,
  chosen,
  skip,
  useChosenPlace,
} from '../../../components/tp/clients/chosen';
import type { CoachRow } from '../../../components/tp/clients/rows';
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider';
import { EMPTY_FILTERS } from '../../../lib/client-directory/table-filters';
import { DEFAULT_SORT } from '../../../lib/client-directory/table-model';

const ME = '11111111-1111-4111-8111-111111111111',
  WS = '22222222-2222-4222-8222-222222222222';
const id = (n: number) =>
  `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const row = (n: number, more: Partial<CoachRow> = {}) =>
  ({
    clientId: id(n),
    workspaceId: WS,
    workspaceName: 'Gym',
    platformUsername: `user${n}`,
    telegramUsername: `telegram_${n}`,
    firstName: `Client${n}`,
    lastName: 'Adel',
    lifecycleState: 'active',
    effectiveExpiry: '2027-02-01T00:00:00Z',
    remainingSeconds: 1e6,
    elapsedSeconds: null,
    resumptionDate: null,
    packageVersionId: null,
    packageName: 'Gold',
    packageTierRank: 2,
    purchasedDuration: 90,
    responsibleTrainerName: null,
    isAssignedToMe: false,
    hasResponsibleTrainer: true,
    initialWorkoutDeliveredAt: null,
    initialNutritionDeliveredAt: null,
    joinedAt: '2026-01-01T00:00:00Z',
    urgency: 'HIGH',
    pendingActivation: false,
    urgencyKind: 'review',
    urgencyDueAt: '2027-01-01T00:00:00Z',
    urgencyRemainingSeconds: 3600,
    urgencySourceAssignmentId: null,
    urgencySourceSubmissionId: id(900 + n),
    phone: `+2010000000${n}`,
    ...more,
  }) as CoachRow;
const FIRST = [
  row(1, { isAssignedToMe: true }),
  row(2),
  row(3, { hasResponsibleTrainer: false, phone: null, telegramUsername: null }),
];
/* Every opening is a new one: with the same stamp the list would rightly come back as it was left. */
let stamp = 0;
const start = (rows = FIRST, total = 40) => ({
  rows,
  page: 0,
  total,
  start: null,
  after: total > rows.length ? 'c1' : null,
  facts: { today: '2026-12-31', now: 0, rows: {} },
  gone: null,
  stamp: ++stamp,
});
const address = (mine = false) => ({
  tokens: [],
  filters: { ...EMPTY_FILTERS, trainerIds: mine ? [ME] : [] },
  sort: DEFAULT_SORT,
  page: 0,
});

let host: HTMLElement, root: Root;
type Asked = { url: URL; q: Record<string, never> | null };
const asked: Asked[] = [];
let slow: ((answer: () => Response) => void) | null = null;
const answer = (n: number, page = 0, total = 40) =>
  Response.json({
    total,
    position: null,
    me: null,
    prev: null,
    next: null,
    cursors: [],
    opened: {
      page,
      start: page ? `c${page}` : null,
      after: (page + 1) * 15 < total ? `c${page + 1}` : null,
      rows: [{ ...row(n), phone: undefined }],
      phones: { [id(n)]: `+2010000000${n}` },
      months: {},
    },
  });
let answers: ((a: Asked) => Response | Promise<Response>) | null = null;

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
async function draw(node: React.ReactElement) {
  await act(async () =>
    root.render(<LocaleProvider initialLocale="en">{node}</LocaleProvider>),
  );
  await settle();
}
const list = (more: object = {}) =>
  createElement(CoachDirectory, {
    me: ME,
    ws: { id: WS, name: 'Gym' },
    address: address(),
    start: start(),
    options: { workspaces: [], packages: [], trainers: [], unassigned: 0 },
    preferences: null,
    ...more,
  } as React.ComponentProps<typeof CoachDirectory>);
const questions = () => asked.filter((a) => a.q);
const press = (el: Element | null | undefined) => {
  if (!el) throw new Error('nothing to press');
  return act(async () => (el as HTMLElement).click());
};
const button = (words: string) =>
  [...host.querySelectorAll('button')].find(
    (b) => b.textContent!.trim() === words,
  );

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', `/clients?workspace=${WS}`);
  sessionStorage.clear();
  asked.length = 0;
  owners.called.length = 0;
  answers = null;
  slow = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (to: string) => {
      const url = new URL(to, 'http://lifter.test'),
        q = url.searchParams.get('q'),
        one = { url, q: q ? JSON.parse(q) : null };
      asked.push(one);
      if (!one.q) return Response.json({ today: 'x', now: 0, rows: {} });
      return answers
        ? answers(one)
        : answer(7, Number(url.searchParams.get('page')));
    }),
  );
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  void slow;
});

describe('what the page asks', () => {
  it('goes to the coach’s door for a page, a search, a filter and Mine, and never to an owner’s action', async () => {
    await draw(list());
    expect(questions()).toHaveLength(0);

    await press(host.querySelector('.ct-pager button:last-of-type'));
    await settle();
    expect(questions().at(-1)!.url.searchParams.get('page')).toBe('1');

    await press(button('My clients'));
    await settle();
    expect(questions().at(-1)!.q).toMatchObject({
      filters: { trainerIds: [ME] },
    });
    expect(new URLSearchParams(window.location.search).getAll('by')).toEqual([
      ME,
    ]);

    await press(button('All clients'));
    await settle();
    expect(questions().at(-1)!.q).toMatchObject({ filters: {} });
    expect(window.location.search).not.toContain('by=');

    const field = host.querySelector<HTMLInputElement>('.ct-find input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(field, 'nada');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
    });
    await settle();
    expect(questions().at(-1)!.q).toMatchObject({ search_tokens: ['nada'] });

    expect(asked.every((a) => a.url.pathname === '/api/coach-clients')).toBe(
      true,
    );
    expect(asked.every((a) => a.url.searchParams.get('workspace') === WS)).toBe(
      true,
    );
    expect(owners.called).toEqual([]);
  });

  it('never lets an older answer replace a newer one', async () => {
    let old: (r: Response) => void = () => {};
    answers = (a) =>
      (a.q as unknown as { filters: { trainerIds?: string[] } }).filters
        .trainerIds
        ? new Promise<Response>((r) => (old = r))
        : answer(8);
    await draw(list());
    await press(button('My clients'));
    await press(button('All clients'));
    await settle();
    expect(host.textContent).toContain('Client8');
    await act(async () => old(answer(9)));
    await settle();
    expect(host.textContent).toContain('Client8');
    expect(host.textContent).not.toContain('Client9');
  });

  it('keeps the rows while the next answer is on its way, and says when it did not come', async () => {
    answers = () => new Promise(() => {});
    await draw(list());
    await press(button('My clients'));
    expect(host.querySelectorAll('.ct-body .ct-name')).toHaveLength(3);
    answers = () => new Response(null, { status: 503 });
    await press(button('All clients'));
    await settle();
    expect(host.querySelector('[data-testid="table-error"]')).not.toBeNull();
    expect(host.textContent).not.toContain('No clients');
  });

  it('fails without a port of its own instead of asking through the owners’', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      act(async () =>
        root.render(
          createElement(CoachList, {
            ws: { id: WS, name: 'Gym' },
            address: address(),
            start: start(),
            options: {
              workspaces: [],
              packages: [],
              trainers: [],
              unassigned: 0,
            },
            preferences: null,
          } as React.ComponentProps<typeof CoachList>),
        ),
      ),
    ).rejects.toThrow('needs its own port');
    quiet.mockRestore();
    expect(owners.called).toEqual([]);
  });
});

const rowsText = (n: number) =>
  host.querySelectorAll('.ct-body .ct-row')[n]!.textContent;
describe('the search', () => {
  const type = async (text: string) => {
    const field = host.querySelector<HTMLInputElement>('.ct-find input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
    });
    await settle();
  };
  const ranked = () => questions().at(-1)!.url.searchParams.get('ranked');
  const order = () => host.querySelector('.cx-order')!.textContent;
  const waiting = () =>
    host.querySelector('[data-col="urgency"][role="columnheader"]')!;

  it('puts the best match first and says so, until an order is chosen by hand', async () => {
    await draw(list());
    expect(
      host.querySelector('.ct-find input')!.getAttribute('placeholder'),
    ).toBe('Name, phone or Telegram');
    expect(order()).toBe('Waiting longest first');
    await type('nada');
    expect(ranked()).toBeNull();
    expect(order()).toBe('Best match first');
    expect(waiting().getAttribute('aria-sort')).toBe('none');

    await press(waiting().querySelector('.ct-sort'));
    await settle();
    expect(ranked()).toBe('0');
    expect(questions().at(-1)!.q).toMatchObject({
      sort: { field: 'urgency', direction: 'asc' },
    });
    expect(order()).toBe('Waiting longest first');
    expect(waiting().getAttribute('aria-sort')).toBe('ascending');
    expect(window.location.search).toContain('sort=urgency');
    expect(
      new URLSearchParams(
        new URL(
          host.querySelector<HTMLAnchorElement>('.ct-body .ct-name')!.href,
        ).searchParams.get('list')!,
      ).get('sort'),
    ).toBe('urgency');
  });
  it('goes back to the usual order when the words go', async () => {
    await draw(list());
    await type('nada');
    await type('');
    expect(order()).toBe('Waiting longest first');
    expect(waiting().getAttribute('aria-sort')).toBe('ascending');
    expect(window.location.search).not.toContain('sort=');
  });
  it('takes a handle that has only just begun for no question', async () => {
    await draw(list());
    for (const text of [
      '@',
      't.me/',
      'https://t.me/@',
      'https://t.me/?x=1',
      'https://',
      '\u200f',
    ]) {
      await type(text);
      expect(order()).toBe('Waiting longest first');
    }
    expect(questions()).toHaveLength(0);
    expect(window.location.search).not.toContain('q=');
    await type('@m');
    expect(questions()).toHaveLength(1);
  });
  it('sends what was typed as one entry, whole', async () => {
    await draw(list());
    await type('010 1234-5678');
    expect(questions().at(-1)!.q).toMatchObject({
      search_tokens: ['010 1234-5678'],
    });
    expect(
      host.querySelector<HTMLInputElement>('.ct-find input')!.maxLength,
    ).toBe(100);
  });
  it('names no address in the hint or in an empty answer', async () => {
    answers = () =>
      Response.json({
        total: 0,
        position: null,
        me: null,
        prev: null,
        next: null,
        cursors: [],
        opened: {
          page: 0,
          start: null,
          after: null,
          rows: [],
          phones: {},
          months: {},
        },
      });
    await draw(list());
    await type('somebody@example.test');
    expect(host.textContent).not.toMatch(/e-?mail/i);
    expect(host.querySelector('.ct-state')).not.toBeNull();
  });
});

describe('a letter that is still being put together', () => {
  const compose = async (letters: string[]) => {
    const field = host.querySelector<HTMLInputElement>('.ct-find input')!,
      write = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!;
    const send = (event: Event) =>
      act(async () => {
        field.dispatchEvent(event);
        await new Promise((r) => setTimeout(r, 300));
      });
    await send(new Event('compositionstart', { bubbles: true }));
    for (const text of letters) {
      write.call(field, text);
      await send(new Event('input', { bubbles: true }));
    }
    const during = field.value;
    return {
      during,
      end: () => send(new Event('compositionend', { bubbles: true })),
    };
  };
  it('is no question at a coach’s list until it is whole', async () => {
    await draw(list());
    const typing = await compose(['م', 'من', 'منى']);
    expect(typing.during).toBe('منى');
    expect(questions()).toHaveLength(0);
    await typing.end();
    await settle();
    expect(questions()).toHaveLength(1);
    expect(questions()[0]!.q).toMatchObject({ search_tokens: ['منى'] });
  });
  it('changes nothing for an owner: the same field, the same questions, no word about ranks', async () => {
    const open = vi.fn(async (...sent: unknown[]) => {
      void sent;
      return {
        status: 'ok' as const,
        total: 40,
        page: 0,
        start: null,
        after: 'c1',
        rows: FIRST,
      };
    });
    const { ListPortContext, GYM } =
      await import('../../../components/clients-table/port');
    const { Directory } =
      await import('../../../components/po/clients/Directory');
    await draw(
      createElement(
        ListPortContext,
        { value: { ...GYM, open, facts: async () => null } as never },
        createElement(Directory, {
          ws: { id: WS, name: 'Gym' },
          address: address(),
          start: start(),
          options: {
            workspaces: [],
            packages: [],
            trainers: [],
            unassigned: 0,
          },
          preferences: null,
        } as React.ComponentProps<typeof Directory>),
      ),
    );
    const field = host.querySelector<HTMLInputElement>('.ct-find input')!;
    expect(field.placeholder).toBe('Name or username');
    expect(field.hasAttribute('maxlength')).toBe(false);
    await compose(['م', 'من']);
    await settle();
    expect(open.mock.calls.map(([q]) => q)).toEqual(
      ['م', 'من'].map((word) => ({
        workspaceId: WS,
        searchTokens: [word],
        filters: {},
        sort: DEFAULT_SORT,
        page: { limit: 15, cursor: null },
      })),
    );
    expect(host.querySelector('.cx-order')!.textContent).toBe(
      'Waiting longest first',
    );
    expect(window.location.search).not.toContain('sort=');
  });
});

describe('ticked clients', () => {
  const box = (n: number) =>
    host.querySelectorAll('.ct-body [role=checkbox]')[n];
  it('opens them one by one in the order of the list, names nobody in the address and keeps the ticks', async () => {
    await draw(list());
    expect(button('Open')).toBeUndefined();
    await press(box(2));
    expect(button('Open')).toBeDefined();
    await press(box(0));
    expect(rowsText(0)).toBeTruthy();
    await press(button('Open one by one'));
    const to = new URL(nav.push.mock.calls.at(-1)![0], 'http://lifter.test');
    expect(to.pathname).toBe(`/clients/${id(1)}`);
    expect(
      new URLSearchParams(to.searchParams.get('list')!).get('picked'),
    ).toBe('1');
    expect(to.search).not.toContain(id(3));
    expect(to.search).not.toContain('Client');
    expect(JSON.parse(sessionStorage.getItem('clients:chosen')!)).toEqual([
      [id(1), WS],
      [id(3), WS],
    ]);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('Adel');
    expect(JSON.parse(sessionStorage.getItem('clients:ticked')!)).toHaveLength(
      2,
    );
    expect(owners.called).toEqual([]);
  });
  it('are walked in the file among themselves, and somebody who cannot be opened any more is passed over', async () => {
    chosen('en').keep(
      [1, 2, 3].map((n) => ({ id: id(n), name: `N${n}`, ws: WS })),
    );
    let at: ReturnType<typeof useChosenPlace> = null;
    const Probe = ({ who, on }: { who: number; on: string }) => {
      at = useChosenPlace(on, id(who), null);
      return null;
    };
    await draw(createElement(Probe, { key: 1, who: 2, on: 'picked=1' }));
    expect(at).toMatchObject({
      chosen: true,
      position: 2,
      total: 3,
      prev: { id: id(1), name: 'N1' },
      next: { id: id(3), name: 'N3' },
    });
    await draw(createElement(Probe, { key: 2, who: 2, on: 'workspace=x' }));
    expect(at).toBeNull();
    expect(skip(id(2))).toEqual([id(3), WS]);
    expect(skip(id(3))).toEqual([id(1), WS]);
    expect(skip(id(1))).toBeNull();
    expect(skip(id(9))).toBeNull();
  });
  it('says how many it takes', () => {
    const many = Array.from({ length: MOST + 5 }, (_, n) => ({
      id: id(n),
      name: '',
      ws: WS,
    }));
    chosen('en').keep(many);
    expect(JSON.parse(sessionStorage.getItem('clients:chosen')!)).toHaveLength(
      MOST,
    );
    expect(chosen('en').label(MOST + 5)).toContain(String(MOST));
  });
});

describe('what stands in it', () => {
  it('has the owners’ columns, in the owners’ order', async () => {
    await draw(list());
    expect(
      [...host.querySelectorAll<HTMLElement>('.ct-hcell')].map(
        (x) => x.dataset.col,
      ),
    ).toEqual(['client', 'urgency', 'status', 'expiry', 'trainer', 'actions']);
  });

  it('marks the coach’s own clients in words as well, in the order they came', async () => {
    await draw(list());
    const names = [...host.querySelectorAll('.ct-body .ct-name')].map(
      (x) => x.textContent,
    );
    expect(names).toEqual(['Client1 Adel', 'Client2 Adel', 'Client3 Adel']);
    const rows = [...host.querySelectorAll('.ct-body .ct-row')];
    expect(rows[0]!.textContent).toContain('Your client');
    expect(rows[1]!.textContent).not.toContain('Your client');
    expect(rows[1]!.textContent).not.toContain('No coach');
    expect(rows[2]!.textContent).toContain('No coach');
  });

  it('gives the number to copy and Telegram to open, where there is one', async () => {
    await draw(list());
    const rows = [...host.querySelectorAll('.ct-body .ct-row')],
      ways = (n: number) => [...rows[n]!.querySelectorAll('.tpc-way')];
    expect(ways(1)).toHaveLength(2);
    expect(ways(1)[0]!.getAttribute('aria-label')).toBe(
      'Copy Client2 Adel’s phone number',
    );
    expect(ways(1)[1]!.getAttribute('href')).toBe('https://t.me/telegram_2');
    expect(ways(1)[1]!.getAttribute('rel')).toBe('noopener noreferrer');
    expect(ways(1)[1]!.getAttribute('target')).toBe('_blank');
    expect(ways(2)).toEqual([]);
    expect(host.innerHTML).not.toContain('tel:');
  });

  it('copies the whole number once and opens, ticks and dials nothing', async () => {
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: write },
    });
    await draw(list());
    const way = host.querySelectorAll('.ct-body .tpc-way')[0]!;
    await press(way);
    await settle();
    expect(write.mock.calls).toEqual([['+20100000001']]);
    expect(way.hasAttribute('data-done')).toBe(true);
    expect(way.closest('.tpc-reach')!.textContent).toContain('is copied');
    expect(nav.push).not.toHaveBeenCalled();
    expect(host.querySelector('.ct-row[data-selected="true"]')).toBeNull();
  });

  it.each([
    [
      'refuses',
      { writeText: vi.fn(async () => Promise.reject(new Error('no'))) },
    ],
    ['is missing', undefined],
  ])(
    'shows the number to take by hand when the clipboard %s, and never says it was copied',
    async (_, clipboard) => {
      vi.stubGlobal('navigator', { ...navigator, clipboard });
      await draw(list());
      const way = host.querySelectorAll('.ct-body .tpc-way')[0]!;
      await press(way);
      await settle();
      const field =
        document.querySelector<HTMLInputElement>('.tpc-number input')!;
      expect(field.value).toBe('+20100000001');
      expect(field.readOnly).toBe(true);
      expect(way.hasAttribute('data-done')).toBe(false);
      expect(document.body.textContent).not.toContain('is copied');
    },
  );

  it('says how long the package was bought for, from the row alone', async () => {
    await draw(
      list({
        start: start([
          row(1, { purchasedDuration: 90, purchasedMonths: 3 }),
          row(2, { purchasedDuration: 90 }),
          row(3, { purchasedDuration: 60 }),
          row(4, { purchasedDuration: 45 }),
          row(5, { purchasedDuration: null }),
        ]),
      }),
    );
    expect(
      [...host.querySelectorAll('.tpc-pack')].map((x) =>
        x.getAttribute('aria-label'),
      ),
    ).toEqual([
      'Gold, 3 months',
      'Gold, 90 days',
      'Gold, 60 days',
      'Gold, 45 days',
      'Gold',
    ]);
    const before = asked.length;
    await press(host.querySelector('.tpc-pack'));
    expect(asked).toHaveLength(before);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('has no adding, no file to take out and no other coach', async () => {
    await draw(list());
    expect(host.querySelector('a[href*="/clients/add"]')).toBeNull();
    expect(host.textContent).not.toMatch(/Add client|Import|Export/);
    expect(rowsText(1)).toContain('Another coach');
    await press(host.querySelector('.ct-head [role=checkbox]'));
    expect(document.body.textContent).not.toMatch(/Export|CSV/);
    await press(host.querySelector('.ct-body .ct-action'));
    expect(document.body.textContent).toContain('Workout');
    expect(document.body.textContent).not.toContain('Export');
  });

  it('tells a coach without clients so, and leads back to everybody', async () => {
    answers = () =>
      Response.json({
        total: 0,
        position: null,
        me: null,
        prev: null,
        next: null,
        cursors: [],
        opened: {
          page: 0,
          start: null,
          after: null,
          rows: [],
          phones: {},
          months: {},
        },
      });
    await draw(list());
    await press(button('My clients'));
    await settle();
    expect(host.textContent).toContain('You have no clients in this gym yet');
    answers = null;
    await press(button('Show all clients'));
    await settle();
    expect(host.textContent).toContain('Client7');
  });

  it('says nothing about adding in a gym without clients', async () => {
    await draw(list({ start: start([], 0) }));
    expect(host.textContent).toContain(
      'They appear here once the gym adds them.',
    );
    expect(host.textContent).not.toMatch(/by hand|CSV|Add/);
  });
});
