import { isUuid } from '../client-access/portal-projection';

export type DirectorySort = 'status' | 'package' | 'expiry' | 'urgency';
export type SortDirection = 'asc' | 'desc';
export type DirectoryFilters = {
  workspaceIds?: string[];
  status?: string[];
  packageVersionIds?: string[];
  trainerIds?: string[];
  includeUnassigned?: boolean;
  expiryBuckets?: string[];
  /** How close an end counts as expiring; the list's own 72 hours when left out. Platform Owner's list only. */
  expiringHours?: number;
  urgency?: Array<'HIGH' | 'MID' | 'LOW'>;
};
export type ClientDirectoryRequest = {
  workspaceId: string;
  searchTokens: string[];
  filters: DirectoryFilters;
  sort: { field: DirectorySort; direction: SortDirection };
  page: { limit: number; cursor: string | null };
};
export type PlatformClientDirectoryRequest = Omit<
  ClientDirectoryRequest,
  'workspaceId'
> & { workspaceId: null };

export type ClientDirectoryRow = {
  clientId: string;
  workspaceId?: string;
  workspaceName?: string;
  platformUsername: string | null;
  telegramUsername: string | null;
  firstName: string | null;
  lastName: string | null;
  lifecycleState: string;
  effectiveExpiry: string | null;
  remainingSeconds: number | null;
  elapsedSeconds: number | null;
  resumptionDate: string | null;
  packageVersionId: string | null;
  packageName: string | null;
  packageTierRank: number | null;
  purchasedDuration: number | null;
  /** Null for non-owners unless the responsible Trainer is the caller (TP-PO-1). */
  responsibleTrainerName: string | null;
  isAssignedToMe: boolean;
  /** Says a Trainer is assigned without saying who. */
  hasResponsibleTrainer: boolean;
  initialWorkoutDeliveredAt: string | null;
  initialNutritionDeliveredAt: string | null;
  joinedAt: string;
  urgency: 'HIGH' | 'MID' | 'LOW';
  pendingActivation: boolean;
  urgencyKind: 'plan' | 'review' | null;
  urgencyDueAt: string | null;
  urgencyRemainingSeconds: number | null;
  urgencySourceAssignmentId: string | null;
  urgencySourceSubmissionId: string | null;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SORTS: readonly DirectorySort[] = [
  'status',
  'package',
  'expiry',
  'urgency',
];
const URGENCY = ['HIGH', 'MID', 'LOW'] as const;
const ALLOWED_FILTER_KEYS = new Set([
  'workspaceIds',
  'status',
  'packageVersionIds',
  'trainerIds',
  'includeUnassigned',
  'expiryBuckets',
  'expiringHours',
  'urgency',
]);

export function validClientDirectoryCursor(
  value: unknown,
): value is string | null {
  if (value === null) return true;
  if (typeof value !== 'string' || value.length > 512) return false;
  try {
    const decoded: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    );
    return (
      isRecord(decoded) &&
      Object.keys(decoded).sort().join('|') === 'id|key' &&
      typeof decoded.key === 'string' &&
      decoded.key.length <= 256 &&
      typeof decoded.id === 'string' &&
      UUID.test(decoded.id)
    );
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringList(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const normalized = item.normalize('NFKC').trim();
    if (!normalized || [...normalized].length > 100) return null;
    items.push(normalized);
  }
  return items;
}

function filterValues<T extends string>(
  value: unknown,
  allowed: readonly T[] | null,
  uuids = false,
): T[] | string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) return null;
  if (
    value.some(
      (item) =>
        typeof item !== 'string' ||
        (uuids ? !UUID.test(item) : allowed && !allowed.includes(item as T)),
    )
  )
    return null;
  return [...new Set(value as string[])];
}

