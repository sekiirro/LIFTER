/** Invented people and work for the three pages (W02-E-team). One set, so Team, Follow-ups and the ranking agree. */
import { GIVEN_KEYS } from '../../../lib/avatars/presets';
import type {
  Month as Published,
  Rule,
  Why,
} from '../../../lib/leaderboard/month';
import {
  byAge,
  HOUR,
  KINDS,
  NONE,
  type Count,
  type Group,
  type Item as Live,
  type Kind,
  type Reviewed,
  type Work,
} from '../../../lib/team/work';
import { cast, figureFor, type Figure } from '../../po/people/figure';

export const CASES = [
  'busy',
  'equal',
  'swapped',
  'small',
  'quiet',
  'first',
  'twin',
  'none',
  'one',
  'eight',
  'twelve',
  'loose',
  'long',
  'off',
  'empty',
] as const;
export type Case = (typeof CASES)[number];
type Item = {
  id: string;
  coach: string;
  name: string;
  handle?: string;
  kind: Kind;
  /** Hours since it started to wait. */
  hours: number;
  /** Answered already. A review the platform owner did not accept is history too: late, with its reason, and never done well. */
  past?: {
    state: 'onTime' | 'late' | 'rejected';
    by: string;
    /** Hours since the review. */
    ago: number;
    reason?: string;
  };
};
type Coach = {
  id: string;
  name: string;
  figure: Figure;
  clients: number;
};
/** `name` null: the place stays in the order, without a number and without a word about why. */
type Place = { key: string; name: string | null; rule?: Rule };
type Month = {
  id: string;
  /** YYYY-MM */
  month: string;
  places: Place[];
  /** `names`: only those who may be shown; the rest are part of the count. */
  out: { why: Why; count: number; names?: string[] }[];
  /** Not shown here, whatever the reason. */
  hidden: number;
};
export type World = {
  coaches: Coach[];
  items: Item[];
  /** Reviewed these last days, newest first. */
  past: Item[];
  /** Sent to nobody yet: the client's turn, before the deadline. */
  unsent: number;
  months: Month[];
};

export const NOW = Date.parse('2026-12-29T10:20:00+02:00');

const DRAWN = cast(22, [], 0);
const LOOK: Record<string, Figure> = {
  'Karim Mahmoud': DRAWN[0]!,
  'Yasmin Ali': DRAWN[1]!,
  'Salma Ibrahim': DRAWN[4]!,
  'Mohamed Abdelrahman El-Shenawy': DRAWN[11]!,
};
const coach = (
  id: string,
  name: string,
  clients: number,
  i: number,
): Coach => ({
  id,
  name,
  clients,
  figure: LOOK[name] ?? figureFor(`wo-${name}`, i),
});

const POOL =
  'عبدالله محمود عبدالعزيز الجندي|Tarek Mansour|حبيبة طارق|Omar Samy|Nour Hassan|أحمد محمود السيد|Hana Refaat|نور أحمد عبد الله|سلمى عادل|Hassan Fathy|Dina Ashraf|شريف نبيل|مريم فؤاد|Laila Mostafa|فريدة كمال|Ziad Ashraf|يوسف حسن إبراهيم|Omar Khaled|منى سامي|Aya Mostafa|كريم مصطفى|Nada Sherif|أحمد فؤاد|Youssef Gamal|عبدالرحمن محمد عبدالفتاح الشرقاوي|Laila Mahmoud|ندى رمضان|Karim Adel|هدى عبد الحميد|Mona Lotfy|م|Farida Amin|عمر شوقي|Rana Tamer|مصطفى حسين|Seif El-Din Osama|بسمة علاء|Malak Sherif|محمود رضا|Jana Hany|إسلام فتحي|Heba Saad|رامي عزت|Nourhan Khaled|آية جمال|Sherif Wael|دينا مجدي|Ahmed Tamer|ياسر لطفي|Menna Emad|خالد منصور|Salma Hisham|هاجر أيمن|Adham Nasser|ليلى شاكر|Mazen Fouad|سارة ممدوح|Hussein Ali|ريم حاتم|Amr Diaa|شيماء عادل|Yara Samir|طارق زكي|Lina Farouk|حسام بدر'.split(
    '|',
  );
