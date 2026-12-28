/** Made-up packages and people. Development only; no name, price or date here is a client's. */
import {
  DAY,
  at,
  now,
  same,
  type Currency,
  type Kind,
  type Level,
  type Market,
  type Pack,
  type Person,
  type Period,
  type Shop,
  type Terms,
  type Version,
} from './model';
import type { Port, Reply } from './port';

export const TODAY = '2026-12-26';

export const STATES = [
  'full',
  'one',
  'empty',
  'many',
  'long',
  'loading',
  'failed',
  'save-fails',
] as const;
export type State = (typeof STATES)[number];

const day = (n: number) =>
  new Date(at(TODAY) + n * DAY).toISOString().slice(0, 10);
const NAMES =
  'سلمى عادل,عمر خالد,Mariam Nabil,يوسف حسام,نور الشريف,Karim Fathy,هنا مصطفى,آدم رامي,Laila Hassan,زياد وائل,فريدة سامح,Tarek Amin,ملك إيهاب,سيف الدين مجدي,Dina Samir,حمزة شريف'.split(
    ',',
  );
let who = 0;
const person = (
  is: Person['is'],
  v: number,
  end: number | string | null,
): Person => ({
  id: `p${++who}`,
  name: NAMES[(who * 5) % NAMES.length]!,
  is,
  v,
  end: typeof end === 'number' ? day(end) : end,
});
const version = (
  n: number,
  daysAgo: number,
  en: string,
  ar: string,
  price: number,
  currency: Currency,
  getsEn: string,
  getsAr: string,
  bp = 500,
): Version => ({
  id: `v${n}`,
  n,
  at: `${day(-daysAgo)}T10:00:00Z`,
  en,
  ar,
  getsEn,
  getsAr,
  minor: Math.round(price * 100),
  currency,
  bp,
});
const pack = (
  id: string,
  market: Market,
  kind: Kind,
  level: Level,
  months: number | null,
  onSale: boolean,
  versions: Version[],
  people: Person[] = [],
  days = (months ?? 0) * 30,
): Pack => ({
  id,
  market,
  kind,
  level,
  months,
  days,
  onSale,
  versions,
  people,
});

const G = {
  base: [
    'Workout plan updated every month\nNutrition plan with swaps\nOne check-in a week',
    'خطة تمرين بتتجدد كل شهر\nخطة تغذية فيها بدايل\nمتابعة مرة في الأسبوع',
  ],
  plus: [
    'Workout plan updated every month\nNutrition plan with swaps\nTwo check-ins a week\nForm review on video',
    'خطة تمرين بتتجدد كل شهر\nخطة تغذية فيها بدايل\nمتابعة مرتين في الأسبوع\nمراجعة الأداء بالفيديو',
  ],
  more: [
    'Workout plan updated every month\nNutrition plan with swaps\nTwo check-ins a week\nForm review on video\nA call with the coach each month',
    'خطة تمرين بتتجدد كل شهر\nخطة تغذية فيها بدايل\nمتابعة مرتين في الأسبوع\nمراجعة الأداء بالفيديو\nمكالمة مع المدرب كل شهر',
  ],
  top: [
    'Workout plan updated every week\nNutrition plan with swaps\nDaily follow-up\nForm review on video\nA call with the coach each week',
    'خطة تمرين بتتجدد كل أسبوع\nخطة تغذية فيها بدايل\nمتابعة كل يوم\nمراجعة الأداء بالفيديو\nمكالمة مع المدرب كل أسبوع',
  ],
} as const;
const SERIES: Record<Level, [string, string]> = {
  1: ['Move Better', 'حركة أحسن'],
  2: ['Strength Foundations', 'أساسيات القوة'],
  3: ['Full Coaching', 'متابعة كاملة'],
};

