import type { PackageIdentity, PackageOffer, PackageVersion } from './read';
import {
  isPackageMarket,
  isPackageType,
  PACKAGE_TYPES,
  type PackageMarket,
  type PackageType,
} from './validation';

/*
 * Read-only pricing model for the Workspace Owner packages page (S91 P12).
 * Pure: no I/O. It reshapes rows already loaded (and workspace-scoped) by loadPackageOffers
 * into: package type -> market (Egypt / International) -> tier x duration price cells.
 * Nothing here invents prices: a missing (market, tier, duration) cell stays missing and the UI
 * renders an honest "not offered" state.
 */

export type TierRank = 1 | 2 | 3;

export type DurationOption = {
  /** Stable key, e.g. `m3` (3 months) or `d45` (45 days). */
  key: string;
  days: number;
  months: number | null;
};

export type PricingCell = {
  offerId: string;
  /** Exact integer minor units as published (never converted). */
  amountMinor: string;
  currency: string;
  /** Latin package name of the current version (S85-PO-2: never translated). */
  name: string;
  commissionBp: number | null;
};

export type MarketPricing = {
  packageId: string;
  /** Keyed `${rank}:${durationKey}`. */
  cells: Record<string, PricingCell>;
};

export type TypePricing = {
  type: PackageType;
  markets: Record<PackageMarket, MarketPricing | null>;
  ranks: TierRank[];
  durations: DurationOption[];
};

export type PricingModel = {
  types: TypePricing[];
};

export type PricingSelection = { type: PackageType; market: PackageMarket };

export const cellKey = (rank: TierRank, durationKey: string) =>
  `${rank}:${durationKey}`;

export function durationOf(offer: {
  duration_days: number;
  duration_months: number | null;
}): DurationOption {
  return {
    key:
      offer.duration_months === null
        ? `d${offer.duration_days}`
        : `m${offer.duration_months}`,
    days: offer.duration_days,
    months: offer.duration_months,
  };
}

export function buildPricingModel(data: {
  packages: PackageIdentity[];
  offers: PackageOffer[];
  versions: PackageVersion[];
}): PricingModel {
  const versions = new Map(data.versions.map((v) => [v.id, v]));
  const types: TypePricing[] = [];
  for (const type of PACKAGE_TYPES) {
    const markets: Record<PackageMarket, MarketPricing | null> = {
      Egypt: null,
      International: null,
    };
    const ranks = new Set<TierRank>();
    const durations = new Map<string, DurationOption>();
    for (const group of data.packages) {
      if (
        !isPackageMarket(group.market) ||
        !isPackageType(group.type) ||
        group.type !== type
      )
        continue;
      const cells: Record<string, PricingCell> = {};
      for (const offer of data.offers) {
        if (!offer.available || offer.package_id !== group.id) continue;
        const version = offer.current_version_id
          ? versions.get(offer.current_version_id)
          : undefined;
        // The version must belong to this exact offer; anything else is dropped, never guessed.
        if (!version || version.offer_id !== offer.id) continue;
        const duration = durationOf(offer);
        ranks.add(offer.tier_rank);
        durations.set(duration.key, duration);
        cells[cellKey(offer.tier_rank, duration.key)] = {
          offerId: offer.id,
          amountMinor: version.price_minor,
          currency: version.currency,
          name: version.name_en,
          commissionBp: version.commission_rate_bp ?? null,
        };
      }
      if (Object.keys(cells).length)
        markets[group.market] = { packageId: group.id, cells };
    }
    if (markets.Egypt || markets.International)
      types.push({
        type,
        markets,
        ranks: [...ranks].sort((a, b) => a - b),
        durations: [...durations.values()].sort(
          (a, b) => a.days - b.days || a.key.localeCompare(b.key),
        ),
      });
  }
  return { types };
}

/**
 * Initial selection: the `?package=` query (a package id of this workspace) wins when it resolves;
 * otherwise the first type that has data, Egypt side first. Unknown ids are ignored.
 */
