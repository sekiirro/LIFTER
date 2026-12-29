/*
 * P14W Team model (pure, no server imports): roster rows, role, filter, search, sort, paging and count scaling.
 * Counts are counts (BIZ-04 / S90-PO-10), never percentages; null = the source is unavailable and is never read as zero.
 * Readable latePlans are never discarded when follow-up counts are unavailable (SOL-03 / AR-P14W-2).
 */
export type TeamRole = 'workspace_owner' | 'trainer' | 'sales' | 'other';

export type TeamWorkloadSources = {
  plans: 'available' | 'error';
  followUps: 'available' | 'denied' | 'error';
};

export type TeamMember = {
  id: string;
  name: string | null;
  role: TeamRole;
  assignedClients: number | null;
  completedPlans: number | null;
  completedFollowUps: number | null;
  /** Late plans alone from owner_team_plan_workload (preserved when follow-ups are unavailable). */
  latePlans: number | null;
  /** Late follow-ups alone from get_trainer_checkins. */
  lateFollowUps: number | null;
  /** Follow-ups that are Late right now (current state, not a period count). */
  openLateFollowUps?: number | null;
};

export type TeamFilter = 'all' | 'attention' | 'coaches' | 'sales';

export const TEAM_PAGE_SIZE = 8;

export function normalizeRole(role: string): TeamRole {
  return role === 'workspace_owner' || role === 'trainer' || role === 'sales'
    ? role
    : 'other';
}

/**
 * Whether a member has any known late work without combining the two metrics.
 * Unknown sources stay unknown; a known late value still marks attention.
 */
export function hasKnownLate(member: TeamMember): boolean | null {
  const plans = member.latePlans;
  const followUps = member.lateFollowUps;
  if (plans === null && followUps === null) return null;
  return (plans ?? 0) > 0 || (followUps ?? 0) > 0;
}

/** Late first (unknown last), then name; members without a readable name sort after named ones. */
export function sortMembers(
  members: readonly TeamMember[],
  locale: string,
): TeamMember[] {
  const lateRank = (member: TeamMember) => {
    const known = hasKnownLate(member);
    return known === null ? -1 : Number(known);
  };
  return [...members].sort(
    (a, b) =>
      lateRank(b) - lateRank(a) ||
      Number(a.name === null) - Number(b.name === null) ||
      (a.name ?? a.id).localeCompare(b.name ?? b.id, locale),
  );
}

export function matchesFilter(member: TeamMember, filter: TeamFilter) {
  if (filter === 'attention') return hasKnownLate(member) === true;
  if (filter === 'coaches') return member.role === 'trainer';
  if (filter === 'sales') return member.role === 'sales';
  return true;
}

const fold = (value: string) => value.normalize('NFC').toLocaleLowerCase();

export function matchesQuery(member: TeamMember, query: string) {
  const needle = fold(query.trim());
  return needle === '' || fold(member.name ?? '').includes(needle);
}

/** True when at least one member reports a known late plan or follow-up. */
export function attentionKnown(members: readonly TeamMember[]) {
  return members.some((member) => hasKnownLate(member) !== null);
}

/**
 * True when "Needs attention" coverage is incomplete — e.g. follow-ups/plans are unavailable,
 * some coaches lack a combined late count, or Sales/other staff have no workload source (SOL-03, SOL-10).
 */
export function attentionPartial(
  members: readonly TeamMember[],
  sources?: TeamWorkloadSources,
) {
  if (
    sources &&
    (sources.plans !== 'available' || sources.followUps !== 'available')
  ) {
    return true;
  }
  return members.some(
    (member) =>
      (member.role === 'trainer' && hasKnownLate(member) === null) ||
      member.role === 'sales',
  );
}

export function pageCount(total: number, size = TEAM_PAGE_SIZE) {
  return Math.max(1, Math.ceil(total / size));
}

/** Parse and clamp 1-based `?page=` URL param into a 0-based page index (SOL-09). */
export function parseTeamPageParam(
  raw: string | string[] | undefined,
  totalPages: number,
): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d+$/.test(value)) return 0;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 0;
  return Math.min(Math.max(1, parsed), Math.max(1, totalPages)) - 1;
}

/** One zero-based scale per metric: the largest count fills its bar. */
export function scaleCounts(counts: readonly (number | null)[]): number[] {
  const max = Math.max(0, ...counts.map((count) => count ?? 0));
  return counts.map((count) =>
    max === 0 || count === null ? 0 : (count / max) * 100,
  );
}