/** `c` check-in, `p` plan, `s` food swap, then days, or hours with `h`. */
function work(list: Record<string, string>): Item[] {
  let n = 0;
  const all = Object.entries(list).flatMap(([who, text]) =>
    text.split(' ').map((x): Item => {
      const k = x[0] as 'c' | 'p' | 's';
      const hour = x.endsWith('h');
      const v = Number(x.slice(1).replace('h', ''));
      const i = n++;
      return {
        id: `w${i}`,
        coach: who,
        name: POOL[i % POOL.length]!,
        kind: ({ c: 'checkin', p: 'plan', s: 'swap' } as const)[k],
        hours: hour ? v : v * 24 + 3 + ((i * 7) % 17),
      };
    }),
  );
  /* Two people with one name: their user names tell them apart. */
  const own = all.filter((x) => x.kind === 'checkin');
  if (own.length > 12) {
    Object.assign(own[5]!, {
      name: 'Mariam Adel',
      handle: 'mariam.elsayed_2027',
    });
    Object.assign(own[own.length - 9]!, {
      name: 'Mariam Adel',
      handle: 'mariam_adel',
    });
  }
  return all;
}

const NAMES =
  'mona.lifts|youssef_h|nour.k|mariam.elsayed_2027|tarek90|hana.m|karim.fit|laila.s|omar.hassan|farida_a|salma_runs|dina.w|ziad.ash|aya_m|seif.osama|malak.sh|rana.t|jana.h|heba_saad|adham.n|lina.f|amr.diaa|yara.s|mazen'.split(
    '|',
  );
function month(
  id: string,
  order: readonly (number | null)[],
  rules: Record<number, Rule>,
  out: Month['out'],
  hidden: number,
): Month {
  return {
    id: `m${id}`,
    month: id,
    /* A key that belongs to this month only: it says nothing about the same person in another one. */
    places: order.map((n, i) => ({
      key: `${id}-${i}`,
      name: n === null ? null : NAMES[n]!,
      ...(i < order.length - 1 ? { rule: rules[i] ?? 'score' } : {}),
    })),
    out,
    hidden,
  };
}
const span = (a: number, b: number) =>
  Array.from({ length: b - a }, (_, i) => a + i);
const NOV = month(
  '2026-11',
  [0, 2, 1, 4, 3, 5, null, 6, 7, 8, 9],
  { 3: 'date' },
  [
    { why: 'checkin', count: 3, names: ['sherif.w', 'menna_e'] },
    { why: 'days', count: 2, names: ['hussein.a'] },
    { why: 'goal', count: 1, names: ['reem.hatem'] },
  ],
  2,
);
const HISTORY = [
  NOV,
  month(
    '2026-10',
    [1, 0, 6, 2, 10, 4, 11, 3, 5],
    { 1: 'adherence' },
    [
      { why: 'checkin', count: 4, names: ['basma.a', 'mahmoud_r', 'nada.sh'] },
      { why: 'weight', count: 2, names: ['adel.k'] },
    ],
    1,
  ),
  month(
    '2026-09',
    [10, 1, 4, 0, 11, 7, 2],
    { 2: 'registration' },
    [
      {
        why: 'checkin',
        count: 5,
        names: ['tamer88', 'mai.f', 'kareem.o', 'walid.s'],
      },
    ],
    1,
  ),
  month(
    '2026-07',
    [4, 10, 1, 7],
    {},
    [{ why: 'days', count: 3, names: ['yasser_l', 'hager.a'] }],
    0,
  ),
];
const TEAM = [
  coach('karim', 'Karim Mahmoud', 374, 0),
  coach('yasmin', 'Yasmin Ali', 318, 1),
  coach('mohamed', 'Mohamed Abdelrahman El-Shenawy', 257, 2),
  coach('salma', 'Salma Ibrahim', 246, 3),
];

