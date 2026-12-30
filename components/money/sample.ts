/**
 * Invented money for the sample pages only. It starts from single payments, so every total is the sum of things that can be
 * opened. The days of the busy gym add up exactly as on the sample of the first page.
 */
import {
  sumsOf,
  type Back,
  type Cell,
  type Money,
  type Month,
  type Open,
  type Owed,
  type Pack,
  type Pay,
  type OpenKind,
  type OpenPage,
  type Plan,
  type Upgrade,
} from './model';
import type { PayPage } from './book';
import { unbroken } from '../../lib/owner-money/shape';

export const CASES = ['busy', 'normal', 'odd', 'quiet'] as const;
export type Case = (typeof CASES)[number];
export const GYMS = {
  nile: { id: 'ws-nile', name: 'Nile Strength Club', color: '#0071E3' },
  helio: {
    id: 'ws-helio',
    name: 'Nile Strength Club Heliopolis',
    color: '#E8590C',
  },
  nour: { id: 'ws-nour', name: 'ستوديو نور', color: '#1F7A4D' },
  /** Everything that seldom happens, in one month. */
  odd: {
    id: 'ws-odd',
    name: 'Alexandria Performance & Rehabilitation Center',
    color: '#1F7A4D',
  },
  /** Nothing came in this month; and the gym has not chosen a colour. */
  quiet: { id: 'ws-quiet', name: 'Zamalek Studio', color: null },
} as const;
const TODAY = '2026-12-28';
const at = (by: number) =>
  new Date(Date.parse(TODAY) + by * 864e5).toISOString().slice(0, 10);

const PACKS: Pack[] = [
  { id: 'k1', name: unbroken('Year-round · Level 3 · 180 days') },
  { id: 'k0', name: unbroken('Year-round · Level 2 · 90 days') },
  { id: 'k2', name: unbroken('Egypt · Level 1 · 30 days') },
  { id: 'k4', name: unbroken('Online · Level 1 · 90 days') },
  { id: 'k5', name: unbroken('Egypt · Level 2 · 60 days') },
  { id: 'k3', name: unbroken('Ramadan · Level 2 · 30 days') },
];
export const packName = (id: string) =>
  PACKS.find((p) => p.id === id)?.name ?? '';
