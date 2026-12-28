import 'server-only';
import { finishOf } from '../../components/po/deck/core';
import { getActor } from '../auth/actor';
import type { BackendAggregateResponse } from '../packages/reporting';
import { createSessionClient } from '../supabase/server';
import {
  buildCommandCenter,
  monthKey,
  shiftMonth,
  type CommandCenterPeriod,
} from './command-center';
import type { History, Roster, RosterRow } from './command-center-next';
import {
  buildDue,
  buildOverviewScope,
  mixOf,
  ready,
  RUNWAY_DAYS,
  unavailable,
  type CoachData,
  type Decision,
  type DecisionKind,
  type DueData,
  type DueItem,
  type DueTotal,
  type OverviewModel,
  type OverviewScope,
  type Slot,
} from './command-center-overview';
import { decisionHref } from './decision-href';
import { loadDeckDecisions, readFinishes } from './deck.server';
import {
  loadPlatformCapacity,
  loadPlatformClientCounts,
  loadPlatformDueCalendar,
  loadPlatformMonthCompare,
  loadPlatformPaymentQueue,
  loadPlatformPaymentsOfDay,
  loadPlatformWorkforceRollup,
  type PlatformCapacity,
  type PlatformClientCounts,
  type PlatformMonthCompare,
  type PlatformMonthRow,
  type PlatformPaymentQueue,
  type PlatformReadResult,
  type PlatformWorkforceRollup,
} from './platform-reads.server';
import { inPriorityOrder, waitingSince } from './priority-order';
import type { PoPriority, PoPriorityKind } from './priority-types';

/**
 * Real data for the approved overview. Every part is read on its own and fails on its own: a part that does not
 * answer is `unavailable`, never zero, and can be asked for again without reading the rest.
 */
export type Denied = { status: 'not_permitted' };
type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

const NO_ROWS: readonly never[] = [];
/** The database refuses the same people; asking first keeps a refusal from looking like a failed read. */
async function ownerClient(): Promise<Client | 'denied' | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return 'denied';
  return createSessionClient();
}

/** The answer, or null for a part that failed. Nothing here throws. */
async function answer<T>(
  read: Promise<PlatformReadResult<T>>,
): Promise<T | null> {
  try {
    const result = await read;
    return result.status === 'ok' ? result.data : null;
  } catch {
    return null;
  }
}
const quiet = <T>(read: Promise<T>) => read.catch(() => null);

export function monthOf(period: CommandCenterPeriod, now: Date): string | null {
  const current = monthKey(now);
  return period === 'all'
    ? null
    : period === 'last'
      ? shiftMonth(current, -1)
      : current;
}

