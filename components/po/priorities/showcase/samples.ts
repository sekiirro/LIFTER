/**
 * SAMPLE DATA for the Platform Owner Priorities prototypes. Every person, amount and date here is invented.
 * Shapes follow what the product can already read: the priorities feed (counts), approval candidates, the platform
 * payment queue, workspace capacity and the payroll month. GAPS.md says what is not there yet.
 */
import type { DeckWorkspace } from '../../deck/core';
import type { PoPriority } from '../../../../lib/platform-owner/priority-types';
import { workspacesFor } from '../../deck-showcase/samples';

/** `before` is The Line as first approved, kept for comparison. */
export const DIRECTIONS = ['stack', 'before', 'line'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const STATES = [
  'busy',
  'sparse',
  'clear',
  'many',
  'worst',
  'loading',
  'partial',
  'failed',
] as const;
export type LabState = (typeof STATES)[number];

export type Row = {
  id: string;
  name: string;
  /** Package name (always Latin) or, for salaries, the job. */
  detail: string;
  minor: string;
  currency: 'EGP' | 'USD' | 'SAR';
  /** Days this one has waited, or is late. */
  days: number;
  /** Salaries: incentives less deductions already inside the amount. */
  extra?: string;
};
type Base = {
  key: string;
  ws: string | null;
  /** When the wait began. null: the backend does not record it. */
  since: number | null;
};
export type Item = Base &
  (
    | { kind: 'registration' | 'overdue'; rows: Row[] }
    | { kind: 'payroll'; month: string; rows: Row[] }
    | { kind: 'capacity'; used: number; limit: number }
    | {
        kind: 'fx_pending';
        count: number;
        rateDay: number;
        lines: number;
        rates: number;
      }
    /* The owner writes a release in both languages, as the release studio asks for. */
    | { kind: 'release'; title: string; titleAr?: string; at: number }
  );
export type Kind = Item['kind'];
/** The owner can finish these here. The rest is only worth knowing. */
export const DECIDABLE: readonly Kind[] = [
  'registration',
  'capacity',
  'overdue',
  'payroll',
];
export const isDecision = (i: Item) => DECIDABLE.includes(i.kind);
export const countOf = (i: Item) =>
  'rows' in i ? i.rows.length : i.kind === 'fx_pending' ? i.count : 1;

const DAY = 86_400_000;
const PEOPLE = [
  'Salma Adel',
  'عمر خالد',
  'Nour Hassan',
  'Youssef Tarek',
  'مريم سمير',
  'Karim Mostafa',
  'Hana Sherif',
  'أحمد فؤاد',
  'Laila Mahmoud',
  'Ziad Ashraf',
  'فريدة نبيل',
  'Mazen Wael',
];
const PLANS = [
  ['Transform 12', '360000', 'EGP'],
  ['Strength Base', '180000', 'EGP'],
  ['Remote Coaching', '9500', 'USD'],
  ['Transform 6', '215000', 'EGP'],
] as const;
/** The two jobs the product knows. */
const JOBS = ['Coach', 'Sales'] as const;

const people = (seed: number, n: number, oldest: number): Row[] =>
  Array.from({ length: n }, (_, i) => {
    const plan = PLANS[(seed + i) % PLANS.length]!;
    return {
      id: `p${seed}-${i}`,
      name: PEOPLE[(seed * 5 + i) % PEOPLE.length]!,
      detail: plan[0],
      minor: plan[1],
      currency: plan[2],
      days: oldest - (i * oldest) / n,
    };
  });
const salaries = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `s${i}`,
    name: PEOPLE[(i * 5 + 3) % PEOPLE.length]!,
    detail: JOBS[i % 3 === 2 ? 1 : 0]!,
    minor: String(900000 + ((i * 7) % 5) * 85000),
    currency: 'EGP' as const,
    days: 0,
    extra: ['85000', undefined, undefined, '-40000', undefined, undefined][
      i % 6
    ],
  })).sort((a, b) => a.name.localeCompare(b.name, 'en'));

const WORST_WORKSPACES = workspacesFor('worst');
export type Lab = { workspaces: DeckWorkspace[]; items: Item[] };

