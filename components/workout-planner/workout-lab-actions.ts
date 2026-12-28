'use server';

import { getActor } from '../../lib/auth/actor';
import { authorize } from '../../lib/auth/authorize';
import { isUuid } from '../../lib/client-notes/validation';
import { saveWorkoutPlanDraft } from '../../lib/plans/draft-write';
import { createSessionClient } from '../../lib/supabase/server';
import { parseWorkoutDocumentV1 } from '../../lib/workout-planner/document';

export async function saveWorkoutLabDraft(input: unknown) {
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return client
    ? saveWorkoutPlanDraft(input, { actor, client })
    : { status: 'unavailable' as const };
}

export async function writeWorkoutLabTemplate(input: {
  workspaceId: string;
  templateId?: string;
  version?: number;
  title: string;
  document: unknown;
  operationKey: string;
}) {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !input ||
    !actor ||
    !session ||
    !isUuid(input.workspaceId) ||
    !authorize(actor, 'coaching_work', input.workspaceId)
  )
    return { status: 'not_permitted' as const };
  if (
    !isUuid(input.operationKey) ||
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    input.title.trim().length > 200 ||
    (input.templateId &&
      (!isUuid(input.templateId) ||
        !Number.isSafeInteger(input.version) ||
        input.version! < 1))
  )
    return { status: 'invalid_input' as const };
  let document;
  try {
    document = parseWorkoutDocumentV1(input.document);
  } catch {
    return { status: 'invalid_input' as const };
  }
  const { data, error } = await session.rpc(
    input.templateId
      ? 'version_workout_workspace_template'
      : 'create_workout_workspace_template',
    {
      p_workspace_id: input.workspaceId,
      p_title: input.title.trim(),
      p_document: document,
      p_operation_key: input.operationKey,
      ...(input.templateId
        ? { p_template_id: input.templateId, p_expected_version: input.version }
        : {}),
    },
  );
  if (error?.code === '40001') return { status: 'stale_version' as const };
  if (
    error ||
    !isUuid(data?.template_id) ||
    !Number.isSafeInteger(data?.version)
  )
    return { status: 'unavailable' as const };
  /* The list asks for itself again when it is opened. Refreshing from here would take the editor's own page away under
     the coach, with the address it had before a new template got its own. */
  return {
    status: 'ok' as const,
    id: data.template_id as string,
    version: data.version as number,
  };
}
