'use server';

import { requireActor } from '../../../../lib/auth/actor';
import { createSessionClient } from '../../../../lib/supabase/server';
import { isUuid } from '../../../../lib/platform-owner/team';
import { labelledAnswers } from '../../../../lib/workforce/checkin-answers';
import type { TrainerCheckinRow } from '../../../../lib/workforce/types';
import { markRejected } from '../../../../lib/workforce/checkins';
import {
  toBoardRow,
  type BoardRow,
} from '../../../../lib/workforce/checkin-board-model';

export type CheckinDetail =
  | {
      status: 'ok';
      answers: { label: string; value: string; unit?: string }[];
      history: BoardRow[];
    }
  | { status: 'denied' }
  | { status: 'error' };

type Locale = 'en' | 'ar';

export async function loadCheckinDetailAction(input: {
  workspaceId: string;
  clientId: string;
  assignmentId: string;
  locale: Locale;
}): Promise<CheckinDetail> {
  const actor = await requireActor();
  if (
    actor.role !== 'workspace_owner' ||
    !actor.activeWorkspaceIds.includes(input.workspaceId) ||
    !isUuid(input.clientId) ||
    !isUuid(input.assignmentId)
  )
    return { status: 'denied' };
  const client = await createSessionClient();
  if (!client) return { status: 'denied' };

  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const [history, forms] = await Promise.all([
    client.rpc('get_client_checkins', {
      p_workspace_id: input.workspaceId,
      p_client_id: input.clientId,
      p_from: day(-365),
      p_to: day(30),
    }),
    client.rpc('list_client_form_submissions', {
      p_workspace_id: input.workspaceId,
      p_client_id: input.clientId,
    }),
  ]);
  if (history.error)
    return { status: history.error.code === '42501' ? 'denied' : 'error' };
  // Without the version snapshot the answers would be labelled with raw question ids.
  if (forms.error) return { status: 'error' };

  const rows = await markRejected(
    client,
    input.workspaceId,
    (history.data ?? []) as TrainerCheckinRow[],
  );
  if (!rows) return { status: 'error' };
  const current = rows.find((row) => row.assignment_id === input.assignmentId);
  const answers = current?.answer_history.at(-1)?.answers ?? {};
  const snapshot = (
    (forms.data ?? []) as { assignment_id: string; version_snapshot: unknown }[]
  ).find((row) => row.assignment_id === input.assignmentId)?.version_snapshot;

  return {
    status: 'ok',
    answers: labelledAnswers(answers, snapshot, input.locale),
    history: rows
      .filter((row) => row.assignment_id !== input.assignmentId)
      .map(toBoardRow)
      .sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt))
      .slice(0, 8),
  };
}
