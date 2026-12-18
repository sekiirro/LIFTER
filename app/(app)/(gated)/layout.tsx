import type { ReactNode } from 'react';
import { requireCachedActor } from '../../../lib/auth/actor';
import { enforceRouteGate, warmRouteGateReads } from '../../../lib/route-gate';

/**
 * S93-PO-20: nested `(gated)` route group inside `app/(app)/layout.tsx` and outside
 * `app/(app)/(gated)/loading.tsx`, so an invalid route gate decision produces HTTP 404
 * while bubbling to `app/(app)/not-found.tsx` inside `WoShell`.
 */
export default async function GatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  // D03-001: gate reads start concurrently with actor resolution (no decision is taken from them).
  void warmRouteGateReads();
  const actor = await requireCachedActor();
  await enforceRouteGate(actor);
  return children;
}
