/**
 * The Platform Owner's Workspaces page: what the database says about them, read once and the same way by server and browser.
 * Money, seats and percentages are worked out in SQL (migrations 20270308*); nothing here works one out again.
 */
import { FEATURES, type FeatureId } from './features';
import { THEME_PRESETS, type CornerStyle, type SurfaceTone } from './themes';
import { SAVED_CORNERS } from './workspace-studio-model';

export const SHOWS = ['brought', 'seats', 'clients', 'age'] as const;
/** What the light shows. */
export type Shows = (typeof SHOWS)[number];
export const ONLY = [
  'waiting',
  'full',
  'closed',
  'suspended',
  'archived',
] as const;
export type Only = (typeof ONLY)[number];
export type Life = 'live' | 'suspended' | 'archived';
export type WaitKind = 'registration' | 'overdue' | 'fx';
export type Money = 'EGP' | 'USD' | 'SAR';
export const MONEY: readonly Money[] = ['EGP', 'USD', 'SAR'];
export const MONTHS = [1, 3, 6, 8, 12] as const;
/** This many come at a time. A platform with no more than this many keeps all of them in the browser. */
export const PAGE = 60;

export type Mark = {
  /** null: LIFTER's own colour. */
  colour: string | null;
  corners: CornerStyle;
  tone: SurfaceTone;
  /** Where its logo is, or null. */
  logo: string | null;
};
export type Workspace = {
  id: string;
  name: string;
  slug: string;
  /** The day it was opened, in Cairo. */
  opened: string;
  life: Life;
  stopped: string | null;
  /** Seats that are taken, and how many there are. null: no limit. */
  used: number;
  limit: number | null;
  clients: number;
  /** Pounds collected this month, and LIFTER's part of them. null: they could not be read. */
  collected: number | null;
  brought: number | null;
  offers: number;
  /** LIFTER's percentage. null: its packages do not agree, see `low` and `high`. */
  share: number | null;
  low: number;
  high: number;
  from: { amount: number; money: Money } | null;
  /** `joined` false: invited, and not in yet. */
  owner: { id: string; name: string; joined: boolean } | null;
  waiting: { kind: WaitKind; n: number; days: number }[];
  mark: Mark;
  /** Its place in each order. */
  place: Record<Shows, number>;
  /** What finds it. */
  hay: string;
};
export type Like = { id: string; name: string; mark: Mark };
export type Listing = {
  /** The server's clock. */
  at: number;
  today: string;
  /** The month the money is about, as 2026-12. */
  month: string;
  /** Every workspace is in `rows`, whatever was asked. */
  complete: boolean;
  money: boolean;
  everything: number;
  total: number;
  offset: number;
  counts: Record<Only | 'live', number>;
  commission: number;
  /** The four largest of all live ones, for one scale; `since` is the day the first one opened. */
  top: Record<'brought' | 'seats' | 'clients', number[]> & {
    since: string | null;
  };
  likes: Like[];
  rows: Workspace[];
};
export type Ask = {
  by: Shows;
  q: string;
  only: Only | null;
  offset: number;
  /** Comes back on the page that holds this one. */
  find?: string;
};

