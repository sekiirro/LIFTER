'use server';

import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { readCheckinConfiguration } from '../../../lib/progress-coaching/checkins/configuration';
import { getActor } from '../../../lib/auth/actor';
import { roleHasCapability } from '../../../lib/auth/capabilities';
import { createPersistedFormsStaffAdapter } from '../../../lib/forms/persisted-staff-adapter';
import type {
  FormsStaffAdapter,
  FormsStaffRole,
  FormsStaffRetireResult,
} from '../../../lib/forms/staff-contracts';
import type {
  MasterIntakeMutationResult,
  MasterIntakeReadResult,
} from '../../../lib/forms/master-intake';
import firstIntake from '../../../lib/forms/master-intake-definition.json';
import { createSessionClient } from '../../../lib/supabase/server';

async function authenticatedAdapter(workspaceId: string): Promise<{
  adapter: FormsStaffAdapter;
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
  role: FormsStaffRole;
} | null> {
  const actor = await getActor();
  if (
    !actor?.role ||
    !roleHasCapability(actor.role, 'author_forms') ||
    (actor.role !== 'platform_owner' &&
      !actor.activeWorkspaceIds.includes(workspaceId))
  )
    return null;

  const client = await createSessionClient();
  if (!client) return null;
  const role: FormsStaffRole =
    actor.role === 'platform_owner'
      ? 'po'
      : actor.role === 'workspace_owner'
        ? 'wo'
        : 'trainer';
  return {
    adapter: createPersistedFormsStaffAdapter(client, workspaceId),
    client,
    role,
  };
}

export async function formsStaffRetire(
  workspaceId: string,
  formId: string,
  requestId?: string,
): Promise<FormsStaffRetireResult> {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'forbidden' };
  const weekly = await readCheckinConfiguration(workspaceId);
  if (weekly.status === 'ok' && weekly.current?.formId === formId)
    return { status: 'weekly_selected' };
  return context.adapter.retire(context.role, formId, requestId);
}

export async function formsRemoveDelivery(
  workspaceId: string,
  formId: string,
  scope: 'all' | 'draft_only' = 'all',
): Promise<
  'deleted' | 'deactivated' | 'not_found' | 'invalid' | 'unavailable'
> {
  if (
    !isUuid(workspaceId) ||
    !isUuid(formId) ||
    (scope !== 'all' && scope !== 'draft_only')
  )
    return 'invalid';

  const actor = await getActor();
  if (!actor || !authorize(actor, 'assign_intake_form', workspaceId))
    return 'unavailable';
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return 'unavailable';

  const { data, error } = await context.client.rpc('remove_form_sending_rule', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_scope: scope,
  });
  if (error) return 'unavailable';
  const status = (data as { status?: string } | null)?.status;
  if (
    status === 'deleted' ||
    status === 'deactivated' ||
    status === 'not_found'
  )
    return status;
  return 'invalid';
}

export async function formsMasterIntakeRead(): Promise<MasterIntakeReadResult> {
  const actor = await getActor();
  if (actor?.role !== 'platform_owner') return { status: 'forbidden' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client.rpc('read_platform_master_intake');
  if (error || !data || typeof data !== 'object')
    return { status: 'unavailable' };
  const payload = data as MasterIntakeReadResult;
  if (payload.status === 'forbidden') return { status: 'forbidden' };
  if (payload.status !== 'ok') return { status: 'unavailable' };
  return payload;
}

/** The first version ever: the approved first form, as a draft to look at and publish. Refused once there is any version. */
export async function formsMasterIntakeStart(
  requestId: string,
): Promise<MasterIntakeMutationResult> {
  return formsMasterIntakeSaveDraft(
    0,
    firstIntake.title.en,
    firstIntake,
    requestId,
  );
}

export async function formsMasterIntakeSaveDraft(
  expectedVersion: number,
  name: string,
  definition: Record<string, unknown>,
  requestId: string,
): Promise<MasterIntakeMutationResult> {
  const actor = await getActor();
  if (actor?.role !== 'platform_owner') return { status: 'forbidden' };
  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 0 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 120 ||
    !definition ||
    typeof definition !== 'object' ||
    !isUuid(requestId)
  ) {
    return { status: 'invalid' };
  }
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client.rpc(
    'save_platform_master_intake_draft',
    {
      p_expected_version: expectedVersion,
      p_name: name.trim(),
      p_definition: definition,
      p_request_id: requestId,
    },
  );
  if (error || !data || typeof data !== 'object')
    return { status: 'unavailable' };
  const status = (data as { status?: string }).status;
  if (status === 'ok') return data as MasterIntakeMutationResult;
  if (
    status === 'forbidden' ||
    status === 'invalid' ||
    status === 'conflict' ||
    status === 'missing'
  ) {
    return { status };
  }
  return { status: 'unavailable' };
}

export async function formsMasterIntakePublish(
  requestId: string,
): Promise<MasterIntakeMutationResult> {
  const actor = await getActor();
  if (actor?.role !== 'platform_owner') return { status: 'forbidden' };
  if (!isUuid(requestId)) return { status: 'invalid' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client.rpc('publish_platform_master_intake', {
    p_request_id: requestId,
  });
  if (error || !data || typeof data !== 'object')
    return { status: 'unavailable' };
  const status = (data as { status?: string }).status;
  if (status === 'ok') return data as MasterIntakeMutationResult;
  if (
    status === 'forbidden' ||
    status === 'invalid' ||
    status === 'conflict' ||
    status === 'missing'
  ) {
    return { status };
  }
  return { status: 'unavailable' };
}
