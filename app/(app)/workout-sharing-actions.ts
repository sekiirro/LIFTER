'use server';

/** Sending a workout template to other workspaces. Only the platform owner; the database checks it again in every call. */
import { getActor } from '../../lib/auth/actor';
import { isUuid } from '../../lib/client-notes/validation';
import { createSessionClient } from '../../lib/supabase/server';
import {
  troubleFrom,
  workoutSharingFrom,
  type Trouble,
  type WorkoutSharing,
} from '../../lib/workout-templates/sharing';

async function owner() {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return actor?.role === 'platform_owner' && session ? session : null;
}

export async function readWorkoutSharing(input: {
  workspaceId: string;
  templateId: string;
}): Promise<WorkoutSharing | 'denied' | 'gone' | 'failed'> {
  if (!isUuid(input?.workspaceId) || !isUuid(input.templateId)) return 'gone';
  const session = await owner();
  if (!session) return 'denied';
  const { data, error } = await session.rpc('po_workout_sharing', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
  });
  if (error) return error.code === '42501' ? 'denied' : 'failed';
  if ((data as { status?: string } | null)?.status === 'not_found')
    return 'gone';
  return workoutSharingFrom(data) ?? 'failed';
}

export type WorkoutShared =
  | { status: 'ok'; sent: string[]; left: number }
  | { status: 'unsafe'; trouble: Trouble | null }
  | {
      status: 'stale' | 'places' | 'denied' | 'title' | 'archived' | 'failed';
    };
/** All the chosen workspaces get their copy, or none does. The same key sent again gives the same answer. */
export async function shareWorkoutTemplate(input: {
  workspaceId: string;
  templateId: string;
  version: number;
  title: string;
  /** Every open workspace that never got one; `to` are the ones that were shown. */ first: boolean;
  to: string[];
  operationKey: string;
}): Promise<WorkoutShared> {
  if (
    !isUuid(input?.workspaceId) ||
    !isUuid(input.templateId) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1 ||
    typeof input.title !== 'string' ||
    typeof input.first !== 'boolean' ||
    !Array.isArray(input.to) ||
    !input.to.length ||
    input.to.length > 2000 ||
    !input.to.every(isUuid)
  )
    return { status: 'failed' };
  const session = await owner();
  if (!session) return { status: 'denied' };
  const { data, error } = await session.rpc('po_share_workout_template', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
    p_expected_version: input.version,
    p_title: input.title.slice(0, 201),
    p_first: input.first,
    p_workspaces: input.to,
    p_operation_key: input.operationKey,
  });
  if (error) {
    if (error.message.includes('unsafe_workout_template_title'))
      return { status: 'title' };
    if (error.message.includes('unsafe_workout_template')) {
      let why: unknown = null;
      try {
        why = JSON.parse(error.details ?? 'null');
      } catch {}
      return { status: 'unsafe', trouble: troubleFrom(why) };
    }
    return {
      status: error.message.includes('stale_version')
        ? 'stale'
        : error.message.includes('stale_places')
          ? 'places'
          : error.code === '55000'
            ? 'archived'
            : error.code === '42501'
              ? 'denied'
              : 'failed',
    };
  }
  const places = (data as { places?: unknown } | null)?.places;
  if (!Array.isArray(places)) return { status: 'failed' };
  const sent = (places as { id: string; state: string }[])
    .filter((p) => p.state === 'sent')
    .map((p) => p.id);
  return { status: 'ok', sent, left: input.to.length - sent.length };
}
