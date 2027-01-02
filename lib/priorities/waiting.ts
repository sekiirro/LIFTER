'use client';

/**
 * What waits in the workspace in use, for its frame: the bell, the menu and the cards. It is the same store the
 * Priorities page reads, so marking something read in one place is read in the other. At rest only the numbers are
 * asked for (W03, DATA-LOADING-STANDARD); the items come when somebody opens the bell or the search.
 */
import { useEffect, useMemo, useState } from 'react';
import { readPrioritiesAction } from './actions';
import type { PriorityItem } from './contract';
import {
  usePriorities,
  type PrioritiesState,
  type PrioritiesStatus,
} from './store';

export type WaitingTally = {
  unread: number;
  /** Open items by the feed's own kind. */
  kinds: Record<string, number>;
  /** What waits for the owner personally, by the same kinds: Home's rule, counted by the database. */
  yours?: Record<string, number>;
};

export function useWaiting(
  workspaceId: string | undefined,
  open: boolean,
): PrioritiesState & { tally: WaitingTally | null } {
  const store = usePriorities(workspaceId, { mode: 'count' });
  /* Beside the count, not instead of it: the numbers stay while the items come and go. */
  usePriorities(open ? workspaceId : undefined, { mode: 'full' });
  const { kindCounts, ownerKindCounts, unreadCount, countsFailed, query } =
    store;
  const known = Object.keys(kindCounts).length > 0;
  const tally = useMemo(
    () =>
      known
        ? {
            unread: unreadCount,
            kinds: kindCounts,
            ...(ownerKindCounts ? { yours: ownerKindCounts } : {}),
          }
        : null,
    [known, unreadCount, kindCounts, ownerKindCounts],
  );
  /* The page may have narrowed the shared list; the bell always shows the latest of everything. */
  const narrowed = !!(query.unreadOnly || query.kind || query.search);
  const latest = useLatest(open && narrowed ? workspaceId : undefined);
  const atRest: PrioritiesStatus = known
    ? 'ready'
    : countsFailed
      ? 'error'
      : 'loading';
  return {
    ...store,
    ...(open && narrowed ? latest : { status: open ? store.status : atRest }),
    stale: store.stale || (known && countsFailed),
    tally,
  };
}

function useLatest(workspaceId: string | undefined): {
  status: PrioritiesStatus;
  items: PriorityItem[];
} {
  const [got, setGot] = useState<{
    ws: string;
    items: PriorityItem[] | null;
  } | null>(null);
  useEffect(() => {
    if (!workspaceId) return;
    let live = true;
    const take = (items: PriorityItem[] | null) =>
      live && setGot({ ws: workspaceId, items });
    readPrioritiesAction({ workspaceId, cursor: null, pageSize: 50 }).then(
      (r) => take(r.status === 'ok' ? r.page.items : null),
      () => take(null),
    );
    return () => {
      live = false;
    };
  }, [workspaceId]);
  const mine = got?.ws === workspaceId ? got : null;
  return {
    status: !mine ? 'loading' : mine.items ? 'ready' : 'error',
    items: mine?.items ?? [],
  };
}
