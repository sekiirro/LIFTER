'use server';

import { revalidatePath } from 'next/cache';
import { getActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { isUuid } from '../../../../lib/client-notes/validation';
import {
  mapIntakeSelectionResult,
  type IntakeSelectionStatus,
} from '../../../../lib/forms/intake-selection';
import { createSessionClient } from '../../../../lib/supabase/server';

/** Staff select the intake form for one client; there is no automatic default. */
export async function selectIntakeFormAction(
  workspaceId: string,
  clientId: string,
  formId: string,
  versionNumber: number,
): Promise<IntakeSelectionStatus> {
  if (
    !isUuid(workspaceId) ||
    !isUuid(clientId) ||
    !isUuid(formId) ||
    !Number.isSafeInteger(versionNumber) ||
    versionNumber < 1
  )
    return 'not_found';
  const actor = await getActor();
  if (!actor || !authorize(actor, 'assign_intake_form', workspaceId))
    return 'not_found';
  const client = await createSessionClient();
  if (!client) return 'unavailable';
  const { data, error } = await client.rpc('select_intake_form', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
    p_form_id: formId,
    p_version_number: versionNumber,
  });
  const status = mapIntakeSelectionResult(data, error);
  if (status === 'assigned' || status === 'waiting_for_approval')
    revalidatePath('/clients/[clientId]', 'page');
  return status;
}
