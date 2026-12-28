import { describe, expect, it } from 'vitest';
import { EXERCISES, INDEX } from '../../../components/workout-lab/data/library';
import {
  alternatives,
  buildIndex,
  search,
} from '../../../lib/workout-lab/find';
import { readLine, readProgram } from '../../../lib/workout-lab/read';
import { rirOf, type Item } from '../../../lib/workout-lab/types';

const index = buildIndex(INDEX, EXERCISES);
const top = (q: string, n = 1) =>
  search(index, q)
    .hits.slice(0, n)
    .map((h) => h.entry.en);

describe('reading a prescription', () => {
  it.each([
    [
      'بنش دامبل 3 مجاميع 8-12 راحة 90 ثانية',
      { sets: 3, reps: { min: 8, max: 12 }, rest: 90 },
      'بنش دامبل',
    ],
    ['صدر 3 مجموعات راحة 20 ثانية', { sets: 3, rest: 20 }, 'صدر'],
    [
      'press 3x10 rest 70',
      { sets: 3, reps: { min: 10, max: 10 }, rest: 70 },
      'press',
    ],
    [
      'cable fly 3x12 drop',
      {
        sets: 3,
        reps: { min: 12, max: 12 },
        technique: { kind: 'drop', times: 1 },
      },
      'cable fly',
    ],
    [
      'cable fly 3x12 unilateral',
      { sets: 3, reps: { min: 12, max: 12 }, perSide: true },
      'cable fly',
    ],
    [
      'cable fly 3x12/side',
      { sets: 3, reps: { min: 12, max: 12 }, perSide: true },
      'cable fly',
    ],
    [
      'Lat Pulldown 3x10 @2RIR 90s',
      { sets: 3, reps: { min: 10, max: 10 }, rir: 2, rest: 90 },
      'Lat Pulldown',
    ],
    [
      'Incline Dumbbell Press 3x8-10',
      { sets: 3, reps: { min: 8, max: 10 } },
      'Incline Dumbbell Press',
    ],
    [
      'بنش مايل ٣×٨-١٢ راحة دقيقتين',
      { sets: 3, reps: { min: 8, max: 12 }, rest: 120 },
      'بنش مايل',
    ],
    [
      'Leg press 4 sets of 12 reps rest 2 min RPE 8',
      { sets: 4, reps: { min: 12, max: 12 }, rest: 120, rir: 2 },
      'Leg press',
    ],
    ['Plank 3x30s', { sets: 3, seconds: { min: 30, max: 30 } }, 'Plank'],
    [
      'سكوات 4*6 راحة 1:30 +2 تسخين',
      { sets: 4, reps: { min: 6, max: 6 }, rest: 90, warm: 2 },
      'سكوات',
    ],
    [
      'Cable Fly 2x15 tempo 3-1-1-0',
      { sets: 2, reps: { min: 15, max: 15 }, tempo: [3, 1, 1, 0] },
      'Cable Fly',
    ],
    [
      'بلغاري 3 مجموعات 10 عدات لكل رجل',
      { sets: 3, reps: { min: 10, max: 10 }, perSide: true },
      'بلغاري',
    ],
    [
      'Hack squat 3x8 100kg @1',
      {
        sets: 3,
        reps: { min: 8, max: 8 },
        load: { mode: 'added_weight', value: '100', unit: 'kg' },
        rir: 1,
      },
      'Hack squat',
    ],
    [
      'رفرفة جانبي مجموعتين 15 عدة راحة دقيقة',
      { sets: 2, reps: { min: 15, max: 15 }, rest: 60 },
      'رفرفة جانبي',
    ],
    ['بنش بار', {}, 'بنش بار'],
  ])('%s', (line, rx, name) => {
    const read = readLine(line);
    expect(read.rx).toEqual(rx);
    expect(read.name).toBe(name);
  });
  it('says when it rounded or converted', () => {
    expect(readLine('صدر راحة 20 ثانية').notes).toEqual([]);
    expect(readLine('press rest 11 min').notes).toContain('rest_rounded');
    expect(readLine('Squat 3x5 RPE 8').notes).toContain('rpe_converted');
  });
  it('marks the understood words where they stand', () => {
    const line = 'Lat Pulldown 3x10 @2RIR 90s';
    expect(readLine(line).pieces.map((p) => line.slice(p.from, p.to))).toEqual([
      '3x10',
      '@2RIR',
      '90s',
    ]);
    const ar = 'بنش دامبل ٣×١٠ راحة ٩٠';
    expect(readLine(ar).pieces.map((p) => ar.slice(p.from, p.to))).toEqual([
      '٣×١٠',
      'راحة ٩٠',
    ]);
  });
});