type Named = { id: string; name: string };
async function activeWorkspaces(client: Client): Promise<Named[] | null> {
  const rows: Named[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client
      .from('workspaces')
      .select('id, name')
      .is('archived_at', null)
      .order('id')
      .range(from, from + 999);
    if (error) return null;
    rows.push(...((data ?? []) as Named[]));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}

async function aggregate(
  client: Client,
  workspaceId: string | null,
  month: string | null,
): Promise<BackendAggregateResponse | null> {
  const { data, error } = await client.rpc('po_reporting_aggregate', {
    p_workspace_id: workspaceId,
    p_month_start: month ? `${month}-01` : null,
    p_package_id: null,
  });
  const payload = error ? null : (data as BackendAggregateResponse | null);
  return payload?.status === 'ok' ? payload : null;
}

async function packageLabels(
  client: Client,
  payload: BackendAggregateResponse,
): Promise<Map<string, string>> {
  const ids = [...(payload.packages ?? [])]
    .sort((a, b) => {
      const d =
        BigInt(b.converted_egp_minor ?? '0') -
        BigInt(a.converted_egp_minor ?? '0');
      return d > 0n ? 1 : d < 0n ? -1 : 0;
    })
    .map((row) => row.package_id);
  const first = [...new Set(ids)].slice(0, 24);
  if (!first.length) return new Map();
  const { data } = await client
    .from('packages')
    .select('id, code, market, type')
    .in('id', first);
  return new Map(
    (
      (data ?? []) as {
        id: string;
        code: string;
        market: string | null;
        type: string | null;
      }[]
    ).map((row) => [
      row.id,
      row.market && row.type ? `${row.market} · ${row.type}` : row.code,
    ]),
  );
}

export const dueItem = (
  row: PlatformPaymentQueue['items'][number],
): DueItem => ({
  id: row.obligation_id,
  workspaceId: row.workspace_id,
  workspaceName: row.workspace_name,
  clientName: row.client_name ?? '—',
  amountMinor: row.amount_minor,
  currency: row.currency,
  dueOn: row.due_on,
});
const dueTotals = (
  rows: readonly { currency: string; count: number; amount_minor: string }[],
): DueTotal[] =>
  [...rows]
    .sort((a, b) =>
      a.currency === 'EGP'
        ? -1
        : b.currency === 'EGP'
          ? 1
          : a.currency.localeCompare(b.currency),
    )
    .map((row) => ({
      currency: row.currency,
      count: row.count,
      amountMinor: row.amount_minor,
    }));

/** Exact totals for every day, with the names of the first hundred payments. The rest are read a day at a time. */
async function readDue(workspaceId: string | null): Promise<DueData | null> {
  const [calendar, first] = await Promise.all([
    answer(loadPlatformDueCalendar({ workspaceId, horizonDays: RUNWAY_DAYS })),
    answer(
      loadPlatformPaymentQueue({
        status: 'upcoming',
        workspaceId,
        limit: 100,
        horizonDays: RUNWAY_DAYS,
      }),
    ),
  ]);
  if (!calendar) return null;
  const days = new Map(
    [...new Set(calendar.days.map((row) => row.due_on))].map((day) => [
      day,
      dueTotals(calendar.days.filter((row) => row.due_on === day)),
    ]),
  );
  return buildDue({
    today: calendar.as_of,
    upcoming: first ? first.items.map(dueItem) : NO_ROWS,
    upcomingTotals: dueTotals(calendar.upcoming),
    overdueTotals: dueTotals(calendar.overdue),
    oldestDueOn: calendar.oldest_due_on,
    days,
  });
}

const mix = (row: PlatformClientCounts['totals']) =>
  mixOf({
    id: '',
    name: '',
    clients: row.clients,
    active: row.active,
    frozen: row.frozen,
    expiring: row.expiring,
    expired: row.expired,
    awaitingActivation: row.awaiting_activation,
    pendingApprovals: row.pending_approvals,
    newClients: row.new_clients,
  });

const coachData = (force: PlatformWorkforceRollup): CoachData => ({
  coaches: force.trainers,
  sales: force.sales,
  assigned: force.assigned_clients,
  unassigned: force.unassigned_clients,
  average: force.avg_clients_per_trainer,
  most: force.max_clients_per_trainer,
  bands: force.distribution.map((band) => ({
    min: band.min,
    max: band.max,
    coaches: band.trainers,
  })),
});

type ReportSlots = Pick<OverviewScope, 'joined' | 'money'>;
const NO_REPORTS: ReportSlots = { joined: unavailable, money: unavailable };
/** Clients who joined and what was collected, month by month. */
async function readReports(input: {
  client: Client;
  workspaceId: string | null;
  month: string | null;
  currentMonth: string;
  active: Promise<Named[] | null>;
  allTime: Promise<BackendAggregateResponse | null>;
  compare: Promise<PlatformMonthCompare | null>;
}): Promise<ReportSlots> {
  const { client, workspaceId, month, currentMonth } = input;
  const [allTime, inMonth, active, compare] = await Promise.all([
    input.allTime,
    month ? aggregate(client, workspaceId, month) : null,
    input.active,
    input.compare,
  ]);
  const period = month ? inMonth : allTime;
  if (!allTime || !period || !active) return NO_REPORTS;
  const center = buildCommandCenter({
    period,
    allTime,
    month,
    currentMonth,
    workspaceNames: new Map(active.map((w) => [w.id, w.name])),
    packageLabels: await packageLabels(client, period),
    workspaceTotal: active.length,
    activeWorkspaceIds: new Set(active.map((w) => w.id)),
    attention: [],
  });
  const joinedBy = new Map(
    (allTime.month_counts ?? []).map((row) => [
      row.month,
      Number(row.distinct_clients ?? 0),
    ]),
  );
  const row = workspaceId
    ? compare?.workspaces.find((w) => w.workspace_id === workspaceId)
    : compare?.platform;
  const { joined, money } = buildOverviewScope({
    center,
    monthCounts: center.trend.map((point) => ({
      month: point.month,
      clients: joinedBy.get(point.month) ?? 0,
    })),
    previousJoined: center.previousMonth
      ? joinedBy.get(center.previousMonth) || null
      : null,
    point: pointOf(row ?? null),
    due: null,
  });
  return { joined, money };
}

/** The month before at this day and time. Money from then that has no rate yet makes its total unknown. */
const pointOf = (row: PlatformMonthRow | null) =>
  row?.same_point
    ? {
        clients: row.same_point.clients,
        egpMinor:
          row.same_point.fx_waiting || row.previous.fx_waiting
            ? null
            : row.same_point.egp_minor,
      }
    : null;

const KIND: Partial<Record<PoPriorityKind, DecisionKind>> = {
  registration: 'approvals',
  overdue: 'overdue',
  smaller: 'smaller',
  capacity: 'capacity',
  payroll: 'payroll',
  fx_pending: 'fx',
};
/** The Priorities feed in the owner's order. A scheduled release waits for no one, so it is not a decision. */
export const decisionsOf = (
  items: readonly PoPriority[],
  seats: Seats | null,
): Decision[] =>
  inPriorityOrder(items).flatMap((item): Decision[] => {
    const kind = KIND[item.kind];
    if (!kind) return [];
    const since = waitingSince(item);
    return [
      {
        id: item.eventKey,
        kind,
        workspaceId: item.workspaceId,
        // One payroll item is one month; its quantity is the number of people in it.
        count: kind === 'payroll' ? 1 : item.quantity,
        since,
        href: decisionHref(item, since),
        ...(item.workspaceId ? { name: item.workspaceName } : {}),
        ...(kind === 'capacity'
          ? { full: fullSeats(seats?.get(item.workspaceId ?? '')) }
          : {}),
      },
    ];
  });

type Seat = PlatformCapacity['workspaces'][number]['seats'][number];
type Seats = ReadonlyMap<string, readonly Seat[]>;
/** Every workspace that has a limit, with all of its seats. */
async function readSeats(): Promise<Seats | null> {
  const data = await answer(loadPlatformCapacity());
  return data && new Map(data.workspaces.map((w) => [w.workspace_id, w.seats]));
}
const fullSeats = (seats: readonly Seat[] = []) =>
  seats.flatMap(({ kind, used, limit }) =>
    limit !== null && used >= limit ? [{ kind, limit }] : [],
  );
const clientSeats = (seats: readonly Seat[] = []) => {
  const seat = seats.find((s) => s.kind === 'clients');
  return seat?.limit ? { used: seat.used, limit: seat.limit } : null;
};

/** One lean row per workspace, however many there are. A read that failed leaves null, which is never drawn as zero. */
export function rosterRows(input: {
  active: readonly Named[];
  finishes: ReadonlyMap<string, number>;
  counts: PlatformClientCounts | null;
  compare: PlatformMonthCompare | null;
  /** All time has no month before it, so its rows come from the all-time report. */
  allTime: BackendAggregateResponse | null;
  seats: Seats | null;
}): RosterRow[] {
  const counts = new Map(
    (input.counts?.workspaces ?? []).map((row) => [row.workspace_id, row]),
  );
  const compared = new Map(
    (input.compare?.workspaces ?? []).map((row) => [row.workspace_id, row]),
  );
  const joined = new Map(
    (input.allTime?.workspace_counts ?? []).map((row) => [
      row.workspace_id,
      Number(row.distinct_clients ?? 0),
    ]),
  );
  const money = new Map<string, { egp: bigint; waiting: number }>();
  for (const row of input.allTime?.workspaces ?? []) {
    const had = money.get(row.workspace_id) ?? { egp: 0n, waiting: 0 };
    money.set(row.workspace_id, {
      egp: had.egp + BigInt(row.converted_egp_minor ?? '0'),
      waiting: had.waiting + Number(row.pending_fx_count ?? 0),
    });
  }
  const none = { clients: 0, active: 0, frozen: 0, expiring: 0, expired: 0 };
  return input.active
    .map((w): RosterRow => {
      const count = counts.get(w.id);
      const month = compared.get(w.id);
      const total = money.get(w.id);
      /* The counts read lists only workspaces that have clients. */
      const people =
        input.counts &&
        mix(
          count ?? {
            ...none,
            awaiting_activation: 0,
            pending_approvals: 0,
            new_clients: 0,
          },
        );
      return {
        id: w.id,
        name: w.name,
        finish: input.finishes.get(w.id) ?? finishOf(w.id),
        clients: people && { total: people.total, states: people.states },
        joined: input.allTime
          ? { now: joined.get(w.id) ?? 0, previous: null, point: null }
          : month
            ? {
                now: month.now.clients,
                previous: month.previous.clients || null,
                point: month.same_point?.clients ?? null,
              }
            : null,
        money: input.allTime
          ? {
              egpMinor: (total?.egp ?? 0n).toString(),
              previousMinor: null,
              pointMinor: null,
              pendingFx: total?.waiting ?? 0,
            }
          : month
            ? {
                egpMinor: month.now.egp_minor,
                /* An earlier month with a missing rate is only partly known, so nothing is measured against it. */
                previousMinor:
                  month.previous.fx_waiting || month.previous.egp_minor === '0'
                    ? null
                    : month.previous.egp_minor,
                pointMinor: pointOf(month)?.egpMinor ?? null,
                pendingFx: month.now.fx_waiting,
              }
            : null,
        seats: clientSeats(input.seats?.get(w.id)),
        ...(input.seats ? {} : { seatsFailed: true }),
        history: null,
      };
    })
    .sort(
      (a, b) =>
        (b.clients?.total ?? 0) - (a.clients?.total ?? 0) ||
        a.name.localeCompare(b.name) ||
        (a.id < b.id ? -1 : 1),
    );
}

/** What the page is made of. Each part is read, shown, fails and is asked for again on its own. */
export type OverviewParts = {
  clients: OverviewScope['clients'];
  /** Joins and collections come from one report. */
  reports: ReportSlots;
  due: OverviewScope['due'];
  coaches: OverviewScope['coaches'];
  decisions: OverviewModel['decisions'];
  roster: Roster;
};
export const OVERVIEW_PARTS = [
  'clients',
  'reports',
  'due',
  'coaches',
  'decisions',
  'roster',
] as const satisfies readonly (keyof OverviewParts)[];
export type OverviewPart = (typeof OVERVIEW_PARTS)[number];
export type LateParts = {
  [K in OverviewPart]?: Promise<OverviewParts[K]>;
};
export const FAILED: OverviewParts = {
  clients: unavailable,
  reports: NO_REPORTS,
  due: unavailable,
  coaches: unavailable,
  decisions: unavailable,
  roster: unavailable,
};

export type OverviewBase = Pick<
  OverviewModel,
  'period' | 'asOf' | 'month' | 'previousMonth' | 'workspaceTotal'
>;

const slot = <T>(data: T | null): Slot<T> =>
  data === null ? unavailable : ready(data);
/** A read this slow is given up on, so the page can offer to try again instead of waiting for good. */
const PATIENCE = 25_000;
function inTime<T>(read: Promise<T>, failed: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<T>((done) => {
    timer = setTimeout(() => done(failed), PATIENCE);
  });
  return Promise.race([read.catch(() => failed), late]).finally(() =>
    clearTimeout(timer),
  );
}

/**
 * Starts the reads for the asked parts and returns without waiting for them. A read two parts need runs once.
 * None of the promises ever rejects.
 */
export async function startOverview(input: {
  period: CommandCenterPeriod;
  parts?: readonly OverviewPart[];
  now?: Date;
}): Promise<
  { status: 'ok'; base: OverviewBase; parts: LateParts } | Denied | Failed
> {
  const client = await quiet(ownerClient());
  if (client === 'denied') return { status: 'not_permitted' };
  if (!client) return { status: 'unavailable' };
  const now = input.now ?? new Date();
  const currentMonth = monthKey(now);
  const month = monthOf(input.period, now);
  const want = new Set(input.parts ?? OVERVIEW_PARTS);
  const any = (...parts: OverviewPart[]) =>
    parts.some((part) => want.has(part));
  const nothing = Promise.resolve(null);

  const active = quiet(activeWorkspaces(client));
  const counts = any('clients', 'roster')
    ? answer(
        loadPlatformClientCounts({
          monthStart: `${month ?? currentMonth}-01`,
          workspaces: 1000,
        }),
      )
    : nothing;
  const compare =
    month && any('reports', 'roster')
      ? answer(loadPlatformMonthCompare({ monthStart: `${month}-01` }))
      : nothing;
  const allTime =
    want.has('reports') || (!month && want.has('roster'))
      ? quiet(aggregate(client, null, null))
      : nothing;
  const seats = any('decisions', 'roster') ? quiet(readSeats()) : nothing;

  const read: { [K in OverviewPart]: () => Promise<OverviewParts[K]> } = {
    clients: async () => {
      const data = await counts;
      return slot(data && mix(data.totals));
    },
    reports: () =>
      readReports({
        client,
        workspaceId: null,
        month,
        currentMonth,
        active,
        allTime,
        compare,
      }),
    due: async () => slot(await readDue(null)),
    coaches: async () => {
      const force = await answer(loadPlatformWorkforceRollup({}));
      return slot(force && coachData(force));
    },
    decisions: async () => {
      const [feed, known] = await Promise.all([loadDeckDecisions(), seats]);
      return slot(feed && decisionsOf(feed.items, known));
    },
    roster: async () => {
      const [named, people, compared, total, known, finishes] =
        await Promise.all([
          active,
          counts,
          compare,
          month ? null : allTime,
          seats,
          quiet(readFinishes(client)),
        ]);
      return slot(
        named &&
          rosterRows({
            active: named,
            finishes: finishes ?? new Map(),
            counts: people,
            compare: compared,
            allTime: total,
            seats: known,
          }),
      );
    },
  };
  const start = <K extends OverviewPart>(key: K): LateParts =>
    ({ [key]: inTime(read[key](), FAILED[key]) }) as LateParts;
  return {
    status: 'ok',
    parts: Object.assign({}, ...[...want].map(start)) as LateParts,
    base: {
      period: input.period,
      asOf: now.toISOString(),
      month,
      previousMonth: month ? shiftMonth(month, -1) : null,
      // Quick, and the page needs it to tell a new platform from a failed read.
      workspaceTotal: (await active)?.length ?? null,
    },
  };
}
export type Failed = { status: 'unavailable' };

/** Only the asked parts, once all of them have answered. */
export async function loadOverviewParts(input: {
  period: CommandCenterPeriod;
  parts: readonly OverviewPart[];
  now?: Date;
}): Promise<
  | { status: 'ok'; base: OverviewBase; parts: Partial<OverviewParts> }
  | Denied
  | Failed
> {
  const started = await startOverview(input);
  if (started.status !== 'ok') return started;
  const parts = Object.fromEntries(
    await Promise.all(
      Object.entries(started.parts).map(async ([key, part]) => [
        key,
        await part,
      ]),
    ),
  ) as Partial<OverviewParts>;
  return { ...started, parts };
}

/** Clients who joined one workspace by month, up to the month on screen. null when it did not load. */
export async function loadWorkspaceHistory(input: {
  workspaceId: string;
  period: CommandCenterPeriod;
  now?: Date;
}): Promise<History | null> {
  const client = await quiet(ownerClient());
  if (!client || client === 'denied') return null;
  const now = input.now ?? new Date();
  const currentMonth = monthKey(now);
  const allTime = quiet(aggregate(client, input.workspaceId, null));
  const { joined } = await readReports({
    client,
    workspaceId: input.workspaceId,
    month: monthOf(input.period, now),
    currentMonth,
    active: quiet(activeWorkspaces(client)),
    allTime,
    compare: Promise.resolve(null),
  }).catch(() => NO_REPORTS);
  return joined.status === 'ready' ? joined.data.months : null;
}

/** Every payment of one day, for a day further on than the page came with. null when it did not load. */
export async function loadDueDay(input: {
  day: string;
  today: string;
}): Promise<DueItem[] | null> {
  const page = await answer(loadPlatformPaymentsOfDay(input));
  return page && page.items.map(dueItem);
}
