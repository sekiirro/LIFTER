'use server';

/**
 * TP-BG-16: Nutrition Lab access to one food-replacement request. A server action rather than
 * the approve route because that route accepts HTTPS only; both call
 * approveFoodReplacementRequest, so authorization and rules are identical.
 */
import { getActor } from '../../auth/actor';
import { authorize } from '../../auth/authorize';
import type { NutritionDocumentV1 } from '../../plans/nutrition/types';
import { createSessionClient } from '../../supabase/server';
import { approveFoodReplacementRequest } from './approval';
import type { LabRequest } from './lab-request';
import {
  isUuidV4,
  type ApproveInput,
  type FoodReplacementStatus,
} from './validation';

type Target = { workspaceId: string; planId: string };

async function labSession({ workspaceId, planId }: Target) {
  if (![workspaceId, planId].every((id) => /^[0-9a-f-]{36}$/i.test(id)))
    return null;
  const actor = await getActor();
  if (!actor || !authorize(actor, 'coaching_work', workspaceId)) return null;
  return createSessionClient();
}

/**
 * The open request for this workspace and plan, or null. The lab only opens plans of the
 * client on screen, so a request of another client never matches.
 */
export async function loadLabRequestAction(
  input: Target & { requestId: string },
): Promise<LabRequest | null> {
  if (!isUuidV4(input.requestId)) return null;
  const session = await labSession(input);
  if (!session) return null;
  const { data, error } = await session
    .from('food_replacement_requests')
    .select('id, item_id, request_text, prepared_alternative_id, prepared_kind')
    .eq('id', input.requestId)
    .eq('workspace_id', input.workspaceId)
    .eq('plan_id', input.planId)
    .eq('status', 'open')
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: String(data.id),
    itemId: String(data.item_id),
    text: String(data.request_text),
    draftPrepared:
      typeof data.prepared_alternative_id === 'string' ||
      data.prepared_kind === 'main',
  };
}

export type LabApproveResult = {
  status: FoodReplacementStatus;
  /** The draft the approval wrote, so the open lab can continue from it. */
  draft?: { document: NutritionDocumentV1; version: number };
};

export async function approveLabRequestAction(
  target: Target,
  input: ApproveInput,
): Promise<LabApproveResult> {
  const { status } = await approveFoodReplacementRequest(input);
  if (status !== 'prepared') return { status };
  const session = await labSession(target);
  const draft = await session
    ?.from('plan_drafts')
    .select('content, draft_version')
    .eq('workspace_id', target.workspaceId)
    .eq('plan_id', target.planId)
    .maybeSingle();
  if (!draft?.data) return { status };
  return {
    status,
    draft: {
      document: draft.data.content as NutritionDocumentV1,
      version: Number(draft.data.draft_version),
    },
  };
}
