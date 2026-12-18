import type { DeliveredPlanSummary } from '../client-access/portal-projection';
import type { KitchenProjection, KitchenStatus } from './kitchen';

/**
 * Closed parsers for the client-callable backend projections that replaced
 * the documented CP-BG gaps: `client_plan_preparation_status` (CP-BG-01/02),
 * `client_support_contact` (CP-BG-03) and `client_form_assignments`
 * (CP-BG-06). Any unexpected shape yields null (fail closed to the honest,
 * data-free fallback the real routes used before).
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;

export type PreparationStatus = {
  status: 'preparing' | 'partially_ready' | 'ready' | 'overdue';
  firstSubmittedAt: string | null;
  deadlineAt: string | null;
  workingDayIndex: 1 | 2 | 3 | 4 | 5 | null;
  workingDays: Array<{ date: string; isFriday: boolean }>;
  deliveredKinds: Array<'workout' | 'nutrition'>;
};

const PREP_STATUSES = [
  'preparing',
  'partially_ready',
  'ready',
  'overdue',
] as const;

export function projectPreparationStatus(
  raw: unknown,
): PreparationStatus | null {
  if (!isRecord(raw)) return null;
  const status = raw.status;
  if (!(PREP_STATUSES as readonly unknown[]).includes(status)) return null;
  const {
    firstSubmittedAt,
    deadlineAt,
    workingDayIndex,
    workingDays,
    deliveredKinds,
  } = raw;
  if (firstSubmittedAt !== null && !isTimestamp(firstSubmittedAt)) return null;
  if (deadlineAt !== null && !isTimestamp(deadlineAt)) return null;
  if (
    workingDayIndex !== null &&
    !(
      typeof workingDayIndex === 'number' &&
      [1, 2, 3, 4, 5].includes(workingDayIndex)
    )
  )
    return null;
  if (!Array.isArray(workingDays) || !Array.isArray(deliveredKinds))
    return null;
  const days: PreparationStatus['workingDays'] = [];
  for (const d of workingDays) {
    if (
      !isRecord(d) ||
      typeof d.date !== 'string' ||
      !datePattern.test(d.date) ||
      typeof d.isFriday !== 'boolean'
    )
      return null;
    days.push({ date: d.date, isFriday: d.isFriday });
  }
  const kinds: PreparationStatus['deliveredKinds'] = [];
  for (const k of deliveredKinds) {
    if (k !== 'workout' && k !== 'nutrition') return null;
    if (!kinds.includes(k)) kinds.push(k);
  }
  return {
    status: status as PreparationStatus['status'],
    firstSubmittedAt: firstSubmittedAt as string | null,
    deadlineAt: deadlineAt as string | null,
    workingDayIndex: workingDayIndex as PreparationStatus['workingDayIndex'],
    workingDays: days,
    deliveredKinds: kinds,
  };
}

/**
 * The server-owned day window as the kitchen's projection (start date, day-5
 * date, deadline). Null without a full window: the view then shows the story
 * without a counter, exactly like before the RPC existed.
 */
export function kitchenProjection(
  prep: PreparationStatus | null,
): KitchenProjection | undefined {
  if (!prep || !prep.deadlineAt || prep.workingDays.length === 0)
    return undefined;
  return {
    startDate: prep.workingDays[0]!.date,
    dayFiveDate: prep.workingDays[prep.workingDays.length - 1]!.date,
    deadlineAt: prep.deadlineAt,
  };
}

/**
 * Kitchen status for a client whose plans are not both delivered. `overdue`
 * (the burnt scene) comes only from the authoritative backend status and only
 * while nothing is openable yet; with one plan delivered the client keeps the
 * partial kitchen and its open-plan action.
 */
export function kitchenStatusFromPreparation(
  prep: PreparationStatus | null,
  plans: readonly DeliveredPlanSummary[],
): KitchenStatus {
  const workout = plans.some((p) => p.kind === 'workout');
  const nutrition = plans.some((p) => p.kind === 'nutrition');
  const projection = kitchenProjection(prep);
  if (workout !== nutrition)
    return {
      kind: 'partial',
      ready: workout ? 'workout' : 'nutrition',
      ...(projection ? { projection } : {}),
    };
  if (prep?.status === 'overdue') return { kind: 'overdue' };
  return { kind: 'cooking', ...(projection ? { projection } : {}) };
}

export type SupportContact = {
  trainerDisplayName: string | null;
  telegramUsername: string | null;
  workspaceSupportUrl: string | null;
};

const TELEGRAM_USER = /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/u;

/** A usable contact exists only with a valid Telegram handle or an https support URL. */
export function projectSupportContact(raw: unknown): SupportContact | null {
  if (!isRecord(raw) || raw.status === 'invalid') return null;
  const name =
    typeof raw.trainerDisplayName === 'string' && raw.trainerDisplayName.trim()
      ? raw.trainerDisplayName.trim()
      : null;
  const handle =
    typeof raw.telegramUsername === 'string' &&
    TELEGRAM_USER.test(raw.telegramUsername.trim())
      ? raw.telegramUsername.trim().replace(/^@/u, '')
      : null;
  let url: string | null = null;
  if (typeof raw.workspaceSupportUrl === 'string') {
    try {
      const parsed = new URL(raw.workspaceSupportUrl);
      if (parsed.protocol === 'https:') url = parsed.toString();
    } catch {
      url = null;
    }
  }
  if (!handle && !url) return null;
  return {
    trainerDisplayName: name,
    telegramUsername: handle,
    workspaceSupportUrl: url,
  };
}

/** Where "Contact coach" goes: the coach on Telegram first, else the workspace support page. */
export function contactHref(contact: SupportContact | null): string | null {
  if (!contact) return null;
  if (contact.telegramUsername)
    return `https://t.me/${contact.telegramUsername}`;
  return contact.workspaceSupportUrl;
}

export type FormAssignment = {
  assignmentId: string;
  title: { en: string; ar: string };
  kind: 'intake' | 'checkin';
  state: 'open' | 'submitted';
  dueAt: string | null;
  submittedAt: string | null;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export function projectFormAssignments(raw: unknown): FormAssignment[] | null {
  if (!Array.isArray(raw)) return null;
  const out: FormAssignment[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (
      !isRecord(row) ||
      typeof row.assignmentId !== 'string' ||
      !uuidPattern.test(row.assignmentId)
    )
      return null;
    if (seen.has(row.assignmentId)) return null;
    const title = row.title;
    if (
      !isRecord(title) ||
      typeof title.en !== 'string' ||
      typeof title.ar !== 'string'
    )
      return null;
    if (row.kind !== 'intake' && row.kind !== 'checkin') return null;
    if (row.state !== 'open' && row.state !== 'submitted') return null;
    if (row.dueAt !== null && !isTimestamp(row.dueAt)) return null;
    if (row.submittedAt !== null && !isTimestamp(row.submittedAt)) return null;
    seen.add(row.assignmentId);
    out.push({
      assignmentId: row.assignmentId,
      title: { en: title.en, ar: title.ar },
      kind: row.kind,
      state: row.state,
      dueAt: row.dueAt as string | null,
      submittedAt: row.submittedAt as string | null,
    });
  }
  return out;
}
