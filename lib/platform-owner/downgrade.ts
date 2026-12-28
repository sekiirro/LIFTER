/*
 * A smaller package, as the database answers it. It alone decides what may be done and how much goes back; nothing is worked out here. The same rules
 * run again when it is recorded, with the number the owner saw.
 */
/** Why it can't start inside this term. At the next renewal it can. */
export const BLOCKS = [
  'closed',
  'waits',
  'expired',
  'ahead',
  'unpaid',
  'back',
  'dates',
  'gone',
  'length',
  'day',
  'price',
  'all',
] as const;
export type Block = (typeof BLOCKS)[number];
export type SmallerOffer = {
  id: string;
  name: string;
  minor: number;
  cur: string;
  days: number;
  tier: number;
  /** A lower level of service, or the same one for fewer days. Costing less is neither. */
  kind: 'lower' | 'shorter';
  why: Block | null;
  /** Whole days they had before that day, and the usable ones from it on. Frozen days are in neither. */
  used: number;
  left: number;
  suggested: number | null;
};
export type Smaller = {
  /** The day these numbers are for. */ on: string;
  today: string;
  why: Block | null;
  /** The day after the last one. */ end: string | null;
  /** What they paid for this term, and LIFTER's part of it. */
  paid: number;
  share: number;
  from: {
    name: string;
    minor: number;
    cur: string;
    days: number;
    tier: number;
  };
  offers: SmallerOffer[];
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {};
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) ? v : 0;
export const blockFrom = (v: unknown): Block | null =>
  BLOCKS.find((b) => b === v) ?? null;

export function smallerFrom(v: unknown): Smaller | null {
  const r = obj(v),
    from = obj(r.from);
  if (r.status !== 'ok' || !Array.isArray(r.offers)) return null;
  const offers: SmallerOffer[] = [];
  for (const raw of r.offers) {
    const o = obj(raw),
      kind = o.kind === 'lower' || o.kind === 'shorter' ? o.kind : null,
      why = blockFrom(o.why);
    /* An answer that isn't understood is never shown as "nothing in the way". */
    if (!kind || (o.why != null && !why)) return null;
    if (!why && typeof o.suggested !== 'number') return null;
    offers.push({
      id: text(o.offer),
      name: text(o.name_en),
      minor: num(o.minor),
      cur: text(o.cur),
      days: num(o.days),
      tier: num(o.tier),
      kind,
      why,
      used: num(o.used),
      left: num(o.left),
      suggested: why ? null : num(o.suggested),
    });
  }
  if (r.why != null && !blockFrom(r.why)) return null;
  return {
    on: text(r.on),
    today: text(r.today),
    why: blockFrom(r.why),
    end: text(r.end) || null,
    paid: num(r.paid),
    share: num(r.share),
    from: {
      name: text(from.name),
      minor: num(from.minor),
      cur: text(from.cur),
      days: num(from.days),
      tier: num(from.tier),
    },
    offers,
  };
}

/** What was typed, in the smallest unit; null when it is no amount. Zero is one. */
export function amountOf(typed: string): number | null {
  const s = typed.trim().replace(/,/g, '');
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(s)) return null;
  const [whole = '0', part = ''] = s.split('.');
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
}
/** LIFTER's part of what goes back, by the rule the ledger has: the same share of it as of the payment. */
export const shareOf = (back: number, paid: number, share: number) =>
  paid > 0 ? Math.round((share * back) / paid) : 0;