/** What a payment for each package can be: the amount in pounds, how often, and which payment of how many. */
const PRICES: [string, number, number, (readonly [number, number])?][] = [
  ['k1', 5040, 4],
  ['k1', 3360, 9, [1, 2]],
  ['k1', 1680, 13, [2, 3]],
  ['k0', 2520, 14],
  ['k0', 1260, 12, [2, 2]],
  ['k0', 840, 9, [2, 3]],
  ['k2', 1500, 17],
  ['k2', 750, 6, [2, 2]],
  ['k4', 1680, 12],
  ['k4', 840, 8, [1, 2]],
  ['k5', 1260, 9],
  ['k5', 420, 7, [2, 3]],
  ['k3', 840, 10],
  ['k3', 210, 1, [4, 4]],
  ['k2', 350, 1, [4, 4]],
  ['k5', 50, 0, [3, 3]],
  ['k2', 500, 1, [3, 3]],
];
const NAMES = [
  'مريم عادل',
  'Omar Khaled',
  'يوسف حسن إبراهيم',
  'Nour Hassan',
  'سلمى عادل',
  'Tarek Mansour',
  'حبيبة طارق',
  'Laila Mostafa',
  'أحمد محمود السيد',
  'Hana Refaat',
  'نور أحمد عبد الله',
  'Karim Adel',
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
  'Omar Samy',
  'ندى شريف',
  'Mahmoud Sabry',
  'Farida Nassar',
  'زياد رجب',
  'Mostafa Ragab',
  'آية سمير',
  'Youssef Fouad',
  'هدى عبد الحميد',
  'Ali Sherif',
];
function dice(seed: number) {
  let h = seed >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The first page's own invented month (components/home/day/samples.ts), so both pages tell the same days. */
function invent(
  total: number,
  n: number,
  first: number,
  seed: number,
  part = 1,
) {
  const r = dice(seed);
  const w = Array.from({ length: n }, (_, i) => {
    const day = (first + i) % 7;
    const mood = day === 5 ? 0.22 : day === 6 ? 1.35 : day === 0 ? 1.25 : 0.9;
    const rush = i < 4 ? 1.9 - i * 0.2 : i > n - 5 && part === 1 ? 1.25 : 1;
    return mood * rush * (0.55 + r() * 0.9) * (i === n - 1 ? part : 1);
  });
  const all = w.reduce((a, b) => a + b, 0);
  const out = w.map((x) => Math.round((x / all) * (total / 5000)) * 5000);
  out[1]! += total - out.reduce((a, b) => a + b, 0);
  return out;
}
/** Payments that add up to exactly this many pounds. */
function fill(pounds: number, r: () => number) {
  const out: number[] = [];
  const all = PRICES.reduce((a, p) => a + p[2], 0);
  const pick = () => {
    let x = r() * all;
    return PRICES.findIndex((p) => (x -= p[2]) < 0);
  };
  let left = pounds;
  while (left > 9000) {
    const k = pick();
    if (k < 0) continue;
    out.push(k);
    left -= PRICES[k]![1];
  }
  /* The rest exactly, with as few payments as possible. */
  const n = left / 10;
  const best = new Array<number>(n + 1).fill(Infinity);
  const last = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let v = 1; v <= n; v++)
    PRICES.forEach(([, price], k) => {
      const w = price / 10;
      const cost = price === 50 ? 9 : 1;
      if (w <= v && best[v - w]! + cost < best[v]!) {
        best[v] = best[v - w]! + cost;
        last[v] = k;
      }
    });
  for (let v = n; v > 0; v -= PRICES[last[v]!]![1] / 10) out.push(last[v]!);
  return out;
}
type Gone = Omit<Back, 'fee'> & { id: string; client: string };
type Made = { month: Month; pays: Pay[]; gone: Pay[] };
function make(
  name: string,
  length: number,
  days: number[],
  backs: Gone[],
  seed: number,
  rest: Pick<Month, 'before' | 'unrated' | 'scale'>,
): Made {
  const r = dice(seed);
  const pays: Pay[] = [];
  days.forEach((net, i) => {
    const gone = backs
      .filter((b) => b.day === i + 1)
      .reduce((a, b) => a + b.minor, 0);
    for (const k of fill((net + gone) / 100, r)) {
      const [pack, price, , part] = PRICES[k]!;
      const n = pays.length;
      pays.push({
        id: `m${n}`,
        who: `${name}~m${n}`,
        day: i + 1,
        pack,
        packName: packName(pack),
        minor: price * 100,
        fee: price * 10,
        client: NAMES[(n * 7 + 3) % NAMES.length]!,
        ...(part ? { part } : {}),
      });
    }
  });
  const cells = new Map<string, Cell>();
  for (const p of pays) {
    const key = `${p.day}|${p.pack}`;
    const c = cells.get(key) ?? { day: p.day, pack: p.pack, paid: 0, fee: 0 };
    c.paid += p.minor;
    c.fee += p.fee;
    cells.set(key, c);
  }
  /* Recorded late: it came in November and counts on the day it was written down. */
  const late = pays.find((p) => p.day === 2 && p.minor === 168000);
  if (late && name === '2026-12') late.received = '2026-11-28';
  return {
    pays,
    gone: backs.map((b) => ({
      id: b.id,
      who: b.id,
      kind: 'back',
      day: b.day,
      pack: b.pack,
      packName: packName(b.pack),
      minor: b.minor,
      fee: b.minor / 10,
      client: b.client,
    })),
    month: {
      month: name,
      upTo: days.length,
      length,
      packs: PACKS,
      cells: [...cells.values()],
      backs: backs.map(({ day, pack, minor }) => ({
        day,
        pack,
        minor,
        fee: minor / 10,
      })),
      ...rest,
    },
  };
}
/** The sample also knows which package it is, to tell the plan. */
type Debt = Owed & { pack: string };
const owed = (
  id: string,
  client: string,
  pounds: number,
  pack: string,
  part: [number, number],
  late: number,
): Debt => ({
  id,
  client,
  minor: pounds * 100,
  pack,
  packName: packName(pack),
  part,
  late,
  due: at(-late),
});

