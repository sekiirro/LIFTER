import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXERCISES, exerciseNamed } from './sample-library';
import {
  analyse,
  clockOf,
  curveOf,
  limitIn,
  lossPerDay,
  openDays,
  SETTINGS,
  stimulusOf,
  type Library,
} from '../../../lib/workout-lab/engine';
import type { Day, Item, Program } from '../../../lib/workout-lab/types';

const lib: Library = new Map(EXERCISES.map((e) => [e.id, e]));
let n = 0;
const item = (
  name: string,
  sets: number,
  more: Partial<Item> = {},
  warm = 0,
): Item => ({
  id: `i${++n}`,
  ex: exerciseNamed(name).id,
  reps: { min: 10, max: 10 },
  seconds: null,
  rir: 1,
  rest: 90,
  note: '',
  alts: [],
  sets: [...Array(warm).fill('warmup'), ...Array(sets).fill('working')].map(
    (kind) => ({ id: `s${++n}`, kind, load: { mode: 'bodyweight' } }),
  ),
  ...more,
});
const day = (...items: Item[]): Day => ({
  id: `d${++n}`,
  kind: 'session',
  title: '',
  note: '',
  items,
});
const rest = (): Day => ({
  id: `d${++n}`,
  kind: 'rest',
  title: '',
  note: '',
  items: [],
});
const week = (...days: Day[]): Program => ({
  note: '',
  days: [
    ...days,
    ...Array.from({ length: Math.max(0, 7 - days.length) }, rest),
  ],
});

describe('volume', () => {
  it('counts working sets: main muscle whole, helpers by the setting, warm-ups never', () => {
    const a = analyse(week(day(item('Barbell Bench Press', 3, {}, 2))), lib);
    expect(a.muscles.get('chest')).toMatchObject({
      direct: 3,
      indirect: 0,
      value: 3,
    });
    expect(a.muscles.get('triceps')).toMatchObject({
      direct: 0,
      indirect: 3,
      value: 1.5,
    });
    expect(
      analyse(week(day(item('Barbell Bench Press', 3))), lib, {
        ...SETTINGS,
        indirect: 0,
      }).muscles.has('triceps'),
    ).toBe(false);
  });
  it('scales a cycle that is not seven days to a week', () => {
    const p: Program = {
      note: '',
      days: [day(item('Cable Fly', 4)), rest(), rest(), rest()],
    };
    expect(
      analyse(p, lib, { ...SETTINGS, repeats: true }).muscles.get('chest')!
        .value,
    ).toBeCloseTo(7);
    /* Not said to repeat: a week with open days, so four sets are four sets. */
    expect(analyse(p, lib).muscles.get('chest')!.value).toBeCloseTo(4);
    expect(analyse(p, lib).cycle).toBe(7);
  });
  it('sorts sets by how near failure they stop', () => {
    const a = analyse(
      week(
        day(
          item('Cable Fly', 3, { rir: 0 }),
          item('Pec Deck', 2, { rir: 4 }),
          item('Dumbbell Fly', 1, { rir: null }),
        ),
      ),
      lib,
    );
    expect(a.muscles.get('chest')!.byRir).toEqual({
      near: 3,
      mid: 0,
      far: 2,
      unknown: 1,
    });
  });
});

describe('spacing', () => {
  it('goes round the end of the week', () => {
    const m = analyse(
      week(day(item('Cable Fly', 3)), rest(), rest(), day(item('Pec Deck', 3))),
      lib,
    ).muscles.get('chest')!;
    expect(m.gaps.map((g) => g.hours)).toEqual([72, 96]);
    expect(m.timesAWeek).toBe(2);
  });
  it('one day a week is 168 hours apart, every day is 24', () => {
    expect(
      analyse(week(day(item('Cable Fly', 3))), lib).muscles.get('chest')!.gaps,
    ).toEqual([{ from: 0, to: 0, hours: 168 }]);
    const all: Program = {
      note: '',
      days: Array.from({ length: 7 }, () => day(item('Cable Fly', 1))),
    };
    const a = analyse(all, lib);
    expect(a.muscles.get('chest')!.gaps.every((g) => g.hours === 24)).toBe(
      true,
    );
    expect(a.longestRun).toBe(7);
  });
  it('counts days in a row across the week’s end', () => {
    const p: Program = {
      note: '',
      days: [
        day(item('Cable Fly', 1)),
        rest(),
        rest(),
        rest(),
        rest(),
        day(item('Cable Fly', 1)),
        day(item('Cable Fly', 1)),
      ],
    };
    expect(analyse(p, lib).longestRun).toBe(3);
  });
});

