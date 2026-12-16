/**
 * Platform people model (P7). One row per person (staff identity), never one row per membership:
 * a trainer in three workspaces is one person with three memberships. Shared by the real route
 * and the showcase.
 */
export const TEAM_PAGE_SIZE = 25;

export type TeamRole = 'workspace_owner' | 'trainer' | 'sales';
export type TeamRoleFilter = 'all' | TeamRole;
export const TEAM_ROLES: TeamRole[] = ['workspace_owner', 'trainer', 'sales'];

export type StaffProvisionError =
  | 'email_taken'
  | 'invalid'
  | 'workspace_missing'
  | 'not_permitted'
  | 'limit_reached'
  | 'last_owner'
  | 'not_found'
  | 'unavailable';
const STAFF_PROVISION_ERROR_COPY = {
  email_taken: 'csErrEmailTaken',
  invalid: 'csErrInvalid',
  workspace_missing: 'csErrWorkspaceMissing',
  not_permitted: 'csErrNotPermitted',
  limit_reached: 'csErrLimitReached',
  last_owner: 'csErrLastOwner',
  not_found: 'csErrNotFound',
  unavailable: 'csErrUnavailable',
} as const;
export function staffProvisionErrorCopyKey(code: StaffProvisionError) {
  return STAFF_PROVISION_ERROR_COPY[code];
}

export type TeamQuery = {
  role: TeamRoleFilter;
  /** Workspace id filter (active members of that workspace), or null for all. */
  workspace: string | null;
  q: string;
  page: number;
};

export type TeamMembership = {
  workspaceId: string;
  workspaceName: string;
  active: boolean;
  grantedAt: string;
  revokedAt: string | null;
  /** Clients currently assigned in this workspace (trainers only). */
  activeClients: number | null;
};

export type TeamPerson = {
  userId: string;
  name: string;
  email?: string | null;
  setupPending?: boolean | null;
  lastSignInAt?: string | null;
  role: TeamRole;
  createdAt: string;
  memberships: TeamMembership[];
  /** Total clients currently assigned across workspaces (trainers only). */
  activeClients: number | null;
};

export type TeamDirectory = {
  query: TeamQuery;
  rows: TeamPerson[];
  total: number;
  pageCount: number;
  summary: Record<TeamRole, number | null>;
  /** Name/email search needs a server-side people search (PO-BG-18). */
  searchAvailable: boolean;
  workspaceName: string | null;
};

export type Compensation =
  | { status: 'not_applicable' }
  | {
      status: 'ready';
      amountMinor: string | null;
      currency: string | null;
      market: 'Egypt' | 'International' | null;
      effectiveMonth: string | null;
    };

export type PersonDetail = {
  person: TeamPerson;
  accountEmail?: string | null;
  setupPending?: boolean | null;
  lastSignInAt?: string | null;
  compensation: Compensation;
  /** f3_deactivate_trainer exists for trainers only; other roles wait for PO-BG-08. */
  canDeactivate: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);

function first(value: unknown) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseTeamQuery(raw: Record<string, unknown>): TeamQuery {
  const role = first(raw.role);
  const workspace = first(raw.workspace);
  const q = first(raw.q);
  const page = Number.parseInt(String(first(raw.page) ?? '1'), 10);
  return {
    role:
      role === 'workspace_owner' || role === 'trainer' || role === 'sales'
        ? role
        : 'all',
    workspace:
      isUuid(workspace) ||
      (typeof workspace === 'string' && /^ws-[a-z]+$/.test(workspace))
        ? workspace
        : null,
    q: typeof q === 'string' ? q.trim().slice(0, 120) : '',
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

export function teamHref(
  base: string,
  query: TeamQuery,
  next: Partial<TeamQuery>,
) {
  const merged = { ...query, ...next };
  const params = new URLSearchParams();
  if (merged.role !== 'all') params.set('role', merged.role);
  if (merged.workspace) params.set('workspace', merged.workspace);
  if (merged.q) params.set('q', merged.q);
  if (merged.page > 1) params.set('page', String(merged.page));
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/* ---------- Direct account creation (P7-1) ---------- */

export type PayrollMarket = 'Egypt' | 'International';
export const MARKET_CURRENCIES: Record<PayrollMarket, string[]> = {
  Egypt: ['EGP'],
  International: ['EGP', 'USD', 'SAR'],
};

export type CreateStaffDraft = {
  name: string;
  email: string;
  role: TeamRole | null;
  workspaces: { id: string; name: string }[];
  salary: {
    amount: string;
    market: PayrollMarket;
    currency: string;
  };
};

export type CreateStaffStep = 'person' | 'workspaces' | 'pay' | 'review';

export function stepsFor(role: TeamRole | null): CreateStaffStep[] {
  return role === 'workspace_owner'
    ? ['person', 'workspaces', 'review']
    : ['person', 'workspaces', 'pay', 'review'];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type DraftErrors = Partial<
  Record<
    'name' | 'email' | 'role' | 'workspaces' | 'amount',
    'required' | 'invalid'
  >
>;

/** Pure validation, one step at a time; server validation stays authoritative (PO-BG-07). */
export function validateStep(
  step: CreateStaffStep,
  draft: CreateStaffDraft,
): DraftErrors {
  const errors: DraftErrors = {};
  if (step === 'person' || step === 'review') {
    const name = draft.name.trim();
    if (!name) errors.name = 'required';
    else if (name.length < 2 || name.length > 80) errors.name = 'invalid';
    const email = draft.email.trim();
    if (!email) errors.email = 'required';
    else if (!EMAIL.test(email) || email.length > 254) errors.email = 'invalid';
    if (!draft.role) errors.role = 'required';
  }
  if (step === 'workspaces' || step === 'review') {
    if (draft.workspaces.length === 0) errors.workspaces = 'required';
  }
  if (
    (step === 'pay' || step === 'review') &&
    draft.role &&
    draft.role !== 'workspace_owner'
  ) {
    const amount = draft.salary.amount.trim();
    if (!amount) errors.amount = 'required';
    else if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
      errors.amount = 'invalid';
    else if (
      !MARKET_CURRENCIES[draft.salary.market].includes(draft.salary.currency)
    )
      errors.amount = 'invalid';
  }
  return errors;
}

/** Major-unit string → minor units string, no floating point. */
export function toMinor(amount: string): string {
  const [whole, frac = ''] = amount.trim().split('.');
  return (
    BigInt(whole || '0') * 100n +
    BigInt((frac + '00').slice(0, 2))
  ).toString();
}
