/** One gym's month as money: what clients paid, what went back, what LIFTER takes, what the gym has before its expenses. */

/** Minor units of the Egyptian pound, whole numbers only. */
export type Minor = number;

/** What one package brought on one day. `fee` is LIFTER's share as it was recorded, never a rate times a total. */
export type Cell = { day: number; pack: string; paid: Minor; fee: Minor };
/** Money given back to a client. `fee` is what LIFTER gave back with it. */
export type Back = {
  id: string;
  day: number;
  pack: string;
  minor: Minor;
  fee: Minor;
  client: string;
};
export type Pack = { id: string; name: string };
/** One payment, as it stands in the records of the month. */
export type Pay = {
  id: string;
  day: number;
  pack: string;
  minor: Minor;
  fee: Minor;
  client: string;
  username?: string;
  /** Which payment of how many. */
  part?: readonly [number, number];
  /** The day it was received, only when that isn't the day it was recorded. */
  received?: string;
};
export type Owed = {
  id: string;
  client: string;
  username?: string;
  minor: Minor;
  pack: string;
  part: readonly [number, number];
  /** Days late; negative is still to come. */
  late: number;
  /** null: nobody has set a day yet. */
  due: string | null;
};
export type OpenKind = 'late' | 'coming' | 'undated';
/** One instalment. `seq` names it; `n` of `of` is only for the words. */
export type Step = {
  seq: number;
  n: number;
  of: number;
  minor: Minor;
  fee: Minor;
  due: string | null;
  /** The day it was recorded and the day it arrived. */
  paid?: { on: string; received: string };
};
/** What one client agreed to pay for one package, and how far they are. */
export type Plan = {
  /** The payment or instalment it was opened with. */
  id: string;
  client: string;
  username?: string;
  pack: string;
  days: number;
  from: string;
  until: string;
  steps: Step[];
};
export type Offer = {
  id: string;
  name: string;
  days: number;
  price: Minor;
  /** What is still to be paid today, after what they paid already. */
  add: Minor;
  until: string;
};
export type Upgrade =
  | { why: 'owes' | 'expired' | 'none'; owes: Minor; offers: [] }
  | { why: null; owes: 0; offers: Offer[] };
export type OpenPage = { rows: Owed[]; count: number; minor: Minor };
/** Everything still open in this gym, whatever month it belongs to. Counts and sums are the server's; lists are short. */
export type Open = {
  /** Everybody whose day has come; `today` of them are due today and not late yet. */
  late: { count: number; today: number; minor: Minor; list: Owed[] };
  coming: {
    count: number;
    minor: Minor;
    list: Owed[];
    days: [string, Minor][];
  };
  undated: { count: number; minor: Minor; list: Owed[] };
};
export type Month = {
  /** 2026-12 */
  month: string;
  /** The last day that is in, and how many the month has. */
  upTo: number;
  length: number;
  packs: Pack[];
  cells: Cell[];
  backs: Back[];
  /** Currencies without a rate: outside every total in pounds. */
  unrated: { currency: string; minor: Minor; count: number }[];
  /** What clients paid in the largest month so far. Every month is drawn on this one scale, so a smaller month is shorter. */
  scale: Minor;
  /** The whole month before, or null when there was none. */
  before: {
    month: string;
    total: Minor;
    packs: Record<string, Minor>;
    days: Minor[];
  } | null;
};
export type Money = {
  gym: string;
  today: string;
  month: Month;
  /** Months somebody can go to, the newest first, and what was collected in each. */
  months: string[];
  totals: Record<string, Minor>;
  open: Open;
};

export type Sums = {
  /** Clients paid. */
  paid: Minor;
  back: Minor;
  /** After refunds. */
  net: Minor;
  /** LIFTER's share after what it gave back. */
  fee: Minor;
  /** The gym's, before its expenses. */
  gym: Minor;
};
const add = (a: Sums, paid: Minor, back: Minor, fee: Minor): Sums => {
  const s = { paid: a.paid + paid, back: a.back + back, fee: a.fee + fee };
  return { ...s, net: s.paid - s.back, gym: s.paid - s.back - s.fee };
};
const NONE: Sums = { paid: 0, back: 0, net: 0, fee: 0, gym: 0 };

export function sumsOf(m: Month, keep: { day?: number; pack?: string } = {}) {
  const mine = (x: { day: number; pack: string }) =>
    (keep.day === undefined || x.day === keep.day) &&
    (keep.pack === undefined || x.pack === keep.pack);
  let s = NONE;
  for (const c of m.cells) if (mine(c)) s = add(s, c.paid, 0, c.fee);
  for (const b of m.backs) if (mine(b)) s = add(s, 0, b.minor, -b.fee);
  return s;
}
/** The packages that brought money, most first, each with its sums. */
export const byPack = (m: Month) =>
  m.packs
    .map((p) => ({ ...p, sums: sumsOf(m, { pack: p.id }) }))
    .filter((p) => p.sums.paid || p.sums.back)
    .sort((a, b) => b.sums.net - a.sums.net);
export const byDay = (m: Month) =>
  Array.from({ length: m.length }, (_, i) => ({
    day: i + 1,
    in: i < m.upTo,
    sums: sumsOf(m, { day: i + 1 }),
  }));
export const openTotal = (o: Open) =>
  o.late.minor + o.coming.minor + o.undated.minor;
