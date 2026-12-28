'use client';

/**
 * What waits in the workspace in use, for its frame: the bell, the menu and the cards. It is the same store the
 * Priorities page reads, so marking something read in one place is read in the other. The frame knows only this shape;
 * how the store fetches (everything, or numbers first and items when the bell opens) is decided here alone.
 */
import { useMemo } from 'react';
import { usePriorities, type PrioritiesState } from './store';

export type WaitingTally = {
  unread: number;
  /** Open items by the feed's own kind. */
  kinds: Record<string, number>;
};

export function useWaiting(
  workspaceId: string | undefined,
): PrioritiesState & { tally: WaitingTally | null } {
  const store = usePriorities(workspaceId);
  const { status, items, unreadCount } = store;
  const tally = useMemo((): WaitingTally | null => {
    if (!workspaceId || status !== 'ready') return null;
    const kinds: Record<string, number> = {};
    for (const { kind } of items) kinds[kind] = (kinds[kind] ?? 0) + 1;
    return { unread: unreadCount, kinds };
  }, [workspaceId, status, items, unreadCount]);
  return { ...store, tally };
}
