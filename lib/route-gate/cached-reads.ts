import 'server-only';
import { cache } from 'react';
import {
  readRegistrationApprovalReview,
  readSubscriptionPaymentStatus,
} from '../registration-approval/read';
import { createSessionClient } from '../supabase/server';
export { cachedExerciseDetail } from './cached-catalog';

/** Per-request memoized workspace existence check shared by the route gate and pages. */
export const cachedWorkspaceCheck = cache(async (id: string) => {
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' as const };
  const result = await client
    .from('workspaces')
    .select('id')
    .eq('id', id)
    .maybeSingle();
  if (result.error) return { status: 'unavailable' as const };
  return { status: 'ok' as const, exists: result.data?.id === id };
});

export const cachedWorkspaceExists = cache(async (id: string) => {
  try {
    const result = await cachedWorkspaceCheck(id);
    return result.status === 'ok' && result.exists;
  } catch {
    return false;
  }
});

/** Per-request memoized approval review RPC shared by the route gate and approval review page. */
export const cachedRegistrationApprovalReview = cache(
  (workspaceId: string, clientId: string) =>
    readRegistrationApprovalReview({ workspaceId, clientId }),
);

/** Per-request memoized client context RPC shared by the route gate and the client record page. */
export const readCachedStaffClientContext = cache(async (clientId: string) => {
  const session = await createSessionClient();
  if (!session) return null;
  return session.rpc('client_notes_client_context', {
    p_client_id: clientId,
  });
});

/** Per-request memoized payment status read shared by the route gate and the payment detail page. */
export const cachedSubscriptionPaymentStatus = cache(
  (workspaceId: string, clientId: string, subscriptionId: string) =>
    readSubscriptionPaymentStatus({ workspaceId, clientId, subscriptionId }),
);
