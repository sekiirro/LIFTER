import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  answerFrom,
  bestSplit,
  MEAL_CHOICES,
  summaryOf,
} from '../../lib/plan-discovery/answer';
import { askOf, sourceOf, tagsOf } from '../../lib/plan-discovery/ask';
import { foodWordsOf } from '../../lib/plan-discovery/context';
import type { Ask } from '../../lib/plan-discovery/contract';
import { examplesFor } from '../../lib/plan-discovery/examples';
import {
  entriesFrom,
  type LibraryRows,
} from '../../lib/plan-discovery/library-rows';
import { countMatches } from '../../lib/plan-discovery/match';
import { parseQuery } from '../../lib/plan-discovery/parse';
import {
  answerOne,
  openLibrary,
  vocabularyOf,
  type ReadLibrary,
} from '../../lib/plan-discovery/server-library';
import { shortName } from '../../lib/plan-discovery/short';
import type { Goal, PlanEntry, Source } from '../../lib/plan-discovery/types';
import {
  packAnswer,
  packPlans,
  unpackAnswer,
  unpackPlans,
} from '../../lib/plan-discovery/wire';
import { NOW, sampleLibrary } from '../fixtures/plan-discovery/samples';

const rowsOf = (entries: PlanEntry[], stamp: string): LibraryRows => ({
  stamp,
  foods: Object.fromEntries(
    entries
      .flatMap((e) => e.versions)
      .flatMap((v) => v.foods)
      .map((f) => [
        `${f.id}@1`,
        { ar: f.ar, en: f.en, words: f.words ?? null },
      ]),
  ),
  plans: entries.map((e) => ({
    id: e.id,
    name: e.name,
    goal: e.goal,
    clientId: e.client?.id,
    versions: e.versions.map((v) => ({
      v: v.version,
      at: v.at,
      x: v.alternatives,
      u: v.unreadable,
      f: v.foods.map(
        (f) => [f.id, 1, f.onlyAlternative] as [string, number, boolean],
      ),
      d: v.days.map((d) => ({
        i: d.index,
        n: d.name,
        m: d.meals,
        a: [d.all.kcal, d.all.protein, d.all.carbs, d.all.fat] as [
          number,
          number,
          number,
          number,
        ],
        r: d.rest
          ? ([
              d.rest.kcal,
              d.rest.protein,
              d.rest.carbs,
              d.rest.fat,
              d.rest.meals,
            ] as [number, number, number, number, number])
          : null,
        p: (d.plates ?? []).map(
          (p) =>
            [
              p.id,
              p.name,
              p.trainingOnly === true,
              [p.all.kcal, p.all.protein, p.all.carbs, p.all.fat],
              p.foods,
            ] as [
              string,
              typeof p.name,
              boolean,
              [number, number, number, number],
              string[],
            ],
        ),
      })),
    })),
  })),
});
const everything: Ask = {
  conditions: [],
  options: { target: null, sort: 'closest', archived: false },
  lang: 'ar',
};
const huge = sampleLibrary('clients', 'huge').entries;
const full = {
  templates: sampleLibrary('templates', 'full').entries,
  clients: sampleLibrary('clients', 'full').entries,
};
const asks = (
  text: string,
  entries: readonly PlanEntry[],
  lang: 'ar' | 'en' = 'ar',
): Ask => ({
  ...everything,
  lang,
  conditions: parseQuery(text, { foods: foodWordsOf(entries) }).parts.map(
    (p) => p.condition,
  ),
});
let place = 0;
/** Every test has a workspace of its own: what the server keeps is kept for the whole process. */
const elsewhere = () => `w${(place += 1)}`;
const ask = async (read: ReadLibrary, w: string, s: Source, u: string) =>
  answerOne(await openLibrary(read, w, s, u), everything);