describe('a pasted program', () => {
  it("reads the owner's example", () => {
    const [day, ...none] = readProgram(
      'Push Day\nIncline Dumbbell Press 3x8-10\nMachine Chest Press 3x12\nCable Fly 2x15\nRest 90 seconds',
    );
    expect(none).toHaveLength(0);
    expect(day!.title).toBe('Push Day');
    expect(
      day!.lines.map((l) => [l.read.name, l.read.rx.sets, l.read.rx.rest]),
    ).toEqual([
      ['Incline Dumbbell Press', 3, 90],
      ['Machine Chest Press', 3, 90],
      ['Cable Fly', 2, 90],
    ]);
  });
  it('reads Arabic days, bullets, a rest day and a WhatsApp stamp', () => {
    const days = readProgram(
      '[12/05, 9:41 PM] Coach Ali: اليوم الأول: صدر وتراي\n- بنش بار 4×6-8\n• تفتيح كابل 3*15 راحة 60\n\nاليوم الثاني: راحة\nاليوم الثالث\n1. سكوات 4x8\n2) ليج بريس 3x12',
    );
    expect(days.map((d) => [d.title, d.rest, d.lines.length])).toEqual([
      ['اليوم الأول: صدر وتراي', false, 2],
      ['اليوم الثاني: راحة', true, 0],
      ['اليوم الثالث', false, 2],
    ]);
  });
  it('keeps supersets written as A1, A2', () => {
    const [day] = readProgram(
      'A1. Cable Fly 3x15\nA2. Rope Pushdown 3x12\nB1 Plank 3x30s',
    );
    expect(day!.lines.map((l) => l.group)).toEqual(['A', 'A', 'B']);
  });
});

