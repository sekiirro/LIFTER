/** Six months of made-up points for the people of the samples, by the real rules. */

type Kind =
  | 'activation'
  | 'acquisition'
  | 'results'
  | 'manual'
  | 'plan_delay'
  | 'checkin_delay'
  | 'refund'
  | 'dispute';
export type MonthPoints = {
  person: string;
  month: string;
  /** Hundredths. */ net: number;
  older: { month: string; net: number }[];
  closed: boolean;
};

export const LEDGER_TODAY = '2026-12-25';
export const LEDGER_MONTHS = [
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
  '2026-12',
] as const;
export type Both = { en: string; ar: string };
export type LedgerEvent = {
  id: string;
  person: string;
  ws: string;
  kind: Kind;
  /** Signed hundredths of a point. */
  c: number;
  /** The day it was recorded. */
  at: string;
  /** The month it counts in. */
  month: string;
  /** The month it belongs to, when that one was already closed. */
  original?: string;
  op?: 'add' | 'deduct' | 'correct' | 'reattribute';
  /** Written by the platform owner. Automatic events have none. */
  reason?: Both;
  /** The entry this one corrects, moves or gives back. */
  of?: string;
  /** Only on a late check-in: under review, or how the review ended. */
  dispute?: {
    why: DisputeWhy;
    state: 'open' | 'valid' | 'falseFollowUp' | 'additionalPenalty';
  };
  /** Only on monthly results. Weights are hundredths of a point for one. */
  results?: {
    of: 'transformation' | 'feedback';
    good: number;
    bad: number;
    plus: number;
    minus: number;
  };
};
export const DISPUTE_WHYS = [
  'follow_up_not_recorded',
  'recorded_time_incorrect',
  'client_unreachable',
  'wrong_trainer_attributed',
  'system_or_technical_issue',
] as const;
export type DisputeWhy = (typeof DISPUTE_WHYS)[number];
/** Closing is per workspace and month, and final. */
export type Closing = { ws: string; month: string; at: string };
/** How much there was to do, so a late one can be read as "2 of 96". */
export type Work = {
  person: string;
  month: string;
  checkins: number;
  plans: number;
};
export type Ledger = {
  events: LedgerEvent[];
  closings: Closing[];
  work: Work[];
};
type P = {
  id: string;
  role: string;
  invite: unknown;
  joined: string | null;
  added: string;
  places: { ws: string; since: string; clients: number }[];
  left: { ws: string; since: string; until: string }[];
};

const roll = (seed: string) => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
};
const day = (month: string, d: number) =>
  `${month}-${String(Math.max(1, Math.min(month === '2026-12' ? 24 : 28, Math.round(d)))).padStart(2, '0')}T10:00:00Z`;

const WHY = {
  cover: {
    en: 'Covered another coach’s clients for a week',
    ar: 'تغطية عملاء مدرب تاني لمدة أسبوع',
  },
  weekend: {
    en: 'Helped a new client over the weekend',
    ar: 'مساعدة عميل جديد في إجازة الأسبوع',
  },
  meeting: {
    en: 'Missed the monthly team call',
    ar: 'غياب عن مكالمة الفريق الشهرية',
  },
  october: {
    en: 'October: this client started with Hana, it was counted for someone else',
    ar: 'أكتوبر: العميل ده بدأ مع هنا، واتحسب لحد تاني',
  },
  training: {
    en: 'Trained the new sales colleague',
    ar: 'تدريب زميل السيلز الجديد',
  },
} satisfies Record<string, Both>;

/**
 * Written by hand for the people both pages talk about.
 * starts: new clients per workspace. late: [first plans late, check-ins late]. results: [transformations, happy, unhappy].
 */
