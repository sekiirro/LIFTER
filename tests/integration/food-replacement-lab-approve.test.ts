import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ITEM_NO_ALTS,
  setupFoodReplacement,
  type FoodReplacementFixture,
} from './progress-coaching-food-replacement-fixture';

// TP-BG-16: the Nutrition Lab server actions against the real database, on an isolated
// synthetic client, plan and request. Only the cookie-based session lookup is replaced.
const session = vi.hoisted(() => ({
  client: null as SupabaseClient | null,
  actor: null as unknown,
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => session.client,
}));
vi.mock('../../lib/auth/actor', () => ({
  getActor: async () => session.actor,
}));

const { approveLabRequestAction, loadLabRequestAction } =
  await import('../../lib/progress-coaching/food-replacement/lab-actions');

let x: FoodReplacementFixture;
let planId: string;
let requestId: string;

function signInTrainer() {
  session.client = x.f.trainerA.client;
  session.actor = {
    userId: x.f.trainerA.userId,
    role: 'trainer',
    activeWorkspaceIds: [x.f.wsA.id],
  };
}

beforeAll(async () => {
  x = await setupFoodReplacement();
  const published = await x.publish(x.doc());
  planId = published.planId;
  const created = await x.client.client.rpc('submit_food_replacement_request', {
    p_plan_version_id: published.revisionId,
    p_item_id: ITEM_NO_ALTS,
    p_request_text: 'something else please',
  });
  requestId = (created.data as { request_id: string }).request_id;
});
afterAll(async () => x?.db.end());

const approval = (expectedDraftVersion: number) => ({
  requestId,
  foodId: x.foods.replacement,
  foodVersion: 1,
  quantity: {
    value: '120',
    unit: { kind: 'basis' as const, value: 'g' as const },
  },
  replaceAlternativeId: null,
  expectedDraftVersion,
  operationKey: randomUUID(),
});

describe('Nutrition Lab food-replacement request', () => {
  it('loads only the open request of this workspace and plan', async () => {
    signInTrainer();
    const target = { workspaceId: x.f.wsA.id, planId, requestId };
    expect(await loadLabRequestAction(target)).toEqual({
      id: requestId,
      itemId: ITEM_NO_ALTS,
      text: 'something else please',
      draftPrepared: false,
    });
    expect(
      await loadLabRequestAction({ ...target, planId: randomUUID() }),
    ).toBeNull();
    expect(
      await loadLabRequestAction({ ...target, workspaceId: randomUUID() }),
    ).toBeNull();
  });

  it('refuses a caller without coaching access to the workspace', async () => {
    signInTrainer();
    session.actor = {
      userId: x.f.trainerA.userId,
      role: 'trainer',
      activeWorkspaceIds: [],
    };
    const target = { workspaceId: x.f.wsA.id, planId };
    expect(await loadLabRequestAction({ ...target, requestId })).toBeNull();
    expect(await approveLabRequestAction(target, approval(1))).toEqual({
      status: 'denied',
    });
  });

  it('reports a changed draft, then writes the alternative into the draft only', async () => {
    signInTrainer();
    const target = { workspaceId: x.f.wsA.id, planId };
    expect(await approveLabRequestAction(target, approval(99))).toEqual({
      status: 'stale_version',
    });

    const result = await approveLabRequestAction(target, approval(1));
    expect(result.status).toBe('prepared');
    expect(result.draft?.version).toBe(2);
    const item = result.draft?.document.meals?.[0]?.items.find(
      (entry) => entry.id === ITEM_NO_ALTS,
    );
    expect(item?.alternatives).toMatchObject([
      { foodId: x.foods.replacement, quantity: { value: '120' } },
    ]);
    expect(await loadLabRequestAction({ ...target, requestId })).toMatchObject({
      draftPrepared: true,
    });
    const revisions = await x.db`
      select count(*)::int as n from public.plan_revisions where plan_id = ${planId}`;
    expect(revisions[0]!.n).toBe(1);
  });
});
