import { describe, expect, it } from 'vitest';
import { projectClientNutritionPlan } from '../../lib/client-access/nutrition-projection';
import { nutritionView } from '../../lib/client-portal/nutrition';
import type { FoodReplacementRequest } from '../../lib/progress-coaching/food-replacement/validation';
import {
  ALT_ONE,
  ALT_TWO,
  ITEM_ID,
  PLAN_ID,
  REVISION_ID,
  rawOk,
} from './client-nutrition-fixture';

function projection(
  selections: Array<{ item_id: string; alternative_id: string }> = [],
) {
  const r = projectClientNutritionPlan(rawOk({ selections }), {
    planId: PLAN_ID,
    revisionNumber: null,
  });
  if (r.status !== 'ok') throw new Error(r.status);
  return r.projection;
}

const request = (
  over: Partial<FoodReplacementRequest>,
): FoodReplacementRequest => ({
  id: 'r1',
  clientId: 'c',
  planId: PLAN_ID,
  planVersionId: REVISION_ID,
  itemId: ITEM_ID,
  requestText: 'x',
  status: 'open',
  draftPrepared: false,
  createdAt: '2026-12-01T00:00:00Z',
  resolvedAt: null,
  ...over,
});

describe('P7-4 nutritionView', () => {
  it('lists the coach default first, then alternatives with their own macros', () => {
    const v = nutritionView(projection());
    expect(v.planVersionId).toBe(REVISION_ID);
    expect(v.structure).toBe('single_day');
    expect(v.days).toHaveLength(1);
    const item = v.days[0]!.meals[0]!.items[0]!;
    expect(item.options.map((o) => o.alternativeId)).toEqual([
      null,
      ALT_ONE,
      ALT_TWO,
    ]);
    expect(item.options.map((o) => o.name.en)).toEqual([
      'Coach Original Food',
      'Alternative One',
      'Alternative Two',
    ]);
    expect(item.options.map((o) => o.macros?.kcal)).toEqual([
      '100',
      '225',
      '400',
    ]);
    expect(item.options[0]!.unit).toEqual({ ar: 'جم', en: 'g' });
    expect(item.selected).toBe(0);
    expect(v.days[0]!.macros?.kcal).toBe('100');
  });

  it('reflects the client selection in the chosen option and the day totals', () => {
    const v = nutritionView(
      projection([{ item_id: ITEM_ID, alternative_id: ALT_TWO }]),
    );
    const day = v.days[0]!;
    expect(day.meals[0]!.items[0]!.selected).toBe(2);
    expect(day.macros?.kcal).toBe('400');
    expect(day.meals[0]!.macros?.kcal).toBe('400');
  });

  it('attaches only the newest request for the item on this plan', () => {
    const v = nutritionView(projection(), [
      request({
        id: 'old',
        status: 'rejected',
        createdAt: '2026-11-01T00:00:00Z',
      }),
      request({ id: 'new', status: 'open', createdAt: '2026-12-02T00:00:00Z' }),
      request({
        id: 'other-plan',
        planId: 'p2',
        createdAt: '2026-12-09T00:00:00Z',
      }),
    ]);
    expect(v.days[0]!.meals[0]!.items[0]!.request?.id).toBe('new');
  });

  it('keeps day types and targets bilingual and nullable', () => {
    const v = nutritionView(projection());
    expect(v.days[0]!.dayType).toEqual({
      name: { ar: 'راحة', en: 'Rest' },
      trainingDay: false,
      targets: null,
    });
    expect(v.title).toEqual({ ar: 'خطة اختبار', en: 'Synthetic Plan' });
  });
});