type Month = {
  starts?: Record<string, number>;
  plans?: number;
  checkins?: number;
  results?: [number, number, number];
  hand?: [c: number, why: keyof typeof WHY, original?: string][];
  refund?: number;
};
const BY_HAND: Record<string, Partial<Record<string, Month>>> = {
  /* 5, 8.5, 6, 7.5, 11, and 5.5 so far. November is closed everywhere. */
  'karim-mahmoud': {
    '2026-07': {
      starts: { nile: 2, zamalek: 1 },
      checkins: 2,
      results: [1, 3, 1],
    },
    '2026-08': {
      starts: { nile: 3, zamalek: 2, alex: 1 },
      checkins: 1,
      results: [1, 2, 0],
    },
    '2026-09': {
      starts: { nile: 2, zamalek: 2, alex: 1 },
      plans: 1,
      results: [1, 2, 1],
    },
    '2026-10': {
      starts: { nile: 3, zamalek: 2, alex: 1 },
      plans: 1,
      checkins: 1,
      results: [1, 3, 1],
    },
    '2026-11': {
      starts: { nile: 4, zamalek: 3, alex: 1 },
      plans: 1,
      checkins: 2,
      results: [2, 4, 1],
    },
    '2026-12': {
      starts: { nile: 3, zamalek: 2, alex: 1 },
      plans: 1,
      checkins: 2,
      hand: [[100, 'cover']],
    },
  },
  /* An open review in a closed November. */
  'yasmin-ali': {
    '2026-10': { starts: { nile: 4 }, checkins: 1, results: [1, 2, 0] },
    '2026-11': { starts: { nile: 3 }, checkins: 2, results: [1, 3, 1] },
    '2026-12': { starts: { nile: 4 }, checkins: 1 },
  },
  /* A November below zero. */
  'youssef-gamal': {
    '2026-10': { starts: { alex: 2 }, checkins: 2, results: [0, 1, 1] },
    '2026-11': {
      starts: { alex: 1 },
      plans: 1,
      checkins: 3,
      results: [0, 1, 1],
    },
    '2026-12': { starts: { alex: 2 }, checkins: 1 },
  },
  /* A correction in December that belongs to October. */
  'hana-fouad': {
    '2026-10': { starts: { alex: 4 }, results: [1, 3, 0] },
    '2026-11': { starts: { alex: 5 }, checkins: 1, results: [2, 3, 0] },
    '2026-12': { starts: { alex: 3 }, hand: [[100, 'october', '2026-10']] },
  },
  /* Closed in Giza, still open in Riyadh. */
  'omar-sherif': {
    '2026-11': { starts: { riyadh: 3, giza: 2 }, plans: 1, results: [1, 2, 0] },
    '2026-12': { starts: { riyadh: 2, giza: 1 }, checkins: 1 },
  },
  'farah-yasser': { '2026-12': {} },
  'nour-elsherif': {
    '2026-10': { starts: { nile: 5, zamalek: 4 }, refund: 1 },
    '2026-11': {
      starts: { nile: 6, zamalek: 4 },
      refund: 1,
      hand: [[100, 'training']],
    },
    '2026-12': { starts: { nile: 4, zamalek: 3 } },
  },
  'adam-wael': {
    '2026-11': { starts: { nile: 1 }, checkins: 4, hand: [[-100, 'meeting']] },
    '2026-12': {},
  },
};
const keyOf = (id: string) => id.replace(/^p-/, '').replace(/-\d+$/, '');

