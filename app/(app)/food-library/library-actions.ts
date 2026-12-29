'use server';

/*
 * The Food Library's reads and writes. The list itself is the Nutrition Lab's (`readFoodsSince`): one catalogue, one
 * set of rules about what may be offered. The database decides every permission again; these checks only refuse sooner.
 */
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { roleHasCapability } from '../../../lib/auth/capabilities';
import { transitionFood } from '../../../lib/catalog/server';
import { validateFoodInput } from '../../../lib/catalog/schemas';
import { isUuidV4 } from '../../../lib/catalog/uuid';
import { isUuid } from '../../../lib/client-notes/validation';
import {
  readWritten,
  type FoodRecord,
  type LibraryDesk,
  type SaveResult,
  type Verdict,
  type Written,
} from '../../../lib/food-library/record';
import type { LibraryFood } from '../../../lib/food-library/ask';
import type { Have } from '../../../lib/nutrition-lab/food-parts';
import { readFoodsSince } from '../../../lib/nutrition-lab/server';
import { createSessionClient } from '../../../lib/supabase/server';

async function coach() {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return actor?.role &&
    session &&
    roleHasCapability(actor.role, 'coaching_work')
    ? { actor, session }
    : null;
}

/** Of the foods what this device does not have, and what only the library shows. */
export async function loadLibrary(
  have: Have = null,
  workspaceId: string | null = null,
) {
  const ok = await coach();
  if (!ok || (workspaceId !== null && !isUuid(workspaceId))) return null;
  const [foods, desk] = await Promise.all([
    readFoodsSince(have),
    ok.session.rpc('food_library_desk', { p_workspace_id: workspaceId }),
  ]);
  return {
    person: ok.actor.userId,
    foods,
    desk: desk.error ? null : (desk.data as LibraryDesk),
  };
}

export async function loadRecord(id: string): Promise<FoodRecord | null> {
  const ok = await coach();
  if (!ok || !isUuid(id)) return null;
  const { data, error } = await ok.session.rpc('food_library_record', {
    p_food_id: id,
  });
  return error ? null : (data as FoodRecord);
}

const refused = (error: {
  code?: string;
  message?: string;
  details?: string | null;
}): SaveResult =>
  error.code === '42501'
    ? { status: 'not_permitted' }
    : error.code === '40001'
      ? { status: 'stale' }
      : error.code === '23505' && error.message === 'catalog_food_duplicate'
        ? {
            status: 'twin',
            id: isUuid(error.details ?? '') ? error.details! : null,
          }
        : error.message === 'catalog_food_near_match_confirmation_required'
          ? { status: 'near' }
          : /^catalog_food_(creator|platform|active)_limit$/.test(
                error.message ?? '',
              )
            ? { status: 'limit' }
            : error.code === '22023'
              ? { status: 'invalid' }
              : { status: 'unavailable' };