export type Price = {
  /** Only for the page. */
  id: string;
  /** The place it is sold in, when it is sold already. */
  offer?: string;
  /** The version it was copied from. */
  from?: string;
  en: string;
  ar: string;
  days: number;
  amount: number;
  money: Money;
  /** On sale for a while only. */
  promo?: boolean;
  /** Being written for the first time: what is missing is not a mistake yet. */
  fresh?: boolean;
};
export type Invite = { sentAt: number | null; times: number };
export type OwnerNow = {
  id: string;
  name: string;
  email: string;
  /** null once they have joined. */
  invite: Invite | null;
};
/** Invited and not in yet. Whoever ran it before stays until they are. */
export type NextOwner = {
  request: string;
  name: string;
  email: string;
  state: 'waiting' | 'failed' | 'invited';
  problem: 'email_taken' | 'not_sent' | 'unavailable' | null;
  since: number;
  id: string | null;
  invite: Invite | null;
};
export type Crew = { limit: number | null; n: number; names: string[] };
export const PARTS = [
  'clients',
  'coaches',
  'sales',
  'rate',
  'packages',
  'off',
  'look',
  'logo',
  'owner',
] as const;
export type PartKey = (typeof PARTS)[number];
export type Seen = Record<PartKey, string>;
export type Deal = {
  at: number;
  row: Workspace;
  prices: Price[];
  coaches: Crew;
  sales: Crew;
  off: FeatureId[];
  owner: OwnerNow | null;
  next: NextOwner | null;
  /** Which version of each part this is. Said back when it is saved. */
  seen: Seen;
};
/** Somebody who runs a workspace already. */
export type Known = {
  id: string;
  name: string;
  joined: boolean;
  runs: string[];
  many: number;
};
/** Chosen: somebody known by `id`, or somebody new by email. `keep` takes an open invitation back. */
export type Owner = {
  id?: string;
  name: string;
  email?: string;
  keep?: boolean;
};
/** Everything about a workspace that can be chosen. */
export type Sketch = {
  name: string;
  short: string;
  clients: number | null;
  coaches: number | null;
  sales: number | null;
  share: number | null;
  prices: Price[];
  owner: Owner | null;
  off: FeatureId[];
  colour: string | null;
  corners: CornerStyle;
  tone: SurfaceTone;
  logo: string | null;
};
/** One that is being written. */
export type Draft = Sketch & {
  id: string;
  /** The one it started like. */
  like: { id: string; name: string } | null;
  revision: number;
};
export const PLAIN: Sketch = {
  name: '',
  short: '',
  clients: null,
  coaches: null,
  sales: null,
  share: 5,
  prices: [],
  owner: null,
  off: [],
  colour: null,
  corners: 'standard',
  tone: 'neutral',
  logo: null,
};
/** Something was decided, so it is worth keeping. */
export const written = (s: Draft) =>
  Boolean(
    s.name.trim() ||
    s.owner ||
    s.prices.length ||
    s.colour ||
    s.logo ||
    s.clients !== null ||
    s.like,
  );

/* ------------------------------------------------------------- reading */

type Raw = Record<string, unknown>;
const raw = (v: unknown): Raw | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null;
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const whole = (v: unknown) => (Number.isSafeInteger(v) ? (v as number) : 0);
const orNone = (v: unknown) => (Number.isSafeInteger(v) ? (v as number) : null);
/** Minor units travel as text, so nothing is rounded on the way. */
const pounds = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n / 100 : 0;
};
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
export const cairoDay = (v: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : DAY.format(d);
};
const CORNERS = Object.fromEntries(
  Object.entries(SAVED_CORNERS).map(([k, v]) => [v, k]),
) as Record<string, CornerStyle>;
const TONES: readonly string[] = ['neutral', 'warm', 'cool'];
const LIFTER = THEME_PRESETS.find((p) => p.id === 'lifter')!.color;
const isMoney = (v: unknown): v is Money => MONEY.includes(v as Money);
const isFeature = (v: unknown): v is FeatureId =>
  FEATURES.some((f) => f.id === v);

export const logoOf = (id: string, stamp: string) =>
  `/api/workspace-theme/asset?workspace=${encodeURIComponent(id)}&slot=logo&v=${encodeURIComponent(stamp)}`;
