/** Invented gyms for the sample page only. Every count is worked out from one invented list of people, so it can't disagree with itself. */
import { cast, figureFor } from '../../po/people/figure';
import {
  byTurn,
  type Coach,
  type Day,
  type Ends,
  type Gym,
  type Item,
  type Kind,
} from './model';

export const DAY_CASES = [
  'normal',
  'busy',
  'twin',
  'quiet',
  'empty',
  'solo',
  'partial',
  'failed',
  'money',
  'lost',
  'recover',
  'tie',
  'answers',
  'crowd',
  'newgym',
  'story',
  'full',
] as const;
export type DayCase = (typeof DAY_CASES)[number];

const AS_OF = '2026-12-28T09:10:00+02:00';
const TODAY = '2026-12-28';
/** So many days before today, or after it. */
const dayAt = (by: number) =>
  new Date(Date.parse(TODAY) + by * 864e5).toISOString().slice(0, 10);
const PACKS = [
  'Year-round · Level 2 · 90 days',
  'Year-round · Level 3 · 180 days',
  'Egypt · Level 1 · 30 days',
  'Ramadan · Level 2 · 30 days',
  'Online · Level 1 · 90 days',
  'Egypt · Level 2 · 60 days',
];
/* Clients never share a coach's name here: that would only confuse whoever looks at the sample. */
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
  'Hassan Fathy',
  'فريدة كمال',
  'Omar Samy',
  'شريف نبيل',
  'Dina Ashraf',
];
export const GYMS = {
  nile: { id: 'ws-nile', name: 'Nile Strength Club', color: '#0071E3' },
  helio: {
    id: 'ws-helio',
    name: 'Nile Strength Club Heliopolis',
    color: '#E8590C',
  },
  nour: { id: 'ws-nour', name: 'ستوديو نور', color: '#1F7A4D' },
} satisfies Record<string, Gym>;

const DRAWN = cast(22, [], 0);
const LOOKS: Record<string, (typeof DRAWN)[number]> = {
  'Karim Mahmoud': DRAWN[0]!,
  'Yasmin Ali': DRAWN[1]!,
  'Salma Ibrahim': DRAWN[4]!,
  'Mohamed Abdelrahman El-Shenawy': DRAWN[11]!,
  'Nour Hassan': DRAWN[6]!,
};
/** The same numbers every time. */
function dice(seed: number) {
  let h = seed >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/**
 * An invented month, a day at a time, that adds up to exactly `total`. Quiet Fridays, a rush in the first days and before the
 * end. `first` is the weekday of the 1st, Sunday 0. `part` is how much of the last day has happened.
 */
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
  return out.map(String);
}
type Front = Omit<Item, 'id' | 'client' | 'since' | 'pack' | 'pay'> & {
  pack?: string;
};
type Some = {
  name: string;
  clients: number;
  waiting: number;
  work?: readonly (readonly [string, Kind, number])[];
};
/** Whom to name on a day that ends more subscriptions than there is room for. */
const SHOWN = 3;
const endsOf = (soon: readonly number[]): Ends => ({
  count: soon.length,
  urgent: soon.filter((d) => d < 3).length,
  days: Array.from({ length: 7 }, (_, left) => {
    const here = soon.flatMap((d, k) => (d === left ? [k] : []));
    return {
      day: dayAt(left),
      left,
      urgent: left < 3,
      count: here.length,
      people: here.slice(0, SHOWN).map((k) => ({
        id: `end-${k}`,
        name: NAMES[(k * 5 + 3) % NAMES.length]!,
        pack: PACKS[k % 3]!,
      })),
    };
  }),
});
const packsOf = (total: number) => {
  const most = [0.34, 0.24, 0.17, 0.12, 0.08, 0.05];
  let given = 0;
  const list = PACKS.map((name, i) => {
    const clients =
      i === PACKS.length - 1 ? total - given : Math.round(total * most[i]!);
    given += clients;
    return { id: `k${i}`, name, clients };
  });
  return { list: list.filter((p) => p.clients > 0), rest: 0, others: 0 };
};
function build(
  gym: Gym,
  total: number,
  front: readonly Front[],
  coaches: readonly Some[],
  soon: readonly number[],
  unled = 0,
): Day {
  const items = front.map((f, i): Item => ({
    pack: PACKS[i % PACKS.length]!,
    ...f,
    id: `p${i + 1}`,
    client: `p${i + 1}`,
    since: dayAt(-f.days),
    ...(f.kind === 'payment'
      ? {
          pay: {
            subscription: `s${i + 1}`,
            seq: i + 1,
            revision: 0,
            event: null,
          },
        }
      : {}),
  }));
  const n = (k: Kind) => items.filter((i) => i.kind === k).length;
  const list = coaches.map((c, k): Coach => ({
    id: `c${k}`,
    name: c.name,
    figure: LOOKS[c.name] ?? figureFor(`wo-${c.name}`, k),
    clients: c.clients,
    waiting: c.waiting,
    oldest: c.work?.[0]?.[2] ?? null,
    work: (c.work ?? []).map(([name, kind, days], i) => ({
      client: `c${k}w${i}`,
      name,
      kind,
      days,
    })),
  }));
  return {
    gym: { id: gym.id },
    asOf: AS_OF,
    today: TODAY,
    total,
    you: {
      items: items.sort(byTurn),
      approvals: n('approval'),
      payments: n('payment'),
      works: items.length - n('approval') - n('payment'),
    },
    team: {
      list,
      waiting: list.reduce((a, c) => a + c.waiting, 0),
      rest: 0,
      unled,
    },
    ends: endsOf(soon),
    packs: packsOf(total),
    money: null,
    missing: [],
  };
}

