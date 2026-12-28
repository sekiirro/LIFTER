import {
  nutritionUnitContextKey,
  validateNutritionDocument,
} from '../../lib/plans/nutrition/schema';
import type { PickedPlan } from '../../lib/plan-discovery/contract';
import { copyForReuse, type ReuseScope } from '../../lib/plan-discovery/reuse';
import type { PlanEntry } from '../../lib/plan-discovery/types';
import type { OpenDocument } from './use-document';

export type Pick = {
  entry: PlanEntry;
  version: number;
  open: OpenDocument;
  mealId: string;
};
/** A day put together from several plans: each meal is copied and cleaned by the same rules as a whole plan. */
export function pickDay(
  picks: readonly Pick[],
  locale: 'ar' | 'en',
  adjust = false,
): PickedPlan {
  const parts = picks.map((p) =>
    pickPlan(
      p.entry,
      p.version,
      p.open,
      { kind: 'meals', mealIds: [p.mealId] },
      false,
    ),
  );
  const first = parts[0]!;
  const entries = new Map(
    parts
      .flatMap((p) => p.entries)
      .map((e) => [
        JSON.stringify(
          e.kind === 'basis'
            ? [e.foodId, e.version]
            : [e.snapshot.foodId, e.snapshot.version, e.unitKey],
        ),
        e,
      ]),
  );
  const type = {
    ...first.document.dayTypes[0]!,
    name: { ar: 'كل يوم', en: 'Every day' },
    targets: null,
  };
  return {
    document: {
      ...first.document,
      title: null,
      notes: null,
      dayTypes: [type],
      implicitDayTypeId: type.id,
      meals: parts.flatMap((p) => p.document.meals ?? []),
    },
    entries: [...entries.values()],
    sources: [
      ...new Map(
        parts.flatMap((p) => p.sources).map((s) => [s.id, s]),
      ).values(),
    ].sort((a, b) => a.name.localeCompare(b.name, locale)),
    scope: 'meals',
    adjust,
  };
}

/** The one place a plan leaves its owner. Copies, cleans, then asks the product's own validator to agree. */
export function pickPlan(
  entry: PlanEntry,
  version: number,
  open: OpenDocument,
  scope: ReuseScope,
  adjust: boolean,
): PickedPlan {
  const copy = copyForReuse(open.document, {
    scope,
    fromClient: entry.source === 'clients',
    clientName: entry.client?.name,
  });
  // A whole plan from a template is called what the template is called now. A host with a name of its own keeps that.
  const document =
    entry.source === 'templates' && scope.kind === 'plan'
      ? { ...copy, title: { ar: entry.name, en: entry.name } }
      : copy;
  const units = Object.fromEntries(
    [...open.index.byKey.values()].map((food) => [
      nutritionUnitContextKey(food.id, food.version),
      {
        basis: food.basis,
        servingUnitKeys: food.servings.map((s) => s.unitKey),
      },
    ]),
  );
  const checked = validateNutritionDocument(document, units);
  const used = new Set<string>();
  for (const meal of checked.meals ??
    checked.days?.flatMap((day) => day.meals) ??
    [])
    for (const item of meal.items)
      for (const food of [item, ...item.alternatives])
        used.add(`${food.foodId}@${food.foodVersion}`);
  return {
    document: checked,
    entries: open.entries.filter((e) =>
      used.has(
        e.kind === 'basis'
          ? `${e.foodId}@${e.version}`
          : `${e.snapshot.foodId}@${e.snapshot.version}`,
      ),
    ),
    sources: [{ kind: entry.source, id: entry.id, version, name: entry.name }],
    scope: scope.kind,
    adjust,
  };
}