/** Late is the same four people as on the first page. */
const LATE = [
  owed('p6', 'Hassan Fathy', 840, 'k5', [2, 3], 12),
  owed('p7', 'شريف نبيل', 1260, 'k0', [3, 3], 8),
  owed('p8', 'Dina Ashraf', 840, 'k4', [2, 2], 3),
  owed('p9', 'فريدة كمال', 420, 'k5', [2, 3], 1),
];
/** People whose instalments add up to exactly this. */
function people(
  pounds: number,
  r: () => number,
  id: string,
  from: number,
  day: number | null,
): Debt[] {
  return fill(pounds, r).map((k, i) => {
    const [pack, price, , part] = PRICES[k]!;
    const n = from + i;
    return {
      id: `${id}${n}`,
      client: NAMES[(n * 11 + 5) % NAMES.length]!,
      minor: price * 100,
      pack,
      packName: packName(pack),
      part: part ?? [2, 2],
      late: day === null ? 0 : -day,
      due: day === null ? null : at(day),
    };
  });
}
function coming(total: number, seed: number): Open['coming'] {
  const r = dice(seed + 77);
  const days = invent(total, 30, 3, seed);
  const list: Owed[] = [];
  days.forEach((x, i) => {
    list.push(...people(Math.max(0, x) / 100, r, 'c', list.length, i + 1));
  });
  return {
    count: list.length,
    minor: total,
    others: [],
    days: days.map((x, i) => [at(i + 1), x]),
    list,
  };
}
function undated(total: number, seed: number): Open['undated'] {
  const list = people(total / 100, dice(seed), 'u', 0, null);
  return { count: list.length, minor: total, others: [], list };
}

const back = (
  id: string,
  day: number,
  pack: string,
  pounds: number,
  client: string,
) => ({
  id,
  day,
  pack,
  minor: pounds * 100,
  client,
});
const byPackOf = (m: Month) =>
  Object.fromEntries(m.packs.map((p) => [p.id, sumsOf(m, { pack: p.id }).net]));
type Raw = [
  name: string,
  length: number,
  days: number[],
  backs: Gone[],
  unrated: Month['unrated'],
];
/** Months of a gym, each made of its payments. The one before is always what the next one is compared with. */
function year(raw: Raw[], seed: number) {
  const paid = raw.map(
    ([, , d, b]) =>
      d.reduce((a, x) => a + x, 0) + b.reduce((a, x) => a + x.minor, 0),
  );
  const scale = Math.max(...paid);
  const out = new Map<string, Made>();
  let before: Month['before'] = null;
  raw.forEach(([name, length, days, backs, unrated], i) => {
    const one = make(
      name,
      length,
      days,
      backs,
      seed + (i - raw.length + 3) * 31,
      {
        unrated,
        scale,
        before,
      },
    );
    out.set(name, one);
    before = {
      month: name,
      total: days.reduce((a, x) => a + x, 0),
      packs: byPackOf(one.month),
      days,
    };
  });
  return out;
}
/** Months nobody looks at closely: a total and invented days. */
const older = (list: [string, number, number][]): Raw[] =>
  list.map(([name, n, total], i) => [
    name,
    n,
    invent(total, n, (i * 3) % 7, 40 + i),
    [],
    [],
  ]);
