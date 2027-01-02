import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { TransactionSql } from 'postgres';
import { expect } from 'vitest';
import type {
  NutritionDocumentV1,
  NutritionItem,
} from '../../lib/plans/nutrition/types';
import {
  setupFoodReplacement,
  type FoodReplacementFixture,
} from './progress-coaching-food-replacement-fixture';

// T02-F: what the main-food tests share on top of the F23 fixture.

export const ITEM = '33333333-3333-4333-8333-333333333331';
export const OTHER = '33333333-3333-4333-8333-333333333332';
export const TWIN = '33333333-3333-4333-8333-333333333333';
export const optionId = (item: string, n: number) =>
  `44444444-4444-4444-8444-${item.slice(-2)}${String(n).padStart(10, '0')}`;

export const grams = (value: string) => ({
  value,
  unit: { kind: 'basis' as const, value: 'g' as const },
});

export type Tx = TransactionSql;

/** M the main food, A B C options, N and X foods not in the plan. */
export type Foods = Record<'M' | 'A' | 'B' | 'C' | 'N' | 'X', string>;

export type Opened = {
  planId: string;
  revisionId: string;
  requestId: string;
};

export type Prepare = {
  food?: string;
  quantity?: unknown;
  keepOld?: boolean;
  keepNote?: boolean;
  outgoing?: string | null;
  again?: boolean;
  draft?: number;
  published?: number;
  key?: string;
};

async function seedFood(x: FoodReplacementFixture, name: string) {
  const id = randomUUID();
  const creator = x.f.trainerA.userId;
  await x.db.begin(async (tx) => {
    await tx`insert into public.foods (id, created_by, current_version) values (${id}, ${creator}, 1)`;
    await tx`
      insert into public.food_versions (
        food_id, version, payload, created_by, name_ar, name_en, basis,
        product_identity_norm, preparation_identity_norm, weighing_state,
        kcal, protein_g, carbohydrate_g, fat_g, fiber_g
      ) values (
        ${id}, 1, '{}'::jsonb, ${creator}, ${name}, ${name}, 'g',
        ${`food:${id}`}, 'grilled', 'cooked', 100, 10.00, 10.00, 2.00, null
      )`;
    await tx`
      insert into public.food_serving_units (
        food_id, food_version, basis, unit_key, label_ar, label_en, basis_qty
      ) values (${id}, 1, 'g', 'g', 'جرام', 'Gram', 1.000)`;
  });
  return id;
}

export function itemsOf(doc: NutritionDocumentV1): NutritionItem[] {
  const meals =
    doc.structure === 'single_day'
      ? (doc.meals ?? [])
      : (doc.days ?? []).flatMap((day) => day.meals);
  return meals.flatMap((meal) => meal.items);
}

