'use server';

import { getActor } from '../../lib/auth/actor';
import { isUuid } from '../../lib/client-notes/validation';
import { createSessionClient } from '../../lib/supabase/server';

/** Current answers of one submitted form. read_form_answer authorizes and audits the view. */
export async function readLabSubmission(input: {
  workspaceId: string;
  assignmentId: string;
}): Promise<
  | { status: 'ok'; answers: Record<string, unknown> }
  | { status: 'not_permitted' | 'unavailable' }
> {
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !client ||
    !isUuid(input?.workspaceId) ||
    !isUuid(input.assignmentId)
  )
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
