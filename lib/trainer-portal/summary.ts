/**
 * T02-B's one answer about a coach's own work (CONTRACT R1), as the frame takes it from a page (COORDINATION 23).
 * Read defensively: anything that is not exactly this shape is no summary, and the frame keeps what it shows.
 */
import type { WaitingTally } from '../priorities/waiting';

export type SummarySource = 'ok' | 'failed';
export type SummaryGym = {
  ws: string;
  unread: number;
  /** null: one of its parts could not be read; never a zero. */
  open: number | null;
  late: number | null;
  checkin: number | null;
  plan: number | null;
  food: number | null;
  sources: { checkin: SummarySource; plan: SummarySource; food: SummarySource };
};
export type CoachSummary = {
  /** The moment the server read it, in ms. */
  at: number;
  atLeast: boolean;
  gyms: Readonly<Record<string, SummaryGym>>;
};
/** A gym's count as the coach's frame keeps it. `atLeast`: a part failed, so no total is drawn as if it were whole. */
export type CoachTally = WaitingTally & { atLeast?: boolean };

const PARTS = ['checkin', 'plan', 'food'] as const;
/** The frame's own kinds (`TpItem['kind']`) for R1's parts. */
const KIND = { checkin: 'review', plan: 'plan', food: 'replacement' } as const;
const ID = /^[\w-]{1,64}$/;
const count = (v: unknown) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0;
const countOrNull = (v: unknown) => v === null || count(v);

function gymIn(raw: unknown): SummaryGym | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  const sources = g.sources as Record<string, unknown> | null | undefined;
  if (
    typeof g.ws !== 'string' ||
    !ID.test(g.ws) ||
    !count(g.unread) ||
    !['open', 'late', ...PARTS].every((k) => countOrNull(g[k])) ||
    !sources ||
    typeof sources !== 'object' ||
    !PARTS.every((k) => sources[k] === 'ok' || sources[k] === 'failed')
  )
    return null;
  /* A part that failed has no number, and a part with no number did not answer. */
  if (PARTS.some((k) => (sources[k] === 'ok') !== (g[k] !== null))) return null;
  return {
    ws: g.ws,
    unread: g.unread as number,
    open: g.open as number | null,
    late: g.late as number | null,
    checkin: g.checkin as number | null,
    plan: g.plan as number | null,
    food: g.food as number | null,
    sources: {
      checkin: sources.checkin as SummarySource,
      plan: sources.plan as SummarySource,
      food: sources.food as SummarySource,
    },
  };
}

/** `summary: null`, a refusal or a damaged answer: null, and nothing changes. */
export function summaryIn(raw: unknown): CoachSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (s.status !== 'ok' || typeof s.as_of !== 'string') return null;
  const at = Date.parse(s.as_of);
  if (!Number.isFinite(at) || typeof s.at_least !== 'boolean') return null;
  if (!Array.isArray(s.gyms)) return null;
  const gyms: Record<string, SummaryGym> = {};
  for (const one of s.gyms) {
    const g = gymIn(one);
    if (!g || gyms[g.ws]) return null;
    gyms[g.ws] = g;
  }
  return { at, atLeast: s.at_least, gyms };
}

/** One gym as the Deck counts it: a failed part gives no number for its kind, and the total is then only "at least". */
export function tallyOf(g: SummaryGym): CoachTally {
  const kinds: Record<string, number> = {};
  for (const part of PARTS) {
    const n = g[part];
    if (n !== null) kinds[KIND[part]] = n;
  }
  const atLeast = PARTS.some((part) => g.sources[part] === 'failed');
  return atLeast
    ? { unread: g.unread, kinds, atLeast }
    : { unread: g.unread, kinds };
}
