/* What the Platform Owner's Registration links page and its server agree on. Safe for the browser. */
import type {
  LinkOffer,
  LinkSort,
  LinkStatus,
} from '../registration-links/list-model';

export type Approval = 'waiting' | 'approved' | 'rejected';
/** One link. Its address is not here and cannot be: LIFTER only keeps a hash of it. */
export type Link = {
  id: string;
  package_version_id: string;
  name_en: string;
  name_ar: string;
  market: string | null;
  tier_rank: number;
  duration_days: number;
  /** Set when it was sold by the month. Absent from an older database, and then the days are written. */
  duration_months?: number | null;
  price_minor: string;
  currency: string;
  commission_rate_bp: number | null;
  created_at: string;
  expires_at: string;
  valid_until: string;
  opened_at: string | null;
  consumed_at: string | null;
  status: LinkStatus;
  /** What staff wrote about it, for staff. */
  note: string | null;
  by: string | null;
  client: { id: string; name: string; approval: Approval } | null;
  installments: {
    seq: number;
    amount_minor: string;
    due_offset_days: number;
  }[];
};

export const TABS = ['all', 'open', 'consumed', 'expired'] as const;
export type Tab = (typeof TABS)[number];
export type LinksQuery = {
  tab: Tab;
  search: string;
  payment: '' | 'single' | 'installments';
  market: '' | 'Egypt' | 'International';
  currency: string;
  duration: number | null;
  createdOn: string;
  sort: LinkSort;
  page: number;
};
export const EVERYTHING: LinksQuery = {
  tab: 'all',
  search: '',
  payment: '',
  market: '',
  currency: '',
  duration: null,
  createdOn: '',
  sort: 'newest',
  page: 1,
};
export const ROWS = 10;
export const NOTE_MAX = 120;

type Counts = Record<string, number>;
export type LinksPage = {
  now: string;
  total: number;
  page: number;
  page_size: number;
  /** Everything in this tab that is searched, before the filter. */
  pool: number;
  first_day: string | null;
  counts: Record<Tab, number>;
  currencies: string[];
  durations: number[];
  /** The lengths of `durations` that are only ever sold by the month, and how many months. */
  months?: Record<string, number>;
  /** How many links each choice would leave. */
  facets: {
    payment: Counts;
    market: Counts;
    currency: Counts;
    duration: Counts;
  };
  days: Counts;
  items: Link[];
  /** The open link that ends first. */
  next: Link | null;
  waiting: number;
  /** The version now on sale of the package most links sell. */
  most: string | null;
  can: { links: boolean; split: boolean };
  /** A null limit means no limit. Absent while links are switched off for the workspace. */
  room: { limit: number | null; used: number; waiting: number } | null;
  /** Links this account may make in any 24 hours, and when the next one becomes possible. */
  allowance: { used: number; limit: number; free_at: string | null };
};

/** A message is words and the names of details. What a detail says is filled in on screen, for one link at a time. */
export const VARS = [
  'workspace',
  'package',
  'days',
  'price',
  'first',
  'plan',
  'ends',
  'link',
] as const;
export type Var = (typeof VARS)[number];
export type Body = (string | { v: Var })[];
export type Template = { id: string; name: string; ar: Body; en: Body };
export type Kept = { chosen: string | null; list: Template[] };

export type LinksFirst = {
  page: LinksPage;
  offers: LinkOffer[];
  messages: Kept;
  /** Where every address begins, as it is shown: `app.example.com/register/`. */
  host: string;
};

export type Issued =
  | { status: 'ok'; link: Link; address: string }
  /** The package changed while the terms were being set. Here is what is on sale now. */
  | { status: 'stale'; offers: LinkOffer[] | null }
  | { status: 'full' }
  | { status: 'daily' }
  | { status: 'duplicate' }
  | { status: 'denied' }
  | { status: 'invalid' }
  /** No clear answer: it may or may not have been made. The same request can be sent again. */
  | { status: 'unsure' };

