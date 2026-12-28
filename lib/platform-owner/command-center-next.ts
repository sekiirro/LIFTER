/**
 * What the second round of overview directions ("Pulse" and "Field") reads on top of `OverviewModel`:
 * one lean row per workspace, however many there are, and the arithmetic both directions share.
 * Pure: no fetching, no copy, no colours.
 */
import {
  addDays,
  dataOf,
  dayKey,
  type ClientState,
  type Decision,
  type DecisionKind,
  type OverviewModel,
  type Slot,
} from './command-center-overview';

export type History = { month: string; count: number }[];
export type RosterRow = {
  id: string;
  name: string;
  /** Index of the card finish the shell gives this workspace. */
  finish: number;
  /** null when this workspace did not answer. Never read as zero. */
  clients: { total: number; states: Record<ClientState, number> } | null;
  /** `previous` is the full month before, or null when there is none. */
  joined: {
    now: number;
    previous: number | null;
    /** The month before at this day and time; null for a closed month or when it is not known. */
    point: number | null;
  } | null;
  money: {
    egpMinor: string;
    previousMinor: string | null;
    pointMinor: string | null;
    pendingFx: number;
  } | null;
  /** null when it has no limit. */
  seats: { used: number; limit: number } | null;
  /** The limits did not load, so a missing limit means nothing here. */
  seatsFailed?: boolean;
  /** Joined by month, oldest first; null when it is read only once the workspace is opened. */
  history: History | null;
};
export type Roster = Slot<RosterRow[]>;

/** The questions the comparison can answer. Each has its own scale and its own line to compare with. */
export const METRICS = ['joined', 'money', 'ending', 'seats'] as const;
export type Metric = (typeof METRICS)[number];

const ratio = (now: number, before: number | null) =>
  before && before > 0 ? now / before : null;
/** Minor units only leave BigInt here, as a share of each other; nobody sees this number as money. */
export const share = (part: string, whole: string | null) =>
  whole && BigInt(whole) > 0n
    ? Number((BigInt(part) * 10_000n) / BigInt(whole)) / 10_000
    : null;

/** A workspace's place on a metric, or null when it cannot be compared. */
export function placeOf(row: RosterRow, metric: Metric): number | null {
  switch (metric) {
    case 'joined':
      return row.joined && ratio(row.joined.now, row.joined.previous);
    case 'money':
      return row.money && share(row.money.egpMinor, row.money.previousMinor);
    case 'ending':
      return row.clients && row.clients.total > 0
        ? row.clients.states.expiring / row.clients.total
        : null;
    case 'seats':
      return row.seats && row.seats.used / row.seats.limit;
  }
}

/** True when the read failed, false when the workspace simply has nothing to compare. */
export const missing = (row: RosterRow, metric: Metric) =>
  metric === 'joined'
    ? !row.joined
    : metric === 'money'
      ? !row.money
      : metric === 'ending'
        ? !row.clients
        : false;

/**
 * The line a workspace is read against. While a month runs, that is what the month before had really
 * reached at this day and time, as a share of its whole; a closed month is read against the whole month
 * before; endings against the platform's own share; seats against full. null when nobody knows.
 */
export function lineOf(
  row: Pick<RosterRow, 'joined' | 'money'>,
  metric: Metric,
  running: boolean,
  rows: readonly RosterRow[] = [],
): number | null {
  if (metric === 'seats') return 1;
  if (metric === 'ending') {
    const known = rows.flatMap((r) => (r.clients ? [r.clients] : []));
    const all = known.reduce((n, c) => n + c.total, 0);
    return all ? known.reduce((n, c) => n + c.states.expiring, 0) / all : 0;
  }
  if (!running) return 1;
  if (metric === 'joined')
    return row.joined && row.joined.point !== null
      ? ratio(row.joined.point, row.joined.previous)
      : null;
  return row.money && row.money.pointMinor !== null
    ? share(row.money.pointMinor, row.money.previousMinor)
    : null;
}

export type Side = 'ahead' | 'near' | 'behind';
/** Which side of the line a workspace is on. More is better for joins and collections only. */
export function sideOf(place: number, line: number, metric: Metric): Side {
  if (metric === 'seats')
    return place >= 0.95 ? 'behind' : place >= 0.8 ? 'near' : 'ahead';
  const gap = metric === 'ending' ? line - place : place - line;
  const near = metric === 'ending' ? 0.01 : 0.04;
  return gap > near ? 'ahead' : gap < -near ? 'behind' : 'near';
}

/** Splits `slots` marks between counts by largest remainder; anything above zero gets at least one. */
export function allot(counts: readonly number[], slots: number): number[] {
  const total = counts.reduce((n, v) => n + v, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((v) => (v / total) * slots);
  const marks = exact.map((v, i) =>
    counts[i]! > 0 ? Math.max(1, Math.floor(v)) : 0,
  );
  let left = slots - marks.reduce((n, v) => n + v, 0);
  const order = exact
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest);
  for (let k = 0; left > 0; k = (k + 1) % order.length)
    if (counts[order[k]!.i]! > 0) {
      marks[order[k]!.i]! += 1;
      left -= 1;
    }
  while (left < 0) {
    marks[marks.indexOf(Math.max(...marks))]! -= 1;
    left += 1;
  }
  return marks;
}