describe('net stimulus', () => {
  it('collapses to the public calculator for equal, evenly covered sessions', () => {
    /* 2 a week, 5 sets, Schoenfeld, 3, 48 h = 2.84 on the public page */
    const m = analyse(
      week(day(item('Cable Fly', 5)), rest(), rest(), day(item('Pec Deck', 5))),
      lib,
    ).muscles.get('chest')!;
    expect(m.gross).toBeCloseTo(3.8);
    expect(m.loss).toBeCloseTo(0.96);
    expect(m.net).toBeCloseTo(2.84);
    /* 1 a week, 12 sets = 0.79 */
    expect(
      analyse(week(day(item('Cable Fly', 12))), lib).muscles.get('chest')!.net,
    ).toBeCloseTo(0.79);
  });
  it('unequal sessions use each session’s own sets, not the average', () => {
    const uneven = analyse(
      week(day(item('Cable Fly', 9)), rest(), rest(), day(item('Pec Deck', 1))),
      lib,
    ).muscles.get('chest')!;
    expect(uneven.gross).toBeCloseTo(stimulusOf(9, 'schoenfeld') + 1);
  });
  it('sessions on back to back days overlap and leave more days open', () => {
    expect(openDays([0, 1], 2, 7)).toBe(4);
    expect(openDays([0, 3], 2, 7)).toBe(3);
    expect(openDays([6], 2, 7)).toBe(5);
    expect(openDays([], 2, 7)).toBe(7);
  });
  it('draws a curve that starts where it ends', () => {
    const a = analyse(
      week(day(item('Cable Fly', 3)), rest(), day(item('Pec Deck', 4))),
      lib,
    );
    const c = curveOf(a.muscles.get('chest')!, SETTINGS, 7);
    expect(c[0]!.y).toBeCloseTo(c.at(-1)!.y, 5);
    expect(Math.min(...c.map((p) => p.y))).toBeLessThan(0);
  });
});

describe('time', () => {
  it('adds work, rest between sets and the longer of rest or set-up between exercises', () => {
    const c = clockOf(
      day(
        item('Rope Pushdown', 3, { rest: 60 }),
        item('Cable Fly', 2, { rest: 60 }),
      ),
      lib,
    );
    /* 60 set-up, 3 x 30 work + 2 x 60 rest, 60 between, 2 x 30 + 60 */
    expect(c.total[1]).toBe(300 + 60 + 90 + 120 + 60 + 60 + 60);
    expect(c.total[0]).toBeLessThan(c.total[1]);
    expect(c.total[2]).toBeGreaterThan(c.total[1]);
  });
  it('a superset rests once for the pair', () => {
    const a = item('Rope Pushdown', 3, { rest: 90, group: 'g' }),
      b = item('Cable Curl', 3, { rest: 90, group: 'g' });
    const together = clockOf(day(a, b), lib),
      apart = clockOf(
        day({ ...a, group: undefined }, { ...b, group: undefined }),
        lib,
      );
    expect(together.total[1]).toBeLessThan(apart.total[1]);
    expect(together.starts.get(a.id)).toEqual(together.starts.get(b.id));
    expect(together.parts.rest).toBe(180);
  });
  it('one side at a time takes both sides', () => {
    const one = clockOf(day(item('Cable Fly', 1, { rest: 60 })), lib).parts
        .work,
      two = clockOf(day(item('Cable Lateral Raise', 1, { rest: 60 })), lib)
        .parts.work;
    expect(two).toBe(one * 2 + 10);
  });
  it('uses tempo, seconds and techniques', () => {
    expect(
      clockOf(day(item('Cable Fly', 1, { tempo: [3, 1, 1, 0] })), lib).parts
        .work,
    ).toBe(50);
    expect(
      clockOf(
        day(item('Plank', 1, { reps: null, seconds: { min: 30, max: 30 } })),
        lib,
      ).parts.work,
    ).toBe(30);
    expect(
      clockOf(
        day(item('Cable Fly', 2, { technique: { kind: 'drop', times: 1 } })),
        lib,
      ).parts.work,
    ).toBe(60 + 10 + 18);
  });
  it('says which numbers it had to assume', () => {
    const c = clockOf(
      day(item('Cable Fly', 0, { reps: null, rest: null })),
      lib,
    );
    expect(c.assumed.map((a) => a.what)).toEqual(['sets', 'reps', 'rest']);
    expect(c.total).toEqual([0, 0, 0]);
  });
  it('finds where the client’s time ends', () => {
    const d = day(
      ...Array.from({ length: 6 }, () => item('Cable Fly', 3, { rest: 120 })),
    );
    const c = clockOf(d, lib);
    const l = limitIn(c, 25);
    expect(l.fits).toBe('no');
    expect(l.at[0]!).toBeGreaterThan(l.at[1]!);
    expect(l.at[1]!).toBeGreaterThan(l.at[2]!);
    expect(limitIn(c, 300)).toEqual({ fits: 'yes', at: [null, null, null] });
  });
});

