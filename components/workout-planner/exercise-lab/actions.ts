'use server';

import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';
import { parseWorkoutDocumentV1 } from '../../../lib/workout-planner/document';

type Failure = { status: 'not_permitted' | 'invalid' | 'unavailable' };

async function sessionFor(
  workspaceId: string,
  action: 'coaching_work' | 'read_form_answers',
) {
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !client || !isUuid(workspaceId)) return null;
  const allowed =
    action === 'coaching_work'
      ? authorize(actor, 'coaching_work', workspaceId)
      : true; // read_form_answer / RLS enforce the answer capability.
  return allowed ? client : null;
}

export type PlanLabelInput = {
  workspaceId: string;
  planId: string;
  title: string;
  position: number | null;
  archived: boolean;
  removed: boolean;
};

export async function setLabPlanLabel(
  input: PlanLabelInput,
): Promise<{ status: 'ok' } | Failure> {
  const client = await sessionFor(input.workspaceId, 'coaching_work');
  if (!client) return { status: 'not_permitted' };
  if (!isUuid(input.planId) || input.title.trim().length > 120)
    return { status: 'invalid' };
  const { error } = await client.rpc('set_workout_plan_label', {
    p_workspace_id: input.workspaceId,
    p_plan_id: input.planId,
    p_title: input.title,
    p_position: input.position,
    p_archived: input.archived,
    p_removed: input.removed,
  });
  return error ? { status: 'unavailable' } : { status: 'ok' };
}

export async function createLabPlan(input: {
  workspaceId: string;
  clientId: string;
  title: string;
  document: unknown;
}): Promise<{ status: 'ok'; planId: string } | Failure> {
  const client = await sessionFor(input.workspaceId, 'coaching_work');
  if (!client) return { status: 'not_permitted' };
  let document;
  try {
    document = parseWorkoutDocumentV1(input.document);
  } catch {
    return { status: 'invalid' };
  }
  if (!isUuid(input.clientId)) return { status: 'invalid' };
  const created = await client.rpc('create_plan_draft', {
    p_workspace_id: input.workspaceId,
    p_client_id: input.clientId,
    p_plan_kind: 'workout',
    p_content: document,
    p_operation_key: crypto.randomUUID(),
  });
  if (created.error || !isUuid(created.data)) return { status: 'unavailable' };
  if (input.title.trim())
    await setLabPlanLabel({
      workspaceId: input.workspaceId,
      planId: created.data,
      title: input.title.trim().slice(0, 120),
      position: null,
      archived: false,
      removed: false,
    });
  return { status: 'ok', planId: created.data };
}

/** Current answers of one submitted form. read_form_answer authorizes and audits the view. */
export async function readLabSubmission(input: {
  workspaceId: string;
  assignmentId: string;
}): Promise<{ status: 'ok'; answers: Record<string, unknown> } | Failure> {
  const client = await sessionFor(input.workspaceId, 'read_form_answers');
  if (!client || !isUuid(input.assignmentId))
    return { status: 'not_permitted' };
  const { data, error } = await client.rpc('read_form_answer', {
    p_workspace_id: input.workspaceId,
    p_assignment_id: input.assignmentId,
    p_view: 'current',
  });
  if (error || !data || typeof data !== 'object')
    return { status: 'unavailable' };
  return { status: 'ok', answers: data as Record<string, unknown> };
}
