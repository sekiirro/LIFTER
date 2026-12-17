import 'server-only';
/**
 * Food-replacement requests inbox (T8-1). Reads only RLS-scoped tables the Nutrition Lab already uses:
 * food_replacement_requests (coaching_work) and nutrition_plan_version_contents (plan revision the
 * client asked about) to show day, meal, original food, quantity and existing alternatives.
 * Client names come from directory v2; no trainer identities are returned.
 */
import type { Actor } from '../auth/authorize';
import { loadClientDirectoryV2 } from '../client-directory/service';
import {
  parseRequestRow,
  type FoodReplacementRequest,
} from '../progress-coaching/food-replacement/validation';
import {
  snapshotMapKey,
  type NutritionSnapshotMap,
} from '../plans/nutrition/macros';
import type {
  NutritionDocumentV1,
  NutritionQuantity,
} from '../plans/nutrition/types';
import { createSessionClient } from '../supabase/server';
import { displayNameOf } from './today-load';

export type FoodLabel = { ar: string; en: string };

export type RequestContext = {
  dayLabel: FoodLabel | null;
  dayIndex: number | null;
  mealName: FoodLabel;
  food: FoodLabel;
  quantity: FoodLabel;
  alternatives: Array<{ food: FoodLabel; quantity: FoodLabel }>;
};

export type TrainerRequest = {
  id: string;
  clientId: string;
  clientName: string;
  mine: boolean;
  planId: string;
  planVersionId: string;
  itemId: string;
  text: string;
  status: FoodReplacementRequest['status'];
  draftPrepared: boolean;
  createdAt: string;
  resolvedAt: string | null;
  context: RequestContext | null;
};

export type TrainerRequestsResult =
  | {
      status: 'ok';
      requests: TrainerRequest[];
      hasAssignments: boolean;
      now: number;
    }
  | { status: 'error' };

function labelOf(names: { ar?: string; en?: string } | undefined): FoodLabel {
  const ar = names?.ar ?? names?.en ?? '—';
  const en = names?.en ?? names?.ar ?? '—';
  return { ar, en };
}

function quantityText(
  quantity: NutritionQuantity,
  map: NutritionSnapshotMap,
  foodId: string,
  version: number,
): FoodLabel {
  if (quantity.unit.kind === 'basis') {
    const g =
      quantity.unit.value === 'ml'
        ? { en: 'ml', ar: 'مل' }
        : { en: 'g', ar: 'جم' };
    return { en: `${quantity.value} ${g.en}`, ar: `${quantity.value} ${g.ar}` };
  }
  const entry = map[snapshotMapKey(foodId, version, quantity.unit)];
  const labels =
    entry && entry.kind === 'serving' ? entry.snapshot.serving.labels : null;
  const key = quantity.unit.unitKey;
  return {
    en: `${quantity.value} × ${labels?.en ?? labels?.ar ?? key}`,
    ar: `${quantity.value} × ${labels?.ar ?? labels?.en ?? key}`,
  };
}

function foodName(
  map: NutritionSnapshotMap,
  foodId: string,
  version: number,
  quantity: NutritionQuantity,
): FoodLabel {
  const entry = map[snapshotMapKey(foodId, version, quantity.unit)];
  const names = entry
    ? entry.kind === 'basis'
      ? entry.names
      : entry.snapshot.names
    : undefined;
  return labelOf(names as { ar?: string; en?: string } | undefined);
}

/** Finds one item in a nutrition document and describes it with its snapshot names. */
export function describeItem(
  document: NutritionDocumentV1,
  map: NutritionSnapshotMap,
  itemId: string,
): RequestContext | null {
  const days =
    document.structure === 'single_day'
      ? [
          {
            dayIndex: null as number | null,
            dayTypeId: document.implicitDayTypeId ?? '',
            meals: document.meals ?? [],
          },
        ]
      : (document.days ?? []).map((day) => ({
          dayIndex: day.dayIndex as number | null,
          dayTypeId: day.dayTypeId,
          meals: day.meals,
        }));
  for (const day of days)
    for (const meal of day.meals)
      for (const item of meal.items)
        if (item.id === itemId) {
          const dayType = document.dayTypes.find(
            (type) => type.id === day.dayTypeId,
          );
          return {
            dayLabel: dayType
              ? { ar: dayType.name.ar, en: dayType.name.en }
              : null,
            dayIndex: day.dayIndex,
            mealName: { ar: meal.name.ar, en: meal.name.en },
            food: foodName(map, item.foodId, item.foodVersion, item.quantity),
            quantity: quantityText(
              item.quantity,
              map,
              item.foodId,
              item.foodVersion,
            ),
            alternatives: item.alternatives.map((alt) => ({
              food: foodName(map, alt.foodId, alt.foodVersion, alt.quantity),
              quantity: quantityText(
                alt.quantity,
                map,
                alt.foodId,
                alt.foodVersion,
              ),
            })),
          };
        }
  return null;
}

