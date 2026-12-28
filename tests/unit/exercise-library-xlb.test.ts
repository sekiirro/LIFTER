import { describe, expect, it } from 'vitest';
import data from '../../lib/exercise-catalog/private/seed.json';
import type { Catalogue, Prescription } from '../../lib/exercise-catalog/types';
import type { Answer } from '../../components/exercise-library/xlb/port';
import {
  applied,
  arabicName,
  factsOf,
  parseNumber,
  runsOf,
  sayPrescription,
  sections,
  settled,
  trimmed,
  uneven,
  videoOf,
  withNumber,
  writeNumber,
} from '../../components/exercise-library/xlb/model';

const all = data as unknown as Catalogue;
const ready = all.exercises.filter((e) => !e.ask.length);
const none: Prescription = {
  sets: null,
  reps: null,
  seconds: null,
  rir: [],
  rest: null,
};

describe('one line is one exercise', () => {
  const all_ = sections(ready, all.movements);
  it('loses no exercise and repeats none', () => {
    const keys = all_.flatMap((s) =>
      s.runs.flatMap((r) => r.list.map((e) => e.key)),
    );
    expect(keys.length).toBe(ready.length);
    expect(new Set(keys).size).toBe(ready.length);
    for (const s of all_)
      expect(s.count).toBe(s.runs.reduce((n, r) => n + r.list.length, 0));
  });
  it('no two exercises have the same name, in either language', () => {
    for (const loc of ['en', 'ar'] as const) {
      const names = all.exercises.flatMap((e) => e[loc] ?? []);
      expect(new Set(names).size).toBe(names.length);
    }
  });
  it('an Arabic name says its movement first', () => {
    const own = new Set([
      'hack-squat',
      'hip-abduction-machine',
      'hip-adduction-machine',
    ]);
    for (const e of ready)
      if (!own.has(e.key))
        expect(e.ar, e.key).toMatch(
          new RegExp(
            `^${e.movement === 'hip_extension' ? 'مد حوض' : all.movements[e.movement]!.ar}`,
          ),
        );
  });
  it('puts the big lifts first, the same equipment together, and stretches last', () => {
    const chest = all_[0]!;
    expect(chest.muscle).toBe('chest');
    expect(chest.runs.map((r) => r.movement)).toEqual([
      'chest_press',
      'chest_fly',
      'stretch',
    ]);
    expect(chest.runs[0]!.list.map((e) => e.equipment[0])).toEqual([
      'dumbbell',
      'dumbbell',
      'machine',
      'machine',
      'machine',
      'machine',
      'smith_machine',
    ]);
    for (const s of all_) {
      const at = s.runs.findIndex((r) => r.movement === 'stretch');
      if (at >= 0) expect(at).toBe(s.runs.length - 1);
    }
  });
  it('a movement nobody has written before still has a place', () => {
    expect(
      runsOf(
        [{ ...ready[0]!, movement: 'm-123' }, ...ready.slice(1, 3)],
        null,
        all.movements,
      ).at(-1)!.movement,
    ).toBe('m-123');
  });
});

describe('what makes an exercise different', () => {
  const of = (key: string) =>
    factsOf(all.exercises.find((e) => e.key === key)!.traits, all.traits, 'en');
  it('puts every word under the question it answers', () => {
    expect(of('cuffed-low-to-high-cable-fly')).toEqual([
      { axis: 'path', text: 'Low to high' },
      { axis: 'grip', text: 'Cuffed' },
    ]);
    expect(of('seated-low-to-high-cable-fly')).toEqual([
      { axis: 'body', text: 'Seated' },
      { axis: 'path', text: 'Low to high' },
    ]);
    expect(of('leg-press')).toEqual([]);
  });
  it('drops no word', () => {
    for (const e of all.exercises)
      expect(
        factsOf(e.traits, all.traits, 'en').flatMap((f) => f.text.split(', '))
          .length,
      ).toBe(e.traits.length);
  });
  it('offers an Arabic name in the order of the library', () => {
    expect(arabicName('chest_press', 'dumbbell', ['low_incline'], all)).toBe(
      'ضغط صدر دمبل ميل بسيط',
    );
    expect(arabicName('row', 'other', [], all)).toBe('تجديف');
    expect(arabicName('m-123', 'dumbbell', [], all)).toBeNull();
  });
});