/** [id, market, kind, level, months, on sale, prices newest first, bought at each version, English, Arabic, currency, share] */
function full(): Pack[] {
  who = 0;
  const three = G.top;
  const add = (
    id: string,
    where: [Market, Kind],
    level: Level,
    months: number | null,
    onSale: boolean,
    prices: [number, number][],
    people: [Person['is'], number, number | string | null][],
    more: {
      en?: string;
      ar?: string;
      days?: number;
      currency?: Currency;
      bp?: number;
      gets?: readonly [string, string];
      before?: string;
    } = {},
  ) => {
    const [en, ar] = SERIES[level];
    return pack(
      id,
      ...where,
      level,
      months,
      onSale,
      prices.map(([price, ago], i) =>
        version(
          prices.length - i,
          ago,
          i === prices.length - 1 && more.before
            ? more.before
            : (more.en ?? en),
          more.ar ?? ar,
          price,
          more.currency ?? (where[0] === 'Egypt' ? 'EGP' : 'USD'),
          ...(more.gets ??
            (level === 1 ? G.base : level === 2 ? G.plus : three)),
          more.bp,
        ),
      ),
      people.map((x) => person(...x)),
      more.days,
    );
  };
  const EY: [Market, Kind] = ['Egypt', 'Year-round'];
  const EP: [Market, Kind] = ['Egypt', 'Promotional'];
  const IY: [Market, Kind] = ['International', 'Year-round'];
  const IP: [Market, Kind] = ['International', 'Promotional'];
  return [
    add(
      'eg-1-1',
      EY,
      1,
      1,
      true,
      [
        [900, 118],
        [750, 210],
      ],
      [
        ['on', 2, 6],
        ['on', 2, 19],
        ['waiting', 2, null],
      ],
    ),
    add(
      'eg-3-1',
      EY,
      1,
      3,
      true,
      [[2100, 95]],
      [
        ['on', 1, 31],
        ['on', 1, 58],
        ['on', 1, 74],
        ['ready', 1, null],
      ],
    ),
    add(
      'eg-6-1',
      EY,
      1,
      6,
      true,
      [[3780, 130]],
      [
        ['on', 1, 88],
        ['on', 1, 120],
      ],
    ),
    add(
      'eg-1-2',
      EY,
      2,
      1,
      true,
      [[1200, 64]],
      [
        ['on', 1, 11],
        ['on', 1, 14],
        ['on', 1, 27],
      ],
    ),
    add(
      'eg-3-2',
      EY,
      2,
      3,
      true,
      [
        [2700, 72],
        [2400, 170],
        [1950, 260],
      ],
      [
        ['on', 2, 9],
        ['on', 2, 16],
        ['on', 3, 23],
        ['on', 3, 37],
        ['on', 3, 41],
        ['on', 3, 66],
        ['ready', 3, null],
        ['waiting', 3, null],
        ['waiting', 3, null],
        ['link', 3, '2026-12-27T14:20:00Z'],
        ['ended', 2, -12],
      ],
      { before: 'Strength Basics' },
    ),
    add(
      'eg-6-2',
      EY,
      2,
      6,
      true,
      [[4980, 150]],
      [
        ['on', 1, 44],
        ['on', 1, 101],
        ['on', 1, 139],
      ],
      {
        en: 'Strength Foundations Plus',
        ar: 'أساسيات القوة بلس',
        gets: G.more,
      },
    ),
    add('eg-12-2', EY, 2, 12, true, [[9000, 80]], [['on', 1, 280]]),
    add(
      'eg-3-3',
      EY,
      3,
      3,
      true,
      [[4200, 40]],
      [
        ['on', 1, 52],
        ['on', 1, 80],
      ],
    ),
    add('eg-6-3', EY, 3, 6, true, [[7800, 40]], [['on', 1, 141]]),
    add('eg-12-3', EY, 3, 12, false, [[14400, 30]], [['on', 1, 12]], {
      en: 'Full Year Coaching',
      ar: 'سنة كاملة',
    }),
    add(
      'eg-o-1',
      EP,
      1,
      3,
      true,
      [[1800, 25]],
      [
        ['on', 1, 70],
        ['on', 1, 78],
        ['ready', 1, null],
      ],
      { en: 'New Year Reset', ar: 'بداية السنة' },
    ),
    add('eg-o-2', EP, 2, 3, true, [[2250, 25]], [['on', 1, 81]], {
      en: 'New Year Strength',
      ar: 'قوة السنة الجديدة',
    }),
    add('eg-o-3', EP, 2, 6, true, [[4200, 25]], [], {
      en: 'New Year Strength',
      ar: 'قوة السنة الجديدة',
    }),
    add('in-1-1', IY, 1, 1, true, [[60, 200]], [['on', 1, 12]]),
    add(
      'in-3-1',
      IY,
      1,
      3,
      true,
      [[150, 200]],
      [
        ['on', 1, 40],
        ['on', 1, 61],
      ],
    ),
    add('in-45-2', IY, 2, null, true, [[420.5, 60]], [['on', 1, 28]], {
      days: 45,
      currency: 'SAR',
      en: 'Gulf Summer Block',
      ar: 'بلوك الخليج',
      gets: [G.base[0], ''],
    }),
    add(
      'in-3-2',
      IY,
      2,
      3,
      true,
      [
        [165, 95],
        [150, 200],
      ],
      [
        ['on', 2, 15],
        ['on', 2, 52],
        ['on', 1, 3],
      ],
    ),
    add('in-6-2', IY, 2, 6, true, [[300, 95]], [['on', 1, 90]]),
    add('in-6-3', IY, 3, 6, true, [[480, 30]], [['on', 1, 150]], { bp: 700 }),
    add('in-o-1', IP, 1, 3, false, [[120, 60]], [], {
      en: 'Summer Start',
      ar: 'بداية الصيف',
    }),
  ];
}
function long(): Pack[] {
  const packs = full();
  const names: [string, string][] = [
    [
      'Complete Strength, Conditioning and Nutrition Coaching for Busy Professionals, Three Months',
      'باقة التدريب الشاملة للقوة واللياقة والتغذية للناس المشغولة طول الأسبوع مع متابعة يومية لمدة تلات شهور',
    ],
    [
      'Complete Strength, Conditioning and Nutrition Coaching for Busy Professionals, Six Months',
      'باقة التدريب الشاملة للقوة واللياقة والتغذية للناس المشغولة طول الأسبوع مع متابعة يومية لمدة ست شهور',
    ],
  ];
  [4, 5].forEach((i, k) => {
    const v = packs[i]!.versions[0]!;
    packs[i]!.versions[0] = {
      ...v,
      en: names[k]![0],
      ar: names[k]![1],
      minor: k ? 1234567850 : 987654300,
    };
    packs[i]!.versions.length = 1;
    packs[i]!.versions[0]!.n = 1;
    packs[i]!.people.forEach((p) => (p.v = 1));
  });
  packs[0]!.versions[0] = {
    ...packs[0]!.versions[0]!,
    en: 'X',
    ar: 'س',
    getsAr: '',
    getsEn: '',
  };
  packs[4]!.people = Array.from({ length: 63 }, (_, i) => ({
    ...person(
      i % 9 === 8 ? 'waiting' : 'on',
      1,
      i % 9 === 8 ? null : 2 + ((i * 7) % 88),
    ),
    name:
      i === 0
        ? 'عبد الرحمن محمد عبد اللطيف الشناوي المنشاوي'
        : NAMES[i % NAMES.length]!,
  }));
  return packs;
}
function many(): Pack[] {
  const out: Pack[] = [];
  const names: [string, string][] = [
    ['Move Better Starter', 'باقة بداية الحركة'],
    ['Strength Foundations', 'أساسيات القوة'],
    ['Performance Coaching', 'تدريب الأداء'],
  ];
  for (const market of ['Egypt', 'International'] as Market[])
    for (const kind of ['Year-round', 'Promotional'] as Kind[])
      for (const months of kind === 'Promotional'
        ? [1, 3, 6]
        : [1, 3, 6, 8, 12])
        for (const level of [1, 2, 3] as Level[]) {
          if (out.length > 41) break;
          const [en, ar] = names[level - 1]!;
          const price =
            (market === 'Egypt' ? 700 : 40) *
            level *
            months *
            (1 - months * 0.02) *
            (kind === 'Promotional' ? 0.8 : 1);
          out.push(
            pack(
              `m${out.length}`,
              market,
              kind,
              level,
              months,
              out.length % 7 !== 5,
              [
                version(
                  1,
                  90,
                  en,
                  ar,
                  Math.round(price),
                  market === 'Egypt' ? 'EGP' : 'USD',
                  (level > 1 ? G.plus : G.base)[0],
                  (level > 1 ? G.plus : G.base)[1],
                  level === 3 && kind === 'Promotional' ? 700 : 500,
                ),
              ],
              Array.from({ length: (out.length * 5) % 9 }, (_, i) =>
                person('on', 1, 3 + i * 11),
              ),
            ),
          );
        }
  return out;
}
export function shopFor(state: State): Shop {
  const packs =
    state === 'empty'
      ? []
      : state === 'one'
        ? full()
            .slice(4, 5)
            .map((p) => ({ ...p, onSale: true }))
        : state === 'many'
          ? many()
          : state === 'long'
            ? long()
            : full();
  return {
    today: TODAY,
    packs,
    bp: 500,
    levels: {
      1: { en: 'Silver', ar: 'سيلفر' },
      2: { en: 'Gold', ar: 'جولد' },
      3: { en: 'Platinum', ar: 'بلاتينيوم' },
    },
    periods: {
      Egypt: { from: '2026-12-01', to: '2027-01-10' },
      International: { from: '2027-06-01', to: '2027-08-31' },
    },
  };
}

