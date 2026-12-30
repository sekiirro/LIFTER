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

/* Marked in the bell, so whatever else shows what is unopened asks again. Apart from the call above, because Priorities itself
   makes that one after each reading. */
const markListeners = new Set<(workspaceId: string) => void>();

export function subscribeReadMarks(
  listener: (workspaceId: string) => void,
): () => void {
  markListeners.add(listener);
  return () => {
    markListeners.delete(listener);
  };
}

export function readMarksChanged(workspaceId: string): void {
  for (const listener of markListeners) listener(workspaceId);
}