export function initialSelection(
  model: PricingModel,
  packageId?: string,
): PricingSelection | null {
  if (!model.types.length) return null;
  if (packageId) {
    for (const entry of model.types)
      for (const market of ['Egypt', 'International'] as const)
        if (entry.markets[market]?.packageId === packageId)
          return { type: entry.type, market };
  }
  const first = model.types[0]!;
  return {
    type: first.type,
    market: first.markets.Egypt ? 'Egypt' : 'International',
  };
}

/** The price a (market, tier, duration) selection resolves to, or null when it is not offered. */
export function priceFor(
  entry: TypePricing,
  market: PackageMarket,
  rank: TierRank,
  durationKey: string,
): PricingCell | null {
  return entry.markets[market]?.cells[cellKey(rank, durationKey)] ?? null;
}

export function intlLocale(locale: 'en' | 'ar'): string {
  return locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
}

export type DisplayPrice = {
  /** Exact formatted currency string derived from integer minor units (never rounded). */
  exact: string;
  /** Numeric value for NumberFlow ONLY when NumberFlow formatting matches `exact` identically. */
  animatedValue: number | null;
};

/**
 * Decimal major-unit string for an exact minor-unit integer (2 decimal places: EGP, USD, SAR).
 * Returns the number only when its decimal major-unit representation is lossless; callers that
 * format for display should use `formatExactPrice` so NumberFlow never shows a rounded price.
 */
export function minorToNumber(minor: string): number | null {
  if (!/^\d+$/.test(minor)) return null;
  const value = BigInt(minor);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const n = Number(value) / 100;
  // Reject binary float rounding (e.g. 9007199254740971 / 100 -> 90071992547409.7).
  const [intPart, fracPart = ''] = minorToDecimal(minor).split('.');
  const expected =
    fracPart === '00' ? intPart! : `${intPart!}.${fracPart.replace(/0+$/, '')}`;
  if (n.toFixed(2) !== minorToDecimal(minor) || String(n) !== expected) {
    return null;
  }
  return n;
}

/** Decimal string (exact) for static fallback formatting through Intl. */
export function minorToDecimal(minor: string): string {
  const padded = minor.padStart(3, '0');
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`;
}

/**
 * Shared display-price policy for visible UI, NumberFlow, and screen-reader announcements.
 * Formats the exact decimal string directly via Intl.NumberFormat and enables NumberFlow only
 * when the numeric candidate formats to the exact same string.
 */
export function formatExactPrice(
  amountMinor: string,
  currency: string,
  locale: 'en' | 'ar',
): DisplayPrice {
  const formatter = new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    trailingZeroDisplay: 'stripIfInteger',
  });
  const decimal = minorToDecimal(amountMinor);
  // ES2023 Intl.NumberFormat.format accepts exact decimal strings without IEEE-754 rounding.
  const exact = formatter.format(decimal as unknown as number);
  const candidate = minorToNumber(amountMinor);
  const animatedValue =
    candidate !== null && formatter.format(candidate) === exact
      ? candidate
      : null;
  return { exact, animatedValue };
}

/** Tier colour per CT-PKG-1: highest green, middle blue, lowest purple. */
export const TIER_TONE: Record<TierRank, 'purple' | 'blue' | 'green'> = {
  1: 'purple',
  2: 'blue',
  3: 'green',
};

/** Egyptian-Arabic and English duration labels (count forms follow Egyptian usage). */
export function durationLabel(
  option: DurationOption,
  locale: 'en' | 'ar',
): string {
  const unit = option.months === null ? 'day' : 'month';
  const n = option.months ?? option.days;
  if (locale === 'en') return `${n} ${unit}${n === 1 ? '' : 's'}`;
  const forms =
    unit === 'month'
      ? { one: 'شهر', two: 'شهرين', few: 'شهور', many: 'شهر' }
      : { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' };
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  return `${n} ${n <= 10 ? forms.few : forms.many}`;
}

/**
 * Durations a tier is actually published for in one market (shortest first). Tiers may be sold for
 * different durations (e.g. Silver 1 month, Gold 3 months), so duration is a per-tier choice, never global.
 */
export function durationsFor(
  entry: TypePricing,
  market: PackageMarket,
  rank: TierRank,
): DurationOption[] {
  const cells = entry.markets[market]?.cells;
  if (!cells) return [];
  return entry.durations.filter((option) => cells[cellKey(rank, option.key)]);
}
