/**
 * Changing the main food for a client's request: input parsing, outcomes and what the coach is
 * shown before confirming. Pure; the database stays the authority.
 */
import { days, type Doc } from '../../nutrition-lab/ops';
import { same } from '../../nutrition-lab/same';
import type {
  NutritionItem,
  NutritionQuantity,
} from '../../plans/nutrition/types';
import {
  isUuidV4,
  parseQuantity,
  type AlternativeQuantity,
} from './validation';

export type MainFoodInput = {
  requestId: string;
  foodId: string;
  foodVersion: number;
  quantity: AlternativeQuantity;
  keepOld: boolean;
  keepNote: boolean;
  /** The option the coach agreed to lose, when a fourth one would fall out. */
  expectedOutgoing: string | null;
  /** Choose again for a request already prepared this way. */
  again: boolean;
  expectedDraftVersion: number;
  expectedPublishedVersion: number;
  operationKey: string;
};

const KEYS = [
  'requestId',
  'foodId',
  'foodVersion',
  'quantity',
  'keepOld',
  'keepNote',
  'expectedOutgoing',
  'again',
  'expectedDraftVersion',
  'expectedPublishedVersion',
  'operationKey',
];

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= min &&
  value <= max;

export function parseMainFoodInput(input: unknown): MainFoodInput | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (!Object.keys(raw).every((key) => KEYS.includes(key))) return null;
  const quantity = parseQuantity(raw.quantity);
  const outgoing = raw.expectedOutgoing ?? null;
  const {
    requestId,
    foodId,
    foodVersion,
    keepOld,
    keepNote,
    again,
    expectedDraftVersion,
    expectedPublishedVersion,
    operationKey,
  } = raw;
  if (
    !isUuidV4(requestId) ||
    !isUuidV4(foodId) ||
    !isWhole(foodVersion, 1, 2_147_483_647) ||
    !quantity ||
    typeof keepOld !== 'boolean' ||
    typeof keepNote !== 'boolean' ||
    typeof again !== 'boolean' ||
    (outgoing !== null && !isUuidV4(outgoing)) ||
    !isWhole(expectedDraftVersion, 1, Number.MAX_SAFE_INTEGER) ||
    !isWhole(expectedPublishedVersion, 0, Number.MAX_SAFE_INTEGER) ||
    !isUuidV4(operationKey)
  )
    return null;
  return {
    requestId,
    foodId,
    foodVersion,
    quantity,
    keepOld,
    keepNote,
    expectedOutgoing: outgoing as string | null,
    again,
    expectedDraftVersion,
    expectedPublishedVersion,
    operationKey,
  };
}

const RPC_STATUSES = [
  'prepared',
  'not_open',
  'already_prepared',
  'changed_since',
  'stale_version',
  'target_missing',
  'same_food',
  'confirm_outgoing',
  'invalid_food',
  'key_conflict',
  'invalid',
  'unavailable',
] as const;

export type MainFoodStatus = (typeof RPC_STATUSES)[number] | 'denied';

export type MainFoodResult = {
  status: MainFoodStatus;
  draftVersion?: number;
  outgoing?: NutritionItem['alternatives'][number] | null;
  replay?: boolean;
};

export function mapMainFoodResult(result: {
  data: unknown;
  error: { code?: string; message?: string } | null;
}): MainFoodResult {
  if (result.error) {
    const { code, message } = result.error;
    if (code === '42501') return { status: 'denied' };
    if (code === '40001' && message === 'stale_version')
      return { status: 'stale_version' };
    return { status: 'unavailable' };
  }
  const data = (result.data ?? {}) as Record<string, unknown>;
  const status = data.status;
  if (!(RPC_STATUSES as readonly unknown[]).includes(status))
    return { status: 'unavailable' };
  const out: MainFoodResult = { status: status as MainFoodStatus };
  if (typeof data.draft_version === 'number')
    out.draftVersion = data.draft_version;
  if ('outgoing' in data)
    out.outgoing = data.outgoing as MainFoodResult['outgoing'];
  if (typeof data.replay === 'boolean') out.replay = data.replay;
  return out;
}

/** Whether a request has a preparation, of which kind, and whether the draft still carries it. */
export type RowPrepared = { kind: 'alternative' | 'main'; intact: boolean };