export async function setupMainChange() {
  const x = await setupFoodReplacement();
  const foods: Foods = {
    M: x.foods.primary,
    A: x.foods.alt1,
    B: x.foods.alt2,
    C: await seedFood(x, 'Eggs'),
    N: x.foods.replacement,
    X: await seedFood(x, 'Turkey'),
  };
  const coach = x.f.trainerA.client;

  const item = (
    id: string,
    options: string[],
    over: Partial<NutritionItem> = {},
  ): NutritionItem => ({
    id,
    foodId: foods.M,
    foodVersion: 1,
    quantity: grams('150'),
    note: 'grill it',
    alternatives: options.map((foodId, n) => ({
      id: optionId(id, n),
      foodId,
      foodVersion: 1,
      quantity: grams(String(100 + n)),
    })),
    ...over,
  });

  const doc = (...items: NutritionItem[]): NutritionDocumentV1 => ({
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt-1',
    dayTypes: [
      {
        id: 'dt-1',
        name: { ar: 'يوم', en: 'Day' },
        trainingDay: true,
        targets: null,
      },
    ],
    meals: [
      {
        id: 'meal-1',
        name: { ar: 'وجبة', en: 'Meal' },
        note: null,
        recipeUrl: null,
        items,
      },
    ],
    title: { ar: 'خطة', en: 'Plan' },
    notes: null,
  });

  const submit = async (revisionId: string, itemId: string) => {
    const created = await x.client.client.rpc(
      'submit_food_replacement_request',
      {
        p_plan_version_id: revisionId,
        p_item_id: itemId,
        p_request_text: 'no chicken please',
      },
    );
    expect(created.data).toMatchObject({ status: 'created' });
    return (created.data as { request_id: string }).request_id;
  };

  const open = async (
    document: NutritionDocumentV1 = doc(item(ITEM, [foods.A])),
    itemId = ITEM,
  ): Promise<Opened> => {
    const published = await x.publish(document);
    return {
      ...published,
      requestId: await submit(published.revisionId, itemId),
    };
  };

  const args = (requestId: string, o: Prepare = {}) => ({
    p_request_id: requestId,
    p_food_id: o.food ?? foods.N,
    p_food_version: 1,
    p_quantity: o.quantity ?? grams('120'),
    p_keep_old: o.keepOld ?? true,
    p_keep_note: o.keepNote ?? false,
    p_expected_outgoing: o.outgoing ?? null,
    p_again: o.again ?? false,
    p_expected_draft_version: o.draft ?? 1,
    p_expected_published_version: o.published ?? 1,
    p_operation_key: o.key ?? randomUUID(),
  });

  const prepare = async (
    requestId: string,
    o: Prepare = {},
    as: SupabaseClient = coach,
  ) => {
    const result = await as.rpc('prepare_main_food_change', args(requestId, o));
    expect(result.error).toBeNull();
    return result.data as {
      status: string;
      draft_version?: number;
      outgoing?: { id: string; foodId: string } | null;
      replay?: boolean;
    };
  };

  const draft = async (planId: string) => {
    const [row] = await x.db`
      select content, draft_version from public.plan_drafts where plan_id = ${planId}`;
    return {
      content: row!.content as NutritionDocumentV1,
      version: Number(row!.draft_version),
    };
  };

  const itemIn = async (planId: string, itemId = ITEM) =>
    itemsOf((await draft(planId)).content).find((i) => i.id === itemId)!;

  const versions = async (planId: string) => {
    const [row] = await x.db`
      select d.draft_version::int as draft,
        (select coalesce(max(r.revision_number), 0)::int from public.plan_revisions r
          where r.plan_id = d.plan_id) as published
      from public.plan_drafts d where d.plan_id = ${planId}`;
    return row as unknown as { draft: number; published: number };
  };

  const save = async (planId: string, content: NutritionDocumentV1) => {
    const saved = await coach.rpc('save_plan_draft', {
      p_plan_id: planId,
      p_expected_draft_version: (await versions(planId)).draft,
      p_content: content,
      p_operation_key: randomUUID(),
    });
    expect(saved.error).toBeNull();
  };

  const publishDraft = async (planId: string) => {
    const v = await versions(planId);
    const result = await coach.rpc('publish_nutrition_revision', {
      p_plan_id: planId,
      p_expected_draft_version: v.draft,
      p_expected_published_version: v.published,
      p_operation_key: randomUUID(),
    });
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
    return (result.data as { revision_id: string }).revision_id;
  };

  const request = async (requestId: string) => {
    const [row] = await x.db`
      select * from public.food_replacement_requests where id = ${requestId}`;
    return row!;
  };

  const changeRow = async (requestId: string) => {
    const [row] = await x.db`
      select * from public.food_request_main_changes where request_id = ${requestId}`;
    return row;
  };

  const choose = async (
    revisionId: string,
    itemId: string,
    alternativeId: string,
  ) => {
    const result = await x.client.client.rpc('select_nutrition_alternative', {
      p_plan_version_id: revisionId,
      p_item_id: itemId,
      p_alternative_id: alternativeId,
      p_operation_key: randomUUID(),
    });
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
  };

  const choices = async (revisionId: string) => {
    const rows = await x.db`
      select item_id, alternative_id from public.client_nutrition_alternative_selections
      where plan_version_id = ${revisionId}`;
    return Object.fromEntries(rows.map((r) => [r.item_id, r.alternative_id]));
  };

  /** Everything a refused call must leave as it was. */
  const untouched = async ({ planId, requestId }: Opened) => ({
    draft: await draft(planId),
    request: await request(requestId),
    change: await changeRow(requestId),
    audit: (
      await x.db`select count(*)::int as n from public.audit_events where target_id = ${requestId}`
    )[0]!.n,
  });

  return {
    ...x,
    /** A food no plan of this run holds yet. */
    seed: (name: string) => seedFood(x, name),
    foods,
    coach,
    item,
    doc,
    submit,
    open,
    args,
    prepare,
    draft,
    itemIn,
    versions,
    save,
    publishDraft,
    request,
    changeRow,
    choose,
    choices,
    untouched,
  };
}

export type MainChange = Awaited<ReturnType<typeof setupMainChange>>;

export async function asUser<T>(
  tx: Tx,
  userId: string,
  run: (sp: Tx) => Promise<T>,
): Promise<T> {
  return (await tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
    await sp`set local role authenticated`;
    const result = await run(sp as Tx);
    await sp`reset role`;
    return result;
  })) as T;
}

const rollback = Symbol('rollback');

export async function inRolledBackTx(
  x: MainChange,
  body: (tx: Tx) => Promise<void>,
) {
  try {
    await x.db.begin(async (tx) => {
      await body(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}
