/**
 * Overview view model for the Platform Owner command center. Pure: no fetching, no copy, no colours.
 *
 * `buildOverviewScope` turns what the server already returns (`CommandCenterModel`, the reporting
 * aggregate's `month_counts`, and `po_platform_payment_queue`) into one scope: the whole platform or a
 * single workspace. Every part is a `Slot`, so one failed read never hides the others.
 *
 * Rules carried over from D-PO-MONEY: minor-unit strings, currencies are never summed, the EGP figure
 * leaves out payments that still wait for a rate and says so, and unknown is never shown as zero.
 */
import type {
  CommandCenterModel,
  CommandCenterPeriod,
  MoneyPartition,
} from './command-center';

export type Slot<T> =
  | { status: 'ready'; data: T }
  | { status: 'unavailable' }
  /** Asked for and still on its way. */
  | { status: 'pending' };
export const ready = <T>(data: T): Slot<T> => ({ status: 'ready', data });
export const unavailable = { status: 'unavailable' } as const;
export const awaited = { status: 'pending' } as const;
export const dataOf = <T>(slot: Slot<T>): T | null =>
  slot.status === 'ready' ? slot.data : null;

/** One client is in exactly one state. Order runs from the lit core of a plate to its rim. */
export const CLIENT_STATES = [
  'active',
  'expiring',
  'awaiting',
  'pending',
  'frozen',
  'expired',
  'other',
] as const;
export type ClientState = (typeof CLIENT_STATES)[number];
export type ClientMix = {
  total: number;
  states: Record<ClientState, number>;
  /** Created in the month on screen. Overlaps the states, so it is never added to them. */
  joined: number;
};

export type JoinedData = {
  inPeriod: number;
  subscriptions: number;
  /** The full previous month, or null when there is none. */
  previous: number | null;
  /** The previous month at this day and time in Cairo; null for a closed month or when it is not known. */
  previousPoint: number | null;
  /** Oldest first. Months before the first record are left out, not drawn as zero. */
  months: { month: string; count: number }[];
};

export type DueItem = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  clientName: string;
  amountMinor: string;
  currency: string;
  /** YYYY-MM-DD, Cairo. */
  dueOn: string;
};
export type DueTotal = { currency: string; count: number; amountMinor: string };
export type DueDay = {
  date: string;
  /** Everything due that day. `items` may hold only the first of them. */
  count: number;
  items: DueItem[];
  totals: DueTotal[];
};
export type DueData = {
  /** Today and the 14 days after it, oldest first. */
  days: DueDay[];
  upcoming: { count: number; totals: DueTotal[] };
  overdue: { count: number; totals: DueTotal[]; oldestDays: number | null };
  /** Last day that is fully loaded; null when every payment fits in the read. */
  loadedThrough: string | null;
};

export type SplitRow = {
  id: string;
  /** null is the "everything else" row. */
  label: string | null;
  convertedEgp: string;
  pendingFx: number;
};
export type MoneyData = {
  egpMinor: string;
  pendingFx: number;
  previous: { egpMinor: string; pendingFx: number } | null;
  /** As `JoinedData.previousPoint`. Also null while a payment from then has no rate. */
  previousPointMinor: string | null;
  currencies: MoneyPartition[];
  splits: Record<'workspace' | 'package' | 'currency', SplitRow[]>;
  months: { month: string; egpMinor: string; pendingFx: number }[];
  collecting: { workspaces: number; of: number | null };
};

export type CoachData = {
  coaches: number;
  sales: number;
  assigned: number;
  unassigned: number;
  average: number | null;
  most: number | null;
  bands: { min: number; max: number | null; coaches: number }[];
};

export type OverviewScope = {
  clients: Slot<ClientMix>;
  joined: Slot<JoinedData>;
  due: Slot<DueData>;
  money: Slot<MoneyData>;
  coaches: Slot<CoachData>;
};

export type OverviewWorkspace = {
  id: string;
  name: string;
  /** Index of the card finish the shell gives this workspace. */
  finish: number;
  clients: Slot<ClientMix>;
  seats: { used: number; limit: number } | null;
};

export type DecisionKind =
  'approvals' | 'fx' | 'capacity' | 'payroll' | 'overdue' | 'smaller';
export type Decision = {
  id: string;
  kind: DecisionKind;
  /** null belongs to the platform. */
  workspaceId: string | null;
  count: number;
  /** When the oldest part of it started waiting. */
  since: string | null;
  href: string;
  /** The workspace's own name, for when the list of workspaces did not load. */
  name?: string;
  /** Which seats have run out, when that is known. */
  full?: { kind: SeatKind; limit: number }[];
};
export type SeatKind = 'clients' | 'trainers' | 'sales';

