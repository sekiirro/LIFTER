/**
 * Package studio model (P9-1). Pure: turns the existing F09 read (categories → offers → immutable
 * versions) into a tier × duration matrix for one category (market × type). Nothing here changes
 * pricing rules; publishing still goes through publish_package_version.
 */
export const MARKETS = ['Egypt', 'International'] as const;
export const TYPES = ['Year-round', 'Promotional'] as const;
export const TIERS = [1, 2, 3] as const;
export const PRESET_MONTHS = [1, 3, 6, 8, 12] as const;
export const CURRENCIES: Record<Market, readonly string[]> = {
  Egypt: ['EGP'],
  International: ['EGP', 'USD', 'SAR'],
};
export type Market = (typeof MARKETS)[number];
export type PackageType = (typeof TYPES)[number];
export type Tier = (typeof TIERS)[number];

export type StudioCategory = { id: string; market: Market; type: PackageType };
export type StudioOffer = {
  id: string;
  packageId: string;
  tier: Tier;
  durationDays: number;
  durationMonths: number | null;
  available: boolean;
  currentVersionId: string | null;
};
export type StudioVersion = {
  id: string;
  offerId: string;
  version: number;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  priceMinor: string;
  currency: string;
  durationDays: number;
  durationMonths: number | null;
  publishedAt: string;
  commissionBp: number | null;
};
export type PackageStudioData = {
  workspaceId: string;
  workspaceName: string;
  categories: StudioCategory[];
  offers: StudioOffer[];
  versions: StudioVersion[];
  tierNames: Record<Tier, { ar: string; en: string }>;
};

export type Column = { key: string; months: number | null; days: number };
export type Cell = {
  offer: StudioOffer;
  current: StudioVersion | null;
  history: StudioVersion[];
};

export const columnKey = (months: number | null, days: number) =>
  months === null ? `d${days}` : `m${months}`;

export function buildMatrix(
  data: PackageStudioData,
  category: StudioCategory | null,
) {
  const offers = category
    ? data.offers.filter((o) => o.packageId === category.id)
    : [];
  const columns = new Map<string, Column>();
  for (const months of PRESET_MONTHS)
    columns.set(columnKey(months, months * 30), {
      key: columnKey(months, months * 30),
      months,
      days: months * 30,
    });
  for (const offer of offers) {
    const key = columnKey(offer.durationMonths, offer.durationDays);
    if (!columns.has(key))
      columns.set(key, {
        key,
        months: offer.durationMonths,
        days: offer.durationDays,
      });
  }
  const ordered = [...columns.values()].sort((a, b) => a.days - b.days);
  const cells = new Map<string, Cell>();
  for (const offer of offers) {
    const history = data.versions
      .filter((v) => v.offerId === offer.id)
      .sort((a, b) => b.version - a.version);
    cells.set(
      `${offer.tier}:${columnKey(offer.durationMonths, offer.durationDays)}`,
      {
        offer,
        current:
          history.find((v) => v.id === offer.currentVersionId) ??
          history[0] ??
          null,
        history,
      },
    );
  }
  return { columns: ordered, cells, offerCount: offers.length };
}

/** Minor units string → editable major string ("150000" → "1500", "1999" → "19.99"). */
export function toMajorInput(minor: string): string {
  const value = BigInt(minor);
  const whole = value / 100n;
  const frac = value % 100n;
  return frac === 0n
    ? whole.toString()
    : `${whole}.${frac.toString().padStart(2, '0')}`;
}

export function bpToPercentInput(bp: number | null): string {
  if (bp === null) return '';
  return bp % 100 === 0
    ? String(bp / 100)
    : (bp / 100).toFixed(2).replace(/0$/, '');
}

/** "12.5" → 1250 basis points; null when not 0–100 with up to 2 decimals. */
export function percentToBp(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  const bp = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return bp >= 0 && bp <= 10_000 ? bp : null;
}

export type VersionDraft = {
  nameAr: string;
  nameEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  price: string;
  currency: string;
  commission: string;
  tier: Tier;
  months: number | null;
  days: string;
};

export type VersionErrors = Partial<
  Record<
    | 'nameAr'
    | 'nameEn'
    | 'descriptionAr'
    | 'descriptionEn'
    | 'price'
    | 'currency'
    | 'commission'
    | 'days',
    true
  >
>;

export function validateVersion(
  draft: VersionDraft,
  market: Market,
): VersionErrors {
  const errors: VersionErrors = {};
  const name = (s: string) => s.trim().length >= 1 && s.trim().length <= 80;
  if (!name(draft.nameAr)) errors.nameAr = true;
  if (!name(draft.nameEn)) errors.nameEn = true;
  const plainDescription = (s: string) =>
    s.length <= 1000 &&
    !/<[^>]*>/.test(s) &&
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s);
  if (!plainDescription(draft.descriptionAr ?? '')) errors.descriptionAr = true;
  if (!plainDescription(draft.descriptionEn ?? '')) errors.descriptionEn = true;
  if (
    !/^\d{1,9}(\.\d{1,2})?$/.test(draft.price.trim()) ||
    Number(draft.price) <= 0
  )
    errors.price = true;
  if (!CURRENCIES[market].includes(draft.currency)) errors.currency = true;
  if (percentToBp(draft.commission) === null) errors.commission = true;
  if (draft.months === null) {
    const days = Number(draft.days);
    if (!/^\d{1,4}$/.test(draft.days.trim()) || days < 1 || days > 3650)
      errors.days = true;
  }
  return errors;
}
