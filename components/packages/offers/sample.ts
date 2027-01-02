/** Invented packages. Development only. */
import type { Level, Offer, Shelf } from './model';

export const CASES = [
  'busy',
  'notext',
  'long',
  'one',
  'today',
  'empty',
  'twin',
  'dates',
  'odd',
  'moves',
  'differ',
  'longen',
  'aronly',
  'enonly',
  'oneside',
  'wide',
  'promos',
  'named',
] as const;
export type Case = (typeof CASES)[number];
export const TODAY = '2026-12-29';

const PLUS_AR =
  'خطة تمرين بتتجدد كل شهر\nخطة أكل فيها بدايل\nمتابعة مرتين في الأسبوع\nمراجعة الأداء بالفيديو';
const PLUS_EN =
  'A workout plan renewed every month\nA meal plan with swaps\nTwo check-ins a week\nForm review on video';
const ELITE_AR =
  'خطة تمرين بتتجدد كل أسبوع\nخطة أكل فيها بدايل\nمتابعة كل يوم\nمراجعة الأداء بالفيديو\nمكالمة مع المدرب كل أسبوع';
const LONG = Array.from(
  { length: 9 },
  () =>
    'المدرب بيراجع خطة التمرين كل شهر ويعدلها على حسب الأوزان اللي اتسجلت والنوم والوجع لو فيه',
).join('\n');
const NAMES: Record<Level, string> = { 1: 'Essential', 2: 'Plus', 3: 'Elite' };
/** What LIFTER can sell by the month. Anything else is sold in days. */
const SOLD = [1, 3, 6, 8, 12];
type Row = [Level, number, number, string?, string?];
const RANGE: Row[] = [
  [1, 1, 900],
  [1, 3, 2400],
  [1, 6, 4200],
  [2, 1, 1400],
  [2, 3, 3600],
  [2, 6, 6300],
  [2, 12, 10800],
  [3, 1, 2200],
  [3, 6, 10200],
  [3, 12, 18000],
  [2, 3, 3150, 'EGP', 'New Year'],
  [2, 6, 5400, 'EGP', 'New Year'],
  [1, 3, 120, 'USD'],
  [2, 3, 180, 'USD'],
  [2, 6, 300, 'USD'],
];
/** 45 days, equal monthly prices, two that differ by a hair, a longer one dearer a month, a level with one length. */
const ODD: Row[] = [
  [1, 1.5, 1350],
  [1, 3, 2700],
  [1, 6, 5385],
  [2, 3, 3600],
  [2, 6, 7500],
  [2, 12, 14400],
  [3, 6, 10200],
  [2, 3, 3150, 'EGP', 'New Year'],
  [2, 6, 5400, 'EGP', 'New Year'],
  [1, 3, 120, 'USD'],
  [2, 3, 180, 'USD'],
  [2, 3, 680, 'SAR'],
  [3, 12, 4200, 'SAR'],
];
const ELITE_EN =
  'A workout plan renewed every week\nA meal plan with swaps\nA check-in every day\nForm review on video\nA call with the coach every week';
const LONG_EN = Array.from(
  { length: 7 },
  (_, i) =>
    `${['First', 'Then', 'Every month', 'After that', 'On holidays', 'If something hurts', 'At the end'][i]}, the coach goes through the workout plan with you and changes it by the weights you logged, how you slept and whether anything hurts.`,
).join('\n');
/** Two that have no line in common. */
const APART: [string, string] = [
  'تمرين في البيت من غير أجهزة\nرد على أسئلتك في نفس اليوم',
  'حصتين في الجيم مع مدرب كل أسبوع\nقياس دهون كل شهر\nخطة أكل لرمضان',
];
function textFor(kind: Case, level: Level): Pick<Offer, 'ar' | 'en'> {
  const none = { ar: '', en: '' };
  if (level === 1 || kind === 'notext' || kind === 'one') return none;
  const plus = level === 2;
  switch (kind) {
    case 'differ':
      return { ar: APART[plus ? 0 : 1], en: '' };
    case 'long':
    case 'longen':
      return plus ? { ar: LONG, en: LONG_EN } : { ar: ELITE_AR, en: ELITE_EN };
    case 'aronly':
      return { ar: plus ? PLUS_AR : ELITE_AR, en: '' };
    case 'enonly':
      return { ar: '', en: plus ? PLUS_EN : ELITE_EN };
    case 'oneside':
      return plus ? none : { ar: ELITE_AR, en: ELITE_EN };
    default:
      return plus
        ? { ar: PLUS_AR, en: PLUS_EN }
        : { ar: ELITE_AR, en: ELITE_EN };
  }
}
/** The last selling day of the 3- and of the 6-month offer. */
const LAST: Partial<Record<Case, [string | null, string | null]>> = {
  today: [TODAY, TODAY],
  dates: ['2027-01-03', '2027-01-10'],
  odd: [null, '2026-12-20'],
  promos: ['2027-01-03', '2027-02-28'],
  wide: ['2027-01-03', '2027-02-28'],
};
/** The same list after LIFTER changed it while the page was open: 6 months cost more, the 3-month offer is over. */
export function later(shelf: Shelf): Shelf {
  return {
    ...shelf,
    offers: shelf.offers
      .filter((o) => !(o.season && o.days === 90))
      .map((o) =>
        o.level === 2 && o.days === 180 && o.currency === 'EGP' && !o.season
          ? { ...o, id: `${o.id}-new`, minor: 650_000 }
          : o,
      ),
  };
}
export function shelfFor(kind: Case): Shelf {
  const rows =
    kind === 'empty'
      ? []
      : kind === 'one'
        ? [RANGE[1]!]
        : kind === 'odd'
          ? ODD
          : kind === 'wide'
            ? RANGE.map(([l, m, p, ...z]): Row => [
                l,
                m,
                p * 137.5 + 0.75,
                ...z,
              ])
            : RANGE;
  const names =
    kind === 'wide'
      ? { ...NAMES, 2: 'Transformation Plus', 3: 'Elite Performance' }
      : NAMES;
  const offers = rows.map(
    ([level, months, price, currency = 'EGP', season], i): Offer => ({
      id: `v-${kind === 'one' ? 1 : i}`,
      level,
      /* Two packages that share a level and a length and nothing else, one of them with a long name. */
      name:
        kind === 'named'
          ? season
            ? months === 3
              ? 'Strength and Fitness'
              : 'Strength and Fitness for Busy Professionals'
            : 'Move Better Starter'
          : season
            ? `${season} ${names[level]}`
            : names[level],
      market: currency === 'EGP' ? 'Egypt' : 'International',
      currency,
      days: months * 30,
      months: SOLD.includes(months) ? months : null,
      minor: Math.round(price * 100),
      season: season
        ? {
            last:
              (LAST[kind] ?? ['2027-01-10', '2027-01-10'])[
                months === 3 ? 0 : 1
              ] ?? null,
          }
        : null,
      ...textFor(kind, level),
      bp: 1000,
    }),
  );
  return {
    today: TODAY,
    levels: names,
    offers,
  };
}