export async function saveFood(input: {
  written: Written;
  edit: { id: string; version: number } | null;
  workspaceId: string | null;
  sure: boolean;
  key: string;
}): Promise<SaveResult> {
  const ok = await coach();
  if (!ok) return { status: 'not_permitted' };
  const { actor, session } = ok;
  const written = readWritten(input?.written);
  if (!written || !isUuidV4(input.key)) return { status: 'invalid' };
  if (
    input.edit &&
    (!isUuid(input.edit.id) || !Number.isSafeInteger(input.edit.version))
  )
    return { status: 'invalid' };
  const workspace = input.workspaceId;
  if (workspace !== null && !isUuid(workspace)) return { status: 'invalid' };
  if (
    !input.edit &&
    actor.role !== 'platform_owner' &&
    !(workspace && authorize(actor, 'coaching_work', workspace))
  )
    return { status: 'not_permitted' };
  try {
    validateFoodInput({
      names: {
        ...(written.ar ? { ar: written.ar } : {}),
        ...(written.en ? { en: written.en } : {}),
      },
      basis: written.basis,
      productIdentity: written.product,
      preparationIdentity: written.preparation,
      weighingState: written.weighing,
      kcal: written.per100.kcal,
      protein: written.per100.protein,
      carbs: written.per100.carbs,
      fat: written.per100.fat,
      ...(written.per100.fiber === null ? {} : { fiber: written.per100.fiber }),
      servings: written.servings.map((one) => ({
        labels: {
          ...(one.ar ? { ar: one.ar } : {}),
          ...(one.en ? { en: one.en } : {}),
        },
        basisQuantity: one.quantity,
      })),
    });
  } catch {
    return { status: 'invalid' };
  }
  const { data, error } = await session.rpc('food_library_save', {
    p_food_id: input.edit?.id ?? null,
    p_expected_version: input.edit?.version ?? null,
    p_operation_key: input.key,
    p_workspace_id: actor.role === 'platform_owner' ? null : workspace,
    p_request: {
      ...(written.ar ? { name_ar: written.ar } : {}),
      ...(written.en ? { name_en: written.en } : {}),
      basis: written.basis,
      product_identity_norm: written.product,
      preparation_identity_norm: written.preparation,
      weighing_state: written.weighing,
      kcal: written.per100.kcal,
      protein_g: written.per100.protein,
      carbohydrate_g: written.per100.carbs,
      fat_g: written.per100.fat,
      fiber_g: written.per100.fiber,
      servings: written.servings.map((one) => ({
        unit_key: one.unitKey,
        ...(one.ar ? { label_ar: one.ar } : {}),
        ...(one.en ? { label_en: one.en } : {}),
        basis: written.basis,
        basis_qty: one.quantity,
      })),
      confirm_near_match: input.sure === true,
    },
    p_facts: {
      state: written.state,
      group: written.group ?? '',
      brand_ar: written.brand.ar,
      brand_en: written.brand.en,
      aliases: written.aliases,
    },
  });
  if (error) return refused(error);
  return { status: 'ok', food: (data as { food: LibraryFood }).food };
}

/** The platform owner's word on a food: checked, kept out of every choice, or offered again. */
export async function judgeFood(input: {
  id: string;
  verdict: Verdict;
  key: string;
}): Promise<SaveResult> {
  const ok = await coach();
  if (ok?.actor.role !== 'platform_owner') return { status: 'not_permitted' };
  if (!isUuid(input?.id) || !isUuidV4(input.key)) return { status: 'invalid' };
  const { data, error } = await ok.session.rpc('food_library_judge', {
    p_food_id: input.id,
    p_verdict: input.verdict,
    p_operation_key: input.key,
  });
  if (error) return refused(error);
  return { status: 'ok', food: (data as { food: LibraryFood }).food };
}

/** Takes a food away for good, or says that it is another one. Plans that use it keep it either way. */
export async function removeFood(input: {
  id: string;
  revision: number;
  /** The food it really is. */
  same?: string;
  key: string;
}): Promise<{ status: SaveResult['status'] }> {
  const ok = await coach();
  if (ok?.actor.role !== 'platform_owner') return { status: 'not_permitted' };
  if (
    !isUuid(input?.id) ||
    !isUuidV4(input.key) ||
    !Number.isSafeInteger(input.revision) ||
    (input.same !== undefined && !isUuid(input.same))
  )
    return { status: 'invalid' };
  if (input.same) {
    const { error } = await ok.session.rpc('catalog_merge_food', {
      p_source_id: input.id,
      p_target_id: input.same,
      p_expected_source_revision: input.revision,
      p_operation_key: input.key,
    });
    return error ? { status: refused(error).status } : { status: 'ok' };
  }
  const result = await transitionFood({
    id: input.id,
    expectedVersion: input.revision,
    operationKey: input.key,
    transition: 'remove',
  });
  return {
    status:
      result.status === 'ok'
        ? 'ok'
        : result.status === 'conflict'
          ? 'stale'
          : 'unavailable',
  };
}
