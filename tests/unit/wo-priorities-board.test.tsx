/** @vitest-environment happy-dom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const address = vi.hoisted(() => ({ value: '' }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(address.value),
}));
vi.mock('../../components/po/deck/context', () => ({
  useDeckPage: () => ({ locale: 'en', dir: 'ltr' }),
  useDeckContext: () => null,
}));
import {
  usePriorities,
  type Priorities,
} from '../../components/po/priorities/context';
import {
  boardFrom,
  listHref,
  peopleFrom,
} from '../../components/po/priorities/owner/live-model';
import {
  forgetPlaces,
  OwnerBoard,
  type Board,
  type BoardPort,
} from '../../components/po/priorities/owner/store';
import type { Item } from '../../components/po/priorities/model';
import { readMarksChanged } from '../../lib/priorities/invalidate';

const WS = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const AT = '2026-12-27T10:00:00Z';
const asked = { ws: WS, locale: 'en' as const };
const who = (more: object) => ({
  id: 'client-1',
  ref: 'ref-1',
  name: 'Mariam Adel',
  event: 'event-1',
  at: AT,
  fresh: true,
  ...more,
});
const line = (kind: string, hands: string, more: object, person: object) => ({
  key: `${kind}:${hands === 'coach' ? COACH : hands}`,
  kind,
  hands,
  ...(hands === 'coach' ? { coach: COACH } : {}),
  n: 1,
  fresh: 1,
  since: AT,
  people: [who(person)],
  ...more,
});
const answer = (rows: object[]) => ({
  status: 'ok',
  as_of: '2026-12-29T10:00:00Z',
  today: '2026-12-29',
  unread: 1,
  coaches: [{ id: COACH, name: 'Nadine Farouk', look: null }],
  rows,
  asked: null,
});
const linkOf = (row: object) => {
  const item = boardFrom(answer([row]), asked)!.rows[0]!;
  const href =
    'rows' in item
      ? item.rows[0]!.href!
      : 'people' in item && item.kind !== 'smaller'
        ? item.people[0]!.href
        : '';
  return href.replace(WS, 'WS');
};

describe('what the database answers, as a board', () => {
  it('opens every kind at its exact record, with the way back', () => {
    const links = [
      line('registration', 'you', {}, {}),
      line('overdue', 'you', {}, { subscription_id: 'sub-1' }),
      line('checkin', 'coach', {}, {}),
      line('plan', 'coach', {}, { workout: false, nutrition: false }),
      line('plan', 'coach', {}, { workout: true, nutrition: false }),
      line('swap', 'you', {}, { says: 'Eggs?' }),
      line('ending', 'client', { days: {} }, {}),
      line('ended', 'client', {}, {}),
    ].map(linkOf);
    expect(links).toEqual([
      '/registration-approvals/client-1?workspace=WS&from=priority',
      '/payments/sub-1?workspace=WS&client=client-1&from=priority',
      '/clients/client-1?workspace=WS&tab=checkins&checkin=ref-1&from=priority',
      '/clients/client-1?workspace=WS&tab=workout&from=priority',
      '/clients/client-1?workspace=WS&tab=nutrition&from=priority',
      '/clients/client-1?workspace=WS&tab=nutrition&request=ref-1&from=priority',
      '/clients/client-1?workspace=WS&tab=subscription&from=priority',
      '/clients/client-1?workspace=WS&tab=subscription&from=priority',
    ]);
  });

  it('keeps two instalments of one client apart and says what is owed', () => {
    const [row] = boardFrom(
      answer([
        line(
          'overdue',
          'you',
          {
            n: 2,
            owed: [{ currency: 'EGP', minor: '30000' }],
            people: [
              who({
                ref: 'a',
                subscription_id: 's',
                minor: '10000',
                currency: 'EGP',
              }),
              who({
                ref: 'b',
                subscription_id: 's',
                minor: '20000',
                currency: 'EGP',
              }),
            ],
          },
          {},
        ),
      ]),
      asked,
    )!.rows;
    expect(
      row && 'rows' in row && row.rows.map((r) => [r.id, r.minor]),
    ).toEqual([
      ['a', '10000'],
      ['b', '20000'],
    ]);
    expect(row && 'owed' in row && row.owed).toEqual([
      { currency: 'EGP', minor: '30000' },
    ]);
  });

  it('puts the week on seven Cairo days, the last three urgent', () => {
    const [row] = boardFrom(
      answer([
        line(
          'ending',
          'client',
          { n: 3, days: { '2026-12-29': 1, '2027-01-01': 2 } },
          {},
        ),
      ]),
      asked,
    )!.rows;
    const days = row && 'days' in row ? row.days : [];
    expect(days.map((d) => d.n)).toEqual([1, 0, 0, 2, 0, 0, 0]);
    expect(days.map((d) => d.urgent)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('is no board when anything is not what was agreed', () => {
    expect(boardFrom({ status: 'not_permitted' }, asked)).toBeNull();
    expect(boardFrom(answer([line('dance', 'you', {}, {})]), asked)).toBeNull();
    expect(
      boardFrom(answer([line('plan', 'you', { n: -1 }, {})]), asked),
    ).toBeNull();
    expect(
      boardFrom(answer([line('plan', 'you', {}, { name: null })]), asked),
    ).toBeNull();
    expect(
      peopleFrom({ status: 'ok', people: 'x' }, 'plan:you', asked),
    ).toBeNull();
    expect(
      peopleFrom({ status: 'ok', people: [who({})] }, 'plan:you', asked),
    ).toHaveLength(1);
  });

  it('leads each row to its own list in this gym', () => {
    const at = (kind: string) => listHref({ kind } as Item, 'g').split('?');
    expect(at('checkin')[0]).toBe('/trainer-check-ins');
    expect(at('overdue')[0]).toBe('/payments');
    expect(at('ending')[1]).toBe('workspace=g&is=expiring&within=168');
    expect(
      listHref({ kind: 'plan', hands: 'coach', ws: COACH } as Item, 'g'),
    ).toBe(`/clients?workspace=g&by=${COACH}`);
  });
});

/* ------------------------------------------------------------ the board */
const NOW = Date.now();
const people = (names: string[]) =>
  names.map((name, i) => ({
    id: name,
    name,
    href: '#',
    event: `review:${name}`,
    at: NOW - (100 - i) * 86_400_000,
    fresh: true,
  }));
