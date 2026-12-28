import 'server-only';
/**
 * Check-in review (T9-1): the trainer's own assignments from get_trainer_checkins (assignment-scoped
 * by the database; p_limit ≤ 100, so paged). No other trainers' identities are returned to the UI.
 */
import type { Actor } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import type { FollowupStatus, FormStatus } from '../workforce/types';
import type { TrainerCheckinRow } from '../workforce/types';
import { markRejected } from '../workforce/checkins';

export type ReviewRow = {
  assignmentId: string;
  clientId: string;
  clientName: string;
  telegram: string | null;
  scheduledAt: string;
  submittedAt: string | null;
  followupDueAt: string | null;
  followupAt: string | null;
  formStatus: FormStatus;
  followupStatus: FollowupStatus;
  answers: Record<string, unknown> | null;
  /** Why the platform owner did not accept the review, if they did not. */
  rejected?: string | null;
};

export type ReviewData =
  | { status: 'ok'; now: number; rows: ReviewRow[] }
  | { status: 'error'; now: number };

const DAY = 86_400_000;
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function loadTrainerReview(
  actor: Actor,
  workspaceId: string,
): Promise<ReviewData> {
  const now = Date.now();
  const client = await createSessionClient();
  if (!client || actor.role !== 'trainer') return { status: 'error', now };
  const raw: TrainerCheckinRow[] = [];
  for (let offset = 0; offset < 500; offset += 100) {
    const { data, error } = await client.rpc('get_trainer_checkins', {
      p_workspace_id: workspaceId,
      p_from: dayKey(now - 90 * DAY),
      p_to: dayKey(now + 14 * DAY),
      p_limit: 100,
      p_offset: offset,
    });
    if (error || !Array.isArray(data)) return { status: 'error', now };
    const page = await markRejected(
      client,
      workspaceId,
      data as TrainerCheckinRow[],
    );
    if (!page) return { status: 'error', now };
    raw.push(...page);
    if (data.length < 100) break;
  }
  return {
    status: 'ok',
    now,
    rows: raw.map((r) => ({
      assignmentId: r.assignment_id,
      clientId: r.client_id,
      clientName: r.client_name,
      telegram: r.telegram_username,
      scheduledAt: r.scheduled_at,
      submittedAt: r.submitted_at,
      followupDueAt: r.followup_due_at,
      followupAt: r.followup_at,
      formStatus: r.form_status,
      followupStatus: r.followup_status,
      answers: r.answer_history?.at(-1)?.answers ?? null,
      rejected: r.rejected_reason ?? null,
    })),
  };
}