const NORMAL_FRONT: Front[] = [
  {
    name: 'مريم عادل',
    username: '@mariam.elsayed_2027',
    kind: 'approval',
    days: 2,
    amountMinor: '150000',
    currency: 'EGP',
  },
  {
    name: 'Omar Khaled',
    kind: 'payment',
    days: 3,
    amountMinor: '84000',
    currency: 'EGP',
    part: [2, 3],
  },
  {
    name: 'يوسف حسن إبراهيم',
    kind: 'payment',
    days: 0,
    amountMinor: '126000',
    currency: 'EGP',
    part: [2, 2],
  },
];
const TEAM: Some[] = [
  {
    name: 'Karim Mahmoud',
    clients: 20,
    waiting: 3,
    work: [
      ['حبيبة طارق', 'checkin', 4],
      ['أحمد محمود السيد', 'plan', 1],
      ['Hana Refaat', 'checkin', 0],
    ],
  },
  {
    name: 'Yasmin Ali',
    clients: 16,
    waiting: 1,
    work: [['Nour Hassan', 'plan', 1]],
  },
  { name: 'Salma Ibrahim', clients: 12, waiting: 0 },
];
const normalMoney = {
  paid: '4860000',
  share: '486000',
  stays: '4374000',
  back: '0',
  previous: '5210000',
  unrated: [],
  /* December 2026 starts on a Tuesday, November on a Sunday. */
  days: invent(4860000, 28, 2, 5, 0.3),
  before: [...invent(4390000, 27, 0, 9), ...invent(820000, 3, 6, 4)],
};
const normal = (): Day => ({
  ...build(GYMS.nile, 48, NORMAL_FRONT, TEAM, [1, 2, 4, 6]),
  money: normalMoney,
});
const busy = (): Day => ({
  ...build(
    GYMS.helio,
    1200,
    [
      {
        name: 'عبدالرحمن محمد عبدالفتاح الشرقاوي',
        kind: 'approval',
        days: 9,
        amountMinor: '336000',
        currency: 'EGP',
        pack: PACKS[1],
      },
      {
        name: 'Mariam Adel',
        username: '@mariam.elsayed_2027',
        kind: 'approval',
        days: 6,
        amountMinor: '12000',
        currency: 'USD',
      },
      {
        name: 'Mariam Adel',
        username: '@mariam_adel',
        kind: 'approval',
        days: 5,
        amountMinor: '150000',
        currency: 'EGP',
      },
      {
        name: 'م',
        kind: 'approval',
        days: 2,
        amountMinor: '84000',
        currency: 'EGP',
      },
      {
        name: 'Laila Mostafa',
        kind: 'approval',
        days: 0,
        amountMinor: '168000',
        currency: 'EGP',
      },
      {
        name: 'Hassan Fathy',
        kind: 'payment',
        days: 12,
        amountMinor: '84000',
        currency: 'EGP',
        part: [2, 3],
      },
      {
        name: 'شريف نبيل',
        kind: 'payment',
        days: 8,
        amountMinor: '126000',
        currency: 'EGP',
        part: [3, 3],
      },
      {
        name: 'Dina Ashraf',
        kind: 'payment',
        days: 3,
        amountMinor: '84000',
        currency: 'EGP',
        part: [2, 2],
      },
      {
        name: 'فريدة كمال',
        kind: 'payment',
        days: 1,
        amountMinor: '42000',
        currency: 'EGP',
        part: [2, 3],
      },
    ],
    [
      {
        name: 'Karim Mahmoud',
        clients: 374,
        waiting: 31,
        work: [
          ['عبدالله محمود عبدالعزيز الجندي', 'checkin', 12],
          ['Tarek Mansour', 'plan', 11],
          ['حبيبة طارق', 'checkin', 10],
          ['Omar Samy', 'swap', 10],
        ],
      },
      {
        name: 'Yasmin Ali',
        clients: 318,
        waiting: 19,
        work: [
          ['Nour Hassan', 'plan', 7],
          ['أحمد محمود السيد', 'checkin', 6],
          ['Hana Refaat', 'checkin', 5],
          ['نور أحمد عبد الله', 'swap', 5],
        ],
      },
      {
        name: 'Mohamed Abdelrahman El-Shenawy',
        clients: 257,
        waiting: 11,
        work: [
          ['سلمى عادل', 'swap', 3],
          ['Hassan Fathy', 'checkin', 2],
          ['Dina Ashraf', 'checkin', 2],
          ['شريف نبيل', 'plan', 1],
        ],
      },
      {
        name: 'Salma Ibrahim',
        clients: 246,
        waiting: 4,
        work: [
          ['Omar Samy', 'checkin', 2],
          ['مريم عادل', 'plan', 1],
          ['Laila Mostafa', 'checkin', 0],
          ['فريدة كمال', 'checkin', 0],
        ],
      },
    ],
    [0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 5, 5, 5, 5, 6, 6],
    5,
  ),
  money: {
    paid: '128450000',
    share: '12845000',
    stays: '115605000',
    back: '1240000',
    previous: '119800000',
    unrated: [{ currency: 'USD', minor: '12000' }],
    days: invent(128450000, 28, 2, 21, 0.3),
    before: [...invent(103600000, 27, 0, 3), ...invent(16200000, 3, 6, 4)],
  },
});