describe('searching on the server', () => {
  it('sends one page, true counts, and little else', async () => {
    const answer = await ask(
      async () => rowsOf(huge, 'a'),
      elsewhere(),
      'clients',
      'u',
    );
    expect(answer.counts.matches).toBe(1500);
    expect(answer.result.matches).toHaveLength(80);
    // Compressed, as it travels.
    expect(gzipSync(JSON.stringify(packAnswer(answer))).length).toBeLessThan(
      40_000,
    );
  });
  it('reads the library once while its stamp stays, and again when it moves', async () => {
    let stamp = 'a';
    const calls: (string | null)[] = [];
    let sent = 0;
    const w = elsewhere();
    const read: ReadLibrary = async (_w, _s, known) => {
      calls.push(known);
      if (known === stamp) return { stamp };
      sent += 1;
      return rowsOf(huge.slice(0, stamp === 'a' ? 10 : 20), stamp);
    };
    await ask(read, w, 'clients', 'u');
    await ask(read, w, 'clients', 'u');
    stamp = 'b';
    expect((await ask(read, w, 'clients', 'u')).counts.matches).toBe(20);
    expect([calls, sent]).toEqual([[null, 'a', 'a'], 2]);
  });
  it('gives a coach who has just lost access nothing, not the kept copy', async () => {
    let allowed = true;
    const w = elsewhere();
    const read: ReadLibrary = async () => {
      if (!allowed) throw new Error('denied');
      return rowsOf(huge.slice(0, 5), 'a');
    };
    await ask(read, w, 'clients', 'u');
    allowed = false;
    await expect(ask(read, w, 'clients', 'u')).rejects.toThrow('denied');
  });
  it('never mixes workspaces or one coach’s favourites with another’s', async () => {
    const seen: (string | null)[] = [];
    const [one, two] = [elsewhere(), elsewhere()];
    const read: ReadLibrary = async (w, _s, known) => {
      seen.push(known);
      return rowsOf(huge.slice(0, w === one ? 3 : 7), w);
    };
    expect((await ask(read, one, 'clients', 'u')).counts.matches).toBe(3);
    expect((await ask(read, two, 'clients', 'u')).counts.matches).toBe(7);
    await ask(read, one, 'templates', 'u1');
    await ask(read, one, 'templates', 'u2');
    expect(seen).toEqual([null, null, null, null]);
  });
  it('draws the same meals from the database as from the document', () => {
    for (const source of ['templates', 'clients'] as const) {
      const back = entriesFrom(rowsOf(full[source], 'a'), source);
      back.forEach((entry, i) =>
        entry.versions.forEach((v, k) => {
          if (!v.unreadable)
            expect(v.days.map((d) => d.plates)).toEqual(
              full[source][i]!.versions[k]!.days.map((d) => d.plates),
            );
        }),
      );
    }
  });
});

describe('travelling to the browser', () => {
  it('arrives as it left: plans, answers and why each plan was found', () => {
    for (const source of ['templates', 'clients'] as const) {
      const entries = full[source];
      expect(
        unpackPlans(JSON.parse(JSON.stringify(packPlans(entries)))),
      ).toEqual(JSON.parse(JSON.stringify(entries)));
      for (const text of [
        '',
        'تنشيف 1800 فيه فراخ',
        '1800 بروتين 150',
        'تنشيف 9000 سعرة',
      ]) {
        const answer = answerFrom(entries, asks(text, entries));
        const back = unpackAnswer(
          JSON.parse(JSON.stringify(packAnswer(answer))),
        );
        expect(back).toEqual(JSON.parse(JSON.stringify(answer)));
        for (const m of back.result.matches)
          expect(m.entry.versions).toContain(m.version);
      }
    }
  });
});

describe('what the filter says', () => {
  const pool = full.templates.filter((e) => !e.archived);
  it('counts what each choice would really leave', () => {
    const question = asks('تنشيف 1800 4 وجبات', full.templates);
    const { facets } = answerFrom(full.templates, question);
    expect(facets.pool).toBe(pool.length);
    for (const goal of ['cut', 'bulk', 'maintain', 'recomp'] as Goal[])
      expect(facets.goals[goal]).toBe(
        countMatches(pool, [
          ...question.conditions.filter((c) => c.kind !== 'goal'),
          { kind: 'goal', goal },
        ]),
      );
    for (const value of MEAL_CHOICES)
      expect(facets.meals[value]).toBe(
        countMatches(pool, [
          ...question.conditions.filter(
            (c) => !(c.kind === 'number' && c.field === 'meals'),
          ),
          { kind: 'number', field: 'meals', op: 'exact', value },
        ]),
      );
  });
  it('keeps the plates where they are while the question changes', () => {
    const foods = (text: string) =>
      answerFrom(full.templates, asks(text, full.templates)).facets.foods;
    expect(foods('تنشيف 1800')).toEqual(foods(''));
    expect(foods('')).toEqual(bestSplit(foods(''), pool.length));
  });
  it('offers the closest plan only when nothing was found', () => {
    expect(
      answerFrom(full.templates, asks('1800', full.templates)).nearest,
    ).toBeNull();
    const { nearest } = answerFrom(
      full.templates,
      asks('9000 سعرة', full.templates),
    );
    expect(nearest!.versions[0]!.days[0]!.all.kcal).toBe(
      Math.max(
        ...pool
          .filter((e) => !e.versions[0]!.unreadable)
          .map((e) => e.versions[0]!.days[0]!.all.kcal),
      ),
    );
  });
  it('says how many there are, without the archive', () => {
    const summary = summaryOf(full.templates, NOW);
    expect(summary.total + summary.archived).toBe(full.templates.length);
    expect(summary.noGoal).toBe(pool.filter((e) => !e.goal).length);
  });
});

