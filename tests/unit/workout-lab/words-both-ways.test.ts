/* What the Lab copies out, it reads back as the same training. */
import { describe, expect, it } from 'vitest';
import {
  dayText,
  entryFor,
  giveReps,
  swapIn,
} from '../../../components/workout-lab/actions';
import { sceneData } from '../../../components/workout-lab/client';
import {
  EXERCISES,
  exerciseNamed,
  meet,
} from '../../../components/workout-lab/data/library';
import { readCell } from '../../../components/workout-lab/Num';
import { createLab } from '../../../components/workout-lab/store';
import { applyRx } from '../../../components/workout-lab/Write';
import { search } from '../../../lib/workout-lab/find';
import {
  addItems,
  newId,
  nudgeField,
  setTimed,
} from '../../../lib/workout-lab/ops';
import { readLine, readProgram } from '../../../lib/workout-lab/read';
import { fromStored, toStored } from '../../../lib/workout-lab/stored';
import {
  rirOf,
  warmups,
  working,
  type Day,
  type Item,
} from '../../../lib/workout-lab/types';

const says = (i: Item) => ({
  ex: i.ex,
  sets: working(i),
  warm: warmups(i),
  reps: i.reps,
  seconds: i.seconds,
  rest: i.rest,
  rir: rirOf(i),
  tempo: i.tempo,
  technique: i.technique,
  perSide: i.perSide,
  group: Boolean(i.group),
});
const back = (lab: ReturnType<typeof createLab>, day: Day) =>
  readProgram(dayText(lab, day)).flatMap((d) =>
    d.lines.map((l) => {
      const e = search(lab.index, l.read.name).hits[0]!.entry;
      return { ...says(entryFor(e, l.read.rx)), group: Boolean(l.group) };
    }),
  );

describe.each(['ar', 'en'] as const)('copied and pasted back, %s', (locale) => {
  const lab = createLab(sceneData('omar', locale), 'omar', locale);
  it('keeps every day of the sample plan, warm-ups apart from working sets', () => {
    for (const day of lab
      .get()
      .program.days.filter((d) => d.kind === 'session'))
      expect(back(lab, day), day.title).toEqual(day.items.map(says));
  });
  it('keeps everything a line can say', () => {
    const e = exerciseNamed('Leg Press');
    const lines = [
      '3x8-12 rest 20 RIR 2-1-0 +2 warm-up',
      '4x10 rest 1:30 tempo 4-0-1-0 drop set x2',
      '3x12 rest 5s each side rest pause x3',
      '2x30s rest 120 @1',
      '12-15 reps',
    ];
    const items = lines
      .map((l) => entryFor(e, readLine(`Leg Press ${l}`).rx))
      .map((i, n) => (n < 2 ? { ...i, group: 'g' } : i));
    const day: Day = { id: 'd', kind: 'session', title: 'X', note: '', items };
    /* What the library adds to an unsaid number is the same both ways. */
    expect(back(lab, day)).toEqual(items.map(says));
  });
});

describe('seconds and reps', () => {
  /* No published lift is counted in seconds since 2026-12-25, but a workspace may write one that is. */
  const press = exerciseNamed('Leg Press'),
    curl = {
      ...exerciseNamed('Barbell Biceps Curl'),
      id: 'timed-lift',
      timed: true,
      reps: null,
      seconds: { min: 60, max: 60 },
    };
  meet([curl]);
  const plan = (i: Item) =>
    addItems(
      {
        note: '',
        days: [{ id: 'd', kind: 'session', title: '', note: '', items: [] }],
      },
      'd',
      [i],
    );
  const only = (p: ReturnType<typeof plan>) => p.days[0]!.items[0]!;
  it('takes 4x10 as reps, whatever the library counts in', () => {
    const i = entryFor(curl);
    expect(i.seconds).not.toBeNull();
    expect(
      only(applyRx(plan(i), new Set([i.id]), readLine('4x10 rest 90').rx)),
    ).toMatchObject({ reps: { min: 10, max: 10 }, seconds: null, rest: 90 });
    expect(entryFor(curl, readLine('x 3x10').rx)).toMatchObject({
      reps: { min: 10, max: 10 },
      seconds: null,
    });
  });
  it('lets a cell say its unit', () => {
    expect(readCell('reps', '30s', false)).toMatchObject({ unit: 'seconds' });
    expect(readCell('reps', '10 reps', true)).toMatchObject({ unit: 'reps' });
    expect(readCell('reps', '10', true)).not.toHaveProperty('unit');
    const i = entryFor(curl);
    expect(
      only(giveReps(plan(i), new Set([i.id]), { min: 10, max: 10 }, 'reps')),
    ).toMatchObject({ reps: { min: 10, max: 10 }, seconds: null });
    expect(
      only(
        setTimed(
          plan(entryFor(press, readLine('x 3x12').rx)),
          new Set([]),
          true,
        ),
      ).seconds,
    ).toBeNull();
  });
  it('never turns reps into seconds when a strength exercise is replaced', () => {
    const i = entryFor(press, readLine('x 3x8-10').rx);
    expect(only(swapIn(plan(i), new Set([i.id]), curl))).toMatchObject({
      ex: curl.id,
      reps: { min: 8, max: 10 },
      seconds: null,
    });
  });
  it('gives no made-up number when the unit has to change', () => {
    const stretch = EXERCISES.find((e) => !e.counts)!;
    const i = entryFor(press, readLine('x 3x8').rx);
    expect(only(swapIn(plan(i), new Set([i.id]), stretch))).toMatchObject({
      reps: null,
      seconds: stretch.seconds,
    });
  });
});

describe('rest to the second', () => {
  const i = {
    ...entryFor(exerciseNamed('Leg Press'), readLine('x 3x10 rest 20 @2').rx),
  };
  const dayId = newId();
  const p = addItems(
    {
      note: '',
      days: [{ id: dayId, kind: 'session', title: '', note: '', items: [] }],
    },
    dayId,
    [i],
  );
  const rest = (by: number) =>
    nudgeField(p, new Set([i.id]), 'rest', by).days[0]!.items[0]!.rest;
  it('steps to the next quarter minute', () =>
    expect([rest(1), rest(-1), rest(2)]).toEqual([30, 15, 45]));
  it('says so when the present document cannot hold it', () => {
    const { document, leftOut } = toStored(p, (ex) => ({
      ref: { source: 'global', identity_id: ex, version: 1 },
      name: 'x',
    }));
    expect(leftOut.map((x) => x.what)).toEqual(['rest_grid']);
    /* 15 would stand beside "20 seconds" in the client's plan, so nothing is stored rather than something wrong. */
    expect(fromStored(document).days[0]!.items[0]!.rest).toBeNull();
  });
});