/** `o` on time, `l` late, `r` not accepted by the platform; then hours since the review. */
function pastOf(list: Record<string, string>, coaches: Coach[]): Item[] {
  let n = 0;
  return Object.entries(list).flatMap(([who, text]) =>
    text.split(' ').map((x): Item => {
      const ago = Number(x.slice(1));
      const k = n++;
      return {
        id: `h${k}`,
        coach: who,
        name: POOL[(k * 5 + 60) % POOL.length]!,
        kind: 'checkin',
        hours: ago + (x[0] === 'l' ? 41 : 9),
        past: {
          state: ({ o: 'onTime', l: 'late', r: 'rejected' } as const)[
            x[0] as 'o' | 'l' | 'r'
          ],
          by: coaches.find((c) => c.id === who)!.name,
          ago,
          ...(x[0] === 'r'
            ? { reason: 'الرد عام، ومردّش على سؤال الركبة' }
            : {}),
        },
      };
    }),
  );
}
const MANY = [
  ...TEAM,
  coach('omar', 'Omar Khalil', 211, 4),
  coach('hoda', 'هدى عبدالرحمن', 190, 5),
  coach('ahmed', 'Ahmed Samir', 176, 6),
  coach('nada', 'Nada Fathy', 150, 7),
  coach('tamer', 'Tamer Lotfy', 121, 8),
  coach('reem', 'ريم مصطفى', 98, 9),
  coach('hany', 'Hany Girgis', 64, 10),
  coach('dalia', 'Dalia Nour', 31, 11),
];
const MANY_WORK: Record<string, string> = {
  karim: 'c12 p11 c10 s10 c10 c9 c9 c8 c8 c7 c7 c6 c6 c5 c4 c4 c3 c2 c1 c20h',
  yasmin: 'p7 c6 c5 c5 c4 c3 c3 c2 c1 c21h c6h',
  mohamed: 's3 c2 c2 p1 c1 c18h c4h',
  salma: 'c2 p1 c8h c3h',
  omar: 'c9 c4 c4 c3 c2 c2 c1 c12h',
  hoda: 'c5 c1 c9h',
  ahmed: 'p2 s1',
  nada: 'c3 c2 c2 c1 c1 c1 c17h c15h c12h c6h c5h',
  tamer: 'c1',
  reem: 'c7 c7 c6 c2',
  dalia: 'c19h c2h',
};
export function worldOf(kind: Case, small = false): World {
  const w = make(kind, small);
  const has = (id: string) => w.coaches.some((c) => c.id === id);
  const past = Object.fromEntries(
    Object.entries({
      karim: 'r5 l6 o26 o28 l30 o50',
      yasmin: 'o3 o4 l27',
      salma: 'o2 o3 o22 o25',
    }).filter(([id]) => has(id)),
  );
  return { ...w, past: pastOf(past, w.coaches) };
}
function make(kind: Case, small: boolean): Omit<World, 'past'> {
  if (kind === 'loose')
    return {
      ...make('small', false),
      items: work({ yasmin: 'p1 c3', mohamed: 'c2', none: 'c6 c1 c8h' }),
    };
  if (kind === 'long')
    return {
      ...make('busy', false),
      months: [
        {
          ...NOV,
          places: Array.from({ length: 214 }, (_, i) => ({
            key: `2026-11-${i}`,
            name:
              i % 37 === 20
                ? null
                : `${NAMES[i % NAMES.length]}${i < NAMES.length ? '' : `.${i}`}`,
            rule: (i % 23 === 7 ? 'date' : 'score') as Rule,
          })),
          out: [
            {
              why: 'checkin',
              count: 380,
              names: NAMES.slice(0, 20).map((x) => `${x}_2`),
            },
            ...NOV.out.slice(1),
          ],
        },
        ...Array.from({ length: 13 }, (_, i) => ({
          ...HISTORY[1 + (i % 3)]!,
          month: `${i < 10 ? 2026 : 2025}-${`${i < 10 ? 10 - i : 22 - i}`.padStart(2, '0')}`,
        })),
      ],
    };
  if (kind === 'none')
    return { coaches: [], items: [], unsent: 14, months: [NOV] };
  if (kind === 'one')
    return {
      coaches: TEAM.slice(0, 1),
      items: work({ karim: 'c6 p5 c4 c2 c1 c11h' }),
      unsent: 9,
      months: [NOV],
    };
  if (kind === 'eight' || kind === 'twelve') {
    const coaches = MANY.slice(0, kind === 'eight' ? 8 : 12);
    return {
      coaches,
      items: work(
        Object.fromEntries(
          coaches.flatMap((c) =>
            MANY_WORK[c.id] ? [[c.id, MANY_WORK[c.id]!]] : [],
          ),
        ),
      ),
      unsent: 240,
      months: HISTORY,
    };
  }
  if (small || kind === 'quiet')
    return {
      coaches: [
        coach('karim', 'Karim Mahmoud', 20, 0),
        coach('yasmin', 'Yasmin Ali', 17, 1),
        coach('salma', 'Salma Ibrahim', 11, 3),
      ],
      items: kind === 'quiet' ? [] : work({ karim: 'c4 p1 c5h', yasmin: 'c1' }),
      unsent: 6,
      months: HISTORY.slice(1, 3),
    };
  if (kind === 'equal' || kind === 'swapped') {
    const [a, b] =
      kind === 'equal' ? ['c2 c1 p1', 'c9 c1 s1'] : ['c9 c1 p1', 'c2 c1 s1'];
    return {
      coaches: [
        coach('karim', 'Karim Mahmoud', 40, 0),
        coach('salma', 'Salma Ibrahim', 5, 3),
      ],
      items: work({ karim: a!, salma: b! }),
      unsent: 4,
      months: HISTORY.slice(0, 2),
    };
  }
  /* One check-in, one plan, one quiet coach; one winner, then two, then a stage where a place keeps its owner's name back. */
  if (kind === 'small')
    return {
      coaches: TEAM.slice(0, 3),
      items: work({ yasmin: 'p1', mohamed: 'c2' }),
      unsent: 1,
      months: [
        month(
          '2026-11',
          [0],
          {},
          [{ why: 'days', count: 2, names: ['hussein.a', 'menna_e'] }],
          0,
        ),
        month('2026-10', [3, 1], { 0: 'registration' }, [], 0),
        month('2026-09', [2, null, 4, 5, 8], { 2: 'adherence' }, [], 1),
      ],
    };
  return {
    coaches: TEAM,
    items: work({
      /* 24 check-ins, 5 plans, 2 swaps */
      karim:
        'c12 p11 c10 s10 c10 c9 c9 c8 c8 c7 p7 c7 c6 c6 c5 p5 c5 c4 c4 c4 s3 c3 c3 p3 c2 c2 c2 c1 p1 c20h c9h',
      /* 15, 3, 1 */
      yasmin: 'p7 c6 c5 s5 c5 c4 c4 c3 p3 c3 c3 c2 c2 c1 c1 p1 c21h c14h c6h',
      /* 7, 2, 2 */
      mohamed: 's3 c2 c2 p1 c1 c1 s1 c18h c11h p8h c4h',
      /* 3, 1, 0 */
      salma: 'c2 p1 c8h c3h',
    }),
    unsent: 112,
    months:
      kind === 'first'
        ? [
            month(
              '2026-11',
              [0, 2, 3],
              { 1: 'kept' },
              [
                {
                  why: 'days',
                  count: 9,
                  names: [
                    'sherif.w',
                    'menna_e',
                    'hussein.a',
                    'reem.hatem',
                    'basma.a',
                  ],
                },
                {
                  why: 'checkin',
                  count: 4,
                  names: ['mahmoud_r', 'nada.sh', 'adel.k'],
                },
              ],
              1,
            ),
          ]
        : [
            {
              ...NOV,
              places: [
                ...NOV.places,
                ...month('x', span(12, 24), {}, [], 0).places.map((p, i) => ({
                  ...p,
                  key: `2026-11-x${i}`,
                  rule: 'score' as Rule,
                })),
              ].map((p, i, all) =>
                i === all.length - 1
                  ? { ...p, rule: undefined }
                  : { ...p, rule: p.rule ?? 'score' },
              ),
            },
            ...HISTORY.slice(1),
          ],
  };
}

