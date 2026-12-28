'use server';

import { revalidatePath } from 'next/cache';
import { getActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import {
  parseReadyAndPublishRequest,
  readyAndPublishPlan,
  type ReadyAndPublishResult,
} from '../../../../lib/plans/ready-and-publish';
import { createSessionClient } from '../../../../lib/supabase/server';
import {
  createClientNote,
  deleteClientNote,
  readClientNotes,
  searchClientNotes,
  setClientNotePin,
  updateClientNote,
} from '../../../../lib/client-notes/service';

const CLIENT_DETAILS_PATH = '/clients/[clientId]';

export async function loadClientNotesAction(input: unknown) {
  return readClientNotes(input);
}

export async function searchClientNotesAction(input: unknown) {
  return searchClientNotes(input);
}

export async function setClientNotePinAction(input: unknown) {
  const result = await setClientNotePin(input);
  if (result.status === 'ok') revalidatePath(CLIENT_DETAILS_PATH, 'page');
  return result;
}

export async function createClientNoteAction(input: unknown) {
  const result = await createClientNote(input);
  if (result.status === 'ok') revalidatePath(CLIENT_DETAILS_PATH, 'page');
  return result;
}

export async function updateClientNoteAction(input: unknown) {
  const result = await updateClientNote(input);
  if (result.status === 'ok') revalidatePath(CLIENT_DETAILS_PATH, 'page');
  return result;
}

export async function deleteClientNoteAction(input: unknown) {
  const result = await deleteClientNote(input);
  if (result.status === 'ok') revalidatePath(CLIENT_DETAILS_PATH, 'page');
  return result;
}

/**
 * F22 US1: staff Ready & Publish through F19 only. The app wall resolves the
 * plan's workspace through the RLS-protected F19 root read and requires
 * `coaching_work` there; F19's RPC re-checks at the database wall.
 */
export async function readyAndPublishPlanAction(
  input: unknown,
): Promise<ReadyAndPublishResult> {
  const request = parseReadyAndPublishRequest(input);
  if (!request) return { status: 'invalid_input' };
  const actor = await getActor();
  if (!actor?.role) return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const root = await client
    .from('plan_roots')
    .select('workspace_id,client_id,plan_kind')
    .eq('id', request.planId)
    .maybeSingle();
  if (root.error) return { status: 'unavailable' };
  if (
    !root.data ||
    typeof root.data.workspace_id !== 'string' ||
    !authorize(actor, 'coaching_work', root.data.workspace_id)
  )
    return { status: 'not_permitted' };
  if (root.data.plan_kind !== 'workout' && root.data.plan_kind !== 'nutrition')
    return { status: 'unavailable' };
  /* A nutrition plan is sent from its own review, where the safety check is. */
  if (root.data.plan_kind === 'nutrition') return { status: 'unavailable' };
  const result = await readyAndPublishPlan(
    client,
    request,
    root.data.plan_kind,
  );
  if (result.status === 'ok') revalidatePath(CLIENT_DETAILS_PATH, 'page');
  return result;
}