export type OverviewModel = {
  period: CommandCenterPeriod;
  asOf: string;
  month: string | null;
  previousMonth: string | null;
  /** Largest first; at most `PLATE_LIMIT`. `workspaceTotal` counts all of them. */
  workspaces: OverviewWorkspace[];
  /** null when the workspaces could not be counted; that is never an empty platform. */
  workspaceTotal: number | null;
  decisions: Slot<Decision[]>;
  platform: OverviewScope;
  /** Filled for the workspaces above; a missing one falls back to the platform read by id. */
  byWorkspace: Record<string, OverviewScope>;
};

export const PLATE_LIMIT = 6;
export const RUNWAY_DAYS = 14;

const cairoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** YYYY-MM-DD in Cairo, the day the reporting and payment reads use. */
export const dayKey = (instant: string) => cairoDay.format(new Date(instant));
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** How far the month on screen has run, or null for a closed month or all time. */
export function monthProgress(model: { month: string | null; asOf: string }) {
  const today = dayKey(model.asOf);
  if (!model.month || !today.startsWith(model.month)) return null;
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { day: d, left: length - d, length };
}

const sum = (values: readonly string[]) =>
  values.reduce((n, v) => n + BigInt(v), 0n);

export function totalsOf(
  items: readonly { currency: string; amountMinor: string }[],
): DueTotal[] {
  const map = new Map<string, DueTotal>();
  for (const item of items) {
    const row = map.get(item.currency) ?? {
      currency: item.currency,
      count: 0,
      amountMinor: '0',
    };
    row.count += 1;
    row.amountMinor = (
      BigInt(row.amountMinor) + BigInt(item.amountMinor)
    ).toString();
    map.set(item.currency, row);
  }
  return [...map.values()].sort((a, b) =>
    a.currency === 'EGP'
      ? -1
      : b.currency === 'EGP'
        ? 1
        : a.currency.localeCompare(b.currency),
  );
}

const count = (rows: readonly DueTotal[]) =>
  rows.reduce((n, row) => n + row.count, 0);

export function buildDue(input: {
  today: string;
  /** In due-date order, as the queue returns them. */
  upcoming: readonly DueItem[];
  /** Exact totals for every day of the window. Without them a day is only as sure as the rows that were read. */
  days?: ReadonlyMap<string, readonly DueTotal[]>;
  upcomingTotals: readonly DueTotal[];
  overdueTotals: readonly DueTotal[];
  oldestDueOn: string | null;
}): DueData {
  const days = Array.from({ length: RUNWAY_DAYS + 1 }, (_, i) => {
    const date = addDays(input.today, i);
    const items = input.upcoming.filter((item) => item.dueOn === date);
    const totals = input.days
      ? [...(input.days.get(date) ?? [])]
      : totalsOf(items);
    return { date, count: count(totals), items, totals };
  });
  const total = count(input.upcomingTotals);
  const last = input.upcoming.at(-1)?.dueOn ?? null;
  return {
    days,
    upcoming: { count: total, totals: [...input.upcomingTotals] },
    overdue: {
      count: count(input.overdueTotals),
      totals: [...input.overdueTotals],
      oldestDays: input.oldestDueOn
        ? daysBetween(input.oldestDueOn, input.today)
        : null,
    },
    // The last day of a cut-off page may itself be cut, so only the day before it is certain.
    loadedThrough:
      !input.days && last && total > input.upcoming.length
        ? addDays(last, -1)
        : null,
  };
}

function withRest(rows: SplitRow[], total: string, pendingFx: number) {
  const shown = sum(rows.map((row) => row.convertedEgp));
  const rest = BigInt(total) - shown;
  const waiting = pendingFx - rows.reduce((n, row) => n + row.pendingFx, 0);
  return rest > 0n
    ? [
        ...rows,
        {
          id: 'rest',
          label: null,
          convertedEgp: rest.toString(),
          pendingFx: Math.max(0, waiting),
        },
      ]
    : rows;
}

/** Drops the empty months before the first record; keeps real zero months after it. */
export function fromFirst<T>(rows: readonly T[], has: (row: T) => boolean) {
  const first = rows.findIndex(has);
  return first < 0 ? [] : rows.slice(first);
}

export function moneyOf(
  model: CommandCenterModel,
  previousPointMinor: string | null = null,
): MoneyData {
  const { egpMinor, pendingFx } = model.converted;
  return {
    egpMinor,
    pendingFx,
    previous: model.previous,
    previousPointMinor,
    currencies: model.currencies,
    splits: {
      workspace: withRest(
        model.workspaces.map((row) => ({
          id: row.id,
          label: row.name,
          convertedEgp: row.convertedEgp,
          pendingFx: row.pendingFx,
        })),
        egpMinor,
        pendingFx,
      ),
      // The package rows carry no pending count of their own, so none is claimed for them.
      package: withRest(
        model.packages.map((row) => ({
          id: row.id,
          label: row.label,
          convertedEgp: row.convertedEgp,
          pendingFx: 0,
        })),
        egpMinor,
        0,
      ),
      currency: model.currencies.map((row) => ({
        id: row.currency,
        label: row.currency,
        convertedEgp: row.convertedEgp ?? '0',
        pendingFx: row.pendingFx,
      })),
    },
    months: fromFirst(
      model.trend.map((point) => ({
        month: point.month,
        egpMinor: point.convertedEgp,
        pendingFx: point.pendingFx,
      })),
      (row) => row.egpMinor !== '0' || row.pendingFx > 0,
    ),
    collecting: {
      workspaces: model.activeWorkspaceCount,
      of: model.workspaceTotal,
    },
  };
}

