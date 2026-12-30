/** One gym's month as money: what clients paid, what went back, what LIFTER takes, what the gym has before its expenses. */

/** Minor units of the Egyptian pound, whole numbers only. */
export type Minor = number;

/** What one package brought on one day. `fee` is LIFTER's share as it was recorded, never a rate times a total. */
export type Cell = { day: number; pack: string; paid: Minor; fee: Minor };
/** Money given back to a client. `fee` is what LIFTER gave back with it. */
export type Back = { day: number; pack: string; minor: Minor; fee: Minor };
export type Pack = { id: string; name: string };
/** One line in the records of the month: a payment, or money that went back. */
export type Pay = {
  id: string;
  /** What the client's plan is opened with. */
  who: string;
  /** `back` went to the client; `undo` is a payment of an earlier month that LIFTER corrected. */
  kind?: 'back' | 'undo';
  day: number;
  pack: string;
  packName: string;
  minor: Minor;
  fee: Minor;
  /** Only when it isn't the pound. */
  cur?: string;
  /** No exchange rate yet: outside every total in pounds. */
  unrated?: boolean;
  client: string;
  username?: string;
  /** Which payment of how many. */
  part?: readonly [number, number];
  /** What was added to move to a bigger package. */
  up?: boolean;
  /** The day it was received, only when that isn't the day it was recorded. */
  received?: string;
};
export type Owed = {
  id: string;
  client: string;
  username?: string;
  minor: Minor;
  cur?: string;
  packName: string;
  part: readonly [number, number];
  /** Days late; negative is still to come. */
  late: number;
  /** null: nobody has set a day yet. */
  due: string | null;
};
export type OpenKind = 'late' | 'coming' | 'undated';
/** One instalment. `seq` names it; `n` of `of` is only for the words. */
export type Step = {
  id: string;
  seq: number;
  n: number;
  of: number;
  minor: Minor;
  fee: Minor;
  due: string | null;
  /** The day it was recorded and the day it arrived. */
  paid?: { on: string; received: string };
  back?: Minor;
  /** It can be recorded now: what comes before it is paid. */
  payable: boolean;
  /** The version that was on the screen: the server refuses another. */
  revision: number;
  tail: string | null;
};
/** Money that was added to move to a bigger package. */
export type Added = {
  id: string;
  packName: string;
  minor: Minor;
  fee: Minor;
  on: string;
  back?: Minor;
};
/** What one client agreed to pay for one package, and how far they are. */
export type Plan = {
  /** What it was opened with. */
  id: string;
  sub: string;
  clientId: string;
  client: string;
  username?: string;
  /** What they are on today. */
  packName: string;
  /** What this purchase or renewal was sold as, where that is another package. */
  termName?: string;
  /** What they paid for the term that runs today, less what went back, whichever term is open here. */
  had?: Minor;
  cur?: string;
  from: string;
  until: string | null;
  steps: Step[];
  ups: Added[];
};
export type Offer = {
  id: string;
  name: string;
  days: number;
  price: Minor;
  /** What is still to be paid today, after what they paid already. */
  add: Minor;
  /** null: the subscription hasn't started, so nobody knows its last day. */
  until: string | null;
};
/** Why nobody can upgrade it now. */
export type NoUpgrade =
  'owes' | 'expired' | 'frozen' | 'waiting' | 'closed' | 'none';
export type Upgrade = { rev: number } & (
  | { why: NoUpgrade; owes: Minor; offers: [] }
  | { why: null; owes: 0; offers: Offer[] }
);
/** Amounts in other currencies, never added to the pounds. */
export type Others = { cur: string; minor: Minor }[];
export type OpenPage = {
  rows: Owed[];
  count: number;
  minor: Minor;
  others: Others;
};
/** Everything still open in this gym, whatever month it belongs to. Counts and sums are the server's; lists are short. */
export type Open = {
  /** Everybody whose day has come; `today` of them are due today and not late yet. */
  late: {
    count: number;
    today: number;
    minor: Minor;
    others: Others;
    list: Owed[];
  };
  coming: {
    count: number;
    minor: Minor;
    others: Others;
    list: Owed[];
    days: [string, Minor][];
  };
  undated: { count: number; minor: Minor; others: Others; list: Owed[] };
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
  /** What clients paid in the largest month known. Every month is drawn on this one scale, so a smaller month is shorter. */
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
  /** Whose page it is: what was sent and not answered is kept for one account. */
  who?: string;
  /** The platform owner is on the page: nobody is told to ask LIFTER. */
  platform?: true;
  gym: string;
  today: string;
  month: Month;
  /** Months somebody can go to, the newest first. What was collected in each is asked after the page is there. */
  months: string[];
  totals: Record<string, Minor> | null;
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
/** What is open in other currencies, over all three parts. */
export function openOthers(o: Open): Others {
  const all = new Map<string, Minor>();
  for (const x of [o.late, o.coming, o.undated].flatMap((k) => k.others))
    all.set(x.cur, (all.get(x.cur) ?? 0) + x.minor);
  return [...all].map(([cur, minor]) => ({ cur, minor }));
}
