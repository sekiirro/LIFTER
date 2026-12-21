'use server';

import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import {
  configureCheckinForm,
  readCheckinConfiguration,
} from '../../../lib/progress-coaching/checkins/configuration';
import {
  deliveryAudiences,
  deliveryTriggers,
  validDeliveryTiming,
  type DeliveryRuleInput,
} from '../../../lib/forms/studio-delivery';
import { getActor } from '../../../lib/auth/actor';
import { roleHasCapability } from '../../../lib/auth/capabilities';
import { createPersistedFormsStaffAdapter } from '../../../lib/forms/persisted-staff-adapter';
import type {
  FormsStaffAdapter,
  FormsStaffRole,
  FormsStaffResult,
  FormsStaffRetireResult,
  FormsStaffSelectionResult,
  StaffFormDraft,
} from '../../../lib/forms/staff-contracts';
import {
  createFormsSendingRulesReader,
  type FormsSendingRulesResult,
} from '../../../lib/forms/sending-rules-reader';
import type {
  StudioVersionHistory,
  StudioVersion,
} from '../../../lib/forms/studio-versions';
import type {
  MasterIntakeMutationResult,
  MasterIntakeReadResult,
} from '../../../lib/forms/master-intake';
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

export async function formsStaffLoad(workspaceId: string) {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) throw new Error('Workspace forms are unavailable');
  return context.adapter.load();
}

export async function formsStaffSaveDraft(
  workspaceId: string,
  form: StaffFormDraft,
  requestId?: string,
): Promise<FormsStaffResult> {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'forbidden' };
  return context.adapter.saveDraft(context.role, form, requestId);
}

export async function formsStaffPublish(
  workspaceId: string,
  formId: string,
  requestId?: string,
): Promise<FormsStaffResult> {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'forbidden' };
  return context.adapter.publish(context.role, formId, requestId);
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

export async function formsStaffCopy(
  workspaceId: string,
  formId: string,
  requestId?: string,
): Promise<FormsStaffResult> {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'forbidden' };
  return context.adapter.copy(context.role, formId, requestId);
}

export async function formsStaffSelectDefault(
  workspaceId: string,
  formId: string,
): Promise<FormsStaffSelectionResult> {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'forbidden' };
  return context.adapter.selectDefaultOnboardingForm(context.role, formId);
}

/** Read seam for persisted sending rules (FR-042). The database RPC owns authorization; denial is `not_found`. */
export async function formsSendingRulesRead(
  workspaceId: string,
): Promise<FormsSendingRulesResult> {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'not_found' };
  return createFormsSendingRulesReader(context.client).read(workspaceId);
}

export async function formsStaffPublishedColor(workspaceId: string) {
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return null;
  const { data, error } = await context.client.rpc('branding_current_read', {
    workspace_id: workspaceId,
  });
  if (error || !data || typeof data !== 'object' || !('color' in data))
    return null;
  return typeof data.color === 'string' ? data.color : null;
}

export async function formsWeeklyConfiguration(workspaceId: string) {
  return readCheckinConfiguration(workspaceId);
}

export async function formsConfigureWeekly(input: {
  workspaceId: string;
  formId: string;
  versionNumber: number;
}) {
  return configureCheckinForm(input);
}

