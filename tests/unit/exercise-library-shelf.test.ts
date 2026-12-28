import { describe, expect, it } from 'vitest';
import words from '../../lib/exercise-catalog/catalogue.json';
import seed from '../../lib/exercise-catalog/private/seed.json';
import {
  ownOf,
  patchOf,
  requestOf,
  shelfOf,
  type Shelf,
  type ShelfRow,
  type Words,
} from '../../lib/exercise-library/shelf';
import type { Exercise } from '../../lib/exercise-catalog/types';
import { applied } from '../../components/exercise-library/xlb/model';

const W = words as unknown as Words;
const all = seed.exercises as unknown as Exercise[];
const row = (
  id: string,
  payload: object,
  more: Partial<ShelfRow> = {},
): ShelfRow => ({
  id,
  version: 1,
  revision: 0,
  state: 'active',
  payload: payload as ShelfRow['payload'],
  alternatives: [],
  ...more,
});
const shelf = (exercises: ShelfRow[], more: Partial<Shelf> = {}): Shelf => ({
  exercises,
  movements: [],
  ...more,
});

describe('records to the database and back', () => {
  it('loses nothing of the 134', () => {
    const rows = all.map((e) =>
      row(e.id, requestOf(e), {
        alternatives: e.alternatives,
        ...(e.ask.length ? { questions: e.ask, draft: true as const } : {}),
      }),
    );
    const back = shelfOf(shelf(rows), W).catalogue.exercises;
    expect(back).toEqual(all.map((e) => ({ ...e, key: e.id })));
  });
  it('writes one RIR the way older screens read it, and several as they are', () => {
    const with_ = (rir: number[]) =>
      requestOf({ ...all[0]!, defaults: { ...all[0]!.defaults, rir } });
    expect(with_([])).toMatchObject({
      default_rir: null,
      default_rir_by_set: null,
    });
    expect(with_([1])).toMatchObject({
      default_rir: 1,
      default_rir_by_set: null,
    });
    expect(with_([1, 1])).toMatchObject({
      default_rir: 1,
      default_rir_by_set: [1, 1],
    });
    expect(with_([2, 1])).toMatchObject({
      default_rir: null,
      default_rir_by_set: [2, 1],
    });
  });
});

describe('a record an older screen wrote', () => {
  const old = (name: string, more: object = {}) =>
    shelfOf(
      shelf([
        row('00000000-0000-4000-8000-000000000001', {
          name_en: name,
          primary_muscle_code: 'chest',
          equipment_codes: ['barbell'],
          default_reps: 8,
          ...more,
        }),
      ]),
      W,
    ).catalogue;
  it('is read without anything being made up', () => {
    const e = old('Flat Barbell Bench Press').exercises[0]!;
    expect(e).toMatchObject({
      ar: null,
      aliases: [],
      secondary: [],
      region: null,
      defaults: {
        sets: null,
        reps: { min: 8, max: 8 },
        seconds: null,
        rir: [],
        rest: null,
      },
    });
  });
  it('stands under its own name when the name says no movement', () => {
    const c = old('Zorblat');
    expect(c.movements[c.exercises[0]!.movement]).toEqual({
      en: 'Zorblat',
      ar: 'Zorblat',
    });
    // That grouping is the page's only: it is never written.
    expect(requestOf(c.exercises[0]!).movement).toBeNull();
  });
});

describe('what a workspace says of its own', () => {
  const own = (payload: object, alternatives: string[] | null = null) =>
    ownOf({ id: 'x', version: 1, payload: payload as never, alternatives });
  it('tells following from blank', () => {
    expect(
      own({
        default_rest_time: null,
        default_sets: 4,
        blank_fields: ['default_reps'],
      }),
    ).toEqual({ defaults: { sets: 4, reps: null, seconds: null } });
    expect(own({ default_rest_time: null, blank_fields: [] })).toEqual({});
    expect(own({ blank_fields: ['default_rir', 'notes'] }, [])).toEqual({
      notes: null,
      alternatives: [],
      defaults: { rir: [] },
    });
  });
  it('replaces reps by seconds as one number', () => {
    const e = all.find((x) => x.defaults.reps)!;
    const mine = own({ default_seconds: { min: 30, max: 45 } });
    expect(applied(e, mine).defaults).toMatchObject({
      reps: null,
      seconds: { min: 30, max: 45 },
    });
  });
});

describe('a change', () => {
  const e = all.find((x) => x.defaults.reps && x.ar)!;
  const patch = (c: Parameters<typeof patchOf>[0], over = false) =>
    patchOf(c, applied(e, c), over);
  it('carries only what was typed', () => {
    expect(patch({ defaults: { rest: 90 } })).toEqual({
      default_rest_time: 90,
    });
    expect(patch({ en: 'New' })).toEqual({ name_en: 'New' });
    expect(patch({ notes: null })).toEqual({ notes: null });
  });
  it('sends both halves of what is one field', () => {
    expect(patch({ defaults: { reps: { min: 5, max: 6 } } })).toEqual({
      default_reps: { min: 5, max: 6 },
      default_seconds: null,
    });
    expect(patch({ ar: 'اسم' }, true)).toEqual({
      name_en: e.en,
      name_ar: 'اسم',
    });
  });
});
