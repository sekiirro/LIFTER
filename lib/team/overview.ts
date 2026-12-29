/*
 * Team Overview model (pure). Counts are counts, never percentages of each other (BIZ-04):
 * completed and late overlap (a late item can be completed afterwards), so they are never summed.
 * null = the source is unavailable and is never read as zero.
 *
 * Definitions
 * - clients: active (not ended) client_trainer_assignments of the trainer, as of now.
 * - plansDone / plansLate: owner_team_workload_period for the selected Cairo month
 *   (delivered plans / recorded plan-delay events).
 * - ciDone / ciLate: same read (completed follow-ups / follow-ups with a recorded delay).
 * - openFollowUps: follow-ups that are Late right now (not period-bound).
 * - needs attention: a trainer with at least one recorded delay in the month.
 */
import type { TeamMember, TeamRole } from './model';

export type OverviewMember = {
  id: string;
  name: string | null;
  role: TeamRole;
  isYou: boolean;
  clients: number | null;
  plansDone: number | null;
  plansLate: number | null;
  ciDone: number | null;
  ciLate: number | null;
  openFollowUps: number | null;
};

export type PeriodRow = {
  trainerUserId: string;
  completedPlans: number;
  latePlans: number;
  completedFollowups: number;
  lateFollowups: number;
};

export type OverviewFilter = 'all' | 'attention' | 'trainers' | 'sales';
export type OverviewSort =
  'late' | 'name' | 'clients' | 'plansDone' | 'plansLate' | 'ciDone' | 'ciLate';

export const OVERVIEW_FILTERS: readonly OverviewFilter[] = [
  'all',
  'attention',
  'trainers',
  'sales',
];
export const OVERVIEW_SORTS: readonly OverviewSort[] = [
  'late',
  'name',
  'clients',
  'plansDone',
  'plansLate',
  'ciDone',
  'ciLate',
];

export const isTrainer = (member: OverviewMember) => member.role === 'trainer';

/** `periodRows` null = the period read failed. A trainer with no row recorded nothing. */
export function buildOverview(
  members: readonly TeamMember[],
  periodRows: readonly PeriodRow[] | null,
  viewerId: string | null,
): OverviewMember[] {
  const rows = new Map(periodRows?.map((row) => [row.trainerUserId, row]));
  return members.map((member) => {
    const trainer = member.role === 'trainer';
    const row = rows.get(member.id);
    const count = (value: number | undefined) =>
      trainer && periodRows ? (value ?? 0) : null;
    return {
      id: member.id,
      name: member.name,
      role: member.role,
      isYou: member.id === viewerId,
      clients: trainer ? member.assignedClients : null,
      plansDone: count(row?.completedPlans),
      plansLate: count(row?.latePlans),
      ciDone: count(row?.completedFollowups),
      ciLate: count(row?.lateFollowups),
      openFollowUps: trainer ? (member.openLateFollowUps ?? null) : null,
    };
  });
}

export const lateCount = (member: OverviewMember) =>
  (member.plansLate ?? 0) + (member.ciLate ?? 0);

export const needsAttention = (member: OverviewMember) =>
  isTrainer(member) && lateCount(member) > 0;

/** null as soon as one trainer is unknown: a partial total is never shown as the total. */
export function total(
  trainers: readonly OverviewMember[],
  pick: (member: OverviewMember) => number | null,
): number | null {
  let sum = 0;
  for (const trainer of trainers) {
    const value = pick(trainer);
    if (value === null) return null;
    sum += value;
  }
  return sum;
}

export function summarize(members: readonly OverviewMember[]) {
  const trainers = members.filter(isTrainer);
  const clients = total(trainers, (m) => m.clients);
  const periodKnown = trainers.every((m) => m.plansLate !== null);
  const attention = periodKnown
    ? trainers
        .filter(needsAttention)
        .sort((a, b) => lateCount(b) - lateCount(a))
    : null;
  return {
    trainers,
    plansDone: total(trainers, (m) => m.plansDone),
    plansLate: total(trainers, (m) => m.plansLate),
    ciDone: total(trainers, (m) => m.ciDone),
    ciLate: total(trainers, (m) => m.ciLate),
    clients,
    average:
      clients === null || trainers.length === 0
        ? null
        : clients / trainers.length,
    withoutClients: trainers.filter((m) => m.clients === 0).length,
    attention,
  };
}

const fold = (value: string) => value.normalize('NFC').toLocaleLowerCase();

export function matchesSearch(member: OverviewMember, query: string) {
  const needle = fold(query.trim());
  return needle === '' || fold(member.name ?? '').includes(needle);
}

export function inFilter(member: OverviewMember, filter: OverviewFilter) {
  if (filter === 'attention') return needsAttention(member);
  if (filter === 'trainers') return isTrainer(member);
  if (filter === 'sales') return member.role === 'sales';
  return true;
}

const ROLE_ORDER: Record<TeamRole, number> = {
  trainer: 0,
  workspace_owner: 1,
  sales: 2,
  other: 3,
};

/** Metric sorts keep trainers first (others have no metric); unnamed members sort last by id. */
export function sortOverview(
  members: readonly OverviewMember[],
  sort: OverviewSort,
  locale: string,
): OverviewMember[] {
  const byName = (a: OverviewMember, b: OverviewMember) =>
    Number(a.name === null) - Number(b.name === null) ||
    (a.name ?? a.id).localeCompare(b.name ?? b.id, locale) ||
    a.id.localeCompare(b.id);
  if (sort === 'name') return [...members].sort(byName);
  const value = (m: OverviewMember) => {
    if (sort === 'late') return lateCount(m) * 100000 + (m.clients ?? 0);
    return m[sort] ?? -1;
  };
  return [...members].sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      value(b) - value(a) ||
      byName(a, b),
  );
}
