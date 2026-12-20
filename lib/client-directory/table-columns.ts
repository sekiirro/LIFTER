import type { DirectorySort } from './directory-v2';

export type ClientsColumnId =
  | 'client'
  | 'workspace'
  | 'status'
  | 'package'
  | 'trainer'
  | 'expiry'
  | 'urgency'
  | 'joined';

export type ColumnDef = {
  id: ClientsColumnId;
  sort?: DirectorySort;
  /** CSS grid track. (b) replaces these with persisted pixel widths. */
  track: string;
  min: number;
};

/** Default column model (order = visual order), proportioned to content (PO-5-B). */
export const CLIENT_COLUMNS: readonly ColumnDef[] = [
  {
    id: 'client',
    track: 'minmax(var(--ct-client-min, 180px), 2.2fr)',
    min: 180,
  },
  { id: 'workspace', track: 'minmax(130px, 1.15fr)', min: 130 },
  { id: 'status', sort: 'status', track: 'minmax(120px, 1fr)', min: 120 },
  { id: 'package', sort: 'package', track: 'minmax(124px, 1.1fr)', min: 124 },
  { id: 'trainer', track: 'minmax(104px, 1fr)', min: 104 },
  { id: 'expiry', sort: 'expiry', track: 'minmax(148px, 1.15fr)', min: 148 },
  { id: 'urgency', sort: 'urgency', track: 'minmax(108px, 0.9fr)', min: 108 },
  { id: 'joined', track: 'minmax(96px, 0.85fr)', min: 96 },
];

export const CLIENTS_PAGE_SIZE = 15;

export function clientPageRange(pageIndex: number, rowCount: number) {
  if (rowCount <= 0) return { start: 0, end: 0 };
  const start = pageIndex * CLIENTS_PAGE_SIZE + 1;
  return { start, end: start + rowCount - 1 };
}