export function sampleLab(state: LabState, now: number): Lab {
  const ago = (d: number) => now - d * DAY;
  const reg = (ws: string, seed: number, n: number, d: number): Item => ({
    key: `registration:${ws}`,
    kind: 'registration',
    ws,
    since: ago(d),
    rows: people(seed, n, d),
  });
  const late = (ws: string, seed: number, n: number, d: number): Item => ({
    key: `overdue:${ws}`,
    kind: 'overdue',
    ws,
    /* A payment is late by whole days, counted from the day it was due. */
    since: Date.parse(
      new Date(ago(Math.max(1, Math.floor(d)))).toLocaleDateString('en-CA', {
        timeZone: 'Africa/Cairo',
      }),
    ),
    rows: people(seed, n, Math.max(1, Math.floor(d))).map((r) => ({
      ...r,
      days: Math.ceil(r.days),
    })),
  });
  const full = (ws: string, limit: number): Item => ({
    key: `capacity:${ws}`,
    kind: 'capacity',
    ws,
    since: null,
    used: limit,
    limit,
  });
  const payroll: Item = {
    key: 'payroll:2026-11-01',
    kind: 'payroll',
    ws: null,
    since: ago(4.2),
    month: '2026-11-01',
    rows: salaries(6),
  };
  const fx: Item = {
    key: 'fx:ws-riyadh:USD:EGP',
    kind: 'fx_pending',
    ws: 'ws-riyadh',
    since: ago(1.6),
    count: 11,
    rateDay: ago(1.6),
    lines: 12,
    rates: 1,
  };
  const release: Item = {
    key: 'release:r1',
    kind: 'release',
    ws: null,
    since: null,
    title: 'Meal swaps for clients',
    titleAr: 'تبديل الوجبات للعملاء',
    at: new Date(now + DAY).setHours(10, 0, 0, 0),
  };
  const five = workspacesFor(null);
  if (state === 'clear' || state === 'sparse')
    return {
      workspaces: five,
      items: [
        ...(state === 'sparse' ? [reg('ws-nile', 1, 2, 0.3)] : []),
        release,
      ],
    };
  if (state === 'many') {
    const all = workspacesFor('50');
    return {
      workspaces: all,
      items: [
        ...all
          .slice(0, 42)
          .flatMap((w, i) => [
            ...(i % 3 !== 1
              ? [reg(w.id, i, 1 + ((i * 5) % 14), 0.1 + ((i * 11) % 80) / 10)]
              : []),
            ...(i % 4 === 1
              ? [late(w.id, i + 3, 1 + ((i * 3) % 9), 1 + ((i * 7) % 24))]
              : []),
            ...(i % 9 === 4 ? [full(w.id, 40 + (i % 5) * 20)] : []),
          ]),
        payroll,
        fx,
        release,
      ],
    };
  }
  if (state === 'worst') {
    const [a, b, c, d] = WORST_WORKSPACES.map((w) => w.id) as [
      string,
      string,
      string,
      string,
    ];
    const long = reg(b, 4, 38, 12.4);
    if ('rows' in long)
      long.rows[0] = {
        ...long.rows[0]!,
        name: 'عبد الرحمن محمد مصطفى الشناوي عبد اللطيف',
        detail: 'Twelve Month Total Transformation Elite',
        minor: '12345678900',
      };
    return {
      workspaces: WORST_WORKSPACES,
      items: [
        late(a, 2, 4, 63),
        long,
        full(b, 1000),
        full(c, 1),
        reg(d, 6, 1, 0.01),
        { ...payroll, rows: salaries(24) },
        {
          ...fx,
          ws: a,
          key: `fx:${a}:USD:EGP`,
          since: ago(9.6),
          count: 1240,
          lines: 1263,
          rates: 9,
        },
        {
          ...release,
          title:
            'A much longer release title about meal swaps, plans and check-ins',
          titleAr:
            'عنوان إصدار أطول بكتير عن تبديل الوجبات والخطط ومتابعات العملاء',
        },
      ],
    } as Lab;
  }
  return {
    workspaces: five,
    items: [
      reg('ws-nile', 1, 5, 2.1),
      late('ws-zamalek', 3, 3, 12.3),
      full('ws-giza', 60),
      payroll,
      reg('ws-giza', 8, 2, 1.3),
      reg('ws-zamalek', 4, 2, 0.4),
      late('ws-riyadh', 7, 1, 3.4),
      fx,
      release,
    ],
  };
}

/** What the shell's bell and counts read: the same items in the feed's own shape. */
export const toFeed = (
  items: readonly Item[],
  read: ReadonlySet<string>,
  now: number,
): PoPriority[] =>
  items.map((i) => ({
    eventKey: i.key,
    kind: i.kind,
    workspaceId: i.ws,
    workspaceName: i.ws ?? 'Platform',
    createdAt: new Date(i.since ?? now - 3_600_000).toISOString(),
    quantity: countOf(i),
    href: '',
    read: read.has(i.key),
  }));

/* ---------------------------------------------------------------- order */

export const GROUPS = ['people', 'money', 'know'] as const;
export type Group = (typeof GROUPS)[number];
/** Who is stopped comes before what is owed. Nothing here is a hidden score. */
export const groupOf = (i: Item): Group =>
  i.kind === 'registration' || i.kind === 'capacity'
    ? 'people'
    : isDecision(i)
      ? 'money'
      : 'know';
/** Registrations in a full workspace cannot be approved until it has room, so the two belong together. */
export const heldUp = (item: Item, items: readonly Item[]) => {
  if (item.kind !== 'capacity' && item.kind !== 'registration') return null;
  const other = item.kind === 'capacity' ? 'registration' : 'capacity';
  return items.find((i) => i.kind === other && i.ws === item.ws) ?? null;
};
/**
 * Group first, then the longest wait. A full workspace takes the wait of the people it holds up and goes just
 * before them. With nobody held up, and no recorded start, it goes last in its group.
 */
export const inOrder = (items: readonly Item[]): Item[] => {
  const age = (i: Item) =>
    i.since ??
    (i.kind === 'capacity' ? heldUp(i, items)?.since : null) ??
    Number.MAX_SAFE_INTEGER;
  return [...items].sort(
    (a, b) =>
      GROUPS.indexOf(groupOf(a)) - GROUPS.indexOf(groupOf(b)) ||
      age(a) - age(b) ||
      Number(b.kind === 'capacity') - Number(a.kind === 'capacity'),
  );
};
