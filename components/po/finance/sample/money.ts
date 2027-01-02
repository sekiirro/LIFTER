/**
 * Sample money for the showcase. Nothing here is real and nothing reaches a server. It follows the rules of the real pages:
 * clients pay the workspace, the owner earns the part fixed with each payment, refunds are records of their own, and money in
 * another currency has no EGP value until its day has a rate.
 */
import {
  addDays,
  daysBetween,
  lengthOf,
  pointsKey,
  pointsMonthOf,
  priceIn,
  RATE_ONE,
  shareOf,
  shiftMonth,
  times,
  type Book,
  type Client,
  type Cur,
  type Group,
  type Line,
  type Points,
  type Price,
  type Staff,
} from '../model';
import {
  monthPoints,
  sampleLedger,
  type Ledger,
  type LedgerEvent,
} from './ledger';
import { lookOf, team, type Person } from './team';

export const TODAY = '2026-12-25';
const THIS_MONTH = '2026-12',
  FIRST_MONTH = '2026-01';
export const STATES = [
  'full',
  'hard',
  'huge',
  'done',
  'first',
  'empty',
  'loading',
  'failed',
  'trouble',
  'worst',
] as const;
export type SampleState = (typeof STATES)[number];
type Draft = Pick<
  Book,
  | 'workspaces'
  | 'clients'
  | 'payments'
  | 'refunds'
  | 'dues'
  | 'staff'
  | 'rates'
  | 'prices'
> & { ledger: Ledger };

const RATES: Record<Cur, number> = {
  EGP: RATE_ONE,
  USD: 502_000,
  SAR: 133_800,
};

