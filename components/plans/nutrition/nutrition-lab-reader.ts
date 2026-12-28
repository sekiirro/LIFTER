import 'server-only';
import { search } from '../../../lib/catalog/server';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';
import type { NutritionSnapshotEntry } from '../../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../../lib/plans/nutrition/types';

export async function readNutritionLabFoods(
  document?: NutritionDocumentV1,
  query = '',
) {
  const [client, result] = await Promise.all([
    createSessionClient(),
    search({ kind: 'food', query, filters: { page_size: 50 } }),
  ]);
  if (!client || result.status !== 'ok' || !Array.isArray(result.data))
    return null;
  const keys = new Map<string, [string, number]>();
  for (const row of result.data)
    keys.set(`${row.result_id}:${row.result_version}`, [
      row.result_id,
      row.result_version,
    ]);
  addDocumentKeys(keys, document ? [document] : []);
  return readEntries(client, keys);
}

/** `contains`: also what each food is known to contain, for a page that lists it. */
export async function readNutritionTemplateFoods(
  documents: NutritionDocumentV1[],
  { contains = false } = {},
) {
  const client = await createSessionClient();
  if (!client) return null;
  const keys = new Map<string, [string, number]>();
  addDocumentKeys(keys, documents);
  return readEntries(client, keys, contains);
}

function addDocumentKeys(
  keys: Map<string, [string, number]>,
  documents: NutritionDocumentV1[],
) {
  const add = (id: string, version: number) =>
    keys.set(`${id}:${version}`, [id, version]);
  for (const document of documents) {
    const meals =
      document.structure === 'single_day'
        ? document.meals
        : document.days?.flatMap((day) => day.meals);
    for (const meal of meals ?? [])
      for (const item of meal.items) {
        add(item.foodId, item.foodVersion);
        for (const alt of item.alternatives) add(alt.foodId, alt.foodVersion);
      }
  }
}

type Row = {
  food_id: string;
  version: number;
  name_ar: string;
  name_en: string;
  basis: 'g' | 'ml';
  product_identity_norm: string;
  preparation_identity_norm: string;
  weighing_state: string;
  kcal: number;
  protein_g: number;
  carbohydrate_g: number;
  fat_g: number;
  fiber_g: number | null;
};
type FoodInUse = Row & {
  servings: {
    unit_key: string;
    label_ar: string;
    label_en: string;
    basis_qty: number;
  }[];
  contains_flags?: unknown;
  diet_flags?: unknown;
};

async function readEntries(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  keys: Map<string, [string, number]>,
  contains = false,
): Promise<NutritionSnapshotEntry[] | null> {
  const records = [...keys.values()];
  if (!records.length) return [];
  if (
    records.some(
      ([id, version]) =>
        !isUuid(id) || !Number.isSafeInteger(version) || version < 1,
    )
  )
    return null;
  const batches = Array.from(
    { length: Math.ceil(records.length / 25) },
    (_, index) => records.slice(index * 25, index * 25 + 25),
  );
  const results = await Promise.all(
    batches.map((batch) =>
      Promise.all([
        client
          .from('catalog_food_versions_safe')
          .select(
            'food_id,version,name_ar,name_en,basis,product_identity_norm,preparation_identity_norm,weighing_state,kcal,protein_g,carbohydrate_g,fat_g,fiber_g',
          )
          .or(
            batch
              .map(
                ([id, version]) =>
                  `and(food_id.eq.${id},version.eq.${version})`,
              )
              .join(','),
          ),
        client
          .from('catalog_food_serving_units_safe')
          .select('food_id,food_version,unit_key,label_ar,label_en,basis_qty')
          .or(
            batch
              .map(
                ([id, version]) =>
                  `and(food_id.eq.${id},food_version.eq.${version})`,
              )
              .join(','),
          ),
      ]),
    ),
  );
  if (results.some(([rows, servings]) => rows.error || servings.error))
    return null;
  const rows = results.flatMap(([rows]) => rows.data ?? []);
  const servings = results.flatMap(([, servings]) => servings.data ?? []);
  /* A food that was hidden after it went into a plan is not in the views any more, and the plan still has to be counted. The
     database gives it only to somebody who may open a plan or a template it is in. */
  const found = new Set(rows.map((row) => `${row.food_id}:${row.version}`));
  const asked = records
    .filter(([id, version]) => contains || !found.has(`${id}:${version}`))
    .map(([id, version]) => ({ id, version }));
  const known = new Map<string, { contains: unknown; diet: unknown }>();
  for (let at = 0; at < asked.length; at += 200) {
    const some = asked.slice(at, at + 200);
    const used = await client.rpc('nutrition_foods_in_use', { p_foods: some });
    /* Without a food the plan cannot be counted. Without what it contains the page only knows less. */
    if (used.error) {
      if (some.some(({ id, version }) => !found.has(`${id}:${version}`)))
        return null;
      continue;
    }
    for (const {
      servings: units,
      contains_flags: flags,
      diet_flags: diet,
      ...row
    } of (used.data ?? []) as FoodInUse[]) {
      if (flags || diet)
        known.set(`${row.food_id}:${row.version}`, { contains: flags, diet });
      if (found.has(`${row.food_id}:${row.version}`)) continue;
      rows.push(row);
      servings.push(
        ...units.map((unit) => ({
          ...unit,
          food_id: row.food_id,
          food_version: row.version,
        })),
      );
    }
  }
  return rows.flatMap((row): NutritionSnapshotEntry[] => {
    if (!keys.has(`${row.food_id}:${row.version}`)) return [];
    const names = row.name_en
      ? { en: row.name_en, ar: row.name_ar || undefined }
      : { ar: row.name_ar };
    const core = {
      foodId: row.food_id,
      version: row.version,
      names,
      basis: row.basis,
      productIdentity: row.product_identity_norm,
      preparationIdentity: row.preparation_identity_norm,
      weighingState: row.weighing_state,
    };
    const macros = {
      kcal: String(row.kcal),
      protein: String(row.protein_g),
      carbs: String(row.carbohydrate_g),
      fat: String(row.fat_g),
      fiber: row.fiber_g == null ? null : String(row.fiber_g),
    };
    return [
      {
        kind: 'basis',
        ...core,
        per100: macros,
        known: known.get(`${row.food_id}:${row.version}`),
      },
      ...servings
        .filter(
          (serving) =>
            serving.food_id === row.food_id &&
            serving.food_version === row.version,
        )
        .map((serving): NutritionSnapshotEntry => ({
          kind: 'serving',
          unitKey: serving.unit_key,
          snapshot: {
            ...core,
            ...macros,
            serving: {
              servingId: serving.unit_key,
              labels: {
                ar: serving.label_ar || undefined,
                en: serving.label_en || undefined,
              },
              basisQuantity: String(serving.basis_qty),
            },
          },
        })),
    ];
  });
}