/** What one client wrote. Labels are the form's own words, so they are data and not interface text. */
export function answersOf(
  i: { id: string },
  ar: boolean,
): { label: string; value: string }[] {
  const n = [...i.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const kg = (62 + (n % 41) + ((n >> 3) % 10) / 10).toFixed(1);
  const pick = <T>(list: readonly T[], k: number) =>
    list[(n >> k) % list.length]!;
  const notes = ar
    ? [
        'الأسبوع ده كان صعب في الشغل، فاتني تمرين الخميس وعوضته الجمعة. الركبة لسه بتوجعني شوية في السكوات، محتاج أعرف أكمل بنفس الوزن ولا أقلل.',
        'ماشي على النظام، بس الجوع بيزيد بالليل. ممكن نحرك وجبة من الضهر؟',
        'كله تمام، حاسس إن الوزن ثابت بقاله أسبوعين.',
        'سافرت 3 أيام وأكلت برّه. رجعت للنظام من امبارح.',
        'التمرين بقى سهل عليّ. ينفع نزوّد الأوزان من الأسبوع الجاي؟',
      ]
    : [
        'Work was heavy this week, so I missed Thursday and trained on Friday instead. My knee still hurts a little in squats. Should I keep the weight or go lower?',
        'Following the plan, but I get hungry at night. Can we move a meal from noon?',
        'All good. My weight has not moved for two weeks.',
        'I travelled for 3 days and ate out. Back on the plan since yesterday.',
        'Training feels easy now. Can we add weight from next week?',
      ];
  return ar
    ? [
        { label: 'الوزن', value: `${kg} كجم` },
        {
          label: 'التزمت بالأكل قد إيه؟',
          value: pick(['كل الأيام', '5 أيام من 7', '4 أيام من 7'], 2),
        },
        {
          label: 'اتمرنت كام مرة؟',
          value: pick(['4 مرات', '3 مرات', 'مرتين'], 4),
        },
        {
          label: 'النوم',
          value: pick(['7 ساعات', '6 ساعات', '5 ساعات ونص'], 5),
        },
        { label: 'فيه حاجة عايز تقولها للمدرب؟', value: pick(notes, 1) },
      ]
    : [
        { label: 'Weight', value: `${kg} kg` },
        {
          label: 'How well did you follow the food plan?',
          value: pick(['Every day', '5 days of 7', '4 days of 7'], 2),
        },
        {
          label: 'How many workouts?',
          value: pick(['4 workouts', '3 workouts', '2 workouts'], 4),
        },
        {
          label: 'Sleep',
          value: pick(['7 hours', '6 hours', '5 and a half hours'], 5),
        },
        { label: 'Anything to tell your coach?', value: pick(notes, 1) },
      ];
}

/* ------------------------------------------------ the same people as the database would tell them */
const live = (i: Item): Live => ({
  id: i.id,
  coach: i.coach,
  client: `c-${i.id}`,
  name: i.name,
  handle: i.handle ?? null,
  kind: i.kind,
  at: NOW - i.hours * HOUR,
  stamp: `${i.hours}`,
});
export type Sample = {
  world: World;
  all: Live[];
  past: Map<string, Reviewed[]>;
};
export function sampleOf(kind: Case, small: boolean): Sample {
  const world = worldOf(kind, small);
  const past = new Map<string, Reviewed[]>();
  for (const i of world.past)
    past.set(i.coach, [
      ...(past.get(i.coach) ?? []),
      {
        id: i.id,
        client: `c-${i.id}`,
        name: i.name,
        at: NOW - i.past!.ago * HOUR,
        stamp: `${i.past!.ago}`,
        state: i.past!.state,
        reason: i.past!.reason ?? null,
        you: false,
        by: i.past!.by,
        lifter: false,
      },
    ]);
  return { world, all: world.items.map(live).sort(byAge), past };
}
/** Counts over everything, rows only for the first of each list, as the database answers. */
export function workOf(
  s: Sample,
  kind: Kind | undefined,
  { search, item }: { search?: string; item?: string } = {},
): Work {
  const find = search?.trim().toLocaleLowerCase();
  const each = kind ? 9 : 10;
  const mine = s.all.filter(
    (i) =>
      (!kind || i.kind === kind) &&
      (!find ||
        `${i.name} ${i.handle ?? ''}`.toLocaleLowerCase().includes(find)),
  );
  const group = (c: Coach | null): Group => {
    const id = c?.id ?? NONE;
    const all = mine.filter((i) => i.coach === id);
    const kinds: Partial<Record<Kind, Count>> = {};
    for (const k of KINDS) {
      const of = all.filter((i) => i.kind === k);
      if (of.length)
        kinds[k] = {
          count: of.length,
          late:
            k === 'checkin'
              ? of.filter((i) => i.at < NOW - 24 * HOUR).length
              : 0,
          oldest: of[0]!.at,
        };
    }
    const past = kind === 'checkin' ? (s.past.get(id) ?? []) : [];
    return {
      id,
      name: c?.name ?? null,
      look: c?.figure ?? null,
      clients: c?.clients ?? 0,
      kinds,
      items: all.filter(
        (i, n) =>
          n < each ||
          i.id === item ||
          all.filter((x) => x.kind === i.kind).indexOf(i) < each,
      ),
      reviewed: past.length,
      rejected: past.filter((x) => x.state === 'rejected').length,
    };
  };
  const groups = [...s.world.coaches.map(group), group(null)];
  const first = (g: Group) => g.items[0]?.at ?? Infinity;
  groups.sort((a, b) => first(a) - first(b) || b.clients - a.clients);
  const here = item && s.all.find((i) => i.id === item);
  const old = item && [...s.past.values()].flat().find((x) => x.id === item);
  return {
    asOf: NOW,
    unsent: s.world.unsent,
    groups,
    item: here
      ? {
          client: here.client,
          state: 'waiting',
          at: null,
          you: false,
          by: null,
          lifter: false,
        }
      : old
        ? {
            client: old.client,
            state: 'reviewed',
            at: old.at,
            you: old.you,
            by: old.by,
            lifter: old.lifter,
          }
        : null,
  };
}
export function monthOf(
  { world }: Sample,
  id: string | undefined,
  after = 0,
  size = 60,
): Published | null {
  const m = id ? world.months.find((x) => x.month === id) : world.months[0];
  if (!m) return null;
  let n = 0;
  const rows = m.places.map((p, i) => {
    const under = m.places[i + 1];
    return {
      key: p.key,
      name: p.name,
      n: p.name ? ++n : null,
      /* Invented people keep one drawing through all the pages, as stored ones do. */
      drawing: p.name
        ? GIVEN_KEYS[
            ([...p.name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0) %
              GIVEN_KEYS.length
          ]!
        : null,
      how: (p.name && under?.name && p.rule) || null,
    };
  });
  return {
    month: m.month,
    months: world.months.map((x) => x.month),
    current: m === world.months[0],
    total: rows.length,
    named: n,
    rows: rows.slice(after, after + size),
    out: m.out.map((x) => ({
      why: x.why,
      count: x.count,
      named: x.names?.length ?? 0,
      names: x.names ?? [],
    })),
    hidden: m.hidden,
  };
}
