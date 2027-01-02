'use server';

/**
 * Changing the main food for a client's request: what the coach is shown, and preparing the draft.
 * Neither publishes.
 */
import { readNutritionTemplateFoods } from '../../../components/plans/nutrition/nutrition-lab-reader';
import { getActor } from '../../auth/actor';
import { authorize } from '../../auth/authorize';
import { buildFoodIndex, foodsFromEntries } from '../../nutrition-lab/foods';
import type { Doc } from '../../nutrition-lab/ops';
import { computeTotals } from '../../nutrition-lab/totals';
import type { LabFood, Macros } from '../../nutrition-lab/types';
import type { NutritionItem } from '../../plans/nutrition/types';
import { createSessionClient } from '../../supabase/server';
import { staffRequestSession } from './lifecycle';
import {
  findDraftItem,
  mapMainFoodResult,
  otherChanges,
  parseMainFoodInput,
  rowPrepared,
  type MainFoodInput,
  type MainFoodResult,
  type OtherChange,
  type PreparedDetail,
} from './main-food';
import { isUuidV4 } from './validation';

export type MainFoodView = {
  request: {
    id: string;
    planId: string;
    itemId: string;
    text: string;
    createdAt: string;
  };
  draftVersion: number;
  publishedVersion: number;
  day: { index: number; name: { ar: string; en: string } | null };
  meal: { id: string; name: { ar: string; en: string } };
  /** The options are inside each item. */
  item: { published: NutritionItem | null; draft: NutritionItem };
  foods: LabFood[];
  /** `incomplete`: a food of the day could not be read, so the numbers are low. */
  dayTotals: { all: Macros; rest: Macros | null; incomplete: boolean };
  otherChanges: OtherChange[];
  prepared: PreparedDetail | null;
};

export type LoadMainFoodResult =
  | ({ status: 'ok' } & MainFoodView)
  | { status: 'denied' | 'not_open' | 'target_missing' | 'unavailable' };

export async function loadMainFoodAction({
  workspaceId,
  requestId,
}: {
  workspaceId: string;
  requestId: string;
}): Promise<LoadMainFoodResult> {
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId) || !isUuidV4(requestId))
    return { status: 'denied' };
  const actor = await getActor();
  if (!actor || !authorize(actor, 'coaching_work', workspaceId))
    return { status: 'denied' };
  const session = await createSessionClient();
  if (!session) return { status: 'unavailable' };

  const request = await session
    .from('food_replacement_requests')
    .select(
      'id, plan_id, item_id, request_text, status, created_at, prepared_alternative_id, prepared_kind',
    )
    .eq('workspace_id', workspaceId)
    .eq('id', requestId)
    .maybeSingle();
  if (request.error) return { status: 'unavailable' };
  const row = request.data;
  if (!row) return { status: 'denied' };
  if (row.status !== 'open') return { status: 'not_open' };

  const [draft, revision, change] = await Promise.all([
    session
      .from('plan_drafts')
      .select('content, draft_version')
      .eq('workspace_id', workspaceId)
      .eq('plan_id', row.plan_id)
      .maybeSingle(),
    session
      .from('plan_revisions')
      .select('id, revision_number')
      .eq('workspace_id', workspaceId)
      .eq('plan_id', row.plan_id)
      .order('revision_number', { ascending: false })
      .limit(1)
      .maybeSingle(),
    session
      .from('food_request_main_changes')
      .select(
        'before_item, after_item, food_id, food_version, quantity, outgoing',
      )
      .eq('workspace_id', workspaceId)
      .eq('request_id', requestId)
      .maybeSingle(),
  ]);
  if (draft.error || revision.error || change.error)
    return { status: 'unavailable' };
  if (!draft.data || !revision.data) return { status: 'unavailable' };
  const content = await session
    .from('nutrition_plan_version_contents')
    .select('document')
    .eq('workspace_id', workspaceId)
    .eq('revision_id', revision.data.id)
    .maybeSingle();
  if (content.error || !content.data) return { status: 'unavailable' };

  const draftDoc = draft.data.content as Doc;
  const publishedDoc = content.data.document as Doc;
  const found = findDraftItem(draftDoc, row.item_id);
  if (!found) return { status: 'target_missing' };
  const published = findDraftItem(publishedDoc, row.item_id)?.item ?? null;

  // Only the foods of this day and of the item as it was: the reader asks for every one it is given.
  const items = [
    ...found.day.meals.flatMap((meal) => meal.items),
    ...(published ? [published] : []),
    ...(change.data ? [change.data.before_item as NutritionItem] : []),
  ];
  const entries = await readNutritionTemplateFoods([
    {
      ...draftDoc,
      structure: 'single_day',
      meals: [{ ...found.meal, items }],
    },
  ]);
  if (!entries) return { status: 'unavailable' };
  const foods = foodsFromEntries(entries);
  const totals = computeTotals(draftDoc, buildFoodIndex(foods));
  const day = totals.days[found.day.index];
  if (!day) return { status: 'unavailable' };

  const state = rowPrepared(row, draftDoc, change.data?.after_item);
  const added = found.item.alternatives.find(
    (alt) => alt.id === row.prepared_alternative_id,
  );
  const prepared: PreparedDetail | null = !state
    ? null
    : state.kind === 'main' && change.data
      ? {
          ...state,
          food: {
            foodId: change.data.food_id,
            foodVersion: change.data.food_version,
            quantity: change.data.quantity,
          },
          outgoing: change.data.outgoing,
          before: change.data.before_item as NutritionItem,
        }
      : {
          ...state,
          food: added
            ? {
                foodId: added.foodId,
                foodVersion: added.foodVersion,
                quantity: added.quantity,
              }
            : null,
          outgoing: null,
          before: null,
        };

  return {
    status: 'ok',
    request: {
      id: row.id,
      planId: row.plan_id,
      itemId: row.item_id,
      text: row.request_text,
      createdAt: row.created_at,
    },
    draftVersion: Number(draft.data.draft_version),
    publishedVersion: Number(revision.data.revision_number),
    day: { index: found.day.index, name: found.day.name },
    meal: { id: found.meal.id, name: found.meal.name },
    item: { published, draft: found.item },
    foods,
    dayTotals: {
      all: day.all,
      rest: day.rest,
      incomplete: found.day.meals.some((meal) =>
        meal.items.some((item) => totals.missing.has(item.id)),
      ),
    },
    otherChanges: otherChanges(publishedDoc, draftDoc, row.item_id),
    prepared,
  };
}

export async function prepareMainFoodAction(
  raw: MainFoodInput,
): Promise<MainFoodResult> {
  const input = parseMainFoodInput(raw);
  if (!input) return { status: 'invalid' };
  const session = await staffRequestSession(input.requestId);
  if (!session) return { status: 'denied' };
  return mapMainFoodResult(
    await session.rpc('prepare_main_food_change', {
      p_request_id: input.requestId,
      p_food_id: input.foodId,
      p_food_version: input.foodVersion,
      p_quantity: input.quantity,
      p_keep_old: input.keepOld,
      p_keep_note: input.keepNote,
      p_expected_outgoing: input.expectedOutgoing,
      p_again: input.again,
      p_expected_draft_version: input.expectedDraftVersion,
      p_expected_published_version: input.expectedPublishedVersion,
      p_operation_key: input.operationKey,
    }),
  );
}
