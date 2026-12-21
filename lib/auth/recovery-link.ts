import 'server-only';
import { createAdminClient } from '../supabase/admin';
import { createSessionClient } from '../supabase/server';
import { isSecureUrl, readServerEnv } from '../supabase/env';
import { getActor } from './actor';
import { authorize } from './authorize';
import { buildStaffResetRedirectTo } from './staff-reset';
import { mapRpcError, type RecoveryLinkResult } from './results';

export type RecoveryEmailResult = {
  status: 'ok' | 'denied' | 'rate_limited' | 'unavailable';
};

export async function sendStaffInvitationEmail(
  targetUserId: string,
  locale?: 'ar' | 'en',
): Promise<RecoveryEmailResult> {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      targetUserId,
    )
  )
    return { status: 'denied' };
  try {
    const env = readServerEnv();
    const actor = await getActor();
    const admin = createAdminClient();
    if (!env) return { status: 'unavailable' };
    if (!actor || actor.role !== 'platform_owner') return { status: 'denied' };
    if (!admin) return { status: 'unavailable' };
    const user = await admin.auth.admin.getUserById(targetUserId);
    if (user.error || !user.data.user?.email) return { status: 'unavailable' };
    const resolvedLocale =
      locale ?? (user.data.user.user_metadata?.locale === 'ar' ? 'ar' : 'en');
    if (user.data.user.email_confirmed_at)
      return sendRecoveryEmail(targetUserId, resolvedLocale);
    const sent = await admin.auth.admin.inviteUserByEmail(
      user.data.user.email,
      {
        redirectTo: buildStaffResetRedirectTo(env.appOrigin, resolvedLocale),
        data: { locale: resolvedLocale },
      },
    );
    return sent.error ? { status: 'unavailable' } : { status: 'ok' };
  } catch {
    return { status: 'unavailable' };
  }
}

export function buildRecoveryUrl(origin: string, tokenHash: string): string {
  if (!isSecureUrl(origin)) throw new Error('invalid_origin');
  const url = new URL('/auth/recovery', origin);
  url.searchParams.set('token_hash', tokenHash);
  url.searchParams.set('type', 'recovery');
  return url.toString();
}

/**
 * Recovery for a client record: the database returns the sign-in user id only to a
 * caller allowed to issue this client's link, then the normal issuance runs.
 */
export async function generateClientRecoveryLink(
  workspaceId: string,
  clientId: string,
): Promise<RecoveryLinkResult> {
  try {
    const actor = await getActor();
    if (!actor || !authorize(actor, 'generate_recovery_link', workspaceId))
      return { status: 'denied' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const target = await client.rpc('recovery_link_authorize_client', {
      p_workspace_id: workspaceId,
      p_client_id: clientId,
    });
    if (target.error) return { status: mapRpcError(target.error) };
    if (typeof target.data !== 'string') return { status: 'unavailable' };
    return await generateRecoveryLink(target.data);
  } catch {
    return { status: 'unavailable' };
  }
}

export async function generateRecoveryLink(
  targetUserId: string,
): Promise<RecoveryLinkResult> {
  if (
    typeof targetUserId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      targetUserId,
    )
  )
    return { status: 'denied' };
  try {
    const env = readServerEnv();
    if (!env) return { status: 'unavailable' };
    // Actions return a generic denial instead of requireActor's page redirect.
    const actor = await getActor();
    if (!actor) return { status: 'denied' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const allowed = await client.rpc('recovery_link_authorize', {
      target: targetUserId,
    });
    if (allowed.error) return { status: mapRpcError(allowed.error) };
    if (typeof allowed.data !== 'string') return { status: 'unavailable' };
    if (!authorize(actor, 'generate_recovery_link', allowed.data))
      return { status: 'denied' };
    const admin = createAdminClient();
    if (!admin) return { status: 'unavailable' };
    const user = await admin.auth.admin.getUserById(targetUserId);
    if (user.error || !user.data.user?.email) return { status: 'unavailable' };
    const generated = await admin.auth.admin.generateLink({
      type: 'recovery',
      email: user.data.user.email,
    });
    if (generated.error || !generated.data.properties?.hashed_token)
      return { status: 'unavailable' };
    const recorded = await client.rpc('recovery_link_record', {
      target: targetUserId,
    });
    if (recorded.error) return { status: mapRpcError(recorded.error) };
    if (!recorded.data) return { status: 'unavailable' };
    return {
      status: 'ok',
      link: buildRecoveryUrl(
        env.appOrigin,
        generated.data.properties.hashed_token,
      ),
    };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Issues and emails a recovery link through Supabase Auth. The caller never receives the link;
 * issuance uses the same PO/workspace authorization and audit/rate-limit record as manual links.
 */
export async function sendRecoveryEmail(
  targetUserId: string,
  locale: 'ar' | 'en' = 'en',
): Promise<RecoveryEmailResult> {
  if (
    typeof targetUserId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      targetUserId,
    )
  )
    return { status: 'denied' };
  try {
    const env = readServerEnv();
    const actor = await getActor();
    if (!env) return { status: 'unavailable' };
    if (!actor) return { status: 'denied' };
    const client = await createSessionClient();
    const admin = createAdminClient();
    if (!client || !admin) return { status: 'unavailable' };
    let workspaceId: string;
    if (actor.role === 'platform_owner') {
      const recorded = await client.rpc('po_staff_recovery_record', {
        p_target_user_id: targetUserId,
      });
      if (recorded.error) return { status: mapRpcError(recorded.error) };
      const data = recorded.data as {
        status?: string;
        workspace_id?: string;
      } | null;
      if (data?.status !== 'ok' || typeof data.workspace_id !== 'string')
        return { status: 'denied' };
      workspaceId = data.workspace_id;
    } else {
      const allowed = await client.rpc('recovery_link_authorize', {
        target: targetUserId,
      });
      if (allowed.error) return { status: mapRpcError(allowed.error) };
      if (typeof allowed.data !== 'string') return { status: 'unavailable' };
      workspaceId = allowed.data;
      const recorded = await client.rpc('recovery_link_record', {
        target: targetUserId,
      });
      if (recorded.error) return { status: mapRpcError(recorded.error) };
      if (!recorded.data) return { status: 'unavailable' };
    }
    if (!authorize(actor, 'generate_recovery_link', workspaceId))
      return { status: 'denied' };
    const user = await admin.auth.admin.getUserById(targetUserId);
    if (user.error || !user.data.user?.email) return { status: 'unavailable' };
    const sent = await client.auth.resetPasswordForEmail(user.data.user.email, {
      redirectTo: buildStaffResetRedirectTo(env.appOrigin, locale),
    });
    return sent.error ? { status: 'unavailable' } : { status: 'ok' };
  } catch {
    return { status: 'unavailable' };
  }
}
