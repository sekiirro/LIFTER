import 'server-only';

import type { FoodEditorDraft } from '../catalog/food-editor';
import type { createSessionClient } from '../supabase/server';

export async function readFoodEditorDraft(
  session: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  foodId: string,
) {
  const root = await session
    .from('catalog_foods_safe')
    .select('current_version')
    .eq('id', foodId)
    .eq('lifecycle_state', 'active')
    .maybeSingle();
  if (root.error || !root.data) return null;
  const version = root.data.current_version;
  const [food, servings] = await Promise.all([
    session
      .from('catalog_food_versions_safe')
      .select(
        'name_ar,name_en,basis,product_identity_norm,preparation_identity_norm,weighing_state,kcal,protein_g,carbohydrate_g,fat_g,fiber_g',
      )
      .eq('food_id', foodId)
      .eq('version', version)
      .maybeSingle(),
    session
      .from('catalog_food_serving_units_safe')
      .select('unit_key,label_ar,label_en,basis_qty')
      .eq('food_id', foodId)
      .eq('food_version', version)
      .order('unit_key'),
  ]);
  if (food.error || !food.data || servings.error) return null;
  const record = food.data;
  const draft: FoodEditorDraft = {
    nameAr: record.name_ar ?? '',
    nameEn: record.name_en ?? '',
    basis: record.basis,
    productIdentity: record.product_identity_norm,
    preparationIdentity: record.preparation_identity_norm,
    weighingState: record.weighing_state,
    kcal: String(record.kcal),
    protein: String(record.protein_g),
    carbs: String(record.carbohydrate_g),
    fat: String(record.fat_g),
    fiber: record.fiber_g == null ? '' : String(record.fiber_g),
    servings: servings.data.map((unit) => ({
      labelAr: unit.label_ar ?? '',
      labelEn: unit.label_en ?? '',
      basisQuantity: String(unit.basis_qty),
    })),
    alternatives: [],
  };
  return { draft, version };
}