let made: Record<Case, Map<string, Made>> | null = null;
const all = () =>
  (made ??= {
    busy: year(
      [
        ...older([
          ['2026-01', 31, 61200000],
          ['2026-02', 28, 58900000],
          ['2026-03', 31, 47300000],
          ['2026-04', 30, 66150000],
          ['2026-05', 31, 74400000],
          ['2026-06', 30, 81250000],
          ['2026-07', 31, 78600000],
          ['2026-08', 31, 88900000],
          ['2026-09', 30, 99750000],
        ]),
        [
          '2026-10',
          31,
          invent(107250000, 31, 4, 8),
          [back('a1', 14, 'k0', 2520, 'Farida Nassar')],
          [],
        ],
        [
          '2026-11',
          30,
          [...invent(103600000, 27, 0, 3), ...invent(16200000, 3, 6, 4)],
          [
            back('n1', 9, 'k2', 1500, 'Tarek Mansour'),
            back('n2', 21, 'k1', 3360, 'نور أحمد عبد الله'),
          ],
          [],
        ],
        [
          '2026-12',
          31,
          invent(128450000, 28, 2, 21, 0.3),
          [
            back('b1', 11, 'k1', 6720, 'Karim Adel'),
            back('b2', 19, 'k4', 3360, 'ندى شريف'),
            back('b3', 22, 'k3', 2320, 'Ali Sherif'),
          ],
          [{ currency: 'USD', minor: 12000, count: 1 }],
        ],
      ],
      15,
    ),
    normal: year(
      [
        ['2026-10', 31, invent(4465000, 31, 4, 18), [], []],
        [
          '2026-11',
          30,
          [...invent(4390000, 27, 0, 9), ...invent(820000, 3, 6, 4)],
          [],
          [],
        ],
        ['2026-12', 31, invent(4860000, 28, 2, 5, 0.3), [], []],
      ],
      5,
    ),
    /* One package gave back more than it took, LIFTER's rate changed on the 16th, and the largest sum has no rate. */
    odd: odd(
      year(
        [
          ['2026-10', 31, invent(9000000, 31, 4, 28), [], []],
          ['2026-11', 30, invent(12000000, 30, 0, 19), [], []],
          [
            '2026-12',
            31,
            invent(9600000, 28, 2, 25, 0.3),
            [
              back('o1', 9, 'k3', 9000, 'عبدالرحمن محمد عبدالفتاح الشرقاوي'),
              back('o2', 21, 'k3', 9000, 'م'),
            ],
            [{ currency: 'USD', minor: 48000000, count: 212 }],
          ],
        ],
        9,
      ),
    ),
    quiet: year(
      [
        ['2026-10', 31, invent(800000, 31, 4, 11), [], []],
        ['2026-11', 30, invent(620000, 30, 0, 12), [], []],
        ['2026-12', 31, new Array<number>(28).fill(0), [], []],
      ],
      3,
    ),
  });
function odd(book: Map<string, Made>) {
  const { month, pays } = book.get('2026-12')!;
  for (const c of month.cells)
    if (c.day > 15) c.fee = Math.round(c.paid * 0.12);
  for (const p of pays) if (p.day > 15) p.fee = Math.round(p.minor * 0.12);
  return book;
}
const caseOf = (ws: string): Case =>
  ws === GYMS.helio.id
    ? 'busy'
    : ws === GYMS.odd.id
      ? 'odd'
      : ws === GYMS.quiet.id
        ? 'quiet'
        : 'normal';

/** What was recorded on the sample page. It counts today, whenever it arrived. */
export type Added = { pay: Pay; from: Pick<Owed, 'id'> };
const NOTHING: Open = {
  late: { count: 0, today: 0, minor: 0, others: [], list: [] },
  coming: { count: 0, minor: 0, others: [], list: [], days: [] },
  undated: { count: 0, minor: 0, others: [], list: [] },
};
const open = new Map<Case, Open>();
function openOf(kind: Case): Open {
  const had = open.get(kind);
  if (had) return had;
  const made: Open =
    kind === 'quiet'
      ? NOTHING
      : kind === 'busy'
        ? {
            late: { count: 4, today: 0, minor: 336000, others: [], list: LATE },
            coming: coming(21460000, 12),
            undated: undated(6174000, 31),
          }
        : {
            late: {
              count: 2,
              today: 1,
              minor: 210000,
              others: [],
              list: [
                owed('n2', 'Omar Khaled', 840, 'k5', [2, 3], 3),
                owed('n3', 'يوسف حسن إبراهيم', 1260, 'k0', [2, 2], 0),
              ],
            },
            coming: coming(966000, 4),
            undated: undated(252000, 3),
          };
  open.set(kind, made);
  return made;
}
const KINDS = ['late', 'coming', 'undated'] as const;
const less = <T extends { count: number; minor: number; list: Owed[] }>(
  o: T,
  gone: ReadonlySet<string>,
): T => {
  const out = o.list.filter((x) => gone.has(x.id));
  return out.length
    ? {
        ...o,
        count: o.count - out.length,
        minor: o.minor - out.reduce((a, x) => a + x.minor, 0),
        list: o.list.filter((x) => !gone.has(x.id)),
      }
    : o;
};
function grown(m: Month, added: readonly Added[]): Month {
  if (m.month !== TODAY.slice(0, 7) || !added.length) return m;
  return {
    ...m,
    cells: [
      ...m.cells,
      ...added.map(({ pay }) => ({
        day: pay.day,
        pack: pay.pack,
        paid: pay.minor,
        fee: pay.fee,
      })),
    ],
  };
}

