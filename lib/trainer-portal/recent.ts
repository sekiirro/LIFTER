/**
 * Recent clients (TP-BG-12 interim): per-device, per-user, per-workspace list in localStorage.
 * Stores only client id + display name the trainer already opened; never health/financial data.
 */
import type { RecentClient } from './model';

const MAX = 6;
const EVENT = 'lifter:tp-recent';

const keyOf = (userId: string, workspaceId: string) =>
  `lifter.tp.recent.${userId}.${workspaceId}`;

export function readRecent(
  userId: string,
  workspaceId: string,
): RecentClient[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(
      window.localStorage.getItem(keyOf(userId, workspaceId)) ?? '[]',
    ) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (entry): entry is RecentClient =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as RecentClient).id === 'string' &&
          typeof (entry as RecentClient).name === 'string',
      )
      .slice(0, MAX);
  } catch {
    return [];
  }
}

export function pushRecent(
  userId: string,
  workspaceId: string,
  client: RecentClient,
): void {
  if (typeof window === 'undefined') return;
  const next = [
    client,
    ...readRecent(userId, workspaceId).filter(
      (entry) => entry.id !== client.id,
    ),
  ].slice(0, MAX);
  try {
    window.localStorage.setItem(
      keyOf(userId, workspaceId),
      JSON.stringify(next),
    );
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* storage full or blocked: recents are a convenience only */
  }
}

export function onRecentChange(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

const EMPTY: RecentClient[] = [];
const snapshotCache = new Map<string, { raw: string; value: RecentClient[] }>();

/** Snapshot for useSyncExternalStore: same array reference until storage changes. */
export function recentSnapshot(
  userId: string | undefined,
  workspaceId: string,
): RecentClient[] {
  if (!userId || typeof window === 'undefined') return EMPTY;
  const key = keyOf(userId, workspaceId);
  const raw = window.localStorage.getItem(key) ?? '[]';
  const cached = snapshotCache.get(key);
  if (cached && cached.raw === raw) return cached.value;
  const value = readRecent(userId, workspaceId);
  snapshotCache.set(key, { raw, value });
  return value;
}