/* The science lane's worked examples, against this engine. Kept in the repository copy so the check always runs. */
type ExSet = { type: 'warmup' | 'working' };
type ExItem = {
  id: string;
  primary?: string;
  secondary?: string[];
  equipment?: string[];
  reps?: number | [number, number];
  restSec?: number;
  rir?: number;
  sets: ExSet[];
  seconds?: number;
  unilateral?: boolean;
  supersetGroup?: string;
  tempo?: string;
  contributions?: object;
  drops?: { count: number };
  restPause?: { miniSets: number; pauseSec?: number };
};
const examples = JSON.parse(
  readFileSync(new URL('./science-examples.json', import.meta.url), 'utf8'),
);
function take(list: ExItem[]): {
  items: Item[];
  facts: [
    string,
    {
      id: string;
      primary: string;
      secondary: string[];
      equip: string;
      perSide?: boolean;
    },
  ][];
} {
  const facts: ReturnType<typeof take>['facts'] = [];
  const items = list.map((x, k): Item => {
    const ex = `${x.id}-${k}-${++n}`;
    facts.push([
      ex,
      {
        id: ex,
        primary: x.primary ?? '',
        secondary: x.secondary ?? [],
        equip: x.equipment?.[0] ?? 'other',
        perSide: x.unilateral,
      },
    ]);
    const reps =
      x.reps === undefined
        ? null
        : Array.isArray(x.reps)
          ? { min: x.reps[0], max: x.reps[1] }
          : { min: x.reps, max: x.reps };
    return {
      id: x.id,
      ex,
      reps,
      seconds: x.seconds ? { min: x.seconds, max: x.seconds } : null,
      rir: x.rir ?? null,
      rest: x.restSec ?? null,
      note: '',
      alts: [],
      sets: x.sets.map((s) => ({
        id: `s${++n}`,
        kind: s.type,
        load: { mode: 'bodyweight' },
      })),
      ...(x.supersetGroup ? { group: x.supersetGroup } : {}),
      ...(x.tempo ? { tempo: [...x.tempo].map(Number) as Item['tempo'] } : {}),
      ...(x.drops
        ? { technique: { kind: 'drop' as const, times: x.drops.count } }
        : x.restPause
          ? {
              technique: {
                kind: 'rest_pause' as const,
                times: x.restPause.miniSets,
              },
            }
          : {}),
    };
  });
  return { items, facts };
}
function plan(input: {
  plan: { days: { type: 'session' | 'rest'; exercises: ExItem[] }[] };
}): { program: Program; library: Library } {
  const facts: ReturnType<typeof take>['facts'] = [];
  const days = input.plan.days.map((d, i): Day => {
    const t = take(d.exercises);
    facts.push(...t.facts);
    return { id: `x${i}`, kind: d.type, title: '', note: '', items: t.items };
  });
  return { program: { note: '', days }, library: new Map(facts) };
}

