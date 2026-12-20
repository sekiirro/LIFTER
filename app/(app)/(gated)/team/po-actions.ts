'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getActor } from '../../../../lib/auth/actor';
import {
  isUuid,
  type TeamRoleFilter,
} from '../../../../lib/platform-owner/team';
import {
  searchPlatformTeam,
  type TeamPersonHit,
} from '../../../../lib/platform-owner/team.server';
import { createSessionClient } from '../../../../lib/supabase/server';
import {
  deactivateStaff,
  grantStaffMembership,
  provisionStaff,
  resendStaffSetupEmail,
  requestStaffDeletion,
  revokeStaffMembership,
  type StaffProvisionInput,
} from '../../../../lib/platform-owner/staff.server';

export type WorkspaceHit = { id: string; name: string };
export type { TeamPersonHit };

/** PO people autocomplete across all accessible staff (name, email, role, workspace). */
export async function searchTeamPeopleAction(
  text: string,
  role?: TeamRoleFilter,
  workspace?: string | null,
): Promise<
  { status: 'ok'; items: TeamPersonHit[] } | { status: 'unavailable' }
> {
  const hits = await searchPlatformTeam(text, { role, workspace });
  if (!hits) return { status: 'unavailable' };
  return { status: 'ok', items: hits };
}

/** PO workspace picker for account creation: top matches by name, never the whole list. */
export async function searchWorkspacesAction(
  text: string,
): Promise<{ status: 'ok'; hits: WorkspaceHit[] } | { status: 'unavailable' }> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { status: 'unavailable' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const term = String(text ?? '')
    .slice(0, 80)
    .replace(/[,()"\\%_*]/g, '')
    .trim();
  let q = client.from('workspaces').select('id, name').order('name').limit(8);
  if (term) q = q.ilike('name', `%${term}%`);
  const { data, error } = await q;
  if (error) return { status: 'unavailable' };
  return { status: 'ok', hits: (data ?? []) as WorkspaceHit[] };
}

export type DeactivateResult =
  { ok: true } | { ok: false; code: 'not_permitted' | 'unavailable' };

/**
 * Existing F03 governance op: revokes every active membership of a trainer (their open client
 * assignments end through the existing membership trigger; history stays). PO only, server-checked.
 */
export async function deactivateTrainerAction(
  userId: string,
): Promise<DeactivateResult> {
  if (!isUuid(userId)) return { ok: false, code: 'not_permitted' };
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { ok: false, code: 'unavailable' };
  const { error } = await client.rpc('f3_deactivate_trainer', {
    p_trainer_user_id: userId,
  });
  if (error)
    return {
      ok: false,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  revalidatePath('/team');
  revalidatePath(`/team/${userId}`);
  return { ok: true };
}

export async function provisionStaffAction(input: StaffProvisionInput) {
  let locale = input.locale;
  if (!locale) {
    try {
      const store = await cookies();
      locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
    } catch {
      locale = undefined;
    }
  }
  const result = await provisionStaff({ ...input, locale });
  if (result.ok) {
    revalidatePath('/team');
    revalidatePath(`/team/${result.userId}`);
  }
  return result;
}

export async function grantStaffMembershipAction(
  userId: string,
  workspaceId: string,
  idempotencyKey: string,
) {
  const result = await grantStaffMembership(
    userId,
    workspaceId,
    idempotencyKey,
  );
  if (result.ok) revalidatePath(`/team/${userId}`);
  return result;
}

export async function revokeStaffMembershipAction(
  userId: string,
  workspaceId: string,
) {
  const result = await revokeStaffMembership(userId, workspaceId);
  if (result.ok) revalidatePath(`/team/${userId}`);
  return result;
}

export async function deactivateStaffAction(userId: string) {
  const result = await deactivateStaff(userId);
  if (result.ok) {
    revalidatePath('/team');
    revalidatePath(`/team/${userId}`);
  }
  return result;
}

export async function deleteStaffAction(userId: string) {
  const result = await requestStaffDeletion(userId);
  if (result.ok) {
    revalidatePath('/team');
    revalidatePath(`/team/${userId}`);
  }
  return result;
}

export async function resendStaffSetupEmailAction(userId: string) {
  const result = await resendStaffSetupEmail(userId);
  if (result.ok) revalidatePath(`/team/${userId}`);
  return result;
}
