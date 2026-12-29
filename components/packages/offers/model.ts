/** What a gym owner can say about the packages of their gym. Pure: prices are read, never set, and never converted. */
export type Locale = 'ar' | 'en';
export type Level = 1 | 2 | 3;
export type Offer = {
  /** The version on sale now: what a link is made for. */
  id: string;
  level: Level;
  /** As written by LIFTER. Often the level's own name. */
  name: string;
  market: 'Egypt' | 'International';
  currency: string;
  days: number;
  /** Set by LIFTER when it is sold by the month. A length sold in days stays in days. */
  months: number | null;
  minor: number;
  /** A seasonal offer and its last selling day; null has no end. */
  season: { last: string | null } | null;
  ar: string;
  en: string;
  /** LIFTER's part of the price, in hundredths of a percent. */
  bp: number;
};
export type Shelf = {
  /** The day in Cairo. */
  today: string;
  levels: Record<Level, string>;
  offers: Offer[];
};
/** One price list: a market in one currency. Two lists are never compared. */
export type List = { key: string; market: Offer['market']; currency: string };

export const LEVELS: Level[] = [1, 2, 3];
export const listKey = (o: Offer) => `${o.market}|${o.currency}`;
export function listsOf(offers: Offer[]): List[] {
  const all = new Map<string, List>();
  for (const o of offers)
    if (!all.has(listKey(o)))
      all.set(listKey(o), {
        key: listKey(o),
        market: o.market,
        currency: o.currency,
      });
  return [...all.values()].sort((a, b) => a.market.localeCompare(b.market));
}
/** A month is 30 days everywhere in LIFTER. */
export const monthly = (o: Offer) => Math.round((o.minor * 30) / o.days);
export const shareOf = (o: Offer) => Math.round((o.minor * o.bp) / 10_000);
/** One column of the range: 3 months and 90 days are two different lengths. */
export const lengthOf = (o: Offer) =>
  o.months === null ? `d${o.days}` : `m${o.months}`;
export const byLength = (a: Offer, b: Offer) => a.days - b.days;
export const steps = (offers: Offer[], level: Level) =>
  offers.filter((o) => o.level === level && !o.season).sort(byLength);

/** The same package at its other price: the seasonal one, or the regular one. */
export const twinOf = (o: Offer, offers: Offer[]) =>
  offers.find(
    (x) =>
      x.id !== o.id &&
      x.level === o.level &&
      lengthOf(x) === lengthOf(o) &&
      !!x.season !== !!o.season,
  ) ?? null;
/** What can be sold today: a seasonal offer ends with its last selling day. */
export const onSale = (o: Offer, today: string) =>
  !o.season?.last || o.season.last >= today;

/** The two that stand on the page before anybody asks: the level sold in most lengths, its two middle ones. */
export function opening(offers: Offer[]): [Offer, Offer | null] | null {
  if (!offers.length) return null;
  const rows = LEVELS.map((l) => steps(offers, l)).sort(
    (a, b) => b.length - a.length,
  );
  const row = rows[0]!.length ? rows[0]! : [...offers].sort(byLength);
  if (row.length === 1) return [row[0]!, null];
  const i = Math.max(0, Math.floor(row.length / 2) - 1);
  return [row[i]!, row[i + 1]!];
}

export type Diff = {
  /** The one a link would be made for: the sentence is always about it. */
  of: Offer;
  than: Offer;
  total: number;
  month: number;
  sameLevel: boolean;
  sameLength: boolean;
};
export const differ = (of: Offer, than: Offer): Diff => ({
  of,
  than,
  total: of.minor - than.minor,
  month: monthly(of) - monthly(than),
  sameLevel: of.level === than.level,
  sameLength: lengthOf(of) === lengthOf(than),
});
/** What a client reads: the reader's language, else the other one, and which it is. */
export function textOf(o: Offer, l: Locale) {
  const own = o[l].trim();
  const other = o[l === 'ar' ? 'en' : 'ar'].trim();
  return own
    ? { text: own, lang: l, only: false }
    : other
      ? { text: other, lang: l === 'ar' ? 'en' : 'ar', only: true }
      : null;
}
export const lines = (t: string) =>
  t
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

/** The same words, whatever ends the line. */
const plain = (x: string) => x.replace(/[\s.،,؛;:]+$/u, '');
/** What two texts share word for word, and what stands in only one of them. Nothing is guessed from the words. */
export function split(x: string[], y: string[]) {
  const [px, py] = [x.map(plain), y.map(plain)];
  return {
    both: x.filter((_, i) => py.includes(px[i]!)),
    x: x.filter((_, i) => !py.includes(px[i]!)),
    y: y.filter((_, i) => !px.includes(py[i]!)),
  };
}
export type Changed = { stem: string; x: string; y: string };
/** Two lines that begin with the same words and go on differently: the beginning once, and each way it goes on. */
export function changed(x: string[], y: string[]) {
  const rows: Changed[] = [];
  const [ox, oy] = [[...x], [...y]];
  const begins = (a: string, b: string) => {
    const [wa, wb] = [a.split(' '), b.split(' ')];
    let n = 0;
    while (n < wa.length - 1 && n < wb.length - 1 && wa[n] === wb[n]) n += 1;
    return n;
  };
  for (const a of x) {
    const best = oy
      .map((b) => [begins(a, b), b] as const)
      .sort((p, q) => q[0] - p[0])[0];
    if (!best?.[0]) continue;
    const [n, b] = best;
    rows.push({
      stem: a.split(' ').slice(0, n).join(' '),
      x: plain(a.split(' ').slice(n).join(' ')),
      y: plain(b.split(' ').slice(n).join(' ')),
    });
    ox.splice(ox.indexOf(a), 1);
    oy.splice(oy.indexOf(b), 1);
  }
  return { rows, x: ox, y: oy };
}