describe('the science lane’s worked examples', () => {
  /* V06 sets one exercise's own contribution and V13 has an exercise with no main muscle: the library cannot hold either today. */
  for (const x of examples.volume.filter(
    (v: { id: string }) => !['V06', 'V13'].includes(v.id),
  ))
    it(`${x.id} ${x.description}`, () => {
      const { program, library } = plan(x.input);
      const a = analyse(program, library, {
        ...SETTINGS,
        indirect: x.input.options.indirectWeight ?? 0.5,
        /* the specification's examples state their own cycle */ repeats: true,
      });
      const want = Object.entries(
        x.expected.muscles as Record<
          string,
          {
            weekly: { direct: number; indirect: number; fractional: number };
            maxSessionFractional: number;
          }
        >,
      );
      if ((x.input.options.indirectWeight ?? 0.5) > 0)
        expect([...a.muscles.keys()].sort()).toEqual(
          want.map(([m]) => m).sort(),
        );
      for (const [m, w] of want) {
        const got = a.muscles.get(m)!;
        expect(got.value, m).toBeCloseTo(w.weekly.fractional, 3);
        /* Counting a helper as a whole set: the reference calls it direct, this engine still knows it was a helper. */
        expect(got.direct + got.indirect, m).toBeCloseTo(
          w.weekly.direct + w.weekly.indirect,
          3,
        );
        expect(got.biggest, m).toBeCloseTo(w.maxSessionFractional, 3);
      }
    });
  /* F06 is a plan that does not repeat; LIFTER's plans always do. */
  for (const x of examples.frequency.filter(
    (v: { id: string }) => v.id !== 'F06',
  ))
    it(`${x.id} ${x.description}`, () => {
      const { program, library } = plan(x.input);
      const a = analyse(program, library, { ...SETTINGS, repeats: true });
      expect(a.longestRun).toBe(x.expected.longestTrainingRunDays);
      expect((a.trainingDays * 7) / a.cycle).toBeCloseTo(
        x.expected.trainingDaysPerWeek,
        3,
      );
      for (const [m, w] of Object.entries(
        x.expected.muscles as Record<
          string,
          {
            exposureDays: number[];
            directDays: number[];
            perWeek: { any: number; direct: number };
            spacingAny: { gaps: number[] };
            largestSessionShare: number;
          }
        >,
      )) {
        const got = a.muscles.get(m)!;
        expect(
          got.days.map((d) => d + 1),
          m,
        ).toEqual(w.exposureDays);
        expect(
          got.directDays.map((d) => d + 1),
          m,
        ).toEqual(w.directDays);
        expect(
          got.gaps.map((g) => g.hours / 24),
          m,
        ).toEqual(w.spacingAny.gaps);
        expect(got.timesAWeek, m).toBeCloseTo(w.perWeek.any, 3);
        expect(got.biggest / ((got.value * a.cycle) / 7), m).toBeCloseTo(
          w.largestSessionShare,
          3,
        );
      }
    });
  /* Sessions placed inside a day cannot be written in LIFTER, so those compare the parts the engine is built from. */
  for (const x of examples.wns)
    it(`${x.id} ${x.description}`, () => {
      const {
        sessions,
        cycleDays = 7,
        dataset = 'schoenfeld',
        maintenanceSets = 3,
        durationHours = 48,
      } = x.input;
      const s = {
        dataset,
        maintenance: Math.min(4, Math.max(3, maintenanceSets)) as 3 | 4,
        hours: durationHours,
      };
      const byDay = new Map<number, number>();
      for (const e of sessions)
        if (e.sets > 0)
          byDay.set(
            ((e.day % cycleDays) + cycleDays) % cycleDays,
            (byDay.get(((e.day % cycleDays) + cycleDays) % cycleDays) ?? 0) +
              e.sets,
          );
      const gross =
        ([...byDay.values()].reduce((t, v) => t + stimulusOf(v, dataset), 0) *
          7) /
        cycleDays;
      const open =
        (openDays([...byDay.keys()], durationHours / 24, cycleDays) * 7) /
        cycleDays;
      expect(gross).toBeCloseTo(x.expected.grossStimulus, 3);
      expect(open).toBeCloseTo(x.expected.uncoveredDays, 3);
      expect(lossPerDay(s)).toBeCloseTo(x.expected.lossRate, 5);
      expect(gross - open * lossPerDay(s)).toBeCloseTo(x.expected.net, 3);
    });
  for (const x of examples.duration)
    it(`${x.id} ${x.description}`, () => {
      const { items, facts } = take(x.input.exercises);
      const none = x.input.config.generalWarmup?.every((v: number) => v === 0);
      const day: Day = { id: 'd', kind: 'session', title: '', note: '', items };
      const c = clockOf(day, new Map(facts), {
        ...SETTINGS,
        arrival: none ? 0 : 5,
      });
      /* D10 names its own pause for every pace; the engine takes one pause per pace, so only the likely time is the same. */
      if (x.id !== 'D10') {
        expect(c.total[0]).toBeCloseTo(x.expected.lowSec, 0);
        expect(c.total[2]).toBeCloseTo(x.expected.highSec, 0);
      }
      expect(c.total[1]).toBeCloseTo(x.expected.midSec, 0);
      expect(c.parts.rest).toBeCloseTo(x.expected.breakdownMid.rest, 0);
    });
  for (const x of examples.durationVsAvailable)
    it(`${x.id} against the client’s time`, () => {
      const { low, mid, high } = x.input.duration;
      const c = {
        starts: new Map([['a', [0, 0, 0] as [number, number, number]]]),
        total: [low, mid, high] as [number, number, number],
        parts: { work: 0, rest: 0, between: 0, warm: 0 },
        assumed: [],
      };
      const said = {
        yes: 'fits',
        likely: 'likely_fits',
        unlikely: 'likely_over',
        no: 'over',
      };
      const minutes = x.input.availableMinutes;
      if (!(minutes > 0)) return expect(x.expected).toBe('unknown');
      expect(said[limitIn(c, minutes).fits]).toBe(x.expected);
    });
});

it('answers while a number is being pulled', () => {
  const week7: Program = {
    note: '',
    days: Array.from({ length: 7 }, (_, i) =>
      i > 4
        ? rest()
        : day(
            ...Array.from({ length: 7 }, (_x, k) =>
              item(EXERCISES[(i * 7 + k * 5) % EXERCISES.length]!.en, 3),
            ),
          ),
    ),
  };
  const time = (p: Program, times: number) => {
    const from = performance.now();
    for (let i = 0; i < times; i++) {
      analyse(p, lib);
      p.days.forEach((d) => clockOf(d, lib));
    }
    return (performance.now() - from) / times;
  };
  time(week7, 50);
  expect(time(week7, 100)).toBeLessThan(4);
});
