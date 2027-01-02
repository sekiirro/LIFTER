/** @vitest-environment jsdom */
/* The shared leaderboard as a coach has it: published months, places with a name, and never a reason or a hint that somebody is missing. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
const page = vi.hoisted(() => ({ locale: 'en' as 'ar' | 'en' }));
vi.mock('../../../components/po/deck/context', () => ({
  useDeckPage: () => ({ locale: page.locale }),
  useDeckContext: () => null,
}));

import { boardFrom } from '../../../components/tp/board/month';
import { CoachBoard } from '../../../components/tp/board/CoachBoard';
import { boardWords } from '../../../components/tp/board/words';
import { Board } from '../../../components/wo/coaches/board/Board';
import { wordsFor } from '../../../components/wo/coaches/words';
import {
  rankingFrom,
  type Ranking,
} from '../../../lib/trainer-portal/coach-reads';

const WS = '22222222-2222-4222-8222-222222222222';
const place = (n: number) => ({ n, name: `person_${n}`, drawing: null });
const month = (
  from: number,
  to: number,
  named: number,
  more: Record<string, unknown> = {},
): Ranking => ({
  status: 'ok',
  month: '2026-11',
  months: ['2026-11', '2026-10'],
  current: true,
  named,
  places: Array.from({ length: to - from + 1 }, (_, i) => place(from + i)),
  next: to < named ? to : null,
  ...more,
});

let box: HTMLElement, root: Root;
const asked: URL[] = [];
let answers: (u: URL) => unknown = () => null;
/** The end of the list coming into sight, as often as something still watches for it. */
const sight = new Set<() => void>();
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  page.locale = 'en';
  asked.length = 0;
  answers = () => null;
  window.history.replaceState(null, '', '/workspace-leaderboard');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      hit: () => void;
      constructor(on: (x: { isIntersecting: boolean }[]) => void) {
        this.hit = () => on([{ isIntersecting: true }]);
      }
      observe() {
        sight.add(this.hit);
      }
      disconnect() {
        sight.delete(this.hit);
      }
    },
  );
  sight.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  Element.prototype.scrollBy = () => {};
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (to: string) => {
      const u = new URL(to, 'http://x');
      /* The figures of the drawings are a file of the page's own. */
      if (!u.pathname.startsWith('/api/'))
        return new Response('', { status: 404 });
      asked.push(u);
      const got = answers(u);
      return new Response(JSON.stringify(got), { status: got ? 200 : 503 });
    }),
  );
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});
const open = async (first: Ranking | 'denied' | null) => {
  const given = Promise.resolve(first);
  await act(async () => {
    root.render(createElement(CoachBoard, { ws: WS, first: given }));
  });
};
const press = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => (el as HTMLElement).click());
};

describe('the answer', () => {
  it('keeps the numbers and names it is sent, and adds no reason and nobody missing', () => {
    const got = boardFrom(month(61, 90, 90), 60);
    expect(got).toMatchObject({
      status: 'ok',
      month: { named: 90, total: 90 },
    });
    const m = (got as { month: Record<string, unknown> }).month;
    expect(m).not.toHaveProperty('out');
    expect(m).not.toHaveProperty('hidden');
    const rows = m.rows as { n: number; key: string; how: null }[];
    expect(rows[0]).toMatchObject({ n: 61, key: '2026-11-60', how: null });
  });
  it('has no place for a reason even if one were sent', () => {
    const got = rankingFrom({
      ...month(1, 2, 2),
      total: 9,
      hidden: 7,
      out: [{ why: 'overdue' }],
      places: [{ ...place(1), rule: 'score' }, place(2)],
    });
    expect(JSON.stringify(got)).not.toMatch(/overdue|hidden|total|rule|score/);
  });
});

