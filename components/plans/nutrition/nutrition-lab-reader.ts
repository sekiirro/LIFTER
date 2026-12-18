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

export async function readNutritionTemplateFoods(
  documents: NutritionDocumentV1[],
) {
  const client = await createSessionClient();
  if (!client) return null;
  const keys = new Map<string, [string, number]>();
  addDocumentKeys(keys, documents);
  return readEntries(client, keys);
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

async function readEntries(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  keys: Map<string, [string, number]>,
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
      { kind: 'basis', ...core, per100: macros },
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