type ClientReads = NonNullable<
  CommandCenterModel['platformReads']
>['clients']['workspaces'][number];

export function mixOf(row: ClientReads): ClientMix {
  const states = {
    active: row.active,
    expiring: row.expiring,
    awaiting: row.awaitingActivation,
    pending: row.pendingApprovals,
    frozen: row.frozen,
    expired: row.expired,
  };
  const known = Object.values(states).reduce((n, v) => n + v, 0);
  return {
    total: row.clients,
    states: { ...states, other: Math.max(0, row.clients - known) },
    joined: row.newClients,
  };
}

export function buildOverviewScope(input: {
  center: CommandCenterModel | null;
  monthCounts: readonly { month: string; clients: number }[] | null;
  previousJoined: number | null;
  /** The previous month at this day and time, for a month still running. */
  point?: { clients: number; egpMinor: string | null } | null;
  due: DueData | null;
  workforce?: boolean;
}): OverviewScope {
  const { center } = input;
  const reads = center?.platformReads;
  const totals = reads?.clients.totals;
  const force = input.workforce === false ? null : reads?.workforce;
  return {
    clients: totals
      ? ready(
          mixOf({
            id: '',
            name: '',
            clients: totals.clients,
            active: totals.active,
            frozen: totals.frozen,
            expiring: totals.expiring,
            expired: totals.expired,
            awaitingActivation: totals.awaiting_activation,
            pendingApprovals: totals.pending_approvals,
            newClients: totals.new_clients,
          }),
        )
      : unavailable,
    joined:
      center && input.monthCounts
        ? ready({
            inPeriod: center.counts.newClients,
            subscriptions: center.counts.newSubscriptions,
            previous: input.previousJoined,
            previousPoint: input.point?.clients ?? null,
            months: fromFirst(
              input.monthCounts.map((row) => ({
                month: row.month,
                count: row.clients,
              })),
              (row) => row.count > 0,
            ),
          })
        : unavailable,
    due: input.due ? ready(input.due) : unavailable,
    money: center
      ? ready(moneyOf(center, input.point?.egpMinor ?? null))
      : unavailable,
    coaches: force
      ? ready({
          coaches: force.trainers,
          sales: force.sales,
          assigned: force.assignedClients,
          unassigned: force.unassignedClients,
          average: force.avgClientsPerTrainer,
          most: force.maxClientsPerTrainer,
          bands: force.distribution.map((band) => ({
            min: band.min,
            max: band.max,
            coaches: band.trainers,
          })),
        })
      : unavailable,
  };
}

/* ---- unit marks -------------------------------------------------------------------------------- */

const UNITS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] as const;
/** The smallest round number of clients per dot that keeps the drawing under `limit` dots. */
export function unitFor(total: number, limit: number): number {
  return (
    UNITS.find((unit) => total / unit <= limit) ?? Math.ceil(total / limit)
  );
}

/**
 * Dots per part when one dot stands for `unit` clients. Largest remainder keeps the dots equal to the
 * rounded whole; a part that exists always gets at least one dot, taken from the largest part.
 */
export function dotsFor(parts: readonly number[], unit: number): number[] {
  if (unit === 1) return [...parts];
  const total = parts.reduce((n, v) => n + v, 0);
  if (total === 0) return parts.map(() => 0);
  const target = Math.max(1, Math.round(total / unit));
  const exact = parts.map((v) => v / unit);
  const dots = exact.map((v) => Math.floor(v));
  const order = exact
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  let left = target - dots.reduce((n, v) => n + v, 0);
  for (const { i } of order) {
    if (left <= 0) break;
    dots[i]! += 1;
    left -= 1;
  }
  parts.forEach((v, i) => {
    if (v === 0 || dots[i]! > 0) return;
    const donor = dots.indexOf(Math.max(...dots));
    if (dots[donor]! > 1) {
      dots[donor]! -= 1;
      dots[i] = 1;
    }
  });
  return dots;
}

/* ---- facts ------------------------------------------------------------------------------------- */

/** Part of the previous full month already reached, or null when the two cannot be compared. */
export function reachedOf(money: MoneyData): number | null {
  const prev = money.previous;
  if (!prev || prev.pendingFx > 0) return null;
  const before = BigInt(prev.egpMinor);
  if (before <= 0n) return null;
  return Number((BigInt(money.egpMinor) * 1000n) / before) / 1000;
}