function dice(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const FIRST = [
  'Salma',
  'Omar',
  'Nour',
  'Karim',
  'Hana',
  'Youssef',
  'Mariam',
  'Ali',
  'Farah',
  'Tarek',
  'Dina',
  'Mostafa',
  'Laila',
  'Hassan',
  'Jana',
  'Amr',
  'سلمى',
  'أحمد',
  'مريم',
  'يوسف',
  'نور',
  'كريم',
  'هنا',
  'محمد',
  'ليلى',
  'عمر',
  'فرح',
  'زياد',
  'جنى',
  'مالك',
  'ريم',
  'حمزة',
];
const LAST = [
  'Adel',
  'Khaled',
  'Hassan',
  'Mostafa',
  'Sherif',
  'Fouad',
  'Nabil',
  'Samir',
  'Gamal',
  'Ashraf',
  'Hany',
  'Wael',
  'Ragab',
  'Saad',
  'Magdy',
  'Zaki',
  'عادل',
  'خالد',
  'حسن',
  'مصطفى',
  'شريف',
  'فؤاد',
  'نبيل',
  'سمير',
  'جمال',
  'أشرف',
  'هاني',
  'وائل',
  'رجب',
  'سعد',
  'مجدي',
  'زكي',
];
const nameAt = (i: number) => {
  const f = (i * 7) % 32,
    l = (i * 11 + ((i / 32) | 0) * 5) % 16;
  return `${FIRST[f]} ${LAST[l + (f < 16 ? 0 : 16)]}`;
};
type Pack = {
  name: string;
  days: number;
  minor: number;
  cur: Cur;
  split: boolean;
};
const LOCAL: Pack[] = [
  { name: 'Transform 12', days: 90, minor: 720_000, cur: 'EGP', split: true },
  { name: 'Strength Base', days: 30, minor: 180_000, cur: 'EGP', split: false },
  { name: 'Lean Start', days: 30, minor: 240_000, cur: 'EGP', split: false },
  { name: 'Lean Start 90', days: 90, minor: 540_000, cur: 'EGP', split: true },
  {
    name: 'Yearly Strong',
    days: 180,
    minor: 1_080_000,
    cur: 'EGP',
    split: true,
  },
];
const AWAY: Pack[] = [
  { name: 'Remote Coaching', days: 30, minor: 9_500, cur: 'USD', split: false },
  { name: 'Remote 90', days: 90, minor: 24_000, cur: 'USD', split: true },
];
const GULF: Pack[] = [
  { name: 'Riyadh Online', days: 30, minor: 45_000, cur: 'SAR', split: false },
  {
    name: 'Riyadh Online 90',
    days: 90,
    minor: 118_000,
    cur: 'SAR',
    split: true,
  },
];
type Plan = {
  seed: number;
  team: 'full' | 'huge';
  /** By workspace: LIFTER's share, new clients in the first and in the last month, what they buy. */
  ws: Record<
    string,
    [share: number, first: number, last: number, packs: Pack[]]
  >;
  other?: [number, number, number, Pack[]];
  /** Late instalments still open, instalments whose plan has not started, refunds this month. */
  late: number;
  waits: number;
  refunds: number;
  /** Currencies whose payments since this day have no rate yet. */
  unrated: Partial<Record<Cur, string>>;
  days: string[];
  /** Who is already paid this month: the first so many. */ paid: number;
  closed?: boolean;
};
const BOTH = [...AWAY, LOCAL[2]!];
const PLANS: Record<'full' | 'hard' | 'huge' | 'done', Plan> = {
  full: {
    seed: 11,
    team: 'full',
    ws: {
      'ws-nile': [3000, 15, 28, LOCAL],
      'ws-zamalek': [2800, 11, 23, [LOCAL[0]!, LOCAL[2]!, LOCAL[4]!]],
      'ws-alex': [2500, 9, 16, [LOCAL[1]!, LOCAL[3]!, LOCAL[4]!]],
      'ws-giza': [2500, 6, 13, [LOCAL[1]!, LOCAL[2]!, LOCAL[3]!]],
      'ws-riyadh': [2000, 4, 9, BOTH],
    },
    late: 7,
    waits: 6,
    refunds: 2,
    unrated: { USD: '2026-12-17' },
    days: ['2026-12-24'],
    paid: 4,
  },
  hard: {
    seed: 37,
    team: 'full',
    ws: {
      'ws-nile': [3000, 17, 13, LOCAL],
      'ws-zamalek': [2800, 14, 9, [LOCAL[0]!, LOCAL[2]!, LOCAL[4]!]],
      'ws-alex': [2500, 12, 7, [LOCAL[1]!, LOCAL[3]!]],
      'ws-giza': [2500, 9, 7, [LOCAL[1]!, LOCAL[2]!, LOCAL[3]!]],
      'ws-riyadh': [2000, 5, 4, AWAY],
    },
    late: 12,
    waits: 3,
    refunds: 4,
    unrated: {},
    days: [],
    paid: 2,
  },
  huge: {
    seed: 23,
    team: 'huge',
    ws: {
      'ws-nile': [3000, 30, 44, LOCAL],
      'ws-zamalek': [2800, 22, 34, LOCAL],
      'ws-riyadh': [2000, 10, 20, [...GULF, ...AWAY]],
    },
    other: [2600, 12, 22, LOCAL],
    late: 31,
    waits: 22,
    refunds: 7,
    unrated: { USD: '2026-12-14', SAR: '2026-12-21' },
    days: ['2026-12-25', '2026-12-25'],
    paid: 17,
  },
  done: {
    seed: 5,
    team: 'full',
    ws: {
      'ws-nile': [3000, 16, 26, LOCAL],
      'ws-zamalek': [2800, 12, 20, [LOCAL[0]!, LOCAL[2]!, LOCAL[4]!]],
      'ws-alex': [2500, 9, 14, [LOCAL[1]!, LOCAL[3]!, LOCAL[4]!]],
      'ws-giza': [2500, 7, 12, [LOCAL[1]!, LOCAL[2]!, LOCAL[3]!]],
      'ws-riyadh': [2000, 5, 9, BOTH],
    },
    late: 0,
    waits: 0,
    refunds: 0,
    unrated: {},
    days: [],
    paid: 99,
    closed: true,
  },
};
const NOW = Date.parse(`${TODAY}T10:00:00Z`);
const EXTRA = [
    'Covered two evening groups',
    'ساعد في افتتاح الفرع',
    'Ran the client challenge',
  ],
  CUT = ['Three days off without notice', 'غاب عن حصتين'];
/** Everybody who can be on the payroll, with the money side of them. */
function staffOf(
  people: Person[],
  paidFirst: number,
  r: () => number,
): Staff[] {
  const list = people.flatMap((p, at): Staff[] => {
    if (p.role === 'owner' || !p.pay || p.invite) return [];
    const joined =
      (p.joined ?? p.added).slice(0, 7) < FIRST_MONTH
        ? FIRST_MONTH
        : (p.joined ?? p.added).slice(0, 7);
    return [
      {
        id: p.id,
        name: p.name,
        role: p.role,
        ws: p.places.map((x) => x.ws),
        cur: p.pay.currency as Cur,
        joined,
        look: lookOf(p.id, at),
        pay: {},
      },
    ];
  });
  const base = new Map(people.map((p) => [p.id, p.pay?.minor ?? 0]));
  /* Nobody is paid before their points are final, and the two people both showcases talk about are still to pay. */
  const wait = paidFirst < 99,
    ready = new Set(
      list
        .filter(
          (s) =>
            s.ws.length &&
            !(
              wait &&
              (s.ws.includes('ws-riyadh') || /karim|yasmin/.test(s.id))
            ),
        )
        .slice(0, paidFirst)
        .map((s) => s.id),
    );
  list.forEach((s, i) => {
    for (let k = 0; k < 12; k++) {
      const m = shiftMonth(FIRST_MONTH, k);
      if (m < s.joined) continue;
      const now = m === THIS_MONTH,
        lines: Line[] = [],
        unit = s.cur === 'EGP' ? 10_000 : 500;
      if (r() < 0.26)
        lines.push({
          id: `l-${s.id}-${m}-a`,
          kind: 'extra',
          minor: unit * (4 + Math.floor(r() * 9)),
          why: EXTRA[Math.floor(r() * 3)]!,
          on: `${m}-18`,
        });
      if (r() < 0.12)
        lines.push({
          id: `l-${s.id}-${m}-b`,
          kind: 'cut',
          minor: unit * (2 + Math.floor(r() * 4)),
          why: CUT[Math.floor(r() * 2)]!,
          on: `${m}-20`,
        });
      const idle = now && !s.ws.length;
      s.pay[m] = {
        base: idle
          ? null
          : Math.round((base.get(s.id)! * (m < '2026-07' ? 0.9 : 1)) / 100) *
            100,
        lines: idle ? [] : lines,
        paid: now
          ? ready.has(s.id)
            ? `${m}-${String(22 + (i % 3)).padStart(2, '0')}`
            : null
          : addDays(`${shiftMonth(m, 1)}-04`, i % 3),
      };
    }
  });
  return list;
}

function build(plan: Plan): Draft {
  const r = dice(plan.seed);
  const crew = team(plan.team, NOW),
    rows = crew.workspaces.map((w) => plan.ws[w.id] ?? plan.other!);
  const ledger = sampleLedger(crew.people);
  /* In the settled sample Riyadh has closed November too. */
  if (plan.closed)
    ledger.closings.push({
      ws: 'ws-riyadh',
      month: '2026-11',
      at: '2026-12-03T09:00:00Z',
    });
  const book: Draft = {
    workspaces: crew.workspaces.map((w, i) => ({
      id: w.id,
      name: w.name,
      finish: w.finish,
      share: rows[i]![0],
    })),
    clients: {},
    payments: [],
    refunds: [],
    dues: [],
    staff: staffOf(crew.people, plan.paid, dice(plan.seed + 1)).filter(
      (x) => !plan.closed || x.ws.length,
    ),
    ledger,
    prices: samplePrices(crew.people),
    rates: { USD: 50.2, SAR: 13.38 },
  };
  let c = 0,
    p = 0;
  const rated = (cur: Cur, on: string) => {
    if (cur === 'EGP') return RATE_ONE;
    const from = plan.unrated[cur];
    if (from && on >= from) return null;
    /* The pound moves a little from day to day. */
    return (
      RATES[cur] - Math.round(daysBetween(on, TODAY) * RATES[cur] * 0.00012)
    );
  };
  const months = Array.from({ length: 12 }, (_, i) =>
    shiftMonth(FIRST_MONTH, i),
  );
  /* The business was already running before the first month shown. */
  const life = [
    ...Array.from({ length: 5 }, (_, i) => shiftMonth(FIRST_MONTH, i - 5)),
    ...months,
  ];
  rows.forEach(([, a, b, packs], wi) => {
    const ws = book.workspaces[wi]!;
    life.forEach((m, li) => {
      const n = Math.max(
        1,
        Math.round(
          (a + ((b - a) * Math.max(0, li - 5)) / 11) * (0.82 + r() * 0.36),
        ),
      );
      for (let i = 0; i < n; i++) {
        const on0 = `${m}-${String(1 + Math.floor(r() * lengthOf(m))).padStart(2, '0')}`;
        if (on0 > TODAY) continue;
        const pack = packs[Math.floor(r() * packs.length)]!;
        const client: Client = {
          id: `c-${++c}`,
          name: nameAt(c),
          ws: ws.id,
          pack: pack.name,
          since: on0,
        };
        book.clients[client.id] = client;
        let start = on0;
        for (let round = 0; ; round++) {
          const of = pack.split ? 2 : 1;
          for (let seq = 1; seq <= of; seq++) {
            const on = addDays(start, (seq - 1) * 30);
            const minor = pack.minor / of;
            if (on > TODAY)
              book.dues.push({
                id: `d-${++p}`,
                client: client.id,
                ws: ws.id,
                why: 'next',
                seq,
                of,
                minor,
                share: shareOf(minor, ws.share),
                cur: pack.cur,
                on,
              });
            else
              book.payments.push({
                id: `p-${++p}`,
                client: client.id,
                ws: ws.id,
                why: seq > 1 ? 'next' : round ? 'renewal' : 'new',
                seq,
                of,
                minor,
                cur: pack.cur,
                rate: rated(pack.cur, on),
                ...(rated(pack.cur, on) === null
                  ? {
                      day:
                        pack.cur === 'SAR'
                          ? plan.days[0]!
                          : plan.days[
                              on < '2026-12-17' ? 0 : plan.days.length - 1
                            ]!,
                    }
                  : {}),
                share: shareOf(minor, ws.share),
                on,
              });
          }
          start = addDays(start, pack.days);
          if (start > TODAY || r() > 0.52) break;
        }
      }
    });
  });
  /* Some second payments did not come: they are open, and their day has passed. */
  const recent = book.payments
    .filter(
      (x) => x.why === 'next' && x.on >= addDays(TODAY, -26) && x.on < TODAY,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < plan.late && recent.length; i++) {
    const x = recent.splice(Math.floor(r() * recent.length), 1)[0]!;
    book.payments.splice(book.payments.indexOf(x), 1);
    book.dues.push({
      id: x.id.replace('p', 'd'),
      client: x.client,
      ws: x.ws,
      why: 'next',
      seq: x.seq,
      of: x.of,
      minor: x.minor,
      share: x.share,
      cur: x.cur,
      on: x.on,
    });
  }
  /* New clients whose first plan was not delivered yet. */
  const young = book.dues
    .filter(
      (d) =>
        d.on &&
        d.on > TODAY &&
        book.clients[d.client]!.since >= addDays(TODAY, -20),
    )
    .slice(0, plan.waits);
  for (const d of young) {
    d.on = null;
    d.waits = 'plan';
  }
  if (!plan.waits) book.dues = book.dues.filter((d) => d.on);
  /* Money given back this month, some of it for an older payment. */
  const back = book.payments.filter(
    (x) => x.cur === 'EGP' && x.on >= '2026-11-05' && x.on <= '2026-12-12',
  );
  for (let i = 0; i < plan.refunds && back.length; i++) {
    const x = back.splice(Math.floor(r() * back.length), 1)[0]!;
    const minor = i % 2 ? Math.round(x.minor / 200) * 100 : x.minor;
    book.refunds.push({
      id: `r-${i + 1}`,
      pay: x.id,
      client: x.client,
      ws: x.ws,
      minor,
      cur: x.cur,
      rate: x.rate,
      share:
        minor === x.minor ? x.share : Math.round((x.share * minor) / x.minor),
      on: addDays('2026-12-14', (i * 3) % 10),
    });
  }
  if (plan.refunds > 1)
    for (const x of book.payments
      .filter((y) => y.on.startsWith('2026-10'))
      .slice(3, 5))
      book.refunds.push({
        id: `r-o${x.id}`,
        pay: x.id,
        client: x.client,
        ws: x.ws,
        minor: x.minor,
        cur: x.cur,
        rate: x.rate,
        share: x.share,
        on: '2026-11-09',
      });
  return book;
}

/** The Lab's own situation: a first month, most of it in dollars without a rate, coaches without a salary. */
function first(): Draft {
  const crew = team('small', NOW);
  /* Four coaches who have just joined: no salary, no points, no price yet. */
  const book: Draft = {
    workspaces: crew.workspaces
      .slice(0, 1)
      .map((w) => ({ id: w.id, name: w.name, finish: w.finish, share: 3000 })),
    clients: {},
    payments: [],
    refunds: [],
    dues: [],
    staff: staffOf(crew.people, 0, dice(3)).map((s) => ({
      ...s,
      pay: { [THIS_MONTH]: { base: null, lines: [], paid: null } },
    })),
    ledger: { events: [], closings: [], work: [] },
    prices: [],
    rates: { USD: 50.2, SAR: 13.38 },
  };
  const list: [Cur, number, number, number?][] = [
    ['EGP', 42_000, 3, 1],
    ['EGP', 168_000, 4],
    ['EGP', 42_000, 6],
    ['EGP', 84_000, 8],
    ['EGP', 42_000, 10, 1],
    ['EGP', 168_000, 13],
    ['EGP', 42_000, 16],
    ['EGP', 84_000, 21],
    ['USD', 126_000, 2],
    ['USD', 168_000, 5, 1],
    ['USD', 252_000, 7],
    ['USD', 168_000, 9],
    ['USD', 126_000, 11],
    ['USD', 168_000, 12, 1],
    ['USD', 252_000, 15],
    ['USD', 168_000, 17],
    ['USD', 126_000, 19],
    ['USD', 168_000, 20, 1],
    ['USD', 168_000, 22],
  ];
  list.forEach(([cur, minor, day, split], i) => {
    const id = `c-${i + 1}`,
      on = `2026-12-${String(day).padStart(2, '0')}`;
    book.clients[id] = {
      id,
      name: nameAt(i + 40),
      ws: 'ws-nile',
      pack: cur === 'EGP' ? 'Move Better Starter' : 'Steady Activity',
      since: on,
    };
    book.payments.push({
      id: `p-${i + 1}`,
      client: id,
      ws: 'ws-nile',
      why: 'new',
      seq: 1,
      of: split ? 2 : 1,
      minor,
      cur,
      rate: cur === 'EGP' ? RATE_ONE : null,
      ...(cur === 'EGP' ? {} : { day: '2026-12-22' }),
      share: shareOf(minor, 3000),
      on,
    });
    if (split)
      book.dues.push({
        id: `d-${i + 1}`,
        client: id,
        ws: 'ws-nile',
        why: 'next',
        seq: 2,
        of: 2,
        minor,
        share: shareOf(minor, 3000),
        cur,
        on: day < 8 ? addDays(on, 30) : null,
        ...(day < 8 ? {} : { waits: 'plan' as const }),
      });
  });
  return book;
}
const empty = (): Draft => ({
  workspaces: [
    { id: 'ws-nile', name: 'Nile Strength Club', finish: 1, share: 3000 },
  ],
  clients: {},
  payments: [],
  refunds: [],
  dues: [],
  staff: [],
  ledger: { events: [], closings: [], work: [] },
  prices: [],
});

/** Names nobody planned for and amounts nobody expects, on an ordinary month. */
function worst(b: Draft): Draft {
  const people = [
    'Abdelrahman Mohamed Elsayed Abdelfattah Elsharkawy',
    'Li',
    'محمد عبد الرحمن إبراهيم السيد أبو العينين',
    'Wolfeschlegelsteinhausenbergerdorff',
    'O',
    "Siobhán O'Connor-Fitzgerald",
    '👩‍🏫 Coach Mona',
    'عبدالمنعمالسيدعبدالفتاحإبراهيم',
  ];
  const places = [
    'The International Strength & Conditioning Academy of New Cairo and Sheikh Zayed',
    'X',
    'أكاديمية القاهرة الدولية للقوة واللياقة البدنية وإعداد الأبطال',
    'Superlongworkspacenamewithoutanyspaces',
    'Gym 24/7',
  ];
  const staff = b.staff.map((s, i) => ({
    ...s,
    name: people[i % people.length]!,
    pay: Object.fromEntries(
      Object.entries(s.pay).map(([m, p]) => [
        m,
        i === 0 && p.base
          ? { ...p, base: 45_000_000 }
          : i === 1 && p.base
            ? { ...p, base: 100 }
            : p,
      ]),
    ),
  }));
  const clients = Object.fromEntries(
    Object.entries(b.clients).map(([k, c], i) => [
      k,
      i % 3
        ? c
        : {
            ...c,
            name: people[(i / 3) % people.length]!,
            pack: 'Transformation, nutrition and lifestyle coaching, twelve months, paid in three parts',
          },
    ]),
  );
  const big = <T extends { minor: number; cur: Cur }>(
    l: T[],
    more: (q: T) => T,
  ) => l.map((q, i) => (q.cur === 'EGP' && i % 17 === 0 ? more(q) : q));
  return {
    ...b,
    staff,
    clients,
    workspaces: b.workspaces.map((w, i) => ({
      ...w,
      name: places[i % places.length]!,
    })),
    payments: big(b.payments, (q) => ({
      ...q,
      minor: q.minor * 300,
      share: q.share * 300,
    })),
    dues: big(b.dues, (q) => ({
      ...q,
      minor: q.minor * 300,
      share: q.share * 300,
    })),
  };
}

/* ------------------------------------------------------------- points */

const KIND: Record<LedgerEvent['kind'], string> = {
  activation: 'start',
  acquisition: 'signup',
  results: 'results',
  manual: 'hand',
  plan_delay: 'latePlan',
  checkin_delay: 'lateCheck',
  refund: 'refund',
  dispute: 'given',
};
/** One person's month as the salary sees it: what the points came from, what they are worth, and who still has to close it. */
function pointsOf(d: Draft, s: Staff, month: string): Points | null {
  const mine = d.ledger.events.filter(
    (e) => e.person === s.id && e.month === month,
  );
  if (!mine.length) return null;
  const places = [...new Set([...mine.map((e) => e.ws), ...s.ws])].filter(
      (ws) =>
        d.ledger.events.some(
          (e) => e.ws === ws && e.person === s.id && e.month <= month,
        ),
    ),
    p = monthPoints(d.ledger, s.id, month, places),
    price = priceIn(d.prices, s.id, month),
    by = new Map<string, Group>();
  for (const e of mine) {
    const id =
        e.original && e.original !== month ? `old:${e.original}` : KIND[e.kind],
      g = by.get(id) ?? { id, c: 0, n: 0 };
    g.c += e.c;
    g.n += 1;
    by.set(id, g);
  }
  const older = p.older.map((o) => {
      const q = priceIn(d.prices, s.id, o.month);
      return {
        ...o,
        minor: q && (!price || q.cur === price.cur) ? times(o.net, q.minor) : 0,
      };
    }),
    own = p.net - p.older.reduce((n, o) => n + o.net, 0);
  return {
    month,
    net: p.net,
    own,
    older,
    value: price ? { minor: price.minor, cur: price.cur } : null,
    minor: Math.max(
      0,
      (price ? times(own, price.minor) : 0) +
        older.reduce((n, o) => n + o.minor, 0),
    ),
    open: places.filter(
      (ws) => !d.ledger.closings.some((c) => c.ws === ws && c.month === month),
    ),
    groups: [...by.values()].filter((g) => g.c).sort((a, b) => b.c - a.c),
    results: mine.some((e) => e.kind === 'results'),
  };
}
const samplePrices = (people: readonly Person[]): Price[] =>
  people
    .filter((p) => p.role !== 'owner' && p.pay)
    .map((p) => ({
      person: p.id,
      from: '2026-10',
      minor: p.pay!.currency === 'USD' ? 300 : 10_000,
      cur: p.pay!.currency as Cur,
      rev: 1,
    }));

export function sample(state: SampleState): Book {
  const { ledger, ...d } =
    state === 'first'
      ? first()
      : state === 'empty'
        ? empty()
        : state === 'worst'
          ? worst(build(PLANS.full))
          : build(
              PLANS[
                state === 'hard' || state === 'huge' || state === 'done'
                  ? state
                  : 'full'
              ],
            );
  const points: Book['points'] = {},
    reviews: Book['reviews'] = {};
  for (const s of d.staff)
    for (const m of Object.keys(s.pay)) {
      const p = pointsOf({ ...d, ledger }, s, pointsMonthOf(m, s));
      if (p) points[pointsKey(s.id, m)] = p;
    }
  for (const e of ledger.events)
    if (e.month === pointsMonthOf(THIS_MONTH) && e.dispute?.state === 'open')
      reviews[e.ws] = (reviews[e.ws] ?? 0) + 1;
  return { ...d, today: TODAY, first: FIRST_MONTH, plans: {}, points, reviews };
}
