export type PoPriorityKind =
  | 'fx_pending'
  | 'registration'
  | 'capacity'
  | 'payroll'
  | 'overdue'
  /** A smaller package was agreed for a day that has come. */
  | 'smaller'
  | 'release';

export type PoPriority = {
  eventKey: string;
  kind: PoPriorityKind;
  workspaceId: string | null;
  workspaceName: string;
  /** Places the item in a newest-first list. */
  createdAt: string;
  /** When it started waiting; null when nobody recorded it. */
  waitingSince?: string | null;
  quantity: number;
  href: string;
  read: boolean;
};

export type PoPriorityPage = {
  items: PoPriority[];
  nextCursor: string | null;
  totalCount: number;
  unreadCount: number;
  /** The moment this answer was true, by the database's clock. */
  asOf?: string;
};