export async function formsConfigureDelivery(
  workspaceId: string,
  input: DeliveryRuleInput,
): Promise<'configured' | 'invalid' | 'unavailable'> {
  if (
    !isUuid(workspaceId) ||
    !input ||
    !isUuid(input.formId) ||
    !Number.isSafeInteger(input.versionNumber) ||
    input.versionNumber < 1 ||
    !deliveryAudiences.includes(input.audience) ||
    !deliveryTriggers.includes(input.trigger) ||
    !Array.isArray(input.clientIds) ||
    !input.clientIds.every(isUuid) ||
    (input.audience === 'specific_clients') !== input.clientIds.length > 0 ||
    !validDeliveryTiming(input)
  )
    return 'invalid';

  const actor = await getActor();
  if (!actor || !authorize(actor, 'assign_intake_form', workspaceId))
    return 'unavailable';
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return 'unavailable';

  const [snapshot, weekly, delivery] = await Promise.all([
    context.adapter.load(),
    readCheckinConfiguration(workspaceId),
    createFormsSendingRulesReader(context.client).read(workspaceId),
  ]);
  if (weekly.status !== 'ok' || delivery.status !== 'ok') return 'unavailable';
  if (weekly.current?.formId === input.formId) return 'invalid';
  const form = snapshot.forms.find(({ id }) => id === input.formId);
  const existing = delivery.rules.policies.find(
    ({ formId }) => formId === input.formId,
  );
  if (!form || form.status === 'retired') return 'invalid';
  const isOnboarding = snapshot.defaultOnboardingFormId === input.formId;
  if (
    isOnboarding &&
    (input.trigger !== 'onboarding' ||
      input.audience !== 'new_clients' ||
      input.deadlineDays !== 3)
  )
    return 'invalid';

  const timingPayload = {
    client_deadline_days: input.deadlineDays,
    ...(input.trigger === 'recurring'
      ? {
          recurrence_interval_days: input.intervalDays,
          recurrence_starts_on: input.startsOn,
        }
      : {}),
  };
  const uniqueClients = [...new Set(input.clientIds)];

  if (form.status === 'draft') {
    const { data, error } = await context.client.rpc(
      'configure_form_draft_sending_rule',
      {
        p_workspace_id: workspaceId,
        p_form_id: input.formId,
        p_draft_revision: form.revision,
        p_audience_kind: input.audience,
        p_specific_client_ids: uniqueClients,
        p_trigger_kind: input.trigger,
        p_timing: timingPayload,
        p_stop_conditions: { frozen: true, inactive: true },
      },
    );
    if (error) return 'unavailable';
    return data?.status === 'configured' ? 'configured' : 'invalid';
  }

  if (
    !(form.status === 'published' && form.revision === input.versionNumber) &&
    existing?.versionNumber !== input.versionNumber
  )
    return 'invalid';

  const { data, error } = await context.client.rpc(
    'configure_intake_assignment_policy',
    {
      p_workspace_id: workspaceId,
      p_form_id: input.formId,
      p_version_number: input.versionNumber,
      p_audience_kind: input.audience,
      p_specific_client_ids: uniqueClients,
      p_trigger_kind: input.trigger,
      p_timing: timingPayload,
      p_stop_conditions: { frozen: true, inactive: true },
    },
  );
  if (error) return 'unavailable';
  if (data?.status === 'configured') {
    await context.client.rpc('activate_configured_form_sending_rule', {
      p_workspace_id: workspaceId,
      p_form_id: input.formId,
    });
    return 'configured';
  }
  return 'invalid';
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

export async function formsReadVersions(
  workspaceId: string,
  formId: string,
  version?: number,
): Promise<StudioVersionHistory> {
  if (
    !isUuid(workspaceId) ||
    !isUuid(formId) ||
    (version !== undefined && (!Number.isSafeInteger(version) || version < 1))
  )
    return { status: 'unavailable' };
  const context = await authenticatedAdapter(workspaceId);
  if (!context) return { status: 'unavailable' };
  const { data, error } = await context.client.rpc(
    'read_forms_studio_versions',
    {
      p_workspace_id: workspaceId,
      p_form_id: formId,
      p_version_number: version ?? null,
    },
  );
  const result = data as {
    status?: string;
    versions?: StudioVersion[];
    definition?: Pick<
      StaffFormDraft,
      'title' | 'sections' | 'questions' | 'deadlineDays'
    > | null;
  } | null;
  if (error || result?.status !== 'ok' || !Array.isArray(result.versions))
    return { status: 'unavailable' };
  const definition = result.definition;
  return {
    status: 'ok',
    versions: result.versions,
    snapshot:
      version !== undefined && definition
        ? {
            ...definition,
            id: formId,
            status: 'published',
            revision: version,
          }
        : null,
  };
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