function markFrom(id: string, v: unknown): Mark {
  const m = raw(v) ?? {};
  const colour = text(m.color).toUpperCase();
  return {
    colour: /^#[0-9A-F]{6}$/.test(colour) && colour !== LIFTER ? colour : null,
    corners: CORNERS[text(m.corner)] ?? 'standard',
    tone: TONES.includes(text(m.tone))
      ? (text(m.tone) as SurfaceTone)
      : 'neutral',
    logo: text(m.logo) ? logoOf(id, text(m.logo)) : null,
  };
}
const NOWHERE: Record<Shows, number> = {
  brought: Infinity,
  seats: Infinity,
  clients: Infinity,
  age: Infinity,
};
function rowFrom(v: unknown, money: boolean, at: number): Workspace | null {
  const r = raw(v);
  if (!r || !text(r.id) || !text(r.name)) return null;
  const id = text(r.id);
  const bp = (x: unknown) => whole(x) / 100;
  const mixed =
    orNone(r.rate_low) !== null && whole(r.rate_low) !== whole(r.rate_high);
  const owner = raw(r.owner);
  const place = raw(r.place);
  return {
    id,
    name: text(r.name),
    slug: text(r.slug),
    opened: cairoDay(text(r.created_at)),
    life:
      r.life === 'suspended' || r.life === 'archived'
        ? r.life
        : ('live' as const),
    stopped: text(r.stopped_at) ? cairoDay(text(r.stopped_at)) : null,
    used: whole(r.used),
    limit: orNone(r.limit),
    clients: whole(r.clients),
    collected: money ? pounds(r.egp_minor) : null,
    brought: money ? pounds(r.commission_minor) : null,
    offers: whole(r.offers),
    share: mixed ? null : bp(r.rate),
    low: mixed ? bp(r.rate_low) : bp(r.rate),
    high: mixed ? bp(r.rate_high) : bp(r.rate),
    from:
      text(r.low_minor) && isMoney(r.low_currency)
        ? { amount: pounds(r.low_minor), money: r.low_currency }
        : null,
    owner: owner
      ? {
          id: text(owner.id),
          name: text(owner.name),
          joined: owner.joined !== false,
        }
      : null,
    waiting: list(r.waiting).flatMap((x) => {
      const w = raw(x);
      const kind = w?.kind;
      return kind === 'registration' || kind === 'overdue' || kind === 'fx'
        ? [
            {
              kind,
              n: whole(w!.n),
              days: Math.max(
                0,
                Math.floor((at - Date.parse(text(w!.since))) / 864e5) || 0,
              ),
            },
          ]
        : [];
    }),
    mark: markFrom(id, r.mark),
    place: place
      ? (Object.fromEntries(
          SHOWS.map((k) => [k, orNone(place[k]) ?? Infinity]),
        ) as Record<Shows, number>)
      : NOWHERE,
    hay: text(r.hay),
  };
}
export function listingFrom(v: unknown): Listing | null {
  const r = raw(v);
  if (!r || r.status !== 'ok') return null;
  const at = Date.parse(text(r.as_of));
  const counts = raw(r.counts) ?? {};
  const top = raw(r.top) ?? {};
  const money = r.money !== false;
  return {
    at,
    today: text(r.today),
    month: text(r.month),
    complete: r.complete === true,
    money,
    everything: whole(r.everything),
    total: whole(r.total),
    offset: whole(r.offset),
    counts: Object.fromEntries(
      (['live', ...ONLY] as const).map((k) => [k, whole(counts[k])]),
    ) as Listing['counts'],
    commission: pounds(r.commission_minor),
    top: {
      brought: list(top.brought).map(pounds),
      seats: list(top.seats).map(whole),
      clients: list(top.clients).map(whole),
      since: text(top.since) ? cairoDay(text(top.since)) : null,
    },
    likes: list(r.likes).flatMap((x) => {
      const l = raw(x);
      return l && text(l.id)
        ? [
            {
              id: text(l.id),
              name: text(l.name),
              mark: markFrom(text(l.id), l.mark),
            },
          ]
        : [];
    }),
    rows: list(r.rows).flatMap((x) => rowFrom(x, money, at) ?? []),
  };
}
function inviteFrom(v: unknown): Invite | null {
  const i = raw(v);
  return i
    ? {
        sentAt: text(i.sent_at) ? Date.parse(text(i.sent_at)) : null,
        times: whole(i.times),
      }
    : null;
}
export function dealFrom(v: unknown): Deal | null {
  const r = raw(v);
  if (!r || r.status !== 'ok') return null;
  const at = Date.parse(text(r.as_of));
  const row = rowFrom(r.row, true, at);
  const limits = raw(r.limits) ?? {};
  const team = raw(r.team) ?? {};
  const seen = raw(r.seen);
  if (!row || !seen) return null;
  const crew = (k: 'coaches' | 'sales'): Crew => {
    const t = raw(team[k]) ?? {};
    return {
      limit: orNone(limits[k]),
      n: whole(t.n),
      names: list(t.names).map(text),
    };
  };
  const owner = raw(r.owner);
  const next = raw(r.next_owner);
  return {
    at,
    row,
    prices: list(r.packages).flatMap((x) => {
      const p = raw(x);
      return p && text(p.offer) && isMoney(p.currency)
        ? [
            {
              id: text(p.offer),
              offer: text(p.offer),
              from: text(p.version),
              en: text(p.en),
              ar: text(p.ar),
              days: whole(p.days),
              amount: pounds(p.price_minor),
              money: p.currency,
              ...(p.type === 'Promotional' ? { promo: true } : null),
            },
          ]
        : [];
    }),
    coaches: crew('coaches'),
    sales: crew('sales'),
    off: list(r.off).filter(isFeature),
    owner: owner
      ? {
          id: text(owner.id),
          name: text(owner.name),
          email: text(owner.email),
          invite: inviteFrom(owner.invite),
        }
      : null,
    next: next
      ? {
          request: text(next.request),
          name: text(next.name),
          email: text(next.email),
          state:
            next.state === 'failed' || next.state === 'invited'
              ? next.state
              : 'waiting',
          problem:
            next.problem === 'email_taken' ||
            next.problem === 'not_sent' ||
            next.problem === 'unavailable'
              ? next.problem
              : null,
          since: Date.parse(text(next.since)),
          id: text(next.id) || null,
          invite: inviteFrom(next.invite),
        }
      : null,
    seen: Object.fromEntries(PARTS.map((k) => [k, text(seen[k])])) as Seen,
  };
}
export const knownFrom = (v: unknown): Known[] | null => {
  const r = raw(v);
  return r?.status === 'ok'
    ? list(r.people).flatMap((x) => {
        const p = raw(x);
        return p && text(p.id)
          ? [
              {
                id: text(p.id),
                name: text(p.name),
                joined: p.joined === true,
                runs: list(p.runs).map(text),
                many: whole(p.many),
              },
            ]
          : [];
      })
    : null;
};
/** What a workspace is now, in the terms it is changed in. */
export const sketchOf = (d: Deal): Sketch => ({
  name: d.row.name,
  short: d.row.slug,
  clients: d.row.limit,
  coaches: d.coaches.limit,
  sales: d.sales.limit,
  share: d.row.share,
  prices: d.prices,
  owner: d.owner && { id: d.owner.id, name: d.owner.name },
  off: d.off,
  ...lookOf(d.row.mark),
});
export const lookOf = (m: Mark) => ({
  colour: m.colour,
  corners: m.corners,
  tone: m.tone,
  logo: m.logo,
});
/** Another one's packages, percentage, seats and features. Never its people, its money or its look. */
export const likeThis = (d: Deal, id: () => string): Partial<Draft> => ({
  prices: copies(d.prices, id),
  share: d.row.share ?? d.row.high,
  clients: d.row.limit,
  coaches: d.coaches.limit,
  sales: d.sales.limit,
  off: d.off,
  like: { id: d.row.id, name: d.row.name },
});
export const copies = (prices: Price[], id: () => string): Price[] =>
  prices.map((p) => ({ ...p, id: id(), offer: undefined }));

