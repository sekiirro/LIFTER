import { describe, expect, it } from 'vitest';
import {
  sceneData,
  sources,
  SCENES,
  type Scene,
} from '../../../components/workout-lab/client';
import {
  EXERCISES,
  EXERCISE_BY_ID,
} from '../../../components/workout-lab/data/library';
import { copyDay, newId } from '../../../lib/workout-lab/ops';
import { hear, speaksArabic } from '../../../lib/workout-lab/spoken';
import {
  fromStored,
  toStored,
  type RefOf,
  type Tongue,
} from '../../../lib/workout-lab/stored';
import {
  rirOf,
  type Item,
  type Program,
  type Range,
} from '../../../lib/workout-lab/types';

const refOf: RefOf = (id) => {
  const e = EXERCISE_BY_ID.get(id)!;
  return {
    ref: { source: 'global', identity_id: e.id, version: e.version },
    name: e.en,
  };
};
const tongue = (ar: boolean): Tongue => ({
  ar,
  nameOf: (id) => EXERCISE_BY_ID.get(id)!.en,
  sidesOf: (id) => EXERCISE_BY_ID.get(id)!.perSide,
});
/** What a coach would call the same exercise: group ids are only names, and a list of equal numbers is one number. */
const seen = (p: Program) =>
  p.days.map((d) => {
    const groups = [...new Set(d.items.map((i) => i.group).filter(Boolean))];
    return {
      ...d,
      items: d.items.map((i) => {
        const { group, perSide, tempo, technique, ...rest } = i,
          own = i.seconds ?? i.reps,
          sides = perSide ?? EXERCISE_BY_ID.get(i.ex)!.perSide;
        return {
          ...rest,
          rir: rirOf(i),
          sides,
          tempo: tempo ?? null,
          technique: technique ?? null,
          group: group ? groups.indexOf(group) : null,
          sets: i.sets.map((s) => ({
            id: s.id,
            kind: s.kind,
            load: s.load,
            reps: s.reps ?? own,
          })),
        };
      }),
    };
  });
let seed = 7;
const roll = (n: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % n;
};
const chance = (n: number) => roll(n) === 0;
function anyItem(group?: string): Item {
  const w = roll(3),
    n = roll(6),
    ex = EXERCISES[roll(EXERCISES.length)]!;
  const r = (): Range => {
    const min = 1 + roll(30);
    return { min, max: chance(3) ? min : min + roll(20) };
  };
  const seconds = chance(4)
    ? { min: 10 + roll(90), max: 100 + roll(200) }
    : null;
  return {
    id: newId(),
    ex: ex.id,
    reps: seconds || chance(6) ? null : r(),
    seconds,
    rir: chance(5)
      ? null
      : chance(3) && n > 1
        ? Array.from({ length: n }, () => roll(6))
        : roll(6),
    rest: chance(6) ? null : chance(3) ? 1 + roll(600) : (1 + roll(40)) * 15,
    note: chance(3)
      ? 'سطر\nTempo is mine\n60 kg next week'
      : chance(3)
        ? 'Rest longer if needed'
        : '',
    alts: [],
    sets: [
      ...Array<'warmup'>(w).fill('warmup'),
      ...Array<'working'>(n).fill('working'),
    ].map((kind) => ({
      id: newId(),
      kind,
      load: { mode: 'bodyweight' },
      ...(chance(5) ? { reps: r() } : {}),
    })),
    ...(chance(4) ? { tempo: [roll(9), roll(5), roll(9), roll(3)] } : {}),
    ...(chance(5)
      ? {
          technique: {
            kind: chance(2) ? 'drop' : 'rest_pause',
            times: 1 + roll(4),
          },
        }
      : {}),
    ...(chance(5) ? { perSide: !ex.perSide } : {}),
    ...(group ? { group } : {}),
  };
}

describe('what v1 cannot hold travels in the note and comes back', () => {
  it.each([true, false])('two thousand made-up exercises, Arabic %s', (ar) => {
    for (let k = 0; k < 250; k++) {
      const items: Item[] = [];
      while (items.length < 8) {
        const pair = chance(3) ? 2 + roll(2) : 1,
          g = pair > 1 ? newId() : undefined;
        const taken = new Set<string>();
        for (let j = 0; j < pair; j++) {
          const it = anyItem(g);
          if (!taken.has(it.ex)) {
            taken.add(it.ex);
            items.push(it);
          }
        }
        if (g && taken.size === 1) delete items.at(-1)!.group;
      }
      const p: Program = {
        note: '',
        days: [{ id: newId(), kind: 'session', title: 'A', note: '', items }],
      };
      const { document, leftOut } = toStored(p, refOf, tongue(ar));
      expect(leftOut).toEqual([]);
      expect(seen(fromStored(document, tongue(ar)))).toEqual(seen(p));
      /* Read by a screen in the other language it is the same plan. */
      expect(seen(fromStored(document, tongue(!ar)))).toEqual(seen(p));
    }
  });
  it.each(SCENES.filter((s) => !['loading', 'error'].includes(s)))(
    'the sample plan %s',
    (scene) => {
      for (const l of ['ar', 'en'] as const)
        for (const program of [
          sceneData(scene as Scene, l).program,
          ...sources(l).map((s) => s.program),
        ]) {
          const p = { ...program, days: program.days.map((d) => copyDay(d)) },
            first = toStored(p, refOf, tongue(l === 'ar')).document;
          expect(seen(fromStored(first, tongue(true)))).toEqual(seen(p));
          /* Opened and saved without a change, it is the same document to the last letter. */
          expect(
            toStored(fromStored(first, tongue(true)), refOf, tongue(l === 'ar'))
              .document,
          ).toEqual(first);
        }
    },
  );
});
describe('a note stays a note', () => {
  const has = { reps: true, rir: true, rest: true, warm: 0, work: 3 };
  it('when a real field already says it', () => {
    for (const note of [
      '60 seconds',
      'RIR 2, 1, 0',
      'Rest 20 seconds',
      'راحة 20 ثانية',
    ])
      expect(hear(note, has)).toEqual({ note });
  });
  it('when something was written under it', () =>
    expect(hear('Tempo 3-1-1-0\nplease', has)).toEqual({
      note: 'Tempo 3-1-1-0\nplease',
    }));
  it('with a list that does not fit the sets', () =>
    expect(hear('Reps by set: 8, 6', has).work).toBeUndefined());
  it('and what stands above the lines is kept', () =>
    expect(hear('وقفة تحت\nتمبو \u200e3-1-1-0', has)).toEqual({
      note: 'وقفة تحت',
      tempo: [3, 1, 1, 0],
    }));
  it('a superset whose partner is gone stands alone', () => {
    const p: Program = {
      note: '',
      days: [
        {
          id: newId(),
          kind: 'session',
          title: '',
          note: '',
          items: [
            { ...anyItem(), group: 'a' },
            { ...anyItem(), group: 'a' },
          ],
        },
      ],
    };
    const { document } = toStored(p, refOf, tongue(true));
    document.days[0]!.items.pop();
    expect(
      fromStored(document, tongue(true)).days[0]!.items[0]!.group,
    ).toBeUndefined();
  });
  it('knows which language a plan speaks', () => {
    expect(speaksArabic(['x\nتمبو \u200e3-1-1-0'])).toBe(true);
    expect(speaksArabic(['Tempo 3-1-1-0'])).toBe(false);
    expect(speaksArabic(['كلام'])).toBeNull();
  });
});