function parseQueryBody(
  value: Record<string, unknown>,
): Omit<ClientDirectoryRequest, 'workspaceId'> | null {
  const { searchTokens, filters, sort, page } = value;
  if (
    !Array.isArray(searchTokens) ||
    !isRecord(filters) ||
    !isRecord(sort) ||
    !isRecord(page) ||
    Object.keys(filters).some((key) => !ALLOWED_FILTER_KEYS.has(key))
  )
    return null;

  const tokens = stringList(searchTokens, 10);
  const workspaces = filterValues(filters.workspaceIds, null, true);
  const statuses = filterValues(filters.status, null);
  const packages = filterValues(filters.packageVersionIds, null, true);
  const trainers = filterValues(filters.trainerIds, null, true);
  const includeUnassigned =
    filters.includeUnassigned === undefined ? false : filters.includeUnassigned;
  const expiry = filterValues(filters.expiryBuckets, [
    'awaiting_activation',
    'active_over_72h',
    'expiring_72h',
    'expired',
    'frozen',
    'other',
  ] as const);
  const urgencies = filterValues(filters.urgency, URGENCY);
  const { expiringHours } = filters;
  if (
    !tokens ||
    !workspaces ||
    !statuses ||
    !packages ||
    !trainers ||
    typeof includeUnassigned !== 'boolean' ||
    !expiry ||
    !urgencies ||
    (expiringHours !== undefined &&
      (!Number.isSafeInteger(expiringHours) ||
        Number(expiringHours) < 1 ||
        Number(expiringHours) > 8760)) ||
    typeof sort.field !== 'string' ||
    !SORTS.includes(sort.field as DirectorySort) ||
    (sort.direction !== 'asc' && sort.direction !== 'desc') ||
    !Number.isSafeInteger(page.limit) ||
    Number(page.limit) < 1 ||
    Number(page.limit) > 100 ||
    !validClientDirectoryCursor(page.cursor)
  )
    return null;

  return {
    searchTokens: tokens,
    filters: {
      ...(workspaces.length ? { workspaceIds: workspaces } : {}),
      status: statuses,
      packageVersionIds: packages,
      trainerIds: trainers,
      includeUnassigned,
      expiryBuckets: expiry,
      ...(expiringHours === undefined
        ? {}
        : { expiringHours: expiringHours as number }),
      urgency: urgencies as Array<'HIGH' | 'MID' | 'LOW'>,
    },
    sort: {
      field: sort.field as DirectorySort,
      direction: sort.direction,
    },
    page: { limit: Number(page.limit), cursor: page.cursor as string | null },
  };
}

export function parseClientDirectoryRequest(
  value: unknown,
): ClientDirectoryRequest | null {
  if (!isRecord(value)) return null;
  if (typeof value.workspaceId !== 'string' || !isUuid(value.workspaceId))
    return null;
  const body = parseQueryBody(value);
  return body ? { workspaceId: value.workspaceId, ...body } : null;
}

export function parsePlatformClientDirectoryRequest(
  value: unknown,
): PlatformClientDirectoryRequest | null {
  if (!isRecord(value)) return null;
  if (value.workspaceId !== null && value.workspaceId !== undefined)
    return null;
  const body = parseQueryBody(value);
  return body ? { workspaceId: null, ...body } : null;
}

export function urgencyFor(input: {
  pendingActivation: boolean;
  urgencyRemainingSeconds: number | null;
}): 'HIGH' | 'MID' | 'LOW' {
  if (input.pendingActivation) return 'LOW';
  if (input.urgencyRemainingSeconds === null) return 'LOW';
  if (input.urgencyRemainingSeconds <= 86_400) return 'HIGH';
  if (input.urgencyRemainingSeconds <= 259_200) return 'MID';
  return 'LOW';
}