/* ------------------------------------------------------------- finding */

/** Letters that look or sound alike to somebody typing fast. The same as `app_private.fold_name`. */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
export const finds = (w: Workspace, q: string) =>
  fold(q)
    .split(/\s+/)
    .every((part) => w.hay.includes(part));
export const asks = (w: Workspace) =>
  w.life === 'live' ? w.waiting.reduce((n, x) => n + x.n, 0) : 0;
/** Nobody can join one without a package. */
export const closed = (w: Workspace) => w.life === 'live' && !w.offers;
export const full = (w: Workspace) =>
  w.life === 'live' && w.limit !== null && w.used >= w.limit;
export const passes = (w: Workspace, only: Only | null) =>
  only === null
    ? w.life === 'live'
    : only === 'waiting'
      ? asks(w) > 0
      : only === 'full'
        ? full(w)
        : only === 'closed'
          ? closed(w)
          : w.life === only;

/* ------------------------------------------------------------- address */

/** Arabic letters as Egyptians write them in Latin, so an Arabic name also starts with an address. */
const LATIN: Record<string, string> = Object.fromEntries(
  'ا:a ب:b ت:t ث:th ج:g ح:h خ:kh د:d ذ:z ر:r ز:z س:s ش:sh ص:s ض:d ط:t ظ:z ع:a غ:gh ف:f ق:k ك:k ل:l م:m ن:n ه:h و:o ي:i ى:a ة:a ء: ئ:e ؤ:o أ:a إ:e آ:a چ:g پ:p ڤ:v'
    .split(' ')
    .map((p) => p.split(':') as [string, string]),
);
const MOST = 50;
export function addressFrom(name: string): string {
  const all = [...name.toLowerCase().normalize('NFKC')]
    .map((ch) => LATIN[ch] ?? ch)
    .join('')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  /* A long one ends at a whole word, not in the middle of one. */
  const cut =
    all.length > MOST ? all.slice(0, all.lastIndexOf('-', 44)) || all : all;
  return (
    cut.slice(0, 44).replace(/-+$/g, '') || (name.trim() ? 'workspace' : '')
  );
}
export const goodAddress = (s: string) =>
  s.length <= MOST && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(s);
