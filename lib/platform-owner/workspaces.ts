/** Platform workspace directory model (P5-1). Shared by the real route and the showcase. */
export const WORKSPACE_PAGE_SIZE = 25;

export type WorkspaceSort = 'name' | 'newest' | 'collections';
export type WorkspaceFilter = 'active' | 'archived' | 'suspended';

export type WorkspaceDirectoryQuery = {
  q: string;
  sort: WorkspaceSort;
  page: number;
  status: WorkspaceFilter;
};

export type CapacityState =
  | { status: 'waiting_backend' }
  | {
      status: 'ready';
      /** Per seat kind: used vs limit; null limit = unlimited. */
      seats: CapacitySeat[];
    };

export type SeatKind = 'clients' | 'trainers' | 'sales';
export type CapacitySeat = {
  kind: SeatKind;
  used: number;
  limit: number | null;
};

export type WorkspaceDirectoryRow = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  clients: number;
  staff: { workspace_owner: number; trainer: number; sales: number };
  collectedEgp: string;
  pendingFx: number;
  capacity: CapacityState;
  status: WorkspaceFilter;
};

export type WorkspaceDirectory = {
  query: WorkspaceDirectoryQuery;
  rows: WorkspaceDirectoryRow[];
  total: number;
  pageCount: number;
  summary: {
    workspaces: number | null;
    collecting: number | null;
    createdThisMonth: number | null;
  };
  reportingAvailable: boolean;
};

export function parseDirectoryQuery(input: {
  q?: string | string[];
  sort?: string | string[];
  page?: string | string[];
  status?: string | string[];
}): WorkspaceDirectoryQuery {
  const one = (value: string | string[] | undefined) =>
    typeof value === 'string' ? value : '';
  const sort = one(input.sort);
  const status = one(input.status);
  const page = Number.parseInt(one(input.page), 10);
  return {
    q: one(input.q).slice(0, 120),
    sort: sort === 'newest' || sort === 'collections' ? sort : 'name',
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
    status: status === 'archived' || status === 'suspended' ? status : 'active',
  };
}

export type SeatLevel = 'unlimited' | 'ok' | 'approaching' | 'reached' | 'over';

/** Seat level for meters: approaching from 80 % of the limit. */
export function seatLevel(used: number, limit: number | null): SeatLevel {
  if (limit === null) return 'unlimited';
  if (used > limit) return 'over';
  if (used === limit) return 'reached';
  if (limit > 0 && used / limit >= 0.8) return 'approaching';
  return 'ok';
}
