/**
 * Scoped command palette recents storage.
 *
 * Security / privacy (SOL-01):
 * - Keyed by authenticated userId AND active workspaceId.
 * - Never stores raw client names in localStorage; stores only canonical IDs
 *   (page:<id>, action:<id>, or client:<uuid>) so page/action titles are localized
 *   at render time and client IDs are revalidated server-side before displaying names.
 * - Always purges the legacy origin-wide key (`lifter.shell.palette-recent.v1`).
 * - Evicted on sign-out (all users/workspaces) and on workspace switch.
 */

export const LEGACY_RECENT_KEY = 'lifter.shell.palette-recent.v1';
export const RECENT_KEY_PREFIX = 'lifter.shell.palette-recent.v2:';

export type StoredRecent =
  | { id: string; group: 'pages' | 'actions' }
  | { id: string; group: 'clients'; clientId: string; workspaceId: string };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function paletteRecentStorageKey(
  userId: string,
  workspaceId: string,
): string {
  return `${RECENT_KEY_PREFIX}${userId}:${workspaceId}`;
}

function purgeLegacyKey(storage: Storage) {
  try {
    storage.removeItem(LEGACY_RECENT_KEY);
  } catch {
    // Storage unavailable.
  }
}

export function readScopedRecents(
  userId?: string,
  workspaceId?: string,
  storage: Storage | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
): StoredRecent[] {
  if (!storage) return [];
  purgeLegacyKey(storage);
  if (!userId || !workspaceId) return [];
  try {
    const raw = storage.getItem(paletteRecentStorageKey(userId, workspaceId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: StoredRecent[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (
        (rec.group === 'pages' || rec.group === 'actions') &&
        typeof rec.id === 'string' &&
        (rec.id.startsWith('page:') || rec.id.startsWith('action:'))
      ) {
        out.push({ id: rec.id, group: rec.group });
      } else if (
        rec.group === 'clients' &&
        typeof rec.id === 'string' &&
        typeof rec.clientId === 'string' &&
        UUID_RE.test(rec.clientId) &&
        rec.workspaceId === workspaceId
      ) {
        out.push({
          id: `client:${rec.clientId}`,
          group: 'clients',
          clientId: rec.clientId,
          workspaceId,
        });
      }
      if (out.length >= 5) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function writeScopedRecent(
  userId: string | undefined,
  workspaceId: string | undefined,
  entry: StoredRecent,
  storage: Storage | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
): void {
  if (!storage) return;
  purgeLegacyKey(storage);
  if (!userId || !workspaceId) return;
  if (entry.group === 'clients' && entry.workspaceId !== workspaceId) return;
  try {
    const existing = readScopedRecents(userId, workspaceId, storage);
    const next = [
      entry,
      ...existing.filter((item) => item.id !== entry.id),
    ].slice(0, 5);
    storage.setItem(
      paletteRecentStorageKey(userId, workspaceId),
      JSON.stringify(next),
    );
  } catch {
    // Storage unavailable.
  }
}

export function clearWorkspacePaletteRecents(
  userId?: string,
  workspaceId?: string,
  storage: Storage | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
): void {
  if (!storage) return;
  purgeLegacyKey(storage);
  if (!userId || !workspaceId) return;
  try {
    storage.removeItem(paletteRecentStorageKey(userId, workspaceId));
  } catch {
    // Storage unavailable.
  }
}

export function clearAllPaletteRecents(
  storage: Storage | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
): void {
  if (!storage) return;
  purgeLegacyKey(storage);
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (
        key &&
        (key === LEGACY_RECENT_KEY || key.startsWith(RECENT_KEY_PREFIX))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Storage unavailable.
  }
}