export const isEmail = (s: string) =>
  s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/* -------------------------------------------------------------- saving */

export const priced = (p: Price) =>
  p.amount > 0 && Boolean(p.en.trim() || p.ar.trim());
const packagesOf = (prices: Price[]) =>
  prices.filter(priced).map((p) => ({
    ...(p.offer ? { offer: p.offer } : p.from ? { from: p.from } : null),
    en: p.en.trim(),
    ar: p.ar.trim(),
    days: p.days,
    price_minor: String(Math.round(p.amount * 100)),
    currency: p.money,
  }));
const lookFor = (s: Pick<Sketch, 'colour' | 'corners' | 'tone'>) => {
  const color = (s.colour ?? LIFTER).toUpperCase();
  return {
    color,
    corner: SAVED_CORNERS[s.corners],
    tone: s.tone,
    preset:
      THEME_PRESETS.find((p) => p.color.toUpperCase() === color)?.id ??
      'custom',
  };
};
const ownerFor = (o: Owner) =>
  o.keep
    ? 'keep'
    : o.id
      ? { id: o.id }
      : { name: o.name.trim(), email: (o.email ?? '').trim() };
export type Change = Partial<Record<PartKey, unknown>>;
/** `over` holds only what was touched. A logo is a picture, so it travels beside this, see `logoChange`. */
export function changeFrom(over: Partial<Sketch>, s: Sketch): Change {
  const has = (k: keyof Sketch) => k in over;
  return {
    ...(has('clients') ? { clients: s.clients } : null),
    ...(has('coaches') ? { coaches: s.coaches } : null),
    ...(has('sales') ? { sales: s.sales } : null),
    ...(has('share') && s.share !== null
      ? { rate: Math.round(s.share * 100) }
      : null),
    ...(has('prices') ? { packages: packagesOf(s.prices) } : null),
    ...(has('off') ? { off: [...s.off].sort() } : null),
    ...(has('colour') || has('corners') || has('tone')
      ? { look: lookFor(s) }
      : null),
    ...(has('owner') && s.owner ? { owner: ownerFor(s.owner) } : null),
    ...(has('logo') && s.logo === null ? { logo: 'drop' } : null),
  };
}
/** Everything a new workspace needs, in one piece. */
export const openingFrom = (s: Sketch) => ({
  name: s.name.trim(),
  slug: s.short,
  clients: s.clients,
  coaches: s.coaches,
  sales: s.sales,
  rate: Math.round((s.share ?? 5) * 100),
  packages: packagesOf(s.prices),
  off: [...s.off].sort(),
  look:
    s.colour || s.corners !== 'standard' || s.tone !== 'neutral' || s.logo
      ? lookFor(s)
      : null,
  owner: s.owner && !s.owner.keep ? ownerFor(s.owner) : null,
});
/** A picture somebody has just chosen, against one that is already stored. */
export const isNewPicture = (logo: string | null): logo is string =>
  Boolean(logo?.startsWith('data:'));

/** Why something was not saved, in words the page has an answer to. */
export type Trouble =
  | 'changed_elsewhere'
  | 'seats_taken'
  | 'no_place'
  | 'invalid_package'
  | 'owner_email'
  | 'owner_email_taken'
  | 'owner_name'
  | 'owner_gone'
  | 'workspace_stopped'
  | 'address_taken'
  | 'logo'
  | 'busy'
  | 'denied'
  | 'failed';
const TROUBLES: readonly string[] = [
  'changed_elsewhere',
  'seats_taken',
  'no_place',
  'invalid_package',
  'owner_email',
  'owner_email_taken',
  'owner_name',
  'owner_gone',
  'workspace_stopped',
  'address_taken',
  'busy',
];
export const troubleFrom = (status: unknown): Trouble =>
  TROUBLES.includes(status as string) ? (status as Trouble) : 'failed';