export async function loadTrainerRequests(
  actor: Actor,
  workspaceId: string,
): Promise<TrainerRequestsResult> {
  const client = await createSessionClient();
  if (!client) return { status: 'error' };
  const directory = (filters: Record<string, unknown>) =>
    loadClientDirectoryV2(client, actor, {
      workspaceId,
      searchTokens: [],
      filters,
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 100, cursor: null },
    });
  const [requests, all, mine] = await Promise.all([
    client
      .from('food_replacement_requests')
      .select(
        'id, client_id, plan_id, plan_version_id, item_id, request_text, status, prepared_alternative_id, created_at, resolved_at',
      )
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(100),
    directory({}),
    directory({ trainerIds: [actor.userId] }),
  ]);
  if (requests.error || !Array.isArray(requests.data))
    return { status: 'error' };
  const rows = requests.data
    .map(parseRequestRow)
    .filter((row): row is FoodReplacementRequest => row !== null);
  const names = new Map<string, string>();
  for (const row of all.status === 'ok' ? all.rows : [])
    names.set(row.clientId, displayNameOf(row));
  // Directory pages hold 100 rows; keep paging (bounded) until every requester has a name.
  let cursor = all.status === 'ok' ? all.nextCursor : null;
  for (
    let page = 0;
    cursor && page < 10 && rows.some((row) => !names.has(row.clientId));
    page += 1
  ) {
    const next = await loadClientDirectoryV2(client, actor, {
      workspaceId,
      searchTokens: [],
      filters: {},
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 100, cursor },
    });
    if (next.status !== 'ok') break;
    for (const row of next.rows) names.set(row.clientId, displayNameOf(row));
    cursor = next.nextCursor;
  }
  const mineIds = new Set(
    mine.status === 'ok' ? mine.rows.map((row) => row.clientId) : [],
  );

  const versionIds = [...new Set(rows.map((row) => row.planVersionId))].slice(
    0,
    50,
  );
  const contents = versionIds.length
    ? await client
        .from('nutrition_plan_version_contents')
        .select('revision_id, document, snapshot_map')
        .eq('workspace_id', workspaceId)
        .in('revision_id', versionIds)
    : { data: [], error: null };
  const docs = new Map<
    string,
    { document: NutritionDocumentV1; map: NutritionSnapshotMap }
  >();
  for (const row of (contents.data ?? []) as Array<{
    revision_id: string;
    document: unknown;
    snapshot_map: unknown;
  }>)
    if (row.document && row.snapshot_map)
      docs.set(row.revision_id, {
        document: row.document as NutritionDocumentV1,
        map: row.snapshot_map as NutritionSnapshotMap,
      });

  return {
    status: 'ok',
    now: Date.now(),
    hasAssignments: mineIds.size > 0,
    requests: rows.map((row) => {
      const doc = docs.get(row.planVersionId);
      let context: RequestContext | null = null;
      try {
        context = doc ? describeItem(doc.document, doc.map, row.itemId) : null;
      } catch {
        context = null;
      }
      return {
        id: row.id,
        clientId: row.clientId,
        clientName: names.get(row.clientId) ?? '—',
        mine: mineIds.has(row.clientId),
        planId: row.planId,
        planVersionId: row.planVersionId,
        itemId: row.itemId,
        text: row.requestText,
        status: row.status,
        draftPrepared: row.draftPrepared,
        createdAt: row.createdAt,
        resolvedAt: row.resolvedAt,
        context,
      };
    }),
  };
}
