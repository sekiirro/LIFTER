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
} from './model';

export const CASES = ['busy', 'normal'] as const;
export type Case = (typeof CASES)[number];
export const GYMS = {
  nile: { id: 'ws-nile', name: 'Nile Strength Club', color: '#0071E3' },
  helio: {
    id: 'ws-helio',
    name: 'Nile Strength Club Heliopolis',
    color: '#E8590C',
  },
  nour: { id: 'ws-nour', name: 'ستوديو نور', color: '#1F7A4D' },
} as const;
const TODAY = '2026-12-28';
const at = (by: number) =>
  new Date(Date.parse(TODAY) + by * 864e5).toISOString().slice(0, 10);

const PACKS: Pack[] = [
  { id: 'k1', name: 'Year-round · Level 3 · 180 days' },
  { id: 'k0', name: 'Year-round · Level 2 · 90 days' },
  { id: 'k2', name: 'Egypt · Level 1 · 30 days' },
  { id: 'k4', name: 'Online · Level 1 · 90 days' },
  { id: 'k5', name: 'Egypt · Level 2 · 60 days' },
  { id: 'k3', name: 'Ramadan · Level 2 · 30 days' },
];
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
type Made = { month: Month; pays: Pay[] };
function make(
  name: string,
  length: number,
  days: number[],
  backs: Omit<Back, 'fee'>[],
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
        day: i + 1,
        pack,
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
    month: {
      month: name,
      upTo: days.length,
      length,
      packs: PACKS,
      cells: [...cells.values()],
      backs: backs.map((b) => ({ ...b, fee: b.minor / 10 })),
      ...rest,
    },
  };
}
const owed = (
  id: string,
  client: string,
  pounds: number,
  pack: string,
  part: [number, number],
  late: number,
): Owed => ({
  id,
  client,
  minor: pounds * 100,
  pack,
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
function coming(total: number, count: number, seed: number): Open['coming'] {
  const w = invent(total, 30, 3, seed).map(
    (x, i) => [at(i + 1), Math.max(0, x)] as [string, number],
  );
  w[1]![1] += total - w.reduce((a, [, x]) => a + x, 0);
  return {
    count,
    minor: total,
    days: w,
    list: [
      owed('c1', 'Nour Hassan', 1260, 'k0', [2, 2], -2),
      owed('c2', 'أحمد محمود السيد', 1680, 'k1', [2, 3], -2),
      owed('c3', 'Omar Samy', 840, 'k4', [2, 2], -3),
    ],
  };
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
/** Three months of a gym, each made of its payments. The one before is always what the next one is compared with. */
function year(
  raw: [
    name: string,
    length: number,
    days: number[],
    backs: Omit<Back, 'fee'>[],
    unrated: Month['unrated'],
  ][],
  seed: number,
) {
  const paid = raw.map(
    ([, , d, b]) =>
      d.reduce((a, x) => a + x, 0) + b.reduce((a, x) => a + x.minor, 0),
  );
  const scale = Math.max(...paid);
  const out = new Map<string, Made>();
  let before: Month['before'] = null;
  raw.forEach(([name, length, days, backs, unrated], i) => {
    const one = make(name, length, days, backs, seed + i * 31, {
      unrated,
      scale,
      before,
    });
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
let made: Record<Case, Map<string, Made>> | null = null;
const all = () =>
  (made ??= {
    busy: year(
      [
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
  });
const caseOf = (ws: string): Case => (ws === GYMS.helio.id ? 'busy' : 'normal');

export function sample(ws: string, month = '2026-12'): Money {
  const kind = caseOf(ws);
  const book = all()[kind];
  const busy = kind === 'busy';
  return {
    gym: ws,
    today: TODAY,
    month: (book.get(month) ?? book.get('2026-12')!).month,
    months: [...book.keys()].reverse(),
    open: busy
      ? {
          late: { count: 4, today: 0, minor: 336000, list: LATE },
          coming: coming(21460000, 186, 12),
          undated: { count: 38, minor: 6174000 },
        }
      : {
          late: {
            count: 2,
            today: 1,
            minor: 210000,
            list: [
              owed('n2', 'Omar Khaled', 840, 'k5', [2, 3], 3),
              owed('n3', 'يوسف حسن إبراهيم', 1260, 'k0', [2, 2], 0),
            ],
          },
          coming: coming(966000, 9, 4),
          undated: { count: 2, minor: 252000 },
        },
  };
}
/** The records behind a piece. The real page asks the server for a page of them. */
export const records = (
  ws: string,
  month: string,
  keep: { day?: number; pack?: string } = {},
) =>
  (all()[caseOf(ws)].get(month)?.pays ?? []).filter(
    (p) =>
      (keep.day === undefined || p.day === keep.day) &&
      (keep.pack === undefined || p.pack === keep.pack),
  );