export type Saved =
  | { ok: true; deal: Deal }
  | {
      ok: false;
      why: Trouble;
      /** As it is now, when somebody else was first. */
      deal?: Deal;
      /** Which package it is about, from 1. */
      at?: number;
      /** An address that is free. */
      next?: string;
    };
/** `logo` false: it is open, and only its logo did not arrive. `same` false: it had been opened by an earlier try, with other choices. */
export type Opened =
  | { ok: true; deal: Deal; logo: boolean; same: boolean }
  | Extract<Saved, { ok: false }>;

/* -------------------------------------------------------------- drafts */

/** A draft that was kept, read back without trusting it: it may be from an older page. */
export function draftFrom(v: unknown): Draft | null {
  const r = raw(v);
  const s = raw(r?.sketch);
  if (!r || !s || !text(r.id)) return null;
  const limit = (x: unknown) =>
    Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : null;
  const owner = raw(s.owner);
  const like = raw(s.like);
  const colour = text(s.colour).toUpperCase();
  return {
    id: text(r.id),
    revision: whole(r.revision),
    name: text(s.name).slice(0, 120),
    short: text(s.short).slice(0, MOST),
    clients: limit(s.clients),
    coaches: limit(s.coaches),
    sales: limit(s.sales),
    share:
      typeof s.share === 'number' && s.share >= 0 && s.share <= 100
        ? s.share
        : 5,
    prices: list(s.prices).flatMap((x) => {
      const p = raw(x);
      return p && isMoney(p.money) && whole(p.days) > 0
        ? [
            {
              id: text(p.id) || crypto.randomUUID(),
              ...(text(p.from) ? { from: text(p.from) } : null),
              en: text(p.en).slice(0, 120),
              ar: text(p.ar).slice(0, 120),
              days: whole(p.days),
              amount:
                typeof p.amount === 'number' && p.amount > 0 ? p.amount : 0,
              money: p.money,
              ...(p.promo === true ? { promo: true } : null),
            },
          ]
        : [];
    }),
    owner: owner
      ? {
          name: text(owner.name).slice(0, 80),
          ...(text(owner.id) ? { id: text(owner.id) } : null),
          ...(text(owner.email) ? { email: text(owner.email) } : null),
        }
      : null,
    off: list(s.off).filter(isFeature),
    colour: /^#[0-9A-F]{6}$/.test(colour) ? colour : null,
    corners: Object.hasOwn(SAVED_CORNERS, text(s.corners))
      ? (text(s.corners) as CornerStyle)
      : 'standard',
    tone: TONES.includes(text(s.tone))
      ? (text(s.tone) as SurfaceTone)
      : 'neutral',
    logo: isNewPicture(text(s.logo)) ? text(s.logo) : null,
    like:
      like && text(like.id)
        ? { id: text(like.id), name: text(like.name) }
        : null,
  };
}
export type Kept =
  | { ok: true; revision: number }
  /** Written in another window meanwhile. */
  | { ok: false; why: 'changed_elsewhere'; theirs: Draft | null }
  | { ok: false; why: 'opened' | 'too_many' | 'failed' };
export const draftsFrom = (v: unknown): Draft[] | null => {
  const r = raw(v);
  return r?.status === 'ok'
    ? list(r.drafts).flatMap((x) => draftFrom(x) ?? [])
    : null;
};
export const isDraftId = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v,
  );

/* ------------------------------------------------------- what is asked */

/** The address of the page, or the body of a request: only what the page knows. */
export function askFrom(v: Raw): Ask {
  const one = (x: unknown) => text(Array.isArray(x) ? x[0] : x);
  const by = one(v.by) as Shows;
  const only = one(v.only) as Only;
  const offset = Number(v.offset);
  return {
    by: SHOWS.includes(by) ? by : 'brought',
    only: ONLY.includes(only) ? only : null,
    q: one(v.q).slice(0, 120),
    offset:
      Number.isSafeInteger(offset) && offset > 0 && offset <= 100_000
        ? offset
        : 0,
    ...(isDraftId(v.find) || /^[0-9a-f-]{36}$/i.test(text(v.find))
      ? { find: text(v.find) }
      : null),
  };
}
