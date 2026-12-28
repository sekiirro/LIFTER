/**
 * What the Workspace Studio reads, checked before anything is drawn. A shape that is not exactly
 * right is a failed read: a wrong number is worse than a missing one.
 */
export const CLIENT_WORDS = [
  'active',
  'expiring',
  'frozen',
  'expired',
  'awaiting_activation',
  'pending_approval',
  'other',
] as const;
export type ClientWord = (typeof CLIENT_WORDS)[number];
export type ClientTally = Record<ClientWord | 'clients', number>;

export type WorkspaceClientStats = {
  asOf: string;
  totals: ClientTally;
  coaches: { id: string; name: string; counts: ClientTally }[];
  withoutCoach: ClientTally;
  /** At most two names a day; the rest are a number. */
  endingDays: { day: string; clients: number; names: string[] }[];
  seats: {
    limit: number | null;
    used: number;
    free: number | null;
    full: boolean;
  };
};

export type WorkspaceChange = {
  id: number;
  at: string;
  action: string;
  /** null when the record has no author. */
  actor: { id: string; name: string | null } | null;
  subject: { id: string; name: string | null; role: string | null } | null;
  details: Record<string, unknown>;
};
export type WorkspaceHistory = {
  rows: WorkspaceChange[];
  more: boolean;
  /** Only with the first page. */
  months: { month: string; changes: number }[] | null;
};

export type WorkspaceSetup = {
  ownerSince: string | null;
  coachSince: string | null;
  lookPublishedAt: string | null;
  linkCreatedAt: string | null;
  linkOpenedAt: string | null;
  registeredAt: string | null;
  startedAt: string | null;
};

export type WorkspaceRoom = {
  limit: number | null;
  used: number;
  free: number | null;
  full: boolean;
  /** Approved and not started: they will need a seat. */
  waiting: number;
  openLinks: number;
};

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;
const isOptionalCount = (v: unknown): v is number | null =>
  v === null || isCount(v);
const textOrNull = (v: unknown) => (typeof v === 'string' ? v : null);

function tally(value: unknown): ClientTally | null {
  if (!isJson(value) || !isCount(value.clients)) return null;
  const out = { clients: value.clients } as ClientTally;
  let sum = 0;
  for (const word of CLIENT_WORDS) {
    const n = value[word];
    if (!isCount(n)) return null;
    out[word] = n;
    sum += n;
  }
  /* Everyone is in exactly one state. */
  return sum === out.clients ? out : null;
}

export function parseClientStats(value: unknown): WorkspaceClientStats | null {
  if (!isJson(value) || value.status !== 'ok' || !isJson(value.seats))
    return null;
  const totals = tally(value.totals);
  const withoutCoach = tally(value.without_coach);
  const { limit, used, free, full } = value.seats;
  if (
    !totals ||
    !withoutCoach ||
    typeof value.as_of !== 'string' ||
    !Array.isArray(value.coaches) ||
    !Array.isArray(value.ending_days) ||
    !isOptionalCount(limit) ||
    !isCount(used) ||
    !isOptionalCount(free) ||
    typeof full !== 'boolean'
  )
    return null;
  const coaches: WorkspaceClientStats['coaches'] = [];
  for (const row of value.coaches) {
    const counts = isJson(row) ? tally(row.counts) : null;
    if (!isJson(row) || !counts || typeof row.user_id !== 'string') return null;
    coaches.push({
      id: row.user_id,
      name: textOrNull(row.name) ?? row.user_id,
      counts,
    });
  }
  const followed = coaches.reduce((n, c) => n + c.counts.clients, 0);
  if (followed + withoutCoach.clients !== totals.clients) return null;
  const endingDays: WorkspaceClientStats['endingDays'] = [];
  for (const row of value.ending_days) {
    if (
      !isJson(row) ||
      typeof row.day !== 'string' ||
      !isCount(row.clients) ||
      !Array.isArray(row.names)
    )
      return null;
    endingDays.push({
      day: row.day,
      clients: row.clients,
      names: row.names.filter((n): n is string => typeof n === 'string'),
    });
  }
  return {
    asOf: value.as_of,
    totals,
    coaches,
    withoutCoach,
    endingDays,
    seats: { limit, used, free, full },
  };
}

export function parseHistory(value: unknown): WorkspaceHistory | null {
  if (
    !isJson(value) ||
    value.status !== 'ok' ||
    !Array.isArray(value.rows) ||
    typeof value.more !== 'boolean'
  )
    return null;
  const rows: WorkspaceChange[] = [];
  for (const row of value.rows) {
    if (
      !isJson(row) ||
      !Number.isSafeInteger(row.id) ||
      typeof row.at !== 'string' ||
      typeof row.action !== 'string' ||
      !isJson(row.details)
    )
      return null;
    const who = (v: unknown) =>
      isJson(v) && typeof v.id === 'string'
        ? { id: v.id, name: textOrNull(v.name), role: textOrNull(v.role) }
        : null;
    const actor = who(row.actor);
    rows.push({
      id: row.id as number,
      at: row.at,
      action: row.action,
      actor: actor && { id: actor.id, name: actor.name },
      subject: who(row.subject),
      details: row.details,
    });
  }
  let months: WorkspaceHistory['months'] = null;
  if (Array.isArray(value.months)) {
    months = [];
    for (const row of value.months) {
      if (
        !isJson(row) ||
        typeof row.month !== 'string' ||
        !/^\d{4}-\d{2}$/.test(row.month) ||
        !isCount(row.changes)
      )
        return null;
      months.push({ month: row.month, changes: row.changes });
    }
  }
  return { rows, more: value.more, months };
}

export function parseSetup(value: unknown): WorkspaceSetup | null {
  if (!isJson(value) || value.status !== 'ok' || !isJson(value.links))
    return null;
  return {
    ownerSince: textOrNull(value.owner_since),
    coachSince: textOrNull(value.coach_since),
    lookPublishedAt: textOrNull(value.look_published_at),
    linkCreatedAt: textOrNull(value.links.first_created_at),
    linkOpenedAt: textOrNull(value.links.first_opened_at),
    registeredAt: textOrNull(value.links.first_registered_at),
    startedAt: textOrNull(value.first_started_at),
  };
}

export function parseRoom(value: unknown): WorkspaceRoom | null {
  if (!isJson(value) || value.status !== 'ok') return null;
  const { limit, used, free, full, waiting, open_links: openLinks } = value;
  return isOptionalCount(limit) &&
    isCount(used) &&
    isOptionalCount(free) &&
    typeof full === 'boolean' &&
    isCount(waiting) &&
    isCount(openLinks)
    ? { limit, used, free, full, waiting, openLinks }
    : null;
}