export function sample(
  ws: string,
  month = '2026-12',
  added: readonly Added[] = [],
): Money {
  const kind = caseOf(ws);
  if (ws === GYMS.nour.id) {
    const m: Month = {
      month: '2026-12',
      upTo: 28,
      length: 31,
      packs: [],
      cells: [],
      backs: [],
      unrated: [],
      scale: 0,
      before: null,
    };
    return {
      gym: ws,
      today: TODAY,
      month: m,
      months: [m.month],
      totals: {},
      open: NOTHING,
    };
  }
  const book = all()[kind];
  const gone = new Set(added.map((a) => a.from.id));
  const o = openOf(kind);
  return {
    gym: ws,
    today: TODAY,
    month: grown((book.get(month) ?? book.get('2026-12')!).month, added),
    months: [...book.keys()].reverse(),
    totals: Object.fromEntries(
      [...book].map(([k, x]) => [k, sumsOf(grown(x.month, added)).net]),
    ),
    open: {
      late: {
        ...less(o.late, gone),
        today: o.late.list.filter((x) => !x.late && !gone.has(x.id)).length,
      },
      coming: less(o.coming, gone),
      undated: less(o.undated, gone),
    },
  };
}
const linesOf = (
  ws: string,
  month: string,
  keep: { day?: number; pack?: string },
  q: string,
  added: readonly Added[],
): Pay[] => {
  const made = ws === GYMS.nour.id ? undefined : all()[caseOf(ws)].get(month);
  const list = [
    ...(made?.gone ?? []),
    ...(made?.pays ?? []),
    ...(month === TODAY.slice(0, 7) ? added.map((a) => a.pay) : []),
  ].filter(
    (p) =>
      (keep.day === undefined || p.day === keep.day) &&
      (keep.pack === undefined || p.pack === keep.pack) &&
      finds(q, p.client),
  );
  /* The newest day first, and in a day what went back before what came: the server's own order. */
  return list
    .map((p, i) => [p, i] as const)
    .sort(
      ([a, i], [b, j]) =>
        b.day - a.day || Number(!a.kind) - Number(!b.kind) || j - i,
    )
    .map(([p]) => p);
};
const finds = (q: string, name: string) =>
  !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase());
/** The records behind a piece, or the whole month's. The real page asks the server for a page of them. */
export function lines(
  ws: string,
  month: string,
  keep: { day?: number; pack?: string },
  q: string,
  size: number,
  added: readonly Added[] = [],
  asked?: string | null,
): PayPage {
  const list = linesOf(ws, month, keep, q, added);
  const paid = list.filter((x) => !x.kind);
  const rows = list.slice(0, size);
  const one = asked ? list.find((x) => x.id === asked) : undefined;
  return {
    rows: one && !rows.includes(one) ? [...rows, one] : rows,
    count: paid.length,
    lines: list.length,
    others: [],
    minor: paid.reduce((a, x) => a + x.minor, 0),
  };
}
/** One kind of open instalments, the next one first. */
export function openPage(
  ws: string,
  kind: OpenKind,
  q: string,
  size: number,
  added: readonly Added[] = [],
): OpenPage {
  const list = sample(ws, undefined, added).open[kind].list.filter((x) =>
    finds(q, x.client),
  );
  return {
    rows: list.slice(0, size),
    count: list.length,
    minor: list.reduce((a, x) => a + x.minor, 0),
    others: [],
  };
}