describe('a template that was just made', () => {
  it('stands first, before the ones used yesterday', () => {
    const old = full.templates.filter((e) => !e.archived);
    const fresh: PlanEntry = {
      ...old[0]!,
      id: 'fresh',
      usedAt: null,
      uses: 0,
      versions: [{ ...old[0]!.versions[0]!, at: new Date(NOW).toISOString() }],
    };
    const { matches } = answerFrom([...old, fresh], everything).result;
    expect(matches[0]!.entry.id).toBe('fresh');
  });
});

describe('examples', () => {
  it('are always questions this library can answer', () => {
    for (const lang of ['ar', 'en'] as const)
      for (const entries of [
        full.templates,
        full.clients,
        full.templates.slice(0, 2),
        full.clients.slice(-1),
      ]) {
        const examples = examplesFor(entries, lang);
        expect(examples.length).toBeGreaterThan(0);
        for (const text of examples)
          expect(
            answerFrom(entries, asks(text, entries, lang)).counts.matches,
          ).toBeGreaterThan(0);
      }
    expect(examplesFor([], 'ar')).toEqual([]);
  });
  it('teach the words of the library', () => {
    expect(
      vocabularyOf({ stamp: '', entries: full.templates }, 'ar', NOW).foods,
    ).toContain('فراخ');
  });
});

describe('short names', () => {
  it.each([
    ['صدور فراخ مشوية', 'Chicken breast, grilled', 'فراخ', 'Chicken breast'],
    ['رز أبيض مطبوخ', 'Rice, white, cooked', 'رز', 'Rice'],
    ['جبنة قريش', 'Quraish cheese', 'جبنة قريش', 'Quraish cheese'],
    ['بيض (مسلوق)', 'Egg (boiled)', 'بيض', 'Egg'],
    ['موز', 'Banana', 'موز', 'Banana'],
  ])('%s', (ar, en, shortAr, shortEn) =>
    expect(shortName({ ar, en })).toEqual({ ar: shortAr, en: shortEn }),
  );
});

describe('what a browser may ask', () => {
  it('takes every question the page can write', () => {
    for (const text of [
      'تنشيف 1800 من غير لبن',
      'من 1700 لـ 1900',
      '2000±30',
      'عالي البروتين',
      'رمضان',
      'منى',
    ]) {
      const question = asks(text, full.templates);
      expect(askOf(JSON.parse(JSON.stringify(question)))).toEqual(question);
    }
  });
  it.each([
    [null],
    [[]],
    [{}],
    [{ conditions: 'x', lang: 'ar' }],
    [{ conditions: [], lang: 'fr' }],
    [
      {
        conditions: [
          { kind: 'number', field: 'kcal', op: 'about', value: '1' },
        ],
        lang: 'ar',
      },
    ],
    [
      {
        conditions: [
          { kind: 'number', field: '__proto__', op: 'about', value: 1 },
        ],
        lang: 'ar',
      },
    ],
    [
      {
        conditions: [
          { kind: 'number', field: 'kcal', op: 'about', value: 1e300 },
        ],
        lang: 'ar',
      },
    ],
    [
      {
        conditions: [{ kind: 'food', food: 'x'.repeat(300), exclude: false }],
        lang: 'ar',
      },
    ],
    [
      {
        conditions: Array.from({ length: 40 }, () => ({ kind: 'target' })),
        lang: 'ar',
      },
    ],
    [{ conditions: [{ kind: 'drop table' }], lang: 'ar' }],
  ])('refuses %j', (raw) => expect(askOf(raw)).toBeNull());
  it('ignores what it does not know instead of passing it on', () => {
    expect(
      askOf({
        conditions: [],
        lang: 'ar',
        options: {
          target: { kcal: 1800, secret: 1 },
          sort: 'nope',
          archived: 'yes',
          more: 1,
        },
        limit: -5,
        extra: 1,
      }),
    ).toEqual({
      conditions: [],
      lang: 'ar',
      options: { target: { kcal: 1800 }, sort: 'closest', archived: false },
    });
    expect(sourceOf('plans')).toBeNull();
  });
  it('cleans tags', () => {
    expect(tagsOf([' سريع ', 'سريع', ''])).toEqual(['سريع']);
    expect(tagsOf(['x'.repeat(25)])).toBeNull();
    expect(tagsOf(Array.from({ length: 13 }, (_, i) => `t${i}`))).toBeNull();
    expect(tagsOf('سريع')).toBeNull();
  });
});
