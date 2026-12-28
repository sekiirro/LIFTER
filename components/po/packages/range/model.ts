/** What a package is and what a change to it does. Pure. The rules mirror the Lab's database functions (publish, links, renewals). */
export type Locale = 'en' | 'ar';
export type Market = 'Egypt' | 'International';
export type Kind = 'Year-round' | 'Promotional';
export type Level = 1 | 2 | 3;
export type Currency = 'EGP' | 'USD' | 'SAR';
export const CURRENCIES: Record<Market, readonly Currency[]> = {
  Egypt: ['EGP'],
  International: ['EGP', 'USD', 'SAR'],
};
export const MONTHS = [1, 3, 6, 8, 12] as const;

/** One set of terms. It never changes once it is out. */
export type Terms = {
  en: string;
  ar: string;
  getsEn: string;
  getsAr: string;
  minor: number;
  currency: Currency;
  bp: number;
};
export type Version = Terms & { id: string; n: number; at: string };
export type Person = {
  id: string;
  /** A link has nobody's name yet: it carries the name of whoever sent it. */
  name: string;
  /** Subscribed, and paused for now. */
  frozen?: boolean;
  /** link: sent, not used. waiting: registered, not approved. ready: approved, not started. on: running. ended: over, not renewed. */
  is: 'link' | 'waiting' | 'ready' | 'on' | 'ended';
  /** The version they bought. */
  v: number;
  /** The last day of a subscription, or the moment a link ends. */
  end: string | null;
};
export type Pack = {
  id: string;
  market: Market;
  kind: Kind;
  level: Level;
  months: number | null;
  days: number;
  onSale: boolean;
  /** Newest first. */
  versions: Version[];
  people: Person[];
};
/** What people of one kind bought at, each price once, lowest first. */
export const boughtAt = (p: Pack, people: Person[]) =>
  [
    ...new Map(
      people
        .map((x) => version(p, x.v))
        .map((v) => [`${v.currency}${v.minor}`, v]),
    ).values(),
  ].sort((a, b) => a.minor - b.minor);
/** Where somebody stands on a day: at the price they bought, at the one a renewal pays, or unable to renew here. */
export const movedBy = (x: Person, day: string) =>
  (x.is === 'on' || x.is === 'ready') && !!x.end && x.end < day;
export type Period = { from: string | null; to: string | null };
export type Shop = {
  /** The day in Cairo when it was read. */
  today: string;
  packs: Pack[];
  /** LIFTER's percentage in this workspace, in hundredths of a percent. */
  bp: number;
  levels: Record<Level, { en: string; ar: string }>;
  periods: Record<Market, Period>;
};

export const DAY = 86_400_000;
export const at = (iso: string) => Date.parse(iso);
export const now = (p: Pack) => p.versions[0]!;
export const version = (p: Pack, n: number) =>
  p.versions.find((v) => v.n === n) ?? now(p);
export const perMonth = (minor: number, days: number) =>
  Math.round((minor * 30) / days);
export const lifters = (t: { minor: number; bp: number }) =>
  Math.round((t.minor * t.bp) / 10_000);
export const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
export const placeOf = (p: Pick<Pack, 'market' | 'kind' | 'level' | 'days'>) =>
  `${p.market}|${p.kind}|${p.level}|${p.days}`;
export const periodOn = (p: Period, today: string) =>
  (!p.from || p.from <= today) && (!p.to || today <= p.to);

/* ---------------------------------------------------------------- draft */
export type Draft = {
  en: string;
  ar: string;
  getsEn: string;
  getsAr: string;
  price: string;
  currency: Currency;
  share: string;
};
export type Wrong = Partial<
  Record<
    'en' | 'ar' | 'getsEn' | 'getsAr' | 'price' | 'share' | 'days' | 'place',
    true
  >
>;
const numbers = new Map<string, Intl.NumberFormat>();
export function number(cents: boolean, sign = false) {
  const key = `${cents}${sign}`;
  if (!numbers.has(key))
    numbers.set(
      key,
      new Intl.NumberFormat('en-US', {
        minimumFractionDigits: cents ? 2 : 0,
        maximumFractionDigits: 2,
        signDisplay: sign ? 'exceptZero' : 'auto',
      }),
    );
  return numbers.get(key)!;
}
export const major = (minor: number) =>
  number(minor % 100 !== 0).format(minor / 100);
