'use client';
/* Small client hooks for the Trainer Portal: external stores instead of setState-in-effect. */
import { useSyncExternalStore } from 'react';
import type { RecentClient } from './model';
import { onRecentChange, recentSnapshot } from './recent';

const noopSubscribe = () => () => {};

/** False during SSR and hydration, true afterwards (for clock-relative fixtures and storage). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

let clockNow = 0;
let timer: number | undefined;
const clockListeners = new Set<() => void>();

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (timer === undefined) {
    clockNow = Date.now();
    timer = window.setInterval(() => {
      clockNow = Date.now();
      clockListeners.forEach((fn) => fn());
    }, 60_000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

/** Minute clock. `serverNow` (ms) is used for SSR/hydration so text matches the server render. */
export function useClock(serverNow: number): number {
  return useSyncExternalStore(
    subscribeClock,
    () => clockNow || serverNow,
    () => serverNow,
  );
}

/** Recent clients for this user + workspace, live across tabs. */
export function useRecentClients(
  userId: string | undefined,
  workspaceId: string,
): RecentClient[] {
  return useSyncExternalStore(
    onRecentChange,
    () => recentSnapshot(userId, workspaceId),
    () => recentSnapshot(undefined, workspaceId),
  );
}
