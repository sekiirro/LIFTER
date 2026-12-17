import { describe, expect, it } from 'vitest';
import {
  cleanQuery,
  fill,
  fmtNumber,
  foodsHref,
  macroTotal,
  newFoodHref,
  parseBasis,
  toFoodRow,
  validateServingRows,
} from '../../lib/food-library/model';

describe('food library model', () => {
  it('accepts only g or ml as a basis filter', () => {
    expect(parseBasis('g')).toBe('g');
    expect(parseBasis('ml')).toBe('ml');
    expect(parseBasis('kg')).toBe('');
    expect(parseBasis(undefined)).toBe('');
  });

  it('trims and caps the query at 120 characters, and rejects non-strings', () => {
    expect(cleanQuery('  rice  ')).toBe('rice');
    expect(cleanQuery('x'.repeat(300))).toHaveLength(120);
    expect(cleanQuery(['a'])).toBe('');
  });

  it('maps a catalog row to the active locale and falls back to the other language', () => {
    const payload = {
      name_en: 'Plain oats',
      name_ar: 'شوفان',
      kcal: 389,
      basis: 'g',
    };
    expect(toFoodRow('1', payload, 'en')?.name).toBe('Plain oats');
    expect(toFoodRow('1', payload, 'ar')?.name).toBe('شوفان');
    expect(
      toFoodRow('1', { name_en: 'Milk', basis: 'ml' }, 'ar'),
    ).toMatchObject({
      name: 'Milk',
      basis: 'ml',
      kcal: null,
    });
  });

  it('drops rows without any name and reads RPC macro fields protein_g, carbohydrate_g and fat_g', () => {
    expect(toFoodRow('1', { kcal: 10 }, 'en')).toBeNull();
    expect(toFoodRow('1', null, 'en')).toBeNull();
    expect(
      toFoodRow(
        '1',
        { name_en: 'Oats', protein_g: 17, carbohydrate_g: 66, fat_g: 7 },
        'en',
      ),
    ).toMatchObject({ protein: 17, carbs: 66, fat: 7 });
    expect(
      toFoodRow('1', { name_en: 'A', protein: 12, carbs: '3', fat: NaN }, 'en'),
    ).toMatchObject({ protein: 12, carbs: null, fat: null });
  });

  it('validates serving rows independently so row 2 errors never decorate row 1', () => {
    const errs = validateServingRows(
      [
        { labelAr: 'كوب', labelEn: 'Cup', basisQuantity: '40' },
        { labelAr: '', labelEn: '', basisQuantity: '0' },
      ],
      120,
    );
    expect(errs[0]).toEqual({});
    expect(errs[1]).toEqual({
      labelAr: 'required',
      labelEn: 'required',
      basisQuantity: 'positive',
    });
  });

  it('builds library links that always keep the workspace and drop empty params', () => {
    expect(foodsHref({})).toBe('/food-library');
    expect(
      foodsHref({ workspaceId: 'w', q: 'rice', basis: 'ml', cursor: 'c' }),
    ).toBe('/food-library?workspace=w&q=rice&basis=ml&cursor=c');
    expect(
      foodsHref({ workspaceId: 'w', tab: 'templates', template: 'new' }),
    ).toBe('/food-library?workspace=w&tab=templates&template=new');
    expect(newFoodHref('w')).toBe('/food-library/new?workspace=w');
    expect(newFoodHref(null)).toBe('/food-library/new');
  });

  it('uses Western digits in Arabic and caps decimals', () => {
    expect(fmtNumber(1234.567, 'ar')).toBe('1234.57');
    expect(fmtNumber(20, 'ar')).not.toMatch(/[\u0660-\u0669]/);
  });

  it('interpolates named placeholders', () => {
    expect(fill('{a} of {b}', { a: 2, b: 'x' })).toBe('2 of x');
  });

  it('totals protein, carbs and fat without NaN for blank or invalid input', () => {
    expect(macroTotal({ protein: '10', carbs: '', fat: 'abc' })).toBe(10);
    expect(macroTotal({ protein: '50', carbs: '40', fat: '20' })).toBe(110);
    expect(macroTotal({ protein: '-5', carbs: '', fat: '' })).toBe(0);
  });
});