/** One gym in one situation. `ws` matters only for the owner of two. */
export function sample(kind: DayCase, ws?: string): Day {
  /* Held back while the page was drawn: the same amount, one very late; and one client with two things waiting. */
  if (kind === 'tie') {
    const d = busy();
    const [a, b, ...others] = d.team!.list;
    const late = (c: Coach, days: readonly number[]): Coach => ({
      ...c,
      waiting: 19,
      oldest: days[0]!,
      work: c.work.map((x, i) => ({ ...x, days: days[i]! })),
    });
    return {
      ...d,
      you: {
        ...d.you!,
        items: d.you!.items.map((i) =>
          i.id === 'p3'
            ? { ...i, name: 'Hassan Fathy', username: undefined }
            : i,
        ),
      },
      team: {
        ...d.team!,
        waiting: 53,
        list: [late(b!, [12, 11, 10, 9]), late(a!, [3, 3, 2, 2]), ...others],
      },
    };
  }
  /* `answers`, held back: every other answer than yes, one after the other. */
  if (kind === 'busy' || kind === 'answers') return busy();
  /* Held back: far more than fits, and only the first part of it is here. */
  if (kind === 'crowd') {
    const d = busy();
    return {
      ...d,
      you: { ...d.you!, approvals: 138, payments: 76 },
      team: { ...d.team!, waiting: 73, rest: 8 },
      packs: {
        list: d.packs!.list.slice(0, 5),
        rest: d.packs!.list[5]!.clients,
        others: 7,
      },
    };
  }
  /* A gym in its first month: there is nothing to compare with. */
  if (kind === 'newgym') {
    const d = normal();
    return {
      ...d,
      money: { ...d.money!, previous: null, before: undefined },
    };
  }
  /* One owner with up to three gyms, each in its own colour. */
  if (kind === 'twin' || kind === 'story' || kind === 'full')
    return ws === GYMS.nile.id || !ws
      ? normal()
      : { ...busy(), gym: { id: ws } };
  if (kind === 'quiet')
    return {
      ...build(
        GYMS.nile,
        48,
        [],
        TEAM.map((c) => ({ ...c, waiting: 0, work: undefined })),
        [1, 2, 4, 6],
      ),
      money: normalMoney,
    };
  if (kind === 'empty') return build(GYMS.nour, 0, [], [], []);
  if (kind === 'solo')
    return {
      ...build(
        GYMS.nour,
        12,
        [
          { name: 'حبيبة طارق', kind: 'checkin', days: 2 },
          {
            name: 'Omar Samy',
            kind: 'payment',
            days: 1,
            amountMinor: '42000',
            currency: 'EGP',
            part: [2, 2],
          },
        ],
        [],
        [3],
      ),
      money: {
        ...normalMoney,
        paid: '940000',
        share: '94000',
        stays: '846000',
        previous: null,
        days: invent(940000, 28, 2, 8, 0.3),
        before: undefined,
      },
    };
  if (kind === 'recover') return { ...sample('quiet'), missing: ['payments'] };
  if (kind === 'partial') {
    const d = normal();
    return {
      ...d,
      you: {
        items: d.you!.items.filter((i) => i.kind !== 'payment'),
        approvals: 1,
        payments: 0,
        works: 0,
      },
      missing: ['payments'],
    };
  }
  if (kind === 'failed')
    return {
      gym: { id: GYMS.nile.id },
      asOf: AS_OF,
      today: TODAY,
      total: null,
      you: null,
      team: null,
      ends: null,
      money: null,
      packs: null,
      missing: ['approvals', 'payments', 'coaches', 'month', 'clients'],
    };
  if (kind === 'money')
    return {
      ...normal(),
      /* 1,000 + 500, the 500 taken back, an upgrade of 600, a refund of 200. */
      money: {
        paid: '140000',
        share: '14000',
        stays: '126000',
        back: '70000',
        previous: '180000',
        days: invent(140000, 28, 2, 6, 0.3),
        before: [...invent(155000, 27, 0, 9), ...invent(25000, 3, 6, 4)],
        unrated: [{ currency: 'USD', minor: '12000' }],
      },
    };
  return normal();
}

/** What the server would answer after money came in today: the month with it, and nothing else changed. */
export function withMoney(d: Day, minor: number): Day {
  if (!d.money || !minor) return d;
  const m = d.money;
  const fee = Math.round(minor / 10);
  const plus = (x: string, by: number) => String(Number(x) + by);
  return {
    ...d,
    money: {
      ...m,
      paid: plus(m.paid, minor),
      share: plus(m.share, fee),
      stays: plus(m.stays, minor - fee),
      days: m.days?.map((x, i, all) =>
        i === all.length - 1 ? plus(x, minor) : x,
      ),
    },
  };
}