describe('reading numbers', () => {
  const read = (f: 'sets' | 'reps' | 'rir' | 'rest', s: string) =>
    parseNumber(f, s);
  it('keeps unknown, zero and a value apart', () => {
    expect(read('rir', '')).toEqual({ ok: true, value: { rir: [] } });
    expect(read('rir', '0')).toEqual({ ok: true, value: { rir: [0] } });
    expect(read('rest', '')).toEqual({ ok: true, value: { rest: null } });
    expect(read('rest', '0')).toEqual({ ok: true, value: { rest: 0 } });
    expect(writeNumber('rir', { ...none, rir: [0] })).toBe('0');
    expect(writeNumber('rir', none)).toBe('');
  });
  it('reads ranges, holds and Arabic digits', () => {
    expect(read('reps', '٨-١٢')).toEqual({
      ok: true,
      value: { reps: { min: 8, max: 12 }, seconds: null },
    });
    expect(read('reps', '30–60 s')).toEqual({
      ok: true,
      value: { seconds: { min: 30, max: 60 }, reps: null },
    });
    expect(read('reps', '45 ثانية')).toEqual({
      ok: true,
      value: { seconds: { min: 45, max: 45 }, reps: null },
    });
    expect(read('reps', '12-8')).toEqual({ ok: false, problem: 'order' });
  });
  it('keeps one RIR per set, in order', () => {
    expect(read('rir', '2 1 0')).toEqual({
      ok: true,
      value: { rir: [2, 1, 0] },
    });
    expect(read('rir', '2/1/0')).toEqual({
      ok: true,
      value: { rir: [2, 1, 0] },
    });
    expect(read('rir', '7').ok).toBe(false);
    expect(withNumber(none, { rir: [2, 1, 0] }).sets).toBe(3);
    expect(withNumber({ ...none, sets: 4 }, { rir: [2, 1, 0] }).sets).toBe(4);
    expect(uneven({ ...none, sets: 4, rir: [2, 1, 0] })).toBe(true);
  });
  it('rest is seconds or minutes, in steps of 15, and is never rounded behind your back', () => {
    for (const s of ['90', '90s', '1:30', '1.5m'])
      expect(read('rest', s)).toEqual({ ok: true, value: { rest: 90 } });
    expect(read('rest', '100')).toEqual({ ok: false, problem: 'step' });
    expect(read('rest', '900')).toEqual({ ok: false, problem: 'rest' });
  });
  it('every seed value survives being shown and read back', () => {
    for (const e of all.exercises)
      for (const f of ['sets', 'reps', 'rir', 'rest'] as const) {
        const text = writeNumber(f, e.defaults);
        const back = parseNumber(f, text);
        expect(back.ok, `${e.key} ${f} ${text}`).toBe(true);
        if (back.ok)
          expect(writeNumber(f, withNumber(e.defaults, back.value))).toBe(text);
      }
  });
  it('says a prescription without inventing the missing part', () => {
    expect(
      sayPrescription(
        {
          sets: 2,
          reps: { min: 8, max: 12 },
          seconds: null,
          rir: [1, 0],
          rest: null,
        },
        'en',
      ),
    ).toBe('2 × 8–12, RIR 1 / 0');
    expect(sayPrescription(none, 'en')).toBe('');
    // Inside Arabic each group of numbers is kept left to right, or 7–9 would be drawn as 9–7.
    expect(
      sayPrescription(
        {
          sets: 2,
          reps: { min: 7, max: 9 },
          seconds: null,
          rir: [1],
          rest: 90,
        },
        'ar',
      ),
    ).toBe('\u20662 × 7–9\u2069، \u2066RIR 1\u2069، راحة 90 ثانية');
    expect(
      sayPrescription(
        {
          sets: 1,
          reps: null,
          seconds: { min: 30, max: 60 },
          rir: [],
          rest: null,
        },
        'ar',
      ),
    ).toBe('\u20661 × 30–60 s\u2069');
  });
});

describe('changes', () => {
  const e = ready[0]!;
  it('disappear when the old value is typed back', () => {
    expect(trimmed(e, { defaults: { rest: 90 } })).toEqual({
      defaults: { rest: 90 },
    });
    expect(trimmed(e, { defaults: { rest: e.defaults.rest } })).toBeNull();
    expect(applied(e, { defaults: { rest: 90 } }).defaults).toEqual({
      ...e.defaults,
      rest: 90,
    });
  });
});

it('accepts the video hosts the product plays and nothing else', () => {
  expect(videoOf('https://youtu.be/dQw4w9WgXcQ')).toMatchObject({
    ok: true,
    host: 'youtube',
  });
  expect(videoOf('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toMatchObject({
    ok: true,
    id: 'dQw4w9WgXcQ',
  });
  expect(videoOf('https://drive.google.com/file/d/abc123/view')).toMatchObject({
    ok: true,
    host: 'drive',
  });
  for (const bad of [
    '',
    'youtube',
    'http://youtu.be/dQw4w9WgXcQ',
    'https://example.com/v.mp4',
    'javascript:alert(1)',
  ])
    expect(videoOf(bad).ok).toBe(false);
});

describe('the private records', () => {
  const waiting = all.exercises.filter((e) => e.ask.length);
  it('carry no muscle that nobody supplied', () => {
    expect(waiting).toHaveLength(48);
    for (const e of waiting) {
      expect(e.primary).toBeNull();
      expect(e.secondary).toEqual([]);
      expect(e.region).toBeNull();
    }
  });
  it('are never published with something missing, whatever is answered', () => {
    const answers: Answer[] = [
      { kind: 'different' },
      { kind: 'setup', note: 'Seat low' },
      { kind: 'equipment', equipment: 'cable' },
      { kind: 'muscle', primary: 'chest', secondary: [] },
    ];
    for (const e of waiting)
      for (const a of answers) {
        const after = settled(e, a, all.exercises);
        if (!after.ask.length) {
          expect(after.primary, e.key).toBeTruthy();
          expect(after.equipment.length, e.key).toBeGreaterThan(0);
        }
        // Only an answer about muscles fills a muscle.
        if (a.kind !== 'muscle') expect(after.primary, e.key).toBeNull();
      }
  });
  it('can all be completed: every question that is left gets asked, once', () => {
    for (const e of waiting) {
      let now = e;
      for (let n = 0; now.ask.length && n < 8; n++) {
        const code = now.ask[0]!.code;
        now = settled(
          now,
          code === 'equipment'
            ? { kind: 'equipment', equipment: 'cable' }
            : code === 'muscle' || code === 'muscle_missing'
              ? { kind: 'muscle', primary: 'chest', secondary: [] }
              : { kind: 'different' },
          all.exercises,
        );
      }
      expect(now.ask, e.key).toEqual([]);
      expect(now.primary, e.key).toBe('chest');
      expect(now.equipment.length, e.key).toBeGreaterThan(0);
    }
  });
});