const board = (names: string[], more: Partial<Board> = {}): Board => ({
  asOf: NOW,
  coaches: [],
  fresh: names.length,
  rows: names.length
    ? [
        {
          key: 'checkin:you',
          kind: 'checkin',
          ws: 'you',
          hands: 'you',
          since: NOW,
          n: names.length,
          fresh: names.length,
          people: people(names),
        },
      ]
    : [],
  ...more,
});
const seen = { page: null as unknown as Priorities };
const keep = (now: Priorities) => {
  seen.page = now;
};
const Look = () => {
  keep(usePriorities());
  return null;
};
const names = () =>
  seen.page.items.flatMap((i) =>
    'people' in i && i.kind !== 'smaller' ? i.people.map((p) => p.name) : [],
  );
const calm = () =>
  act(async () => void (await new Promise((r) => setTimeout(r, 0))));

describe('the board of a gym’s owner', () => {
  let root: Root;
  let port: { [K in keyof BoardPort]: ReturnType<typeof vi.fn> };
  const show = async (first: Board | null) => {
    await act(async () =>
      root.render(
        <OwnerBoard ws={WS} first={first} port={port as unknown as BoardPort}>
          <Look />
        </OwnerBoard>,
      ),
    );
    await calm();
  };
  beforeEach(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.history.replaceState(null, '', '/priority?workspace=g');
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    address.value = '';
    forgetPlaces();
    root = createRoot(document.createElement('div'));
    port = {
      board: vi.fn(),
      people: vi.fn(),
      read: vi.fn(),
      hrefOf: vi.fn(() => '#'),
    };
  });
  afterEach(() => act(() => root.unmount()));

  it('draws what came with the page and asks for nothing', async () => {
    await show(board(['Mariam']));
    expect(names()).toEqual(['Mariam']);
    expect(port.board).not.toHaveBeenCalled();
  });

  it('asks again when something was marked in the bell of the same gym', async () => {
    await show({ ...board(['Mariam']), fresh: 24 });
    expect(seen.page.news!.n).toBe(24);
    port.board.mockResolvedValue({ ...board(['Mariam']), fresh: 0 });
    await act(async () => readMarksChanged('another-gym'));
    await calm();
    expect(port.board).not.toHaveBeenCalled();
    await act(async () => readMarksChanged(WS));
    await calm();
    expect(port.board).toHaveBeenCalledTimes(1);
    expect(seen.page.news!.n).toBe(0);
  });

  it('drops the late answer of an older search', async () => {
    const wait: Record<string, (b: Board) => void> = {};
    port.board.mockImplementation(
      ({ search }: { search: string }) =>
        new Promise((r) => (wait[search] = r)),
    );
    await show(board(['Mariam', 'Omar']));
    await act(async () => seen.page.find!.set('mar'));
    await act(async () => seen.page.find!.set('omar'));
    await act(async () => wait.omar!(board(['Omar'])));
    await act(async () => wait.mar!(board(['Mariam'])));
    expect(names()).toEqual(['Omar']);
    expect(window.location.search).toContain('q=omar');
  });

  it('never shows the old rows as the answer to a search that failed', async () => {
    port.board.mockResolvedValue(null);
    await show(board(['Mariam']));
    await act(async () => seen.page.find!.set('zara'));
    await calm();
    expect(seen.page.find!.failed).toBe(true);
    expect(names()).toEqual([]);
    await act(async () => seen.page.find!.set(''));
    expect(names()).toEqual(['Mariam']);
  });

  it('reads a card without settling anybody, and only once it is saved', async () => {
    port.read.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await show(board(['Mariam', 'Omar']));
    await act(async () => seen.page.seen('checkin:you'));
    await calm();
    expect(seen.page.news!.n).toBe(2);
    await act(async () => seen.page.seen('checkin:you'));
    await calm();
    expect(port.read).toHaveBeenLastCalledWith([
      'review:Mariam',
      'review:Omar',
    ]);
    expect(seen.page.news!.n).toBe(0);
    expect(names()).toEqual(['Mariam', 'Omar']);
  });

  it('stays unopened, without an error, when the connection drops while it is saved', async () => {
    const lost: unknown[] = [];
    const caught = (e: unknown) => void lost.push(e);
    process.on('unhandledRejection', caught);
    port.read.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await show(board(['Mariam', 'Omar']));
    await act(async () => seen.page.seen('checkin:you'));
    await calm();
    process.off('unhandledRejection', caught);
    expect(lost).toEqual([]);
    expect(seen.page.news!.n).toBe(2);
  });

  it('says so when it can’t be read, and keeps what is known when a refresh fails', async () => {
    port.board.mockResolvedValue(null);
    await show(null);
    expect(seen.page.status).toBe('failed');
    port.board.mockResolvedValue(board(['Mariam']));
    await act(async () => seen.page.retry());
    await calm();
    expect(seen.page.status).toBe('ready');
    port.board.mockResolvedValue(null);
    await act(async () => seen.page.retry());
    await calm();
    expect(seen.page.stale).toBe(true);
    expect(names()).toEqual(['Mariam']);
  });

  it('comes back to the same person, or to the next one when they were settled', async () => {
    await show(board(['Mariam', 'Omar', 'Salma']));
    const row = seen.page.items[0]!;
    await act(async () =>
      seen.page.leave!(row, { id: 'Omar', name: 'Omar' } as never),
    );
    await act(() => root.unmount());
    window.dispatchEvent(new PopStateEvent('popstate'));
    root = createRoot(document.createElement('div'));
    port.board.mockResolvedValue(board(['Mariam', 'Salma']));
    await show(board(['Mariam', 'Salma']));
    expect(seen.page.back).toEqual({
      key: 'checkin:you',
      id: 'Salma',
      settled: 'Omar',
    });
  });

  it('says when what an address names is gone', async () => {
    address.value = 'item=approval:x';
    port.board.mockResolvedValue(board(['Mariam'], { asked: null }));
    await show(board(['Mariam']));
    expect(port.board).toHaveBeenCalledWith(
      expect.objectContaining({ item: 'approval:x' }),
    );
    expect(seen.page.last?.alone).toBe(true);
    expect(seen.page.back ?? null).toBeNull();
  });
});
