/** What a gym can sell now, as the database tells it: read once, for the Packages page and for the maker of a link. */
import type { LinkOffer } from '../registration-links/list-model';
import { tierLabel } from './tier-label';

type Level = 1 | 2 | 3;
type Names = Record<Level, { ar: string; en: string }>;
export type SoldOffer = {
  /** The version on sale: what a link is made for. */
  id: string;
  group: string;
  tier: Level;
  ar: string;
  en: string;
  gets_ar: string;
  gets_en: string;
  market: 'Egypt' | 'International' | null;
  seasonal: boolean;
  /** Its last selling day; null when it has none. */
  last: string | null;
  days: number;
  months: number | null;
  minor: string;
  currency: string;
  bp: number;
};
export type OwnerOffers =
  | { status: 'ok'; today: string; levels: Names; offers: SoldOffer[] }
  /** Links are switched off for this gym, which is not the same as nothing to sell. */
  | { status: 'off' };

const DAY = /^\d{4}-\d\d-\d\d$/;
const isLevel = (v: unknown): v is Level => v === 1 || v === 2 || v === 3;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);
const count = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) > 0;

function offerFrom(value: unknown): SoldOffer | null {
  const o = value as SoldOffer | null;
  return o &&
    typeof o === 'object' &&
    typeof o.id === 'string' &&
    typeof o.group === 'string' &&
    isLevel(o.tier) &&
    typeof o.ar === 'string' &&
    typeof o.en === 'string' &&
    (o.market === null ||
      o.market === 'Egypt' ||
      o.market === 'International') &&
    typeof o.seasonal === 'boolean' &&
    (o.last === null || isDay(o.last)) &&
    count(o.days) &&
    (o.months === null || count(o.months)) &&
    typeof o.minor === 'string' &&
    /^[1-9]\d{0,14}$/.test(o.minor) &&
    typeof o.currency === 'string' &&
    Number.isSafeInteger(o.bp)
    ? { ...o, gets_ar: o.gets_ar ?? '', gets_en: o.gets_en ?? '' }
    : null;
}
/** null when it is not an answer this page can show. One package that can't be read makes the whole range untrue. */
export function ownerOffersFrom(value: unknown): OwnerOffers | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== 'object') return null;
  if (v.status === 'off') return { status: 'off' };
  if (v.status !== 'ok' || !isDay(v.today) || !Array.isArray(v.offers))
    return null;
  const offers = v.offers.map(offerFrom);
  if (offers.includes(null)) return null;
  /* A level nobody renamed has LIFTER's own name, in Latin letters in both languages (S85-PO-2). */
  const levels = Object.fromEntries(
    ([1, 2, 3] as const).map((l) => [
      l,
      { ar: tierLabel(l, 'en'), en: tierLabel(l, 'en') },
    ]),
  ) as Names;
  for (const n of Array.isArray(v.levels)
    ? (v.levels as Record<string, unknown>[])
    : [])
    if (
      isLevel(n.tier) &&
      (n.locale === 'ar' || n.locale === 'en') &&
      typeof n.name === 'string' &&
      n.name
    )
      levels[n.tier][n.locale] = n.name;
  return {
    status: 'ok',
    today: v.today,
    levels,
    offers: offers as SoldOffer[],
  };
}

/** The same packages for the maker of a link. */
export const linkOffersOf = (all: OwnerOffers): LinkOffer[] =>
  all.status === 'off'
    ? []
    : all.offers.map((o) => ({
        versionId: o.id,
        nameEn: o.en,
        nameAr: o.ar,
        descriptionEn: o.gets_en,
        descriptionAr: o.gets_ar,
        market: o.market,
        tier: all.levels[o.tier],
        tierRank: o.tier,
        durationDays: o.days,
        durationMonths: o.months,
        priceMinor: o.minor,
        currency: o.currency,
        lastDay: o.last,
        commissionBp: o.bp,
      }));