const LONG: Record<string, number> = {
  k0: 90,
  k1: 180,
  k2: 30,
  k3: 30,
  k4: 90,
  k5: 60,
};
const PRICE: Record<string, number> = {
  k3: 840,
  k5: 1260,
  k2: 1500,
  k4: 1680,
  k0: 2520,
  k1: 5040,
};
const shift = (iso: string, by: number) =>
  new Date(Date.parse(iso) + by * 864e5).toISOString().slice(0, 10);
/** A client's plan, told from the one payment or instalment that was opened. */
export function planOf(
  ws: string,
  id: string,
  added: readonly Added[] = [],
): Plan | null {
  const o = openOf(caseOf(ws));
  const due = KINDS.flatMap((k) => o[k].list as Debt[]).find(
    (x) => x.id === id,
  );
  const up = added.find((a) => a.from.id === `up-${id}`)?.pay;
  const got = added.find((a) => a.from.id === id);
  let pay: Pay | undefined;
  let month = '';
  if (!due)
    for (const [name, m] of all()[caseOf(ws)]) {
      const [want, key] = id.split('~');
      if (want !== name) continue;
      pay = m.pays.find((p) => p.id === key);
      month = name;
    }
  const x = due ?? pay;
  if (!x) return null;
  const [n, of] = x.part ?? [1, 1];
  const day = pay
    ? `${month}-${String(pay.day).padStart(2, '0')}`
    : (due!.due ?? TODAY);
  const every = Math.round(LONG[x.pack]! / of);
  const from = shift(day, -(n - 1) * every);
  return {
    id,
    sub: x.pack,
    clientId: id,
    client: x.client,
    packName: up?.packName ?? packName(x.pack),
    from,
    until: shift(from, LONG[up?.pack ?? x.pack]!),
    ups: up
      ? [
          {
            id: up.id,
            packName: up.packName,
            minor: up.minor,
            fee: up.fee,
            on: TODAY,
          },
        ]
      : [],
    steps: Array.from({ length: of }, (_, i) => {
      const mine = i + 1;
      const on = shift(from, i * every);
      const paid =
        mine < n
          ? { on, received: on }
          : mine > n
            ? undefined
            : pay
              ? { on, received: pay.received ?? on }
              : got
                ? { on: TODAY, received: got.pay.received ?? TODAY }
                : undefined;
      return {
        id: `${id}#${mine}`,
        payable: mine === n && !paid,
        revision: 1,
        tail: null,
        seq: mine,
        n: mine,
        of,
        minor: x.minor,
        fee: x.minor / 10,
        due: due && !due.due && mine >= n ? null : on,
        ...(paid ? { paid } : {}),
      };
    }),
  };
}
/** Only packages above this one, at their approved prices. */
export function upgradeOf(plan: Plan): Upgrade {
  const owes = plan.steps
    .filter((x) => !x.paid)
    .reduce((a, x) => a + x.minor, 0);
  if (plan.until! < TODAY)
    return { rev: 0, why: 'expired', owes: 0, offers: [] };
  if (owes) return { rev: 0, why: 'owes', owes, offers: [] };
  const paid = plan.steps.reduce((a, x) => a + x.minor, 0);
  const offers = PACKS.filter(
    (p) => PRICE[p.id]! > PRICE[plan.sub]! && LONG[p.id]! >= LONG[plan.sub]!,
  )
    .sort((a, b) => PRICE[a.id]! - PRICE[b.id]!)
    .map((p) => ({
      id: p.id,
      name: p.name,
      days: LONG[p.id]!,
      price: PRICE[p.id]! * 100,
      add: Math.max(0, PRICE[p.id]! * 100 - paid),
      until: shift(plan.from, LONG[p.id]!),
    }));
  return offers.length
    ? { rev: 0, why: null, owes: 0, offers }
    : { rev: 0, why: 'none', owes: 0, offers: [] };
}
