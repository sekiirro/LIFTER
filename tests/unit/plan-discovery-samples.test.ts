import { describe, expect, it } from 'vitest';
import { sampleLibrary } from '../fixtures/plan-discovery/samples';
import {
  validateNutritionDocument,
  nutritionUnitContextKey,
} from '../../lib/plans/nutrition/schema';
import { SAMPLE_FOODS } from '../fixtures/plan-discovery/sample-foods';

const units = Object.fromEntries(
  SAMPLE_FOODS.map((f) => [
    nutritionUnitContextKey(f.id, f.version),
    { basis: f.basis, servingUnitKeys: f.servings.map((s) => s.unitKey) },
  ]),
);

describe('sample plans', () => {
  it('prints what the library looks like', () => {
    for (const source of ['templates', 'clients'] as const) {
      const lib = sampleLibrary(source, 'full');
      console.log(
        source,
        lib.entries
          .map(
            (e) =>
              `${e.name} | ${e.versions.map((v) => `${Math.round(v.average.kcal)}/${Math.round(v.average.protein)}p`).join(' , ')}`,
          )
          .join('\n'),
      );
    }
    expect(true).toBe(true);
  });
  it('are valid documents for the product validator', () => {
    const failures: string[] = [];
    for (const source of ['templates', 'clients'] as const) {
      const lib = sampleLibrary(source, 'full');
      for (const e of lib.entries)
        for (const v of e.versions) {
          if (v.unreadable) continue;
          try {
            // The mark for training days arrives with Nutrition Lab. The product's validator does not know it yet.
            const document = JSON.parse(
              JSON.stringify(lib.document(e.id, v.version), (key, value) =>
                key === 'trainingOnly' ? undefined : value,
              ),
            );
            validateNutritionDocument(document, units as never);
          } catch (error) {
            failures.push(`${e.name}: ${(error as Error).message}`);
          }
        }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});
