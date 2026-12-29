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
/** The last selling day of the 3- and of the 6-month offer. */
const LAST: Partial<Record<Case, [string | null, string | null]>> = {
  today: [TODAY, TODAY],
  dates: ['2027-01-03', '2027-01-10'],
  odd: [null, '2026-12-20'],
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
          : RANGE;
  const offers = rows.map(
    ([level, months, price, currency = 'EGP', season], i): Offer => ({
      id: `v-${kind === 'one' ? 1 : i}`,
      level,
      name: season ? `${season} ${NAMES[level]}` : NAMES[level],
      market: currency === 'EGP' ? 'Egypt' : 'International',
      currency,
      days: months * 30,
      minor: price * 100,
      season: season
        ? {
            last:
              (LAST[kind] ?? ['2027-01-10', '2027-01-10'])[
                months === 3 ? 0 : 1
              ] ?? null,
          }
        : null,
      ar:
        kind === 'notext' || kind === 'one' || level === 1
          ? ''
          : level === 2
            ? kind === 'long'
              ? LONG
              : PLUS_AR
            : ELITE_AR,
      en: kind === 'notext' || kind === 'one' || level !== 2 ? '' : PLUS_EN,
      bp: 1000,
    }),
  );
  return { today: TODAY, levels: NAMES, offers };
}