/** Thousands are parted while a price is typed; anything that is not a price yet stays as typed. */
export function grouped(s: string) {
  const [, whole, rest] = /^(\d+)(\.\d*)?$/.exec(plain(s)) ?? [];
  return whole
    ? whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, ',') +
        (rest ?? '')
    : s;
}
/** Half or double: more likely a slip of the finger than a decision. */
export const farOff = (to: number, from: number) =>
  to <= from / 2 || to >= from * 2;
/** Arabic digits and grouping are accepted; what is stored is exact. */
export const plain = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/[,٬\s]/g, '');
export function minorOf(price: string): number | null {
  const s = plain(price);
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  const n = Number(w) * 100 + Number((f + '00').slice(0, 2));
  return n > 0 ? n : null;
}
export function bpOf(share: string): number | null {
  const s = plain(share).replace('%', '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100);
  return n <= 10_000 ? n : null;
}
export const draftOf = (t: Terms): Draft => ({
  en: t.en,
  ar: t.ar,
  getsEn: t.getsEn,
  getsAr: t.getsAr,
  price: major(t.minor),
  currency: t.currency,
  share: String(t.bp / 100),
});
export function check(d: Draft): Wrong {
  const w: Wrong = {};
  const name = (s: string) =>
    s.trim().length > 0 && [...s.trim()].length <= 120;
  if (minorOf(d.price) === null) w.price = true;
  if (!name(d.en)) w.en = true;
  if (!name(d.ar)) w.ar = true;
  const text = (s: string) => s.length <= 1000 && !/<[^>]*>/.test(s);
  if (!text(d.getsEn)) w.getsEn = true;
  if (!text(d.getsAr)) w.getsAr = true;
  if (bpOf(d.share) === null) w.share = true;
  return w;
}
export const termsOf = (d: Draft): Terms => ({
  en: d.en.trim(),
  ar: d.ar.trim(),
  getsEn: d.getsEn.trim(),
  getsAr: d.getsAr.trim(),
  minor: minorOf(d.price) ?? 0,
  currency: d.currency,
  bp: bpOf(d.share) ?? 0,
});
export const same = (a: Terms, b: Terms) =>
  (['en', 'ar', 'getsEn', 'getsAr', 'minor', 'currency', 'bp'] as const).every(
    (k) => a[k] === b[k],
  );
export const samePrice = (a: Terms, b: Terms) =>
  a.minor === b.minor && a.currency === b.currency;

/* ---------------------------------------------------------------- people */
export const of = (p: Pack, ...is: Person['is'][]) =>
  p.people.filter((x) => is.includes(x.is));
/** The prices drawn beside the one in force, oldest first. One that people still hold is never left out for one that nobody does. */
export function pastOf(p: Pack, most: number): Version[] {
  const held = new Set(of(p, 'on', 'ready', 'waiting', 'link').map((x) => x.v));
  const past = p.versions.slice(1);
  const pick = new Set(
    [
      ...past.filter((v) => held.has(v.n)),
      ...past.filter((v) => !held.has(v.n)),
    ].slice(0, most),
  );
  return past.filter((v) => pick.has(v)).sort((a, b) => a.n - b.n);
}
/** Everyone whose next payment for this package will follow the price in force that day. */
export const renewing = (p: Pack) =>
  of(p, 'on', 'ready').sort((a, b) =>
    (a.end ?? '9999') < (b.end ?? '9999') ? -1 : 1,
  );
export const nextEnd = (p: Pack) => renewing(p).find((x) => x.end)?.end ?? null;

export const KINDS: Kind[] = ['Year-round', 'Promotional'];
export const MARKETS: Market[] = ['Egypt', 'International'];
export const LEVELS: Level[] = [1, 2, 3];
export type Place = { market: Market; kind: Kind };
export const inGroup = (packs: Pack[], g: Place) =>
  packs.filter((p) => p.market === g.market && p.kind === g.kind);
export const groupKey = (g: Place) => `${g.market}|${g.kind}`;
export type Length = { days: number; months: number | null };
/** The usual lengths, and any other one in use here, shortest first. */
export function lengths(packs: Pack[]): Length[] {
  const all = new Map<number, Length>(
    MONTHS.map((months) => [months * 30, { months, days: months * 30 }]),
  );
  for (const p of packs)
    if (!all.has(p.days)) all.set(p.days, { months: p.months, days: p.days });
  return [...all.values()].sort((a, b) => a.days - b.days);
}