/**
 * Places circles along a line without overlap: each keeps its horizontal value and moves up or down
 * until it is free. Largest first, so the big ones stay near the middle. With `slack`, a circle in a
 * crowd may also step that many pixels aside, because many small workspaces share the same ratio and
 * would otherwise build a tower.
 */
export function swarm(
  items: readonly { id: string; x: number; r: number }[],
  gap: number,
  slack = 0,
): Map<string, { x: number; y: number }> {
  const placed: { x: number; y: number; r: number }[] = [];
  const result = new Map<string, { x: number; y: number }>();
  for (const item of [...items].sort((a, b) => b.r - a.r || a.x - b.x)) {
    let best = { x: item.x, y: 0, cost: Infinity };
    for (let step = 0; step <= slack; step += 3)
      for (const x of step ? [item.x - step, item.x + step] : [item.x]) {
        const near = placed.filter(
          (p) => Math.abs(p.x - x) < p.r + item.r + gap,
        );
        const tries = [0];
        for (const p of near) {
          const reach = p.r + item.r + gap;
          const dy = Math.sqrt(reach * reach - (p.x - x) ** 2);
          tries.push(p.y + dy, p.y - dy);
        }
        const y = tries
          .sort((a, b) => Math.abs(a) - Math.abs(b))
          .find((at) =>
            near.every(
              (p) =>
                (p.x - x) ** 2 + (p.y - at) ** 2 >=
                (p.r + item.r + gap) ** 2 - 0.01,
            ),
          )!;
        const cost = Math.abs(y) + step * 3;
        if (cost < best.cost) best = { x, y, cost };
      }
    placed.push({ x: best.x, y: best.y, r: item.r });
    result.set(item.id, { x: best.x, y: best.y });
  }
  return result;
}

export type PartId = 'decisions' | 'joined' | 'money' | 'due' | 'coaches';
/**
 * Which row each part of the page sits in, from the parts that are really there. The first row holds
 * up to three; when one of them is missing the next one moves up, so a failed read never leaves a hole.
 */
export function arrange(here: readonly PartId[]): {
  first: PartId[];
  side: PartId[];
} {
  const first = here.slice(0, 3);
  const side = here.slice(3);
  return { first, side };
}

/**
 * The owner's order for everything that waits (2026-12-24). Every place that lists what is waiting uses
 * this one list: the overview, its panel, and the Priorities page once the two are joined.
 */
export const PRIORITY_ORDER = [
  'approvals',
  'overdue',
  'smaller',
  'capacity',
  'payroll',
  'fx',
] as const satisfies readonly DecisionKind[];

/**
 * Official order: by kind, then the longest wait first inside each kind. An item whose start is not
 * known goes last in its own kind instead of pretending to be the oldest. Equal waits keep a fixed order.
 */
export function inOrder<
  T extends { id: string; kind: DecisionKind; since: string | null },
>(list: readonly T[]): T[] {
  const start = (item: T) =>
    item.since === null ? Infinity : Date.parse(item.since);
  return [...list].sort((a, b) => {
    const kind =
      PRIORITY_ORDER.indexOf(a.kind) - PRIORITY_ORDER.indexOf(b.kind);
    if (kind) return kind;
    const [x, y] = [start(a), start(b)];
    return x === y ? (a.id < b.id ? -1 : 1) : x < y ? -1 : 1;
  });
}

/**
 * Everything waiting on the platform owner, in the official order, or null when it did not load. The
 * decisions read has no overdue payments, so they join from the payments read as one platform item that
 * has waited since its oldest due date.
 */
export function waitingOf(model: OverviewModel): Decision[] | null {
  const list = dataOf(model.decisions);
  if (!list) return null;
  const late = dataOf(model.platform.due)?.overdue;
  if (!late?.count || list.some((item) => item.kind === 'overdue'))
    return inOrder(list);
  return inOrder([
    ...list,
    {
      id: 'overdue',
      kind: 'overdue',
      workspaceId: null,
      count: late.count,
      since:
        late.oldestDays === null
          ? null
          : addDays(dayKey(model.asOf), -late.oldestDays),
      href: '/payments?status=overdue',
    },
  ]);
}

/** Client states in the order a client passes through them, and the three stages they make up. */
export const STAGES = {
  coming: ['pending', 'awaiting'],
  on: ['active', 'expiring'],
  off: ['frozen', 'expired', 'other'],
} as const satisfies Record<string, readonly ClientState[]>;
export type Stage = keyof typeof STAGES;
export const JOURNEY: readonly ClientState[] = [
  ...STAGES.coming,
  ...STAGES.on,
  ...STAGES.off,
];

/**
 * Shares of one whole as edges from 0 to 1. A part too small to see is widened to `least`, and the
 * large parts give up the difference between them.
 */
export function edges(
  counts: readonly number[],
  least = 0.004,
): { from: number; to: number }[] {
  const total = counts.reduce((n, v) => n + v, 0);
  if (!total) return counts.map(() => ({ from: 0, to: 0 }));
  const parts = counts.map((v) => (v ? Math.max(least, v / total) : 0));
  const over = parts.reduce((n, v) => n + v, 0) - 1;
  const big = parts.indexOf(Math.max(...parts));
  parts[big]! -= over;
  let at = 0;
  return parts.map((part) => {
    const from = at;
    at += part;
    return { from, to: at };
  });
}
