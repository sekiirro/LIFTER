export type PoPriorityKind =
  | 'fx_pending'
  | 'registration'
  | 'capacity'
  | 'payroll'
  | 'overdue'
  | 'release';

export type PoPriority = {
  eventKey: string;
  kind: PoPriorityKind;
  workspaceId: string | null;
  workspaceName: string;
  createdAt: string;
  quantity: number;
  href: string;
  read: boolean;
};

export type PoPriorityPage = {
  items: PoPriority[];
  nextCursor: string | null;
  totalCount: number;
  unreadCount: number;
};