describe('an order that changes while it is read', () => {
  /* The database numbers the names shown at that moment, a page at a time. */
  const names = (n: number) =>
    Array.from({ length: n }, (_, i) => `person_${i + 1}`);
  const page = (order: string[], after: number): Ranking => ({
    status: 'ok',
    month: '2026-11',
    months: ['2026-11'],
    current: true,
    named: order.length,
    places: order
      .slice(after, after + 60)
      .map((name, i) => ({ n: after + i + 1, name, drawing: null })),
    next: order.length > after + 60 ? after + 60 : null,
  });
  /** Scrolls until nothing watches for the end any more. */
  const toTheEnd = async () => {
    let turns = 0;
    while (sight.size && turns < 20) {
      turns += 1;
      await act(async () => {
        [...sight].forEach((hit) => hit());
        await new Promise((r) => setTimeout(r, 0));
      });
    }
    return turns;
  };
  const shown = () =>
    [...box.querySelectorAll('.glb-rows li')].map(
      (li) => li.querySelector('bdi')!.textContent,
    );
  const numbers = () =>
    [...box.querySelectorAll('.glb-rows li b')].map((b) =>
      Number(b.textContent!.replace(/\D/g, '')),
    );
  const before = names(130);
  it.each([
    ['stays the same', before],
    ['grows', ['newcomer', ...before]],
    ['shrinks', before.filter((x) => x !== 'person_10')],
    [
      'loses one and gains one',
      ['newcomer', ...before.filter((x) => x !== 'person_100')],
    ],
    ['shrinks to the page that is here', before.slice(0, 60)],
    ['shrinks to less than the page that is here', before.slice(0, 40)],
  ])(
    '%s: everybody once, numbers without a gap, and an end',
    async (_, now) => {
      answers = (u) => page(now, Number(u.searchParams.get('after') ?? 0));
      await open(page(before, 0));
      expect(await toTheEnd()).toBeLessThan(10);
      expect(shown()).toEqual(now.slice(3));
      expect(numbers()).toEqual(now.slice(3).map((_x, i) => i + 4));
      expect(box.querySelector('.glb-end')).toBeNull();
    },
  );
  it('whoever was chosen stays chosen at their new place', async () => {
    const now = ['newcomer', ...before];
    answers = (u) => page(now, Number(u.searchParams.get('after') ?? 0));
    await open(page(before, 0));
    await press(box.querySelector('[data-row="2026-11-19"]'));
    expect(window.location.search).toContain('place=20');
    await toTheEnd();
    expect(window.location.search).toContain('place=21');
    expect(box.querySelector('.gar-say')?.textContent).toBe(
      wordsFor('en').place(21),
    );
  });
  it('far down, everything that was there is there again, and so is the person chosen there', async () => {
    const long = names(300);
    let now = long;
    answers = (u) => page(now, Number(u.searchParams.get('after') ?? 0));
    await open(page(long, 0));
    const once = () =>
      act(async () => {
        [...sight].forEach((hit) => hit());
        await new Promise((r) => setTimeout(r, 0));
      });
    await once();
    await once();
    expect(shown()).toHaveLength(177);
    await press(box.querySelector('[data-row="2026-11-149"]'));
    expect(window.location.search).toContain('place=150');
    now = ['newcomer', ...long];
    await once();
    expect(shown().slice(0, 177)).toEqual(now.slice(3, 180));
    expect(window.location.search).toContain('place=151');
    expect(box.querySelector('.gar-say')?.textContent).toBe(
      wordsFor('en').place(151),
    );
  });
  it('an order that never stands still keeps what is here and offers another try', async () => {
    let n = 0;
    answers = (u) => page(names(++n), Number(u.searchParams.get('after') ?? 0));
    const once = () =>
      act(async () => {
        [...sight].forEach((hit) => hit());
        await new Promise((r) => setTimeout(r, 0));
      });
    /* Two pages stand here before it begins to move. */
    n = 130;
    const still = answers;
    answers = (u) => page(before, Number(u.searchParams.get('after') ?? 0));
    await open(page(before, 0));
    await once();
    expect(shown()).toHaveLength(117);
    answers = still;
    asked.length = 0;
    await once();
    expect(shown()).toHaveLength(117);
    /* The next page, and one new start: its first page and the one that no longer fits. */
    expect(asked).toHaveLength(3);
    expect(box.querySelector('.glb-end [role="alert"]')).toBeTruthy();
  });
  it('while it is read again, what is here stays; if that fails it stays too, and says so', async () => {
    let letGo: (x: unknown) => void = () => {};
    const now = ['newcomer', ...before];
    await open(page(before, 0));
    vi.stubGlobal('fetch', (to: string) => {
      const after = Number(
        new URL(to, 'http://x').searchParams.get('after') ?? 0,
      );
      return after
        ? Promise.resolve(new Response(JSON.stringify(page(now, after))))
        : new Promise((done) => {
            letGo = () => done(new Response('null', { status: 503 }));
          });
    });
    await act(async () => {
      [...sight].forEach((hit) => hit());
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(shown()).toEqual(before.slice(3, 60));
    await act(async () => {
      letGo(null);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(shown()).toEqual(before.slice(3, 60));
    expect(box.querySelector('.glb-end [role="alert"]')).toBeTruthy();
  });
  it('neither the finger nor the page is moved', async () => {
    const now = ['newcomer', ...before];
    await open(page(before, 0));
    const at = box.querySelector<HTMLElement>('[data-row="2026-11-30"]')!;
    at.focus();
    const list = box.querySelector('.glb-scroll')!;
    list.scrollTop = 700;
    const moves = vi.fn();
    Element.prototype.scrollBy = moves;
    Element.prototype.scrollIntoView = moves;
    answers = (u) => page(now, Number(u.searchParams.get('after') ?? 0));
    await toTheEnd();
    expect(shown()).toEqual(now.slice(3));
    expect(document.activeElement).toBe(at);
    expect(box.querySelector('.glb-scroll')).toBe(list);
    expect(list.scrollTop).toBe(700);
    expect(moves).not.toHaveBeenCalled();
  });
  it('an owner’s order that did not change is asked for as before, once a page', async () => {
    /* Every ninth place is held by somebody who is not shown. */
    const rows = Array.from({ length: 130 }, (_, i) => ({
      key: `2026-11-${i}`,
      name: i % 9 === 8 ? null : `person_${i}`,
      n: i % 9 === 8 ? null : i + 1 - Math.floor(i / 9),
      drawing: null,
      how: null,
    }));
    const month = (after: number) => ({
      status: 'ok' as const,
      month: {
        month: '2026-11',
        months: ['2026-11'],
        current: true,
        total: 130,
        named: 116,
        rows: rows.slice(after, after + 60),
        out: [],
        hidden: 0,
      },
    });
    const port = vi.fn(async (_month: string, after: number) => month(after));
    await act(async () => {
      root.render(
        createElement(Board, {
          first: month(0),
          port,
          again: async () => null,
          at: () => '/workspace-leaderboard',
        }),
      );
    });
    await toTheEnd();
    expect(port.mock.calls).toEqual([
      ['2026-11', 60],
      ['2026-11', 120],
    ]);
    expect(box.querySelectorAll('.glb-rows li')).toHaveLength(127);
  });
  it('two people with one name do not make it read for ever', async () => {
    const twins = before.with(99, 'person_5');
    answers = (u) => page(twins, Number(u.searchParams.get('after') ?? 0));
    await open(page(twins, 0));
    expect(await toTheEnd()).toBeLessThan(10);
    expect(shown()).toHaveLength(127);
  });
});

describe('the page', () => {
  it.each(['en', 'ar'] as const)(
    'in %s offers and explains no reason, standing or pressed',
    async (locale) => {
      page.locale = locale;
      const t = wordsFor(locale);
      await open(month(1, 9, 9));
      const never = [
        t.ask,
        t.askHint,
        t.notSaid,
        t.hiddenRow,
        t.hiddenWhy,
        t.last,
        t.outT,
        t.whyPlace(5),
      ];
      const clean = () =>
        never.filter((x) => (box.textContent ?? '').includes(x));
      expect(box.querySelectorAll('.glb-rows li')).toHaveLength(6);
      expect(clean()).toEqual([]);
      await press(box.querySelector('[data-row="2026-11-4"]'));
      expect(box.querySelector('.gar-say')?.textContent).toBe(t.place(5));
      expect(window.location.search).toContain('place=5');
      expect(clean()).toEqual([]);
      await press(box.querySelector('[data-row="2026-11-8"]'));
      expect(clean()).toEqual([]);
    },
  );
  it('asks T02-B’s address for another month', async () => {
    answers = () => month(1, 4, 4, { month: '2026-10', current: false });
    await open(month(1, 9, 9));
    await press(box.querySelector('.glb-months button'));
    expect(asked.map((u) => u.pathname)).toEqual(['/api/coach-ranking']);
    expect(Object.fromEntries(asked[0]!.searchParams)).toEqual({
      workspace: WS,
      month: '2026-10',
    });
    expect(window.location.search).toContain('month=2026-10');
  });
  it('a month without names says that, keeps the other months, and counts nobody', async () => {
    await open(month(1, 0, 0));
    expect(box.querySelector('h2')?.textContent).toBe(
      boardWords(false).noNames,
    );
    expect(box.querySelectorAll('.glb-months button')).toHaveLength(2);
    expect(box.querySelector('.gva-say p')).toBeNull();
  });
  it('nothing published: the coach’s own sentence, without a why', async () => {
    await open({ status: 'empty' });
    expect(box.textContent).toContain(boardWords(false).noMonthWhy);
    expect(box.textContent).not.toContain(wordsFor('en').noMonthWhy);
  });
  it('a failed read says so and can be tried again', async () => {
    answers = () => month(1, 3, 3);
    await open(null);
    expect(box.querySelector('[role="alert"]')).toBeTruthy();
    await press(box.querySelector('.gec-do'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(box.querySelector('.gar-stage')).toBeTruthy();
  });
  it('refused: nothing to try again', async () => {
    await open('denied');
    expect(box.textContent).toContain(wordsFor('en').noAccess);
    expect(box.querySelector('.gec-do')).toBeNull();
  });
});