export function findDraftItem(doc: Doc, itemId: string) {
  for (const day of days(doc))
    for (const meal of day.meals)
      for (const item of meal.items)
        if (item.id === itemId) return { day, meal, item };
  return null;
}

export function rowPrepared(
  row: {
    item_id: string;
    prepared_alternative_id?: string | null;
    prepared_kind?: string | null;
  },
  draft: Doc | null,
  afterItem: unknown,
): RowPrepared | null {
  const item = draft ? findDraftItem(draft, row.item_id)?.item : undefined;
  if (row.prepared_kind === 'main')
    return {
      kind: 'main',
      intact: item !== undefined && same(item, afterItem),
    };
  if (typeof row.prepared_alternative_id !== 'string') return null;
  return {
    kind: 'alternative',
    intact:
      item?.alternatives.some(
        (alt) => alt.id === row.prepared_alternative_id,
      ) ?? false,
  };
}

export type PreparedDetail = RowPrepared & {
  food: {
    foodId: string;
    foodVersion: number;
    quantity: NutritionQuantity;
  } | null;
  outgoing: NutritionItem['alternatives'][number] | null;
  /** The item before it was prepared: choosing again starts from here. */
  before: NutritionItem | null;
};

/** `mealId` null: a change to the plan or to the day itself. */
export type OtherChange = {
  dayIndex: number | null;
  mealId: string | null;
  mealName: { ar: string; en: string } | null;
  count: number;
};

/**
 * What the draft carries beyond the published plan, apart from the requested item: publishing sends
 * it too. Counts foods and meal or day settings that differ.
 */
export function otherChanges(
  published: Doc,
  draft: Doc,
  itemId: string,
): OtherChange[] {
  const out: OtherChange[] = [];
  const note = (entry: Omit<OtherChange, 'count'>, count: number) => {
    if (count) out.push({ ...entry, count });
  };
  const planParts = [
    'structure',
    'title',
    'notes',
    'dayTypes',
    'implicitDayTypeId',
  ] as const;
  note(
    { dayIndex: null, mealId: null, mealName: null },
    planParts.filter((key) => !same(published[key], draft[key])).length,
  );
  const before = new Map(days(published).map((day) => [day.index, day]));
  const after = new Map(days(draft).map((day) => [day.index, day]));
  for (const index of new Set([...before.keys(), ...after.keys()])) {
    const oldDay = before.get(index);
    const newDay = after.get(index);
    const oldMeals = oldDay?.meals ?? [];
    const newMeals = newDay?.meals ?? [];
    // A single day's note and type are the plan's, already counted above.
    const ownDays = draft.structure !== 'single_day';
    note(
      { dayIndex: index, mealId: null, mealName: null },
      Number(ownDays && !same(oldDay?.note, newDay?.note)) +
        Number(ownDays && !same(oldDay?.typeId, newDay?.typeId)) +
        Number(
          !same(
            oldMeals.map((meal) => meal.id),
            newMeals.map((meal) => meal.id),
          ),
        ),
    );
    const meals = new Map([...oldMeals, ...newMeals].map((m) => [m.id, m]));
    for (const [mealId, meal] of meals) {
      const oldMeal = oldMeals.find((m) => m.id === mealId);
      const newMeal = newMeals.find((m) => m.id === mealId);
      const oldItems = (oldMeal?.items ?? []).filter((i) => i.id !== itemId);
      const newItems = (newMeal?.items ?? []).filter((i) => i.id !== itemId);
      const ids = new Set([...oldItems, ...newItems].map((i) => i.id));
      let count = 0;
      for (const id of ids)
        if (
          !same(
            oldItems.find((i) => i.id === id),
            newItems.find((i) => i.id === id),
          )
        )
          count += 1;
      const settings = ['name', 'note', 'recipeUrl', 'trainingOnly'] as const;
      if (oldMeal && newMeal)
        count += settings.filter(
          (key) => !same(oldMeal[key], newMeal[key]),
        ).length;
      const reordered =
        !count &&
        !same(
          oldItems.map((i) => i.id),
          newItems.map((i) => i.id),
        );
      note(
        { dayIndex: index, mealId, mealName: meal.name },
        count + Number(reordered),
      );
    }
  }
  return out;
}