const isDay = (v: unknown) =>
  typeof v === 'string' && /^(\d{4}-\d{2}-\d{2})?$/.test(v);
const isRealDay = (v: string) =>
  !v || new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;

export function parseLinksQuery(input: unknown): LinksQuery | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const q = input as Record<string, unknown>;
  if (
    !TABS.includes(q.tab as Tab) ||
    typeof q.search !== 'string' ||
    q.search.length > 100 ||
    !['', 'single', 'installments'].includes(q.payment as string) ||
    !['', 'Egypt', 'International'].includes(q.market as string) ||
    typeof q.currency !== 'string' ||
    !/^([A-Z]{3})?$/.test(q.currency) ||
    !(
      q.duration === null ||
      (Number.isSafeInteger(q.duration) &&
        (q.duration as number) > 0 &&
        (q.duration as number) < 100_000)
    ) ||
    !isDay(q.createdOn) ||
    !isRealDay(q.createdOn as string) ||
    !['newest', 'oldest', 'expiry'].includes(q.sort as string) ||
    !Number.isSafeInteger(q.page) ||
    (q.page as number) < 1 ||
    (q.page as number) > 1_000_000
  )
    return null;
  const { tab, search, payment, market, currency, duration, createdOn, sort } =
    q as LinksQuery;
  return {
    tab,
    search,
    payment,
    market,
    currency,
    duration,
    createdOn,
    sort,
    page: q.page as number,
  };
}

/** The database's answer, or null when it is not one this page can show. */
export function linksPageFrom(value: unknown): LinksPage | null {
  const v = value as (LinksPage & { status?: string }) | null;
  if (
    !v ||
    typeof v !== 'object' ||
    v.status !== 'ok' ||
    !Array.isArray(v.items) ||
    !v.counts ||
    !v.facets ||
    !v.can ||
    !v.allowance
  )
    return null;
  return v;
}
export function keptFrom(value: unknown): Kept | null {
  const v = value as Kept | null;
  return v && typeof v === 'object' && Array.isArray(v.list)
    ? { chosen: v.chosen ?? null, list: v.list }
    : null;
}

/** A whole address of any LIFTER, or only its secret half. */
export const SECRET =
  /(?:(?:https?:\/\/)?[\w.-]+(?::\d+)?\/register\/)?[\w-]{43,}/gi;
/** Neighbouring words become one piece, and any typed or pasted address becomes the Link detail. */
export function tidy(body: Body): Body {
  const out: Body = [];
  const words = (s: string) => {
    if (!s) return;
    const last = out.at(-1);
    if (typeof last === 'string') out[out.length - 1] = last + s;
    else out.push(s);
  };
  const joined: Body = [];
  for (const p of body)
    if (typeof p === 'string' && typeof joined.at(-1) === 'string')
      joined[joined.length - 1] = (joined.at(-1) as string) + p;
    else joined.push(p);
  for (const p of joined) {
    if (typeof p !== 'string') {
      out.push(p);
      continue;
    }
    let at = 0;
    for (const m of p.matchAll(SECRET)) {
      words(p.slice(at, m.index));
      out.push({ v: 'link' });
      at = m.index + m[0].length;
    }
    words(p.slice(at));
  }
  return out;
}
export function bodyFrom(value: unknown): Body | null {
  if (!Array.isArray(value) || !value.length || value.length > 200) return null;
  const out: Body = [];
  for (const p of value as unknown[])
    if (typeof p === 'string') out.push(p);
    else if (
      p &&
      typeof p === 'object' &&
      Object.keys(p).length === 1 &&
      VARS.includes((p as { v?: Var }).v as Var)
    )
      out.push({ v: (p as { v: Var }).v });
    else return null;
  const clean = tidy(out);
  return clean.some((p) => typeof p !== 'string' && p.v === 'link')
    ? clean
    : null;
}
