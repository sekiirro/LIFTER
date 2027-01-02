/* Shared (client-safe) shapes and pure helpers of the Registration Links page. */
export const PAGE_SIZE = 12;
export const STATUS_TABS = [
  'all',
  'valid',
  'opened',
  'consumed',
  'expired',
] as const;
export const SORTS = ['newest', 'oldest', 'expiry'] as const;
export type StatusTab = (typeof STATUS_TABS)[number];
export type LinkSort = (typeof SORTS)[number];
export type LinkStatus = Exclude<StatusTab, 'all'>;

export type LinkOffer = {
  versionId: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  market: string | null;
  tier: { ar: string; en: string };
  tierRank: 1 | 2 | 3;
  durationDays: number;
  /** Set when it is sold by the month; a length sold in days has none. */
  durationMonths?: number | null;
  priceMinor: string;
  currency: string;
  /** The last day a seasonal offer can be sold; null when it has none. Absent when nobody asked. */
  lastDay?: string | null;
  /** null when the actor may not see commission. */
  commissionBp: number | null;
};

export type ListedLink = {
  id: string;
  package_version_id: string;
  name_en: string;
  name_ar: string;
  market: string | null;
  tier_rank: 1 | 2 | 3;
  duration_days: number;
  price_minor: string;
  currency: string;
  created_at: string;
  expires_at: string;
  valid_until: string;
  opened_at: string | null;
  consumed_at: string | null;
  status: LinkStatus;
  /** absent when the actor may not see commission. */
  commission_rate_bp?: number | null;
  installments: {
    seq: number;
    amount_minor: string;
    due_offset_days: number;
  }[];
};

export type LinkListData = {
  now: string;
  total: number;
  page: number;
  pageSize: number;
  counts: Record<StatusTab, number>;
  currencies: string[];
  durations: number[];
  items: ListedLink[];
};

export type ListQuery = {
  workspaceId: string;
  status: StatusTab;
  search: string;
  currency: string;
  duration: number | null;
  createdOn: string;
  market?: 'Egypt' | 'International' | '';
  payment?: 'single' | 'installments' | '';
  sort: LinkSort;
  page: number;
};

export const emptyQuery = (workspaceId: string): ListQuery => ({
  workspaceId,
  status: 'all',
  search: '',
  currency: '',
  duration: null,
  createdOn: '',
  market: '',
  payment: '',
  sort: 'newest',
  page: 1,
});

export function parseListQuery(input: unknown): ListQuery | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const q = input as Record<string, unknown>;
  if (
    typeof q.workspaceId !== 'string' ||
    !STATUS_TABS.includes(q.status as StatusTab) ||
    !SORTS.includes(q.sort as LinkSort) ||
    typeof q.search !== 'string' ||
    q.search.length > 100 ||
    typeof q.currency !== 'string' ||
    !/^([A-Z]{3})?$/.test(q.currency) ||
    (q.market !== undefined &&
      !['', 'Egypt', 'International'].includes(q.market as string)) ||
    (q.payment !== undefined &&
      !['', 'single', 'installments'].includes(q.payment as string)) ||
    (q.duration !== null &&
      !(Number.isSafeInteger(q.duration) && (q.duration as number) > 0)) ||
    typeof q.createdOn !== 'string' ||
    !/^(\d{4}-\d{2}-\d{2})?$/.test(q.createdOn) ||
    !Number.isSafeInteger(q.page) ||
    (q.page as number) < 1 ||
    (q.page as number) > 1_000_000
  )
    return null;
  return {
    workspaceId: q.workspaceId,
    status: q.status as StatusTab,
    search: q.search,
    currency: q.currency,
    duration: q.duration as number | null,
    createdOn: q.createdOn,
    ...(q.market !== undefined
      ? { market: q.market as ListQuery['market'] }
      : {}),
    ...(q.payment !== undefined
      ? { payment: q.payment as ListQuery['payment'] }
      : {}),
    sort: q.sort as LinkSort,
    page: q.page as number,
  };
}

/** Exact decimal text to integer minor units; null unless it is a positive amount. */
export function decimalToMinor(text: string, places: number): string | null {
  const match = /^(\d{1,17})(?:[.](\d+))?$/.exec(text.trim());
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > places) return null;
  const value = BigInt(match[1] + fraction.padEnd(places, '0'));
  return value > 0n ? value.toString() : null;
}

export function minorToDecimal(minor: string, places: number): string {
  if (!places) return minor;
  const digits = minor.padStart(places + 1, '0');
  return `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

/** Share of the link lifetime still left, 0..100. */
export function remainingShare(
  createdAt: number,
  validUntil: number,
  now: number,
): number {
  const life = validUntil - createdAt;
  if (!Number.isFinite(life) || !Number.isFinite(now) || life <= 0) return 0;
  return Math.min(100, Math.max(0, (100 * (validUntil - now)) / life));
}
