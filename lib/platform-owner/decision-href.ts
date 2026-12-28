import type { PoPriority } from './priority-types';

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

/** Where each decision is taken, with the workspace and the place already chosen. Used by the Dashboard and Priorities. */
export function decisionHref(
  item: Pick<PoPriority, 'kind' | 'workspaceId' | 'href'>,
  since: string | null,
): string {
  const id = item.workspaceId && encodeURIComponent(item.workspaceId);
  if (!id) return item.href;
  switch (item.kind) {
    case 'capacity':
      return `/workspaces/${id}?section=capacity`;
    case 'overdue':
      return `/payments?workspace=${id}&status=overdue`;
    case 'fx_pending':
      // Reports open on a month: the one the longest wait is in.
      return `/reports?workspace=${id}${since ? `&month=${cairoDay.format(new Date(since)).slice(0, 7)}` : ''}`;
    default:
      return item.href;
  }
}
