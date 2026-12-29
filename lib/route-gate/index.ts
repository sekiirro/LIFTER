import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Actor } from '../auth/authorize';
import { roleHasCapability } from '../auth/capabilities';
import { exerciseInput } from '../catalog/exercise-input';
import { normalizeExerciseInput } from '../catalog/schemas';
import { resolveStaffClientContext } from '../client-notes/client-details-context';
import { devWorstCaseItems } from '../registration-approval/dev-worst-case';
import {
  cachedExerciseDetail,
  cachedRegistrationApprovalReview,
  cachedSubscriptionPaymentStatus,
  cachedWorkspaceExists,
  readCachedStaffClientContext,
} from './cached-reads';
import { evaluateRouteGate, type GateNeed } from './rules';
import { isTrainerClosedRoute } from '../trainer-portal/route-policy';

export const GATE_PATH_HEADER = 'x-lifter-pathname';
export const GATE_SEARCH_HEADER = 'x-lifter-search';

/** Resolves one async need using per-request memoized reads; returns true when the page would render (not 404). */
export async function resolveNeed(
  need: GateNeed,
  actor: Actor,
): Promise<boolean> {
  try {
    if (need.kind === 'po-workspace')
      return await cachedWorkspaceExists(need.workspaceId);
    if (need.kind === 'client') {
      if (!actor.role || !roleHasCapability(actor.role, 'coaching_work'))
        return false;
      const context = await readCachedStaffClientContext(need.clientId);
      // A transport/RPC error or absent session stays with the page (error boundary), never a 404.
      if (!context || context.error) return true;
      return !!resolveStaffClientContext(actor, need.clientId, context.data);
    }
    if (need.kind === 'payment') {
      if (!actor.role || !roleHasCapability(actor.role, 'record_payment'))
        return false;
      // F03-001: unknown and foreign payment ids are the same HTTP 404 (no existence leak).
      const status = await cachedSubscriptionPaymentStatus(
        need.workspaceId,
        need.clientId,
        need.subscriptionId,
      );
      return status.status !== 'not_permitted';
    }
    if (need.kind === 'approval') {
      if (
        !actor.role ||
        !roleHasCapability(actor.role, 'approve_registration') ||
        (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
      )
        return false;
      if (
        process.env.NODE_ENV !== 'production' &&
        devWorstCaseItems().some((w) => w.client_id === need.clientId)
      )
        return true;
      const review = await cachedRegistrationApprovalReview(
        need.workspaceId,
        need.clientId,
      );
      if (review.status === 'not_permitted') return false;
      return true;
    }
    const result = await cachedExerciseDetail(
      need.exerciseId,
      need.edit ? '' : need.scope,
      need.edit ? null : need.workspaceId,
    );
    if (result.status === 'not_permitted') return false;
    const row =
      result.status === 'ok' && Array.isArray(result.data)
        ? (result.data[0] as Record<string, unknown> | undefined)
        : undefined;
    if (need.edit) {
      if (
        !row ||
        row.lifecycle_state !== 'active' ||
        row.requested_id !== row.survivor_id
      )
        return false;
    }
    if (row) {
      try {
        normalizeExerciseInput(exerciseInput(row)!);
      } catch {
        return false;
      }
    }
    return true;
  } catch {
    // Unknown failures stay with the page (error boundary), never a silent 404.
    return true;
  }
}

/**
 * Runs in `app/(app)/(gated)/layout.tsx`, i.e. OUTSIDE every `loading.tsx` Suspense boundary
 * and INSIDE `app/(app)/layout.tsx`, so a not-found decision produces HTTP 404 while rendering
 * `app/(app)/not-found.tsx` inside the shell (S93-PO-20). Hard loads only: the layout is
 * preserved on client navigations, where pages keep their own notFound() handling.
 */
export async function enforceRouteGate(actor: Actor): Promise<void> {
  const list = await headers();
  const path = list.get(GATE_PATH_HEADER);
  if (!path) return;

  // Run these role-only denials outside each route's loading.tsx boundary so
  // unauthorized actors receive an actual HTTP 404, including streamed pages.
  if (
    /^\/registration-approvals(?:\/|$)/.test(path) &&
    actor.role !== 'workspace_owner' &&
    actor.role !== 'platform_owner'
  )
    notFound();
  if (path === '/payments' && actor.role === null) notFound();
  if (actor.role === 'trainer') {
    // Trainer Portal Decisions B/C: no registration links, no standalone payments.
    if (isTrainerClosedRoute(path)) notFound();
    return;
  }
  if (actor.role !== 'workspace_owner' && actor.role !== 'platform_owner')
    return;
  const decision = evaluateRouteGate({
    pathname: path,
    search: list.get(GATE_SEARCH_HEADER) ?? '',
    role: actor.role,
    activeWorkspaceIds: actor.activeWorkspaceIds,
  });
  if (decision.status === 'not_found') notFound();
  if (decision.needs.length === 0) return;
  const verdicts = await Promise.all(
    decision.needs.map((need) => resolveNeed(need, actor)),
  );
  if (verdicts.some((ok) => !ok)) notFound();
}

/**
 * D03-001: starts the actor-independent reads the gate will need (client context, approval
 * review) concurrently with actor resolution. The reads are per-request `cache()`d session (RLS)
 * reads, so the later `enforceRouteGate` and the page reuse them. No decision is taken from
 * them here: authorization is still decided by `enforceRouteGate` before any protected render.
 * Never throws.
 */
export async function warmRouteGateReads(): Promise<void> {
  try {
    const list = await headers();
    const pathname = list.get(GATE_PATH_HEADER);
    if (!pathname) return;
    const search = list.get(GATE_SEARCH_HEADER) ?? '';
    const workspace = new URLSearchParams(search).get('workspace') ?? '';
    const decision = evaluateRouteGate({
      pathname,
      search,
      role: 'workspace_owner',
      activeWorkspaceIds: workspace ? [workspace] : [],
    });
    if (decision.status !== 'ok') return;
    await Promise.allSettled(
      decision.needs.map((need) => {
        if (need.kind === 'client')
          return readCachedStaffClientContext(need.clientId);
        if (need.kind === 'payment')
          return cachedSubscriptionPaymentStatus(
            need.workspaceId,
            need.clientId,
            need.subscriptionId,
          );
        if (need.kind === 'approval')
          return cachedRegistrationApprovalReview(
            need.workspaceId,
            need.clientId,
          );
        return Promise.resolve();
      }),
    );
  } catch {
    // Warm-up only; the gate itself decides.
  }
}