describe('finding an exercise', () => {
  it.each([
    ['هاك سكوات', 'Hack Squat'],
    ['hack squat', 'Hack Squat'],
    ['ليج بريس', 'Leg Press'],
    ['leg press', 'Leg Press'],
    ['stiff leg deadlift', 'Stiff-Leg Deadlift'],
    ['frontal plane lat pulldown', 'Frontal Plane Lat Pulldown'],
    ['فراشة صدر', 'Pec Deck Fly'],
    ['سمانة قاعد', 'Seated Calf Raise'],
  ])('%s', (q, name) => expect(top(q)[0]).toBe(name));
  it('understands muscles and regions', () => {
    for (const q of ['باي', 'تمرين باي', 'biceps', 'biceps cable'])
      expect(
        search(index, q, { limit: 6 }).hits.every(
          (h) => h.entry.primary === 'biceps',
        ),
        q,
      ).toBe(true);
    for (const q of ['صدر علوي', 'incline chest', 'الصدر العلوي'])
      expect(
        search(index, q, { limit: 5 }).hits.every(
          (h) =>
            h.entry.primary === 'chest' && h.entry.region === 'upper_chest',
        ),
        q,
      ).toBe(true);
    expect(
      search(index, 'biceps cable').hits.every(
        (h) => h.entry.equip === 'cable',
      ),
    ).toBe(true);
  });
  it('is sure only when it should be', () => {
    expect(search(index, 'Leg Press').confidence).toBe('exact');
    expect(search(index, 'باي').confidence).toBe('several');
    expect(search(index, 'صدر').confidence).toBe('several');
    expect(search(index, 'zzzz').confidence).toBe('none');
    /* A word that is an exercise of its own is never turned into another one. */
    for (const q of ['Plank', 'belt', 'rack'])
      expect(search(index, q), q).toMatchObject({
        confidence: 'none',
        hits: [],
        guess: null,
      });
    expect(search(index, 'latral raise').guess).toBe('latral');
    expect(search(index, 'latral raise').hits[0]!.entry.en).toMatch(
      /Lateral Raise/,
    );
    expect(search(index, 'Leg Press').guess).toBeNull();
  });
  it('says which name word the coach did not say, and is not sure then', () => {
    const r = search(index, 'rdl');
    expect(r.confidence).toBe('several');
    expect(r.hits[0]!.unsaid.length).toBeGreaterThan(0);
  });
  it('puts the client’s equipment first without hiding the rest', () => {
    const hits = search(index, 'صدر', {
      prefer: new Set(['dumbbell', 'bodyweight']),
      limit: 30,
    }).hits;
    expect(['dumbbell', 'bodyweight']).toContain(hits[0]!.entry.equip);
    expect(hits.some((h) => h.entry.equip === 'machine')).toBe(true);
  });
  it('offers stand-ins with a reason, never the exercise itself', () => {
    const e = EXERCISES.find((x) => x.en === 'Incline Machine Chest Press')!;
    const list = alternatives(index, e.id);
    expect(list.some((a) => a.entry.id === e.id)).toBe(false);
    expect(list[0]!.reasons).toContain('same_muscle');
  });
  it('shows nothing from the owner’s private queue', () => {
    expect(EXERCISES).toHaveLength(86);
    expect(EXERCISES.some((e) => e.en === 'Bayesian Cable Curl')).toBe(false);
  });
  it('uses Western digits in Arabic names', () =>
    expect(EXERCISES.some((e) => /[٠-٩]/.test(e.ar))).toBe(false));
});

describe('one RIR for each set', () => {
  it.each([
    ['رفرفة جانبي 3×8-12 RIR 2-1-0', [2, 1, 0]],
    ['Hack squat 3x8 2,1,0 RIR', [2, 1, 0]],
    ['Leg press 2x10 @2/0', [2, 0]],
    ['Leg press 2x10 RIR 2-0', [2, 0]],
    ['Leg press 3x10 RIR 1-2', 1],
    ['Leg press 3x10 @2', 2],
    ['Leg press 3x10 RIR 2', 2],
    ['Leg press 3x8 RIR 3 rest 90', 3],
    ['Leg press 3x8 2 RIR', 2],
    ['Leg press 3x8-10 1RIR', 1],
  ])('%s', (line, rir) => {
    expect(readLine(line).rx.rir).toEqual(rir);
    expect(readLine(line).rx.reps).toBeDefined();
  });
  it('asks only the sets that exist', () => {
    const item = (rir: number | number[] | null, n: number): Item => ({
      id: 'a',
      ex: 'x',
      reps: null,
      seconds: null,
      rir,
      rest: null,
      note: '',
      alts: [],
      sets: Array.from({ length: n }, (_, i) => ({
        id: `${i}`,
        kind: 'working',
        load: { mode: 'bodyweight' },
      })),
    });
    expect(rirOf(item([2, 1, 0], 2))).toEqual([2, 1]);
    expect(rirOf(item([2, 1], 4))).toEqual([2, 1, 1, 1]);
    expect(rirOf(item([2, 1, 0], 1))).toBe(2);
    expect(rirOf(item([2, 1, 0], 0))).toEqual([2, 1, 0]);
    expect(rirOf(item(1, 3))).toBe(1);
  });
});
