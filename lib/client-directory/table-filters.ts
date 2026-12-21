/**
 * S91 P04b Clients table query state (pure): filters (CT-FLT-1), search tokens (CT-SRCH-1) and
 * selection (CT-SRCH-1 "selections preserved"). No React, no I/O.
 *
 * Semantics: OR inside one category, AND between categories (the directory RPC applies the same rule
 * to the arrays we send, see staff_client_directory_v2 `filtered`).
 */
import type { DirectoryFilters } from './directory-v2';
import type { UrgencyLevel } from './table-model';

export type StatusFilter =
  | 'pending'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'frozen'
  | 'awaitingActivation'
  | 'refunded'
  | 'other';
export type ExpiryFilter =
  'active' | 'expiringSoon' | 'expired' | 'frozen' | 'awaiting';

export type FilterState = {
  workspaceIds: string[];
  status: StatusFilter[];
  packageIds: string[];
  trainerIds: string[];
  expiry: ExpiryFilter[];
  urgency: UrgencyLevel[];
};
export type FilterCategory = keyof FilterState;

export const FILTER_CATEGORIES: readonly FilterCategory[] = [
  'workspaceIds',
  'status',
  'packageIds',
  'trainerIds',
  'expiry',
  'urgency',
];
export const STATUS_FILTERS: readonly StatusFilter[] = [
  'pending',
  'active',
  'expiring',
  'expired',
  'frozen',
  'awaitingActivation',
  'refunded',
  'other',
];
export const EXPIRY_FILTERS: readonly ExpiryFilter[] = [
  'active',
  'expiringSoon',
  'expired',
  'frozen',
  'awaiting',
];
export const URGENCY_FILTERS: readonly UrgencyLevel[] = ['HIGH', 'MID', 'LOW'];
export const TRAINER_UNASSIGNED = 'unassigned';

export const EMPTY_FILTERS: FilterState = {
  workspaceIds: [],
  status: [],
  packageIds: [],
  trainerIds: [],
  expiry: [],
  urgency: [],
};

/** Visible table badge -> directory RPC status values. */
const STATUS_RPC: Record<StatusFilter, string[]> = {
  pending: ['pending-approval'],
  active: ['active', 'future'],
  expiring: ['expiring'],
  expired: ['expired'],
  frozen: ['frozen'],
  awaitingActivation: ['awaiting_activation'],
  refunded: ['refunded'],
  other: ['other'],
};
const EXPIRY_RPC: Record<ExpiryFilter, string> = {
  active: 'active_over_72h',
  expiringSoon: 'expiring_72h',
  expired: 'expired',
  frozen: 'frozen',
  awaiting: 'awaiting_activation',
};

/**
 * `packageGroups` expands a Package option key (the first version id of a name + duration group) to every version id in the
 * group; unknown keys pass through as plain version ids.
 */
export function toRequestFilters(
  state: FilterState,
  packageGroups: Readonly<Record<string, readonly string[]>> = {},
): DirectoryFilters {
  const filters: DirectoryFilters = {};
  if (state.workspaceIds.length) filters.workspaceIds = [...state.workspaceIds];
  if (state.status.length)
    filters.status = [
      ...new Set(state.status.flatMap((value) => STATUS_RPC[value])),
    ];
  if (state.packageIds.length)
    filters.packageVersionIds = [
      ...new Set(
        state.packageIds.flatMap((key) => packageGroups[key] ?? [key]),
      ),
    ];
  if (state.trainerIds.length) {
    const ids = state.trainerIds.filter((id) => id !== TRAINER_UNASSIGNED);
    if (ids.length) filters.trainerIds = ids;
    if (state.trainerIds.includes(TRAINER_UNASSIGNED))
      filters.includeUnassigned = true;
  }
  if (state.expiry.length)
    filters.expiryBuckets = state.expiry.map((value) => EXPIRY_RPC[value]);
  if (state.urgency.length) filters.urgency = [...state.urgency];
  return filters;
}

export function toggleFilter(
  state: FilterState,
  category: FilterCategory,
  value: string,
): FilterState {
  const current = state[category] as string[];
  const next = current.includes(value)
    ? current.filter((item) => item !== value)
    : [...current, value];
  return { ...state, [category]: next } as FilterState;
}

export function removeFilter(
  state: FilterState,
  category: FilterCategory,
  value: string,
): FilterState {
  return {
    ...state,
    [category]: (state[category] as string[]).filter((item) => item !== value),
  } as FilterState;
}

export function activeFilterCount(state: FilterState): number {
  return FILTER_CATEGORIES.reduce(
    (sum, category) => sum + state[category].length,
    0,
  );
}

export type FilterChip = { category: FilterCategory; value: string };

/** Chips in category order, then selection order. */
export function filterChips(state: FilterState): FilterChip[] {
  return FILTER_CATEGORIES.flatMap((category) =>
    (state[category] as string[]).map((value) => ({ category, value })),
  );
}

/* ---- search tokens (C08) ---- */

export const MAX_SEARCH_TOKENS = 10;
export const MAX_TOKEN_LENGTH = 100;

/**
 * Normalizes a typed token. Hyphens (and every other punctuation) are part of the token: the only
 * delimiter is Enter. Returns null for empty / too long input.
 */
export function normalizeToken(raw: string): string | null {
  const value = raw.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (!value || [...value].length > MAX_TOKEN_LENGTH) return null;
  return value;
}

export function addSearchToken(
  tokens: readonly string[],
  raw: string,
): string[] {
  const value = normalizeToken(raw);
  if (!value) return [...tokens];
  const lower = value.toLowerCase();
  if (tokens.some((token) => token.toLowerCase() === lower)) return [...tokens];
  if (tokens.length >= MAX_SEARCH_TOKENS) return [...tokens];
  return [...tokens, value];
}

export function removeSearchToken(
  tokens: readonly string[],
  value: string,
): string[] {
  return tokens.filter((token) => token !== value);
}

/* ---- selection ---- */

/** Selection is a set of client ids owned by the engine: search, filter, sort and paging never touch it. */
export function toggleSelected(
  selected: ReadonlySet<string>,
  clientId: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(clientId)) next.delete(clientId);
  else next.add(clientId);
  return next;
}

export type SelectAllState = 'none' | 'some' | 'all';

export function selectAllState(
  selected: ReadonlySet<string>,
  visibleIds: readonly string[],
): SelectAllState {
  if (visibleIds.length === 0) return 'none';
  const count = visibleIds.filter((id) => selected.has(id)).length;
  if (count === 0) return 'none';
  return count === visibleIds.length ? 'all' : 'some';
}

/** Header checkbox: select every loaded row, or (when all are selected) unselect only those rows. */
export function toggleAllVisible(
  selected: ReadonlySet<string>,
  visibleIds: readonly string[],
): Set<string> {
  const next = new Set(selected);
  if (selectAllState(selected, visibleIds) === 'all')
    for (const id of visibleIds) next.delete(id);
  else for (const id of visibleIds) next.add(id);
  return next;
}
