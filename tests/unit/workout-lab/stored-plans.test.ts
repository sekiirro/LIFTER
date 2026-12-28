/*
 * Every sample plan as the stored document v1, and as the lab saves it, with what v1 cannot hold in the note. Always checks; with
 * PLANS_OUT=<folder> it also writes them as JSON for whoever has to save, publish and print them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { entryFor } from '../../../components/workout-lab/actions';
import {
  sceneData,
  sources,
  type Scene,
} from '../../../components/workout-lab/client';
import {
  EXERCISE_BY_ID,
  exerciseNamed,
} from '../../../components/workout-lab/data/library';
import { addItems, blankDay, copyDay } from '../../../lib/workout-lab/ops';
import { readLine } from '../../../lib/workout-lab/read';
import {
  fromStored,
  toStored,
  type RefOf,
} from '../../../lib/workout-lab/stored';
import type { Item, Program } from '../../../lib/workout-lab/types';

const OUT = process.env.PLANS_OUT;
const refOf: RefOf = (id) => {
  const e = EXERCISE_BY_ID.get(id)!;
  return {
    ref: { source: 'global', identity_id: e.id, version: e.version },
    name: e.en,
  };
};
/** Sample rows have short made-up ids; a stored plan has real ones, as every row made on the page does. */
const real = (p: Program): Program => ({
  ...p,
  days: p.days.map((d) => copyDay(d)),
});

/** One day with everything v1 has no field for. */
function beyond(locale: 'ar' | 'en'): Program {
  const lines: [string, string, Partial<Item>?][] = [
    [
      'Low Incline Dumbbell Chest Press',
      '3x8-10 rest 120 RIR 2-1-0 +2 warm-up tempo 3-1-1-0',
      {
        note:
          locale === 'ar'
            ? 'وقفة ثانية تحت'
            : 'Pause for a second at the bottom',
      },
    ],
    ['Cable Lateral Raise', '3x12-15 rest 60 @1', { group: 'pair' }],
    ['Dumbbell Biceps Curl', '3x10 rest 75 @1', { group: 'pair' }],
    ['Leg Press', '4x10 rest 90 @1 100kg drop set x2'],
    ['Lying Leg Curl', '3x12 rest 60 @0 rest pause x3'],
    ['Hack Squat', '3x8 rest 20 @2 each side'],
    ['Quadriceps Stretch', '2x30-45s rest 30'],
  ];
  const day = {
    ...blankDay('session', locale === 'ar' ? 'كل حاجة' : 'Everything'),
    note: locale === 'ar' ? 'ملحوظة لليوم كله' : 'A note for the whole day',
  };
  const items = lines.map(([name, rx, more]) => ({
    ...entryFor(exerciseNamed(name), readLine(`x ${rx}`).rx),
    ...more,
  }));
  items[3]!.sets[3]!.reps = { min: 6, max: 6 };
  return addItems(
    {
      note: locale === 'ar' ? 'ملحوظة للخطة كلها' : 'A note for the whole plan',
      days: [day, blankDay('rest', '')],
    },
    day.id,
    items,
  );
}
const plans = (
  locale: 'ar' | 'en',
): [id: string, name: string, program: Program][] => [
  ...(['omar', 'cycle', 'large', 'long-names', 'worst', 'one'] as Scene[]).map(
    (s): [string, string, Program] => {
      const d = sceneData(s, locale);
      return [
        s,
        d.name || (locale === 'ar' ? 'خطة من غير اسم' : 'Untitled plan'),
        d.program,
      ];
    },
  ),
  [
    'omar-published',
    sceneData('omar', locale).name,
    sceneData('omar', locale).versions[0]!.program,
  ],
  ...sources(locale)
    .filter((s) => s.id === 's-ppl' || s.id === 's-old')
    .map((s): [string, string, Program] => [s.id, s.name[locale], s.program]),
  [
    'beyond-v1',
    locale === 'ar' ? 'كل حاجة v1 مش شايلها' : 'Everything v1 cannot hold',
    beyond(locale),
  ],
];

describe.each(['ar', 'en'] as const)(
  'the sample plans as stored documents, %s',
  (locale) => {
    it.each(plans(locale))('%s', (id, name, sample) => {
      const program = real(sample);
      const { document, leftOut } = toStored(program, refOf);
      /* What v1 does hold comes back as it went in. */
      const back = fromStored(document);
      expect(
        back.days.map((d) => [d.kind, d.title, d.note, d.items.length]),
      ).toEqual(
        program.days.map((d) => [d.kind, d.title, d.note, d.items.length]),
      );
      const missing = new Set(leftOut.map((x) => x.itemId));
      const items = program.days.flatMap((d) => d.items),
        again = new Map(
          back.days.flatMap((d) => d.items).map((i) => [i.id, i]),
        );
      for (const i of items)
        if (!missing.has(i.id))
          expect(again.get(i.id)).toEqual({
            ...i,
            sets: i.sets.map((s) => ({ id: s.id, kind: s.kind, load: s.load })),
          });
      /* The same plan as the lab saves it: what v1 has no field for stands in the note, and comes back from there. */
      const tongue = {
        ar: locale === 'ar',
        nameOf: (ex: string) => EXERCISE_BY_ID.get(ex)!.en,
        sidesOf: (ex: string) => EXERCISE_BY_ID.get(ex)!.perSide,
      };
      const withNotes = toStored(program, refOf, tongue).document;
      expect(
        toStored(fromStored(withNotes, tongue), refOf, tongue).document,
      ).toEqual(withNotes);
      if (id === 'beyond-v1')
        expect(new Set(leftOut.map((x) => x.what))).toEqual(
          new Set([
            'tempo',
            'technique',
            'superset',
            'seconds',
            'set_numbers',
            'side',
            'rest_grid',
          ]),
        );
      /* Even an ordinary plan has one: RIR 2, 1, 0 on the lateral raise. */
      if (id === 'omar-published')
        expect(leftOut.map((x) => x.what)).toEqual(['set_numbers']);
      if (OUT) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(
          join(OUT, `${id}.${locale}.json`),
          JSON.stringify(
            {
              id,
              locale,
              name,
              document,
              documentWithNotes: withNotes,
              leftOut: leftOut.map((x) => ({
                ...x,
                exercise: EXERCISE_BY_ID.get(
                  items.find((i) => i.id === x.itemId)!.ex,
                )!.en,
              })),
              program,
            },
            null,
            1,
          ),
        );
      }
    });
  },
);