type Change =
  | { type: 'publish'; id: string; terms: Terms }
  | { type: 'sale'; id: string; on: boolean }
  | { type: 'add'; pack: Pack }
  | { type: 'levels'; levels: Shop['levels'] }
  | { type: 'period'; market: Market; period: Period };
function apply(shop: Shop, c: Change): Shop {
  if (c.type === 'add') return { ...shop, packs: [...shop.packs, c.pack] };
  if (c.type === 'levels') return { ...shop, levels: c.levels };
  if (c.type === 'period')
    return { ...shop, periods: { ...shop.periods, [c.market]: c.period } };
  return {
    ...shop,
    packs: shop.packs.map((p) =>
      p.id !== c.id
        ? p
        : c.type === 'sale'
          ? { ...p, onSale: c.on }
          : same(now(p), c.terms)
            ? p
            : {
                ...p,
                versions: [
                  {
                    ...c.terms,
                    id: `v${now(p).n + 1}`,
                    n: now(p).n + 1,
                    at: `${TODAY}T12:00:00Z`,
                  },
                  ...p.versions,
                ],
              },
    ),
  };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The same answers the database gives, from made-up records. Nothing is kept. */
export function samplePort(state: State, first: Shop): Port {
  let shop = first;
  const say = async (c: Change, ms: number, offer?: string): Promise<Reply> => {
    await wait(ms);
    if (state === 'save-fails') return { ok: false, why: 'failed' };
    shop = apply(shop, c);
    return { ok: true, shop, offer };
  };
  return {
    read: async () => shop,
    publish: (id, _seen, terms: Terms) =>
      say({ type: 'publish', id, terms }, 900),
    create: (place, terms) => {
      const id = `new-${shop.packs.length}`;
      return say(
        {
          type: 'add',
          pack: {
            ...place,
            id,
            people: [],
            versions: [{ ...terms, id: 'v1', n: 1, at: `${TODAY}T12:00:00Z` }],
          },
        },
        900,
        id,
      );
    },
    sale: (id, _seen, on) => say({ type: 'sale', id, on }, 600),
    days: (market: Market, period: Period) =>
      say({ type: 'period', market, period }, 500),
    levels: (names) => {
      const levels = structuredClone(shop.levels);
      for (const n of names) levels[n.tier][n.locale] = n.name;
      return say({ type: 'levels', levels }, 700);
    },
  };
}
