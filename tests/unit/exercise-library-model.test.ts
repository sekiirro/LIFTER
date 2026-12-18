import { describe, expect, it } from 'vitest';
import {
  cleanQuery,
  detailHref,
  fill,
  fmtNumber,
  libraryHref,
  newExerciseHref,
  parseEquipment,
  parseMuscle,
  toExerciseRows,
  videoHost,
} from '../../lib/exercise-library/model';

const row = (over: Record<string, unknown> = {}) => ({
  result_id: 'e1',
  result_kind: 'global',
  result_cursor: 'abc',
  result_payload: {
    name_en: 'Bench Press',
    name_ar: 'ضغط البنش',
    primary_muscle_code: 'chest',
    equipment_codes: ['barbell', 'other'],
  },
  ...over,
});

describe('exercise library model', () => {
  it('maps rows, localizes names and keeps the workspace-private scope', () => {
    const [en] = toExerciseRows([row()], 'en');
    const [ar] = toExerciseRows([row({ result_kind: 'private' })], 'ar');
    expect(en).toMatchObject({
      name: 'Bench Press',
      muscle: 'chest',
      equipment: 'barbell',
      scope: 'global',
      cursor: 'abc',
    });
    expect(ar).toMatchObject({ name: 'ضغط البنش', scope: 'workspace' });
  });
  it('lets a resolved override name win, including a cleared Arabic name', () => {
    const [r] = toExerciseRows(
      [
        row({
          result_payload: {
            ...row().result_payload,
            effective_fields: {
              name: { value: { name_en: 'Flat Bench', name_ar: null } },
            },
          },
        }),
      ],
      'ar',
    );
    expect(r?.name).toBe('Flat Bench');
  });
  it('drops nameless rows and keeps rows missing muscle or equipment (AR-P17W-3)', () => {
    const bad = (payload: Record<string, unknown>) =>
      toExerciseRows([row({ result_payload: payload })], 'en');
    expect(
      bad({
        name_en: ' ',
        primary_muscle_code: 'chest',
        equipment_codes: ['barbell'],
      }),
    ).toEqual([]);
    expect(bad({ name_en: 'X', equipment_codes: ['barbell'] })).toEqual([
      {
        id: 'e1',
        name: 'X',
        muscle: '',
        equipment: 'barbell',
        scope: 'global',
        cursor: 'abc',
      },
    ]);
    expect(bad({ name_en: 'X', primary_muscle_code: 'chest' })).toEqual([
      {
        id: 'e1',
        name: 'X',
        muscle: 'chest',
        equipment: '',
        scope: 'global',
        cursor: 'abc',
      },
    ]);
    expect(toExerciseRows('nope', 'en')).toEqual([]);
  });
  it('guards facets and the query', () => {
    expect(parseMuscle('chest')).toBe('chest');
    expect(parseMuscle('nope')).toBe('');
    expect(parseEquipment('smith_machine')).toBe('smith_machine');
    expect(parseEquipment(['x'])).toBe('');
    expect(cleanQuery(`  ${'a'.repeat(200)} `)).toHaveLength(120);
  });
  it('builds hrefs that keep the workspace', () => {
    expect(libraryHref({})).toBe('/exercise-library');
    expect(
      libraryHref({ workspaceId: 'w', q: 'x', muscle: 'chest', cursor: 'c' }),
    ).toBe('/exercise-library?workspace=w&q=x&muscle=chest&cursor=c');
    expect(detailHref('e', { workspaceId: 'w', scope: 'workspace' })).toBe(
      '/exercise-library/e?workspace=w&scope=workspace',
    );
    expect(newExerciseHref('w')).toBe(
      '/exercise-library/new?scope=workspace&workspace=w',
    );
    expect(newExerciseHref(null)).toBe('/exercise-library/new');
  });
  it('formats Western digits in Arabic and fills templates', () => {
    expect(fmtNumber(120, 'ar')).toBe('120');
    expect(fill('{a} of {a}', { a: 3 })).toBe('3 of 3');
    expect(videoHost('https://www.youtube.com/watch?v=1')).toBe('youtube.com');
    expect(videoHost('nope')).toBeNull();
  });
});
