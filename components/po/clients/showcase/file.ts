/**
 * The whole file of an invented client, and what happens to it when something is done. It answers as the database does: the same
 * shape, a new revision after every change, one key for one intent. Nobody here exists and nothing leaves the browser.
 */
import { displayName } from '../../../../lib/client-directory/table-model';
import type { Said } from '../answers';
import { coachFileFrom } from '../../../../lib/client-file/coach';
import { clientFrom, type Raw } from '../live';
import {
  add,
  between,
  dayOf,
  type Client,
  type Note,
  type Plan,
} from '../model';
import {
  COACHES,
  GYMS,
  PACKS,
  peopleOf,
  type GymKey,
  type Person,
} from './people';

const HOUR = 3_600_000;
const mix = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) % 10_000) / 10_000;
};
const uid = (kind: string, n: number) =>
  `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Who is looking. The database knows more people than a gym owner is told about. */
export type Eye = 'po' | 'owner' | 'coach';
export const ME = {
  po: 'f0000000-0000-4000-8000-000000000001',
  owner: 'f0000000-0000-4000-8000-000000000002',
  coach: COACHES[0]!.id,
} as const;
/** Numbers nobody has: Egypt gives out no mobile number that begins like these. */
export const phoneOf = (n: number) =>
  n % 9 === 8 ? null : `+2010000${String(n % 100_000).padStart(5, '0')}`;
export type More = Parameters<typeof clientFrom>[2];
/** What the server keeps about one client. */
export type Kept = { raw: Raw; more: More; eye: Eye };

/** One of each, in the small gym: the file opens on them by their name in tools and pictures. */
export const CASES = {
  two: 5, // a late review and two days left
  late: 0, // eleven days late
} as const;

const BODY = [
  ['waist', 84, -0.42, 'cm', 'سم'],
  ['hips', 101, -0.3, 'cm', 'سم'],
  ['chest', 98, 0.08, 'cm', 'سم'],
  ['arm', 33, 0.05, 'cm', 'سم'],
  ['thigh', 58, -0.1, 'cm', 'سم'],
] as const;
const SAID = [
  [
    'Slept badly for three nights, but I did not miss a workout.',
    'نمت وحش 3 ليالي، بس ما فوّتش ولا تمرينة.',
  ],
  [
    'Knee hurts a little on the last set of squats.',
    'ركبتي بتوجعني شوية في آخر مجموعة سكوات.',
  ],
  [
    'Good week. The new breakfast keeps me full until two.',
    'أسبوع حلو. الفطار الجديد مشبعني لحد الساعة 2.',
  ],
  ['Travelled for work, ate out twice.', 'كنت مسافر شغل، وأكلت برة مرتين.'],
];
const NOTES = [
  [
    'Left knee: no lunges until she sees the doctor. Leg press instead.',
    'الركبة الشمال: مفيش لانجز لحد ما الدكتور يشوفها. ليج برس بدالها.',
  ],
  [
    'Pays in cash at the front desk, usually on a Thursday.',
    'بيدفع كاش في الاستقبال، غالبًا يوم الخميس.',
  ],
  [
    'Prefers voice messages. Answers after nine in the evening.',
    'بيفضّل الرسايل الصوت، وبيرد بعد 9 بالليل.',
  ],
  [
    'Asked about training for a 10 km run in spring.',
    'سأل عن تمرين لجري 10 كيلو في الربيع.',
  ],
];

export function keptOf(
  p: Person,
  eye: Eye,
  ar: boolean,
  twins: Person[],
): Kept {
  const now = Math.floor(Date.now() / 60_000) * 60_000,
    today = dayOf(now),
    n = Number(p.id.slice(-6)),
    r = (k: number) => mix(n, 100 + k),
    life = p.row.lifecycleState,
    began = !!p.term.start,
    approved = life !== 'pending_approval';
  const pack = PACKS[p.pack]!,
    term: Raw = { ...p.term },
    start = p.term.start as string | null;
  /* Two of three have been here before. The weekly count runs on from the first day, so earlier terms end whole weeks before. */
  const past = began && n % 3 !== 0,
    from = past ? add(start!, -7 * (15 + (n % 5))) : start,
    old = past ? PACKS[1]! : null,
    ice = past && n % 5 === 1 ? 7 : 0;
  const oldEnd = past ? add(from!, 90 + ice) : null;
  const earlier: Raw[] = past
    ? [
        {
          id: uid('8', 500_000 + n),
          how: 'first',
          pack: {
            id: old!.id,
            version: old!.id,
            name: old!.name,
            days: 90,
            tier: 1,
          },
          was: [],
          start: from,
          end: oldEnd,
          contract: add(from!, 90),
          price: old!.minor,
          cur: 'EGP',
          payments: [
            {
              id: uid('9', 500_000 + n),
              due: from,
              paid: from,
              booked: from,
              minor: old!.minor,
              n: 1,
              of: 1,
              back: 0,
            },
          ],
          freezes: ice
            ? [
                {
                  id: uid('6', 500_000 + n),
                  on: add(from!, 28),
                  days: 10,
                  held: 7,
                  stopped: add(from!, 35),
                  removed: false,
                },
              ]
            : [],
        },
      ]
    : [];
  if (past) term.how = 'renewal';
  /* Three payments: the last one is late for one in twelve and due for the others. */
  if (began && n % 6 === 2 && pack.days >= 90) {
    const part = Math.round(pack.minor / 300) * 100,
      lateBy = n % 12 === 2;
    term.payments = [0, 1, 2].map((i) => {
      const due =
          i < 2 ? add(start!, i * 7) : lateBy ? add(today, -4) : add(today, 9),
        paid = i < 2 && due <= today ? due : null;
      return {
        id: uid('9', 600_000 + n * 3 + i),
        due,
        paid,
        booked: paid,
        minor: i < 2 ? part : pack.minor - 2 * part,
        n: i + 1,
        of: 3,
        back: 0,
      };
    });
  }
  if (!began)
    term.payments = [
      {
        id: uid('9', 700_000 + n),
        due: approved ? add(today, -3) : null,
        paid: approved ? add(today, -3) : null,
        booked: approved ? add(today, -3) : null,
        minor: pack.minor,
        n: 1,
        of: 1,
        back: 0,
      },
    ];
  const refunded = life === 'refunded';
  const weeksPast: Raw[] = [];
  if (past)
    for (let k = 1; k * 7 < 90 + ice; k++) {
      const on = add(from!, k * 7);
      if (ice && k * 7 >= 28 && k * 7 < 35) continue;
      const sent = Date.parse(`${on}T11:00:00Z`) + r(k) * 20 * HOUR,
        no = r(20 + k) < 0.12;
      weeksPast.push({
        id: uid('5', 5_000_000 + n * 40 + k),
        on,
        until: `${add(on, 4)}T21:00:00Z`,
        sent: no ? null : new Date(sent).toISOString(),
        seen: no
          ? null
          : new Date(sent + (4 + r(40 + k) * 18) * HOUR).toISOString(),
        by: no ? null : COACHES[(n + 1) % 4]!.id,
        mark: no ? null : 'confirmed',
      });
    }
  const weeks = [...weeksPast, ...p.weeks],
    sent = weeks.filter((w) => w.sent);
  const w0 = p.weights[0]?.[1] ?? 80;
  const readings: Raw[] = sent.flatMap((w, i) => {
    const cur = p.weights.find(([on]) => on === w.on)?.[1],
      v =
        cur ??
        Math.round((w0 + (sent.length - p.weights.length - i) * 0.42) * 10) /
          10,
      at = `${w.on as string}T12:00:00Z`;
    const one = (
      type: string,
      value: number,
      k: number,
      en: string,
      arUnit: string,
    ): Raw => ({
      id: uid('c', n * 10_000 + i * 10 + k),
      type,
      on: w.on,
      value,
      unit_en: en,
      unit_ar: arUnit,
      from: 'checkin',
      week: w.id,
      by: null,
      stamp: at,
      /* One was typed wrong by the client, and the coach put it right. */
      was:
        type === 'bodyWeight' && i === sent.length - 3
          ? [
              {
                value: Math.round((value + 9) * 10) / 10,
                at: `${add(w.on as string, 1)}T09:00:00Z`,
                by: COACHES[n % 4]!.id,
              },
            ]
          : [],
    });
    return [
      one('bodyWeight', v, 0, 'kg', 'كجم'),
      ...BODY.slice(0, n % 4 === 3 ? 1 : 5).flatMap(([t, a, s, en, arU], k) =>
        i % (k > 1 ? 2 : 1) === 0
          ? [
              one(
                t,
                Math.round(
                  (a + r(60 + k) * 10 + s * i + (mix(n + i, k) - 0.5) * 0.7) *
                    10,
                ) / 10,
                k + 1,
                en,
                arU,
              ),
            ]
          : [],
      ),
    ];
  });
  if (life === 'active' && n % 4 === 1 && sent.length)
    readings.push({
      id: uid('c', n * 10_000 + 9_999),
      type: 'bodyWeight',
      on: add(today, -1),
      value: p.weights.at(-1)?.[1] ?? w0,
      unit_en: 'kg',
      unit_ar: 'كجم',
      from: 'manual',
      week: null,
      by: COACHES[n % 4]!.id,
      stamp: `${add(today, -1)}T09:00:00Z`,
      was: [],
    });
  const people = Object.fromEntries([
    ...COACHES.map((x) => [
      x.id,
      { name: x.name, role: 'trainer', look: x.look, here: true },
    ]),
    [
      ME.owner,
      {
        name: 'Hossam El-Masry',
        role: 'workspace_owner',
        look: COACHES[3]!.look,
        here: false,
      },
    ],
    [
      ME.po,
      {
        name: 'Mariam Samy',
        role: 'platform_owner',
        look: COACHES[0]!.look,
        here: false,
      },
    ],
  ]);
  const raw: Raw = {
    status: 'ok',
    now: new Date(now).toISOString(),
    today,
    life,
    coach: p.coach === null ? null : COACHES[p.coach]!.id,
    from,
    client: {
      id: p.id,
      ws: GYMS[p.gym].id,
      ws_name: GYMS[p.gym].name,
      name: displayName(p.row),
      username: p.row.platformUsername,
      telegram: p.row.telegramUsername,
      code: p.id.slice(-8).toUpperCase(),
      joined: from ?? p.row.joinedAt.slice(0, 10),
      approval: approved ? 'approved' : 'pending-approval',
      closed: refunded,
    },
    people,
    terms: [...earlier, term],
    weeks,
    readings,
    asked: [
      { type: 'bodyWeight', unit_en: 'kg', unit_ar: 'كجم', min: 30, max: 250 },
      ...BODY.map(([type, , , en, arU]) => ({
        type,
        unit_en: en,
        unit_ar: arU,
        min: 10,
        max: 250,
      })),
    ],
    twins: twins.map((x) => ({
      id: x.id,
      ws: GYMS[x.gym].id,
      ws_name: GYMS[x.gym].name,
      username: x.row.platformUsername,
    })),
    refund: refunded
      ? { on: add(today, -6), minor: pack.minor, cur: 'EGP' }
      : null,
  };
  const people4 = [
    COACHES[n % 4]!,
    { id: ME.owner, name: 'Hossam El-Masry' },
    { id: ME.po, name: 'Mariam Samy' },
    COACHES[(n + 1) % 4]!,
  ];
  const notes: Note[] =
    began && n % 7 !== 6
      ? Array.from({ length: n % 5 === 0 ? 34 : 5 }, (_, i): Note => {
          const by = people4[i % 4]!,
            words = NOTES[i % NOTES.length]!;
          return {
            id: uid('d', n * 100 + i),
            by: by.id,
            name: by.name,
            gone: false,
            on: new Date(now - (i * 61 + 5) * HOUR).toISOString(),
            edited: i === 2 ? new Date(now - 40 * HOUR).toISOString() : null,
            pinned: i === 0 ? new Date(now - 3 * HOUR).toISOString() : null,
            text: words[ar ? 1 : 0]!,
          };
        })
      : [];
  const plan = (kind: 'workout' | 'nutrition'): Plan => {
    if (
      !approved ||
      (life === 'awaiting_activation' && (n % 3 === 0 || kind === 'nutrition'))
    )
      return null;
    const base = {
      rev: 2,
      ahead: kind === 'nutrition' && n % 9 === 4,
      edited: add(today, -2),
      sent: add(today, -11),
    };
    return kind === 'workout'
      ? {
          ...base,
          title: { en: 'Upper and lower, 4 days', ar: 'علوي وسفلي، 4 أيام' },
          days: [
            { name: { en: 'Upper A', ar: 'علوي أ' }, sets: [4, 4, 3, 3, 3] },
            { name: { en: 'Lower A', ar: 'سفلي أ' }, sets: [4, 3, 3, 4] },
            { name: { en: 'Upper B', ar: 'علوي ب' }, sets: [4, 3, 3, 3, 2, 2] },
            { name: { en: 'Lower B', ar: 'سفلي ب' }, sets: [3, 3, 3, 4] },
          ],
        }
      : {
          ...base,
          title: { en: 'Everyday plan', ar: 'خطة كل يوم' },
          food: { kcal: 1980, protein: 148, carbs: 196, fat: 64, days: 3 },
        };
  };
  const months: [string, string | null][] = [
    ['registration', from ? add(from, -4) : approved ? add(today, -3) : null],
    ['firstDelivery:workout', from],
    ['firstDelivery:nutrition', from],
    ['renewal', past ? start : null],
    ['freezeApply', ice ? add(from!, 28) : null],
  ];
  return {
    eye,
    raw,
    more: {
      goal:
        n % 8 === 7
          ? null
          : (['fat_loss', 'muscle_gain', 'maintenance'] as const)[n % 3]!,
      near:
        n % 2
          ? null
          : ar
            ? 'فرح أخته في مارس'
            : 'Her brother’s wedding in March',
      notes,
      moreNotes: false,
      notesFailed: false,
      workout: plan('workout'),
      nutrition: plan('nutrition'),
      plansFailed: false,
      intake: {
        state: !approved
          ? 'none'
          : life === 'awaiting_activation'
            ? n % 2
              ? 'none'
              : 'assigned'
            : 'sent',
        form:
          life === 'awaiting_activation' && n % 2
            ? null
            : { en: 'First questions', ar: 'الأسئلة الأولى' },
        choices: approved
          ? [
              {
                id: uid('e', 1),
                title: { en: 'First questions', ar: 'الأسئلة الأولى' },
                version: 3,
              },
              {
                id: uid('e', 2),
                title: {
                  en: 'Coming back after an injury',
                  ar: 'راجع بعد إصابة',
                },
                version: 1,
              },
            ]
          : [],
        failed: false,
      },
      events: months
        .flatMap(([what, on], i) =>
          on ? [{ id: `${what}${i}`, on, what }] : [],
        )
        .reverse(),
      sub:
        approved && !refunded
          ? {
              id: term.id as string,
              freezeRev: 1,
              renewRev: 1,
              offers: began
                ? PACKS.map((x) => ({
                    id: x.id,
                    name: x.name,
                    days: x.days,
                    minor: x.minor,
                    cur: 'EGP',
                  }))
                : [],
              next:
                life === 'active' && n % 11 === 4 && p.pack > 1
                  ? {
                      id: uid('b', n),
                      offer: PACKS[1]!.id,
                      name: PACKS[1]!.name,
                      minor: PACKS[1]!.minor,
                      seen: PACKS[1]!.minor,
                      cur: 'EGP',
                      state: 'ready',
                      on: null,
                      why: null,
                      left: 0,
                      days: 90,
                      suggested: null,
                      agreed: null,
                      give: null,
                      reason: null,
                      paid: 0,
                      share: 0,
                    }
                  : null,
              known: true,
            }
          : null,
    },
  };
}
const kindsOf = (r: Raw) =>
  Object.fromEntries(
    ((r.readings ?? []) as Raw[]).map((x) => [
      x.type,
      { unit_en: x.unit_en, unit_ar: x.unit_ar, label: x.label ?? null },
    ]),
  );
/** The sums the database makes over the whole history. An invented file is always here in one piece. */
const pastOf = (k: Kept): Raw => {
  const all = terms(k),
    sums: Record<string, number> = {};
  for (const t of all)
    for (const p of t.payments as Raw[])
      if (p.paid)
        sums[t.cur as string] =
          (sums[t.cur as string] ?? 0) +
          (p.minor as number) -
          ((p.back as number) ?? 0);
  return {
    terms: 0,
    count: all.length,
    since: all[0]?.start ?? null,
    money: Object.entries(sums).map(([cur, minor]) => ({ cur, minor })),
    pays: 0,
    reviews: 0,
    ice: [],
    readings: null,
  };
};
export const seen = (k: Kept): Client =>
  k.eye === 'coach' ? seenByCoach(k) : seenByOwner(k);
/** As T02-B's door sends it: no money, nobody but authors, and a deadline only where somebody has to review. */
function seenByCoach(k: Kept): Client {
  const { raw } = k,
    me = ME.coach,
    mine = raw.coach === me,
    client = raw.client as Raw,
    n = Number(String(client.id).slice(-6)),
    past = pastOf(k),
    only = (o: Raw, not: string[]) =>
      Object.fromEntries(Object.entries(o).filter(([x]) => !not.includes(x))),
    wrote = new Set([
      me,
      ...k.more.notes.map((x) => x.by),
      ...(raw.readings as Raw[]).flatMap((r) => [
        r.by,
        ...(r.was as Raw[]).map((w) => w.by),
      ]),
    ]);
  return coachFileFrom(
    {
      ...raw,
      kinds: kindsOf(raw),
      client: { ...client, phone: phoneOf(n), drawing: null },
      coach: { mine, assigned: raw.coach !== null },
      terms: terms(k).map((t) => only(t, ['price', 'cur', 'payments'])),
      past: only(past, ['money', 'pays']),
      refund: raw.refund ? { on: (raw.refund as Raw).on } : null,
      people: Object.fromEntries(
        Object.entries(raw.people as Raw)
          .filter(([id]) => wrote.has(id))
          .map(([id, p]) => [id, only(p as Raw, ['role'])]),
      ),
      weeks: (raw.weeks as Raw[]).map((w) => ({
        ...only(w, ['by', 'mark', 'why', 'open']),
        by_me: w.by === me,
        ...(mine || w.by === me ? { mark: w.mark, why: w.why } : {}),
        /* One in seven has an open objection: then it is nobody's work. */
        ...(w.sent && !w.seen && n % 7 !== 3
          ? {
              due: new Date(
                Date.parse(w.sent as string) + 24 * HOUR,
              ).toISOString(),
            }
          : {}),
      })),
    },
    me,
    {
      ...k.more,
      eventsFailed: false,
      sub: k.more.sub && {
        ...k.more.sub,
        next: k.more.sub.next && {
          id: k.more.sub.next.id,
          offer: k.more.sub.next.offer,
          name: k.more.sub.next.name,
          minor: k.more.sub.next.minor,
          cur: k.more.sub.next.cur,
          state: k.more.sub.next.state,
          on: k.more.sub.next.on,
          days: k.more.sub.next.days,
        },
      },
    },
  )!;
}
const seenByOwner = (k: Kept): Client =>
  clientFrom(
    { ...k.raw, past: pastOf(k), kinds: kindsOf(k.raw) },
    ME[k.eye],
    k.more,
  )!;

/** The answers of one check-in. */
export function answersOf(
  k: Kept,
  ids: string[],
  ar: boolean,
): Record<string, Said> {
  const weeks = k.raw.weeks as Raw[],
    all = k.raw.readings as Raw[];
  return Object.fromEntries(
    ids.flatMap((id) => {
      const i = weeks.findIndex((w) => w.id === id),
        w = weeks[i];
      if (!w?.sent) return [];
      const num = (
        x: string,
        en: string,
        arW: string,
        value: number,
        unit: [string, string] | null,
        hi: number | null,
      ) => ({
        id: x,
        label: { en, ar: arW },
        kind: 'number' as const,
        value,
        said: { en: String(value), ar: String(value) },
        unit: unit && { en: unit[0], ar: unit[1] },
        lo: hi === null ? null : 0,
        hi,
      });
      const at = (t: string) => {
        const x = all.find((y) => y.week === id && y.type === t),
          was = (x?.was as { value: number }[] | undefined)?.[0]?.value;
        return x ? (was ?? (x.value as number)) : null;
      };
      const kg = at('bodyWeight'),
        waist = at('waist'),
        m = (z: number, lo: number, hi: number) =>
          lo + Math.floor(mix(i * 31 + z, z) * (hi - lo + 1));
      return [
        [
          id,
          {
            form: 'f',
            answers: [
              {
                id: 'comment',
                label: {
                  en: 'How was the week?',
                  ar: 'الأسبوع كان عامل إزاي؟',
                },
                kind: 'text' as const,
                value: null,
                said: {
                  en: SAID[i % 4]![ar ? 1 : 0]!,
                  ar: SAID[i % 4]![ar ? 1 : 0]!,
                },
                unit: null,
                lo: null,
                hi: null,
              },
              ...(kg === null
                ? []
                : [
                    num(
                      'bodyWeight',
                      'Weight',
                      'الوزن',
                      kg,
                      ['kg', 'كجم'],
                      null,
                    ),
                  ]),
              ...(waist === null
                ? []
                : [num('waist', 'Waist', 'الوسط', waist, ['cm', 'سم'], null)]),
              num(
                'workoutAdherence',
                'Workouts',
                'التمرين',
                m(1, 6, 10),
                null,
                10,
              ),
              num('dietAdherence', 'Eating', 'الأكل', m(2, 5, 10), null, 10),
              num('sleepHours', 'Sleep', 'النوم', m(3, 5, 8), ['h', 'س'], null),
              num('energy', 'Energy', 'الطاقة', m(4, 4, 9), null, 10),
              {
                id: 'hunger',
                label: { en: 'Hunger', ar: 'الجوع' },
                kind: 'pick' as const,
                value: null,
                said:
                  mix(i, 5) > 0.5
                    ? { en: 'In the evening', ar: 'بالليل' }
                    : { en: 'Rarely', ar: 'نادرًا' },
                unit: null,
                lo: null,
                hi: null,
              },
            ],
          } satisfies Said,
        ],
      ];
    }),
  );
}

/* ---- what the database does. Each gives back what it says, and changes `k` only when it says yes. */
type Status = 'ok' | 'changed' | 'refused' | 'taken' | 'denied';
const terms = (k: Kept) => k.raw.terms as Raw[];
const today = (k: Kept) => k.raw.today as string;
const running = (k: Kept) =>
  [...terms(k)]
    .reverse()
    .find((t) => t.start && (t.start as string) <= today(k))!;
const shift = (k: Kept, by: number) => {
  const t = running(k),
    list = terms(k),
    i = list.indexOf(t);
  k.raw.terms = list.map((x, j) =>
    j < i
      ? x
      : j === i
        ? { ...x, end: add(x.end as string, by) }
        : {
            ...x,
            start: add(x.start as string, by),
            end: add(x.end as string, by),
            contract: add(x.contract as string, by),
          },
  );
};
const bump = (k: Kept) => {
  k.more = {
    ...k.more,
    sub: k.more.sub && {
      ...k.more.sub,
      freezeRev: k.more.sub.freezeRev + 1,
      renewRev: k.more.sub.renewRev + 1,
    },
  };
};
const nowLife = (k: Kept) => {
  const end = terms(k).at(-1)!.end as string,
    left = between(today(k), end);
  k.raw.life = left <= 0 ? 'expired' : left <= 3 ? 'expiring' : 'active';
};
let made = 0;
const fresh = (kind: string) => uid(kind, 900_000_000_000 + ++made);
export const db = {
  freeze(k: Kept, days: number, rev: number): Status {
    if (k.more.sub?.freezeRev !== rev) return 'changed';
    if (k.raw.life === 'frozen') return 'refused';
    const f = {
      id: fresh('6'),
      on: today(k),
      days,
      held: days,
      stopped: null,
      removed: false,
    };
    shift(k, days);
    const t = running(k);
    t.freezes = [...(t.freezes as Raw[]), f];
    k.raw.life = 'frozen';
    bump(k);
    return 'ok';
  },
  thaw(k: Kept, id: string, how: 'stop' | 'undo', rev: number): Status {
    if (k.more.sub?.freezeRev !== rev) return 'changed';
    const t = running(k),
      f = (t.freezes as Raw[]).find((x) => x.id === id);
    if (!f || f.removed || k.raw.life !== 'frozen') return 'changed';
    const held =
      how === 'undo' ? 0 : Math.max(1, between(f.on as string, today(k)));
    shift(k, held - (f.held as number));
    const u = running(k);
    u.freezes = (u.freezes as Raw[]).map((x) =>
      x.id === id
        ? {
            ...x,
            held,
            removed: how === 'undo',
            stopped: how === 'stop' ? today(k) : null,
          }
        : x,
    );
    nowLife(k);
    bump(k);
    return 'ok';
  },
  renew(k: Kept, offer: string, rev: number): Status {
    if (k.more.sub?.renewRev !== rev) return 'changed';
    const o = PACKS.find((x) => x.id === offer),
      last = terms(k).at(-1)!;
    if (!o) return 'refused';
    const start = [last.end as string, today(k)].sort().at(-1)!;
    k.raw.terms = [
      ...terms(k),
      {
        id: fresh('8'),
        how: 'renewal',
        pack: {
          id: o.id,
          version: o.id,
          name: o.name,
          days: o.days,
          tier: o.tier,
        },
        was: [],
        start,
        end: add(start, o.days),
        contract: add(start, o.days),
        price: o.minor,
        cur: 'EGP',
        payments: [
          {
            id: fresh('9'),
            due: today(k),
            paid: today(k),
            booked: today(k),
            minor: o.minor,
            n: 1,
            of: 1,
            back: 0,
          },
        ],
        freezes: [],
      },
    ];
    if (k.raw.life !== 'frozen') nowLife(k);
    /* As the server does: a renewal answers what was agreed for it. */
    if (k.more.sub) k.more = { ...k.more, sub: { ...k.more.sub, next: null } };
    bump(k);
    return 'ok';
  },
  reading(k: Kept, type: string, value: number, on: string): Status {
    const all = k.raw.readings as Raw[];
    if (all.some((x) => x.type === type && x.on === on)) return 'taken';
    const like = (k.raw.asked as Raw[]).find((x) => x.type === type);
    k.raw.readings = [
      ...all,
      {
        id: fresh('c'),
        type,
        on,
        value,
        unit_en: like?.unit_en,
        unit_ar: like?.unit_ar,
        from: 'manual',
        week: null,
        by: ME[k.eye],
        stamp: String(++made),
        was: [],
      },
    ].sort((a, b) =>
      String((a as Raw).on).localeCompare(String((b as Raw).on)),
    );
    return 'ok';
  },
  correct(k: Kept, id: string, value: number, stamp: string): Status {
    const all = k.raw.readings as Raw[],
      x = all.find((y) => y.id === id);
    if (!x || x.stamp !== stamp) return 'changed';
    k.raw.readings = all.map((y) =>
      y.id === id
        ? {
            ...y,
            value,
            stamp: String(++made),
            was: [
              ...(y.was as Raw[]),
              { value: y.value, at: new Date().toISOString(), by: ME[k.eye] },
            ],
          }
        : y,
    );
    return 'ok';
  },
  review(k: Kept, id: string): Status {
    const all = k.raw.weeks as Raw[],
      x = all.find((y) => y.id === id);
    if (!x || (x.seen && x.by === ME[k.eye])) return 'changed';
    k.raw.weeks = all.map((y) =>
      y.id === id
        ? {
            ...y,
            seen: y.seen ?? new Date().toISOString(),
            by: ME[k.eye],
            mark: 'confirmed',
          }
        : y,
    );
    return 'ok';
  },
  addNote(k: Kept, text: string, pin: boolean, key: string): Status & string {
    const nid = `d${key.slice(1)}`;
    if (!k.more.notes.some((x) => x.id === nid))
      k.more = {
        ...k.more,
        notes: [
          {
            id: nid,
            by: ME[k.eye],
            name: null,
            gone: false,
            on: new Date().toISOString(),
            edited: null,
            pinned: pin ? new Date().toISOString() : null,
            text: text.trim(),
          },
          ...k.more.notes,
        ],
      };
    return 'ok';
  },
  editNote(k: Kept, id: string, text: string): Status {
    const x = k.more.notes.find((y) => y.id === id);
    if (!x) return 'changed';
    if (k.eye !== 'po' && x.by !== ME[k.eye]) return 'denied';
    k.more = {
      ...k.more,
      notes: k.more.notes.map((y) =>
        y.id === id ? { ...y, text, edited: new Date().toISOString() } : y,
      ),
    };
    return 'ok';
  },
  pinNote(k: Kept, id: string, on: boolean): Status {
    k.more = {
      ...k.more,
      notes: k.more.notes.map((y) =>
        y.id === id
          ? { ...y, pinned: on ? new Date().toISOString() : null }
          : y,
      ),
    };
    return 'ok';
  },
  dropNote(k: Kept, id: string): Status {
    if (k.eye !== 'po') return 'denied';
    k.more = { ...k.more, notes: k.more.notes.filter((y) => y.id !== id) };
    return 'ok';
  },
};
/** Somebody else at the same time: a colleague freezes, writes, reviews or corrects just before you press. */
export function meanwhile(k: Kept) {
  const me = k.eye;
  k.eye = 'owner';
  const w = (k.raw.weeks as Raw[]).find((x) => x.sent && !x.seen);
  if (w)
    k.raw.weeks = (k.raw.weeks as Raw[]).map((x) =>
      x === w
        ? {
            ...x,
            seen: new Date().toISOString(),
            by: COACHES[1]!.id,
            mark: 'reported',
          }
        : x,
    );
  if (k.raw.life === 'active' || k.raw.life === 'expiring')
    db.freeze(k, 5, k.more.sub!.freezeRev);
  k.raw.readings = (k.raw.readings as Raw[]).map((x) => ({
    ...x,
    stamp: `${x.stamp as string}x`,
  }));
  k.eye = me;
  k.more = {
    ...k.more,
    notes: k.more.notes.map((y) =>
      y.by === ME[me]
        ? { ...y, text: `${y.text} (+)`, edited: new Date().toISOString() }
        : y,
    ),
  };
}
export function personIn(
  gyms: readonly GymKey[],
  id: string,
): Person | undefined {
  for (const g of gyms) {
    const p = peopleOf(g, Date.now()).find((x) => x.id === id);
    if (p) return p;
  }
}
