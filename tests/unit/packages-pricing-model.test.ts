import { describe, expect, it } from 'vitest';
import {
  buildPricingModel,
  durationLabel,
  durationsFor,
  formatExactPrice,
  initialSelection,
  minorToDecimal,
  minorToNumber,
  priceFor,
  TIER_TONE,
} from '../../lib/packages/pricing-model';

const id = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const pkg = (n: number, market: string, type: string) => ({
  id: id(n),
  workspace_id: id(99),
  market,
  type,
  code: null,
  created_at: '2026-01-01T00:00:00Z',
  created_by: id(98),
});
function offer(
  n: number,
  packageId: string,
  tier: 1 | 2 | 3,
  months: number | null,
  days: number,
  extra: Partial<{ available: boolean; current: string | null }> = {},
) {
  return {
    id: id(n),
    workspace_id: id(99),
    package_id: packageId,
    tier_rank: tier,
    duration_days: days,
    duration_months: months,
    available: extra.available ?? true,
    current_version_id:
      extra.current === undefined ? id(n + 500) : extra.current,
  };
}
function version(
  n: number,
  offerId: string,
  price: string,
  currency: string,
  name = 'Starter',
) {
  return {
    workspace_id: id(99),
    id: id(n + 500),
    offer_id: offerId,
    version: 1,
    market: null,
    type: null,
    name_ar: 'ar',
    name_en: name,
    price_minor: price,
    currency,
    duration_days: 30,
    duration_months: 1,
    published_at: '2026-01-01T00:00:00Z',
    published_by: id(98),
    commission_rate_bp: 1200,
  };
}
const eg = pkg(1, 'Egypt', 'Year-round');
const intl = pkg(2, 'International', 'Year-round');
const promo = pkg(3, 'Egypt', 'Promotional');
const offers = [
  offer(10, eg.id, 1, 1, 30),
  offer(11, eg.id, 2, 1, 30),
  offer(12, eg.id, 2, 3, 90),
  offer(13, intl.id, 1, 1, 30),
  offer(14, intl.id, 3, 1, 30),
  offer(15, promo.id, 1, 1, 30, { available: false }),
  offer(16, eg.id, 3, 1, 30, { current: null }),
];
const versions = [
  version(10, id(10), '42000', 'EGP', 'Move Better'),
  version(11, id(11), '84000', 'EGP', 'Move Better'),
  version(12, id(12), '168000', 'EGP', 'Move Better'),
  version(13, id(13), '12600', 'USD', 'Daily Balance'),
  version(14, id(14), '25200', 'USD', 'Daily Balance'),
];
const model = buildPricingModel({
  packages: [eg, intl, promo],
  offers,
  versions,
});

describe('WO pricing model (S91 P12)', () => {
  it('keeps only available offers with a matching current version; unavailable type disappears', () => {
    expect(model.types.map((t) => t.type)).toEqual(['Year-round']);
    expect(model.types[0]!.ranks).toEqual([1, 2, 3]);
    expect(model.types[0]!.durations.map((d) => d.key)).toEqual(['m1', 'm3']);
  });
  it('selects the real currency per market and never invents a missing cell', () => {
    const entry = model.types[0]!;
    expect(priceFor(entry, 'Egypt', 1, 'm1')).toMatchObject({
      amountMinor: '42000',
      currency: 'EGP',
    });
    expect(priceFor(entry, 'International', 1, 'm1')).toMatchObject({
      amountMinor: '12600',
      currency: 'USD',
    });
    // tier 2 is only published in Egypt, tier 3 only outside Egypt, 3 months only in Egypt
    expect(priceFor(entry, 'International', 2, 'm1')).toBeNull();
    expect(priceFor(entry, 'Egypt', 3, 'm1')).toBeNull();
    expect(priceFor(entry, 'International', 1, 'm3')).toBeNull();
  });
  it('lists per-tier durations only for the market they are published in', () => {
    const entry = model.types[0]!;
    expect(durationsFor(entry, 'Egypt', 2).map((d) => d.key)).toEqual([
      'm1',
      'm3',
    ]);
    expect(durationsFor(entry, 'International', 1).map((d) => d.key)).toEqual([
      'm1',
    ]);
    expect(durationsFor(entry, 'International', 2)).toEqual([]);
  });
  it('rejects a version that belongs to another offer', () => {
    const bad = buildPricingModel({
      packages: [eg],
      offers: [offer(10, eg.id, 1, 1, 30)],
      versions: [version(10, id(77), '1', 'EGP')],
    });
    expect(bad.types).toEqual([]);
  });
  it('resolves the ?package id and ignores unknown ids', () => {
    expect(initialSelection(model, intl.id)).toEqual({
      type: 'Year-round',
      market: 'International',
    });
    expect(initialSelection(model, 'nope')).toEqual({
      type: 'Year-round',
      market: 'Egypt',
    });
    expect(initialSelection({ types: [] })).toBeNull();
  });
  it('converts exact minor units without rounding and rejects float-rounded boundaries', () => {
    expect(minorToNumber('42000')).toBe(420);
    expect(minorToNumber('12345')).toBe(123.45);
    expect(minorToNumber('9007199254740971')).toBeNull();
    expect(minorToNumber('9223372036854775807')).toBeNull();
    expect(minorToDecimal('5')).toBe('0.05');
    expect(minorToDecimal('168000')).toBe('1680.00');
    expect(minorToDecimal('9007199254740971')).toBe('90071992547409.71');

    const norm = (s: string) =>
      s.replace(/\u00a0/g, ' ').replace(/\u200f/g, '');
    const normal = formatExactPrice('42000', 'EGP', 'en');
    expect(norm(normal.exact)).toBe('EGP 420');
    expect(normal.animatedValue).toBe(420);

    const centEdgeEn = formatExactPrice('9007199254740971', 'EGP', 'en');
    expect(norm(centEdgeEn.exact)).toBe('EGP 90,071,992,547,409.71');
    expect(centEdgeEn.animatedValue).toBeNull();

    const centEdgeAr = formatExactPrice('9007199254740971', 'EGP', 'ar');
    expect(norm(centEdgeAr.exact)).toContain('90,071,992,547,409.71');
    expect(centEdgeAr.animatedValue).toBeNull();

    const maxBigInt = formatExactPrice('9223372036854775807', 'USD', 'en');
    expect(norm(maxBigInt.exact)).toBe('USD 92,233,720,368,547,758.07');
    expect(maxBigInt.animatedValue).toBeNull();
  });
  it('colours tiers per CT-PKG-1 (highest green, middle blue, lowest purple)', () => {
    expect(TIER_TONE).toEqual({ 1: 'purple', 2: 'blue', 3: 'green' });
  });
  it('labels durations in English and Egyptian Arabic with Western digits', () => {
    const m1 = { key: 'm1', days: 30, months: 1 };
    const m3 = { key: 'm3', days: 90, months: 3 };
    const m12 = { key: 'm12', days: 360, months: 12 };
    const d45 = { key: 'd45', days: 45, months: null };
    expect([m1, m3, d45].map((d) => durationLabel(d, 'en'))).toEqual([
      '1 month',
      '3 months',
      '45 days',
    ]);
    expect([m1, m3, m12, d45].map((d) => durationLabel(d, 'ar'))).toEqual([
      'شهر',
      '3 شهور',
      '12 شهر',
      '45 يوم',
    ]);
  });
});