export function selectUrgencyDeadline(input: {
  planDueAt: string | null;
  planDelivered: boolean;
  reviewDueAt: string | null;
  reviewReviewed: boolean;
  sampledAt: string;
}): {
  urgencyKind: 'plan' | 'review' | null;
  urgencyDueAt: string | null;
  urgencyRemainingSeconds: number | null;
} {
  const candidates = [
    {
      kind: 'plan' as const,
      dueAt: input.planDelivered ? null : input.planDueAt,
    },
    {
      kind: 'review' as const,
      dueAt: input.reviewReviewed ? null : input.reviewDueAt,
    },
  ].filter((candidate) => candidate.dueAt !== null);
  const selected = candidates
    .map((candidate) => ({
      ...candidate,
      dueInstant: Date.parse(candidate.dueAt!),
    }))
    .filter((candidate) => Number.isFinite(candidate.dueInstant))
    .sort((a, b) => a.dueInstant - b.dueInstant)[0];
  if (!selected)
    return {
      urgencyKind: null,
      urgencyDueAt: null,
      urgencyRemainingSeconds: null,
    };
  return {
    urgencyKind: selected.kind,
    urgencyDueAt: new Date(selected.dueInstant).toISOString(),
    urgencyRemainingSeconds: Math.trunc(
      (selected.dueInstant - Date.parse(input.sampledAt)) / 1000,
    ),
  };
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function nullableInteger(value: unknown): value is number | null {
  return (
    value === null || (Number.isSafeInteger(value) && typeof value === 'number')
  );
}

export function parseClientDirectoryRow(
  value: unknown,
): ClientDirectoryRow | null {
  if (!isRecord(value)) return null;
  const expected = [
    'clientId',
    'platformUsername',
    'telegramUsername',
    'firstName',
    'lastName',
    'lifecycleState',
    'effectiveExpiry',
    'remainingSeconds',
    'elapsedSeconds',
    'resumptionDate',
    'packageVersionId',
    'packageName',
    'packageTierRank',
    'purchasedDuration',
    'responsibleTrainerName',
    'isAssignedToMe',
    'hasResponsibleTrainer',
    'initialWorkoutDeliveredAt',
    'initialNutritionDeliveredAt',
    'joinedAt',
    'urgency',
    'pendingActivation',
    'urgencyKind',
    'urgencyDueAt',
    'urgencyRemainingSeconds',
    'urgencySourceAssignmentId',
    'urgencySourceSubmissionId',
  ];
  const extraKeys = Object.keys(value).filter(
    (key) => key !== 'workspaceId' && key !== 'workspaceName',
  );
  if (extraKeys.sort().join('|') !== [...expected].sort().join('|'))
    return null;
  if (
    ('workspaceId' in value &&
      (typeof value.workspaceId !== 'string' ||
        !UUID.test(value.workspaceId))) ||
    ('workspaceName' in value && typeof value.workspaceName !== 'string')
  )
    return null;
  if (
    typeof value.clientId !== 'string' ||
    !UUID.test(value.clientId) ||
    ![
      'platformUsername',
      'telegramUsername',
      'firstName',
      'lastName',
      'effectiveExpiry',
      'resumptionDate',
      'packageName',
      'responsibleTrainerName',
    ].every((key) => nullableString(value[key])) ||
    typeof value.lifecycleState !== 'string' ||
    !/^[a-z][a-z0-9_-]{0,63}$/u.test(value.lifecycleState) ||
    !nullableInteger(value.remainingSeconds) ||
    !nullableInteger(value.elapsedSeconds) ||
    !(
      value.packageVersionId === null ||
      (typeof value.packageVersionId === 'string' &&
        UUID.test(value.packageVersionId))
    ) ||
    !nullableInteger(value.packageTierRank) ||
    !nullableInteger(value.purchasedDuration) ||
    typeof value.joinedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.joinedAt)) ||
    !URGENCY.includes(value.urgency as (typeof URGENCY)[number]) ||
    typeof value.pendingActivation !== 'boolean' ||
    typeof value.isAssignedToMe !== 'boolean' ||
    typeof value.hasResponsibleTrainer !== 'boolean' ||
    !['initialWorkoutDeliveredAt', 'initialNutritionDeliveredAt'].every(
      (key) =>
        value[key] === null ||
        (typeof value[key] === 'string' &&
          Number.isFinite(Date.parse(value[key]))),
    ) ||
    !(
      value.urgencyKind === null ||
      value.urgencyKind === 'plan' ||
      value.urgencyKind === 'review'
    ) ||
    !nullableString(value.urgencyDueAt) ||
    (typeof value.urgencyDueAt === 'string' &&
      !Number.isFinite(Date.parse(value.urgencyDueAt))) ||
    !nullableInteger(value.urgencyRemainingSeconds) ||
    !(
      value.urgencySourceAssignmentId === null ||
      isUuid(value.urgencySourceAssignmentId)
    ) ||
    !(
      value.urgencySourceSubmissionId === null ||
      isUuid(value.urgencySourceSubmissionId)
    ) ||
    (value.urgencyKind === null &&
      (value.urgencyDueAt !== null ||
        value.urgencyRemainingSeconds !== null ||
        value.urgencySourceAssignmentId !== null ||
        value.urgencySourceSubmissionId !== null)) ||
    (value.urgencyKind !== null &&
      (value.urgencyDueAt === null ||
        value.urgencyRemainingSeconds === null ||
        value.urgencySourceAssignmentId === null))
  )
    return null;
  return value as unknown as ClientDirectoryRow;
}
