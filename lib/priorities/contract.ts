export type PriorityKind =
  'approval' | 'payment' | 'plan' | 'review' | 'replacement' | 'notice';
export const PRIORITY_STAGE_KEYS = [
  'client_owners_immediate',
  'client_trainer_24h',
  'client_owners_24h',
  'client_owners_48h',
  'trainer_initial',
  'trainer_owners_24h',
] as const;
export type PriorityStageKey = (typeof PRIORITY_STAGE_KEYS)[number];
const priorityStageKeySet = new Set<string>(PRIORITY_STAGE_KEYS);

export type PriorityActivity = {
  assignmentId: string;
  submissionId: string | null;
  stage?: PriorityStageKey;
  readAt?: string | null;
  createdAt?: string;
};
export type PrioritySourceRow = {
  event_key: string;
  workspace_id: string;
  kind: PriorityKind;
  source_ref: string;
  created_at: string;
  due_at: string | null;
  read_at: string | null;
  work_state: 'open';
  activities: PriorityActivity[];
  display?: { title?: string; name?: string | null; href?: string };
};
export type PriorityItem = {
  key: string;
  workspaceId: string;
  kind: PriorityKind;
  sourceRef: string;
  createdAt: string;
  dueAt: string | null;
  readAt: string | null;
  readState: 'read' | 'unread';
  workState: 'open';
  activities: PriorityActivity[];
  display: PrioritySourceRow['display'];
};
export type PriorityPage = {
  items: PriorityItem[];
  nextCursor: string | null;
  totalCount: number;
  unreadCount: number;
};

export function projectPriorityPage(input: {
  rows: unknown;
  nextCursor: unknown;
  unreadCount: unknown;
  totalCount: unknown;
}): PriorityPage {
  if (
    !Array.isArray(input.rows) ||
    (input.nextCursor !== null && typeof input.nextCursor !== 'string') ||
    !Number.isSafeInteger(input.unreadCount) ||
    (input.unreadCount as number) < 0 ||
    !Number.isSafeInteger(input.totalCount) ||
    (input.totalCount as number) < 0
  ) {
    throw new Error('priority_source_unavailable');
  }
  const items = input.rows.map((value): PriorityItem => {
    if (!value || typeof value !== 'object')
      throw new Error('priority_source_unavailable');
    const row = value as PrioritySourceRow;
    if (
      typeof row.event_key !== 'string' ||
      !/^(approval|payment|plan|review|replacement|notice):[a-z0-9:_-]{1,220}$/i.test(
        row.event_key,
      ) ||
      typeof row.workspace_id !== 'string' ||
      typeof row.source_ref !== 'string' ||
      typeof row.created_at !== 'string' ||
      (row.due_at !== null && typeof row.due_at !== 'string') ||
      (row.read_at !== null && typeof row.read_at !== 'string') ||
      ![
        'approval',
        'payment',
        'plan',
        'review',
        'replacement',
        'notice',
      ].includes(row.kind) ||
      !Array.isArray(row.activities) ||
      row.work_state !== 'open'
    )
      throw new Error('priority_source_unavailable');
    return {
      key: row.event_key,
      workspaceId: row.workspace_id,
      kind: row.kind,
      sourceRef: row.source_ref,
      createdAt: row.created_at,
      dueAt: row.due_at,
      readAt: row.read_at,
      readState: row.read_at === null ? 'unread' : 'read',
      workState: 'open',
      activities: row.activities.flatMap((activity) => {
        if (!activity || typeof activity !== 'object') return [];
        const stage = (activity as { stage?: unknown }).stage;
        if (typeof stage !== 'string' || !priorityStageKeySet.has(stage))
          return [];
        return [{ ...activity, stage: stage as PriorityStageKey }];
      }),
      display: row.display,
    };
  });
  return {
    items,
    nextCursor: input.nextCursor as string | null,
    totalCount: input.totalCount as number,
    unreadCount: input.unreadCount as number,
  };
}