export function sampleLedger(people: readonly P[]): Ledger {
  const events: LedgerEvent[] = [],
    work: Work[] = [],
    all = new Set<string>();
  for (const p of people) {
    for (const x of p.places) all.add(x.ws);
    if (p.role === 'owner' || p.invite) continue;
    const r = roll(`${p.id}·points`),
      key = keyOf(p.id),
      first = (p.joined ?? p.added).slice(0, 7);
    let n = 0;
    const add = (e: Omit<LedgerEvent, 'id' | 'person'>) => {
      const id = `${p.id}·${++n}`;
      events.push({ id, person: p.id, ...e });
      return id;
    };
    for (const month of LEDGER_MONTHS) {
      if (month < first) continue;
      const share = month === '2026-12' ? 0.8 : 1;
      const places = [
        ...p.places.map((x) => ({
          ws: x.ws,
          since: x.since,
          clients: x.clients,
        })),
        ...p.left
          .filter((x) => x.until.slice(0, 7) >= month)
          .map((x) => ({ ws: x.ws, since: x.since, clients: 6 })),
      ].filter((x) => x.since.slice(0, 7) <= month);
      if (!places.length) continue;
      const sales = p.role === 'sales',
        clients = places.reduce((s, x) => s + x.clients, 0);
      const m: Month = BY_HAND[key]?.[month] ?? {
        starts: Object.fromEntries(
          places.map((x) => [
            x.ws.replace(/^ws-/, ''),
            Math.round(
              (sales ? 2 + r() * 4 : x.clients * (0.12 + r() * 0.24)) * share,
            ),
          ]),
        ),
        ...(sales
          ? { refund: r() < 0.22 ? 1 : 0 }
          : {
              plans: r() < 0.2 ? 1 : 0,
              checkins: Math.floor(r() * 3),
              ...(month === '2026-12'
                ? {}
                : {
                    results: [
                      Math.floor(r() * 2.4),
                      1 + Math.floor(r() * 3),
                      r() < 0.4 ? 1 : 0,
                    ] as [number, number, number],
                  }),
            }),
      };
      const at = (k: number, of: number) =>
        day(month, 2 + ((k + r() * 0.8) / Math.max(1, of)) * 25);
      const total = Object.values(m.starts ?? {}).reduce((s, x) => s + x, 0);
      let k = 0;
      for (const [ws, c] of Object.entries(m.starts ?? {}))
        for (let i = 0; i < c; i++)
          add({
            ws: `ws-${ws}`,
            kind: sales ? 'acquisition' : 'activation',
            c: 100,
            at: at(k++, total),
            month,
          });
      const main = places[0]!.ws;
      for (let i = 0; i < (m.plans ?? 0); i++)
        add({
          ws: places[i % places.length]!.ws,
          kind: 'plan_delay',
          c: -100,
          at: at(i, 2),
          month,
        });
      const late: string[] = [];
      for (let i = 0; i < (m.checkins ?? 0); i++)
        late.push(
          add({
            ws: places[i % places.length]!.ws,
            kind: 'checkin_delay',
            c: -50,
            at: at(i, m.checkins!),
            month,
          }),
        );
      for (let i = 0; i < (m.refund ?? 0); i++)
        add({ ws: main, kind: 'refund', c: -100, at: day(month, 19), month });
      if (m.results) {
        const [ch, good, bad] = m.results,
          when = day(month, 28);
        if (ch)
          add({
            ws: main,
            kind: 'results',
            c: ch * 100,
            at: when,
            month,
            results: {
              of: 'transformation',
              good: ch,
              bad: 0,
              plus: 100,
              minus: 0,
            },
          });
        if (good || bad)
          add({
            ws: main,
            kind: 'results',
            c: (good - bad) * 100,
            at: when,
            month,
            results: { of: 'feedback', good, bad, plus: 100, minus: -100 },
          });
      }
      for (const [c, why, original] of m.hand ?? [])
        add({
          ws: main,
          kind: 'manual',
          c,
          at: day(month, original ? 9 : 14),
          month,
          op: original ? 'correct' : c > 0 ? 'add' : 'deduct',
          reason: WHY[why],
          ...(original
            ? {
                original,
                of: events.find(
                  (e) => e.person === p.id && e.month === original,
                )?.id,
              }
            : {}),
        });
      if (key === 'yasmin-ali' && month === '2026-11')
        events.find((e) => e.id === late[1])!.dispute = {
          why: 'client_unreachable',
          state: 'open',
        };
      /* A November check-in was looked at again after November had closed, so its half point came back in December. */
      if (key === 'karim-mahmoud' && month === '2026-12') {
        const old = events.find(
          (e) =>
            e.person === p.id &&
            e.month === '2026-11' &&
            e.kind === 'checkin_delay',
        )!;
        old.dispute = { why: 'recorded_time_incorrect', state: 'valid' };
        add({
          ws: old.ws,
          kind: 'dispute',
          c: 50,
          at: day('2026-12', 6),
          month: '2026-12',
          original: '2026-11',
          of: old.id,
        });
      }
      if (!sales)
        work.push({
          person: p.id,
          month,
          checkins: Math.max(
            m.checkins ?? 0,
            Math.round(clients * 4.2 * share),
          ),
          plans: Math.max(m.plans ?? 0, total + (m.plans ?? 0)),
        });
    }
  }
  const closings: Closing[] = [];
  /* Everything up to October is closed. November is still open in Riyadh. December cannot be closed before it ends. */
  for (const ws of all)
    for (const month of LEDGER_MONTHS)
      if (month < '2026-12' && !(month === '2026-11' && ws === 'ws-riyadh'))
        closings.push({
          ws,
          month,
          at: `${month === '2026-11' ? '2026-12' : LEDGER_MONTHS[LEDGER_MONTHS.indexOf(month) + 1]}-03T09:00:00Z`,
        });
  return { events, closings, work };
}

/** Exactly what `worth()` in points.ts wants. `places`: every workspace that has to be closed for this person. */
export function monthPoints(
  ledger: Pick<Ledger, 'events' | 'closings'>,
  person: string,
  month: string,
  places: readonly string[] = [],
): MonthPoints {
  const mine = ledger.events.filter(
      (e) => e.person === person && e.month === month,
    ),
    older = new Map<string, number>();
  for (const e of mine)
    if (e.original && e.original !== month)
      older.set(e.original, (older.get(e.original) ?? 0) + e.c);
  const need = new Set([...places, ...mine.map((e) => e.ws)]);
  return {
    person,
    month,
    net: mine.reduce((n, e) => n + e.c, 0),
    older: [...older].map(([m, net]) => ({ month: m, net })),
    closed: [...need].every((ws) =>
      ledger.closings.some((c) => c.ws === ws && c.month === month),
    ),
  };
}
