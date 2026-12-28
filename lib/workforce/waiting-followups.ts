import { hrefFor } from '../platform-owner/performance';

/** Where the platform owner answers the follow-ups of a month that was closed while they waited ('YYYY-MM'). */
export function waitingFollowupsHref(workspaceId: string, month: string) {
  return hrefFor({ ws: workspaceId, month, sheet: 'you' });
}
