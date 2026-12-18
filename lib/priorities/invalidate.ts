'use client';

/*
 * Pure client-only invalidation bus for the shared Priorities store (P08W-05).
 * Kept separate from lib/priorities/store.ts so source-resolution components can trigger
 * invalidation without importing server-action modules (safe in client bundles and unit tests).
 */
type Listener = (workspaceId?: string) => void;
const listeners = new Set<Listener>();

export function subscribePrioritiesInvalidation(
  listener: Listener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function invalidatePriorities(workspaceId?: string): void {
  for (const listener of listeners) listener(workspaceId);
}
