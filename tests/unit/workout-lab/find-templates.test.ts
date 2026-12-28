import { fold } from '../../../lib/exercise-catalog/search';
import { describe, expect, it } from 'vitest';
import { programs } from './find-templates.samples';
import {
  factsOf,
  sumOf,
} from '../../../components/workout-templates/find/facts';
import {
  lexiconOf,
  nameOf,
  read,
  type Cond,
} from '../../../components/workout-templates/find/conds';
import { answer, relax } from '../../../components/workout-templates/find/rank';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const recs = programs('full', NOW);
const facts = factsOf(recs, 'en');
const lex = lexiconOf(
  recs.flatMap((r) => r.by ?? []),
  recs.map((r) => r.title),
);
const show = (c: Cond): string => {
  const span = (v: { min: number | null; max: number | null }) =>
    v.min === v.max
      ? `${v.min}`
      : v.min === null
        ? `<=${v.max}`
        : v.max === null
          ? `>=${v.min}`
          : `${v.min}-${v.max}`;
  switch (c.k) {
    case 'split':
      return `${c.not ? 'no ' : ''}${c.v.join('/')}`;
    case 'days':
      return `days ${span(c.v)}`;
    case 'saved':
      return `saved ${c.v}`;
    case 'total':
      return `total ${span(c.v)}`;
    case 'time':
      return `${c.per} ${span(c.v)}min`;
    case 'muscle':
      return [
        c.m,
        c.level !== 'focus' && c.level,
        c.sets &&
          (c.sets.max === null ? `>=${c.sets.min}sets` : `${span(c.sets)}sets`),
        c.times && `x${span(c.times)}`,
      ]
        .filter(Boolean)
        .join(' ');
    case 'skip':
      return `no ${c.m}`;
    case 'exercise':
      return `${c.not ? 'no ' : 'has '}${nameOf(c.ids, c.said, 'en')}`;
    case 'gear':
      return `${c.how} ${c.v.join('+')}`;
    case 'order':
      return `order ${c.v}`;
    case 'text':
      return `${c.not ? 'no ' : ''}"${c.v}"`;
    case 'by':
      return `by ${c.v}`;
    case 'unfinished':
      return 'unfinished';
  }
};
export const parse = (q: string) => read(q, lex).conds.map(show).join(', ');

/* What coaches say, and what it means. */
const SAID: [string, string][] = [
  ['ابر لور شيست وباك', 'ul, chest, back'],
  ['أبر لوور شيست وباك سريعة', 'ul, chest, back, order short'],
  ['Upper Lower 4 days under 60 minutes', 'ul, days 4, each <=60min'],
  ['PPL من غير T-Bar', 'ppl, no T-Bar'],
  ['باك فوليوم عالي من غير ديدليفت', 'back high, no Deadlift'],
  ['صدر مرتين في الاسبوع', 'chest x2'],
  ['Upper Lower dumbbells only', 'ul, only dumbbell'],
  ['UL', 'ul'],
  ['upper-lower', 'ul'],
  ['Upper / Lower', 'ul'],
  ['uper lowr chest', 'ul, chest'],
  ['tbar', 'has T-Bar'],
  ['تيبار', 'has T-Bar'],
  ['بدون تي بار', 'no T-Bar'],
  ['مفيهاش تي بار', 'no T-Bar'],
  ['exclude T Bar', 'no T-Bar'],
  ['pecs and lats', 'chest, lats'],
  ['push pull legs twice a week', 'ppl, days 6'],
  ['chest and back twice a week', 'chest x2, back x2'],
  ['12 sets chest', 'chest >=12sets'],
  ['chest 12 sets back 10 sets', 'chest >=12sets, back >=10sets'],
  ['12 مجموعة صدر و 10 مجموعات ضهر', 'chest >=12sets, back >=10sets'],
  ['full body 3 days', 'full, days 3'],
  ['فول بودي 3 ايام', 'full, days 3'],
  ['3-4 days', 'days 3-4'],
  ['اربع ايام ساعة', 'days 4, each <=60min'],
  ['4 ايام اقل من ساعة', 'days 4, each <=60min'],
  ['average under 50 min', 'average <=50min'],
  ['50 minutes on average', 'average <=50min'],
  ['without squats and deadlifts', 'no Squat, no Deadlift'],
  ['من غير سكوات وديدليفت شيست', 'no Squat, no Deadlift, chest'],
  ['no machines or cables', 'not machine+cable'],
  ['دمبل وكابل بس', 'only dumbbell+cable'],
  ['بالدمبل بس', 'only dumbbell'],
  ['cable', 'with cable'],
  ['no legs', 'no legs'],
  ['ppl no legs', 'ppl, no legs'],
  ['upper chest focus', 'upper_chest'],
  ['صدر علوي', 'upper_chest'],
  ['men gher deadlift', 'no Deadlift'],
  ['sadr w dahr marteen', 'chest x2, back x2'],
  ['3 ayam full body', 'days 3, full'],
  ['high volume', 'order high'],
  ['high volume chest', 'chest high'],
  ['back focus ppl short', 'back, ppl, order short'],
  ['shoulders 3 times a week or more', 'shoulders x>=3'],
  ['كتف مرتين على الأقل', 'shoulders x>=2'],
  ['glutes at least 12 sets', 'glutes >=12sets'],
  ['bodyweight only', 'only bodyweight'],
  ['من غير وزن', 'only bodyweight'],
  ['leg press', 'has Leg Press'],
  ['no leg press', 'no Leg Press'],
  ['by karim', 'by Karim Hosny'],
  ['60', 'each <=60min'],
  ['4', 'days 4'],
  ['4days 45min', 'days 4, each <=45min'],
  ['no more than 45 minutes', 'each <=45min'],
  ['ساعة ونص', 'each <=90min'],
  ['summer block', '"summer block"'],
  ['beginner', '"beginner"'],
  ['بنش وسكوات', 'has Chest Press, has Squat'],
  ['ul or ppl', 'ul/ppl'],
  ['عضلة كل يوم', 'single'],
  ['chest, back, shoulders 5 days', 'chest, back, shoulders, days 5'],
  ['بوش بول ليج 6 ايام من غير ليج بريس', 'ppl, days 6, no Leg Press'],
  [
    'upper lower without barbell under an hour',
    'ul, not barbell, each <=60min',
  ],
  ['صدر عالي الفوليوم', 'upper_chest'],
  ['no more than 10 sets chest', 'chest <=10sets'],
  ['صدر مش اكتر من 10 مجموعات', 'chest <=10sets'],
  ['chest max 10 sets', 'chest <=10sets'],
  ['chest 10-15 sets', 'chest 10-15sets'],
  ['كتف جانبي 12 ست على الاقل', 'side_delts >=12sets'],
  ['كتير صدر قليل رجل', 'chest high, legs low'],
  ['less volume legs more volume chest', 'legs low, chest high'],
  ['less than 4 days', 'days <=3'],
  ['اقل من ٤ ايام', 'days <=3'],
  ['more than 4 days', 'days >=5'],
  ['not more than 4 days', 'days <=4'],
  ['min 5 days', 'days >=5'],
  ['between 3 and 5 days', 'days 3-5'],
  ['sadr marten fel esbo3', 'chest x2'],
  ['kol 3adala fe youm', 'single'],
  ['ضخامة صدر', '"ضخامة", chest'],
  ['ضهر وتراي', 'back, triceps'],
  ['with hip thrust', '"hip thrust"'],
  ['face pull', '"face pull"'],
  ['no barbell squat', 'no "barbell squat"'],
  ['no smith press', 'no Incline Smith Machine Press'],
  ['من غير جهاز سميث', 'not smith_machine'],
  ['من غير بار دمبل بس', 'not barbell, only dumbbell'],
  ['No barbell, dumbbell only', 'not barbell, only dumbbell'],
  ['no calves, quads focus', 'no calves, quads'],
  ['من غير قطنية، ضهر وشيست', 'no spinal_erectors, back, chest'],
  ['no squats, rows and curls', 'no Squat, no Row, no Curl'],
  ['at least 10 sets for back and chest', 'back >=10sets, chest >=10sets'],
  ['under 8 sets legs', 'legs <=7sets'],
  ['not under 45 min', 'average >=45min'],
  ['1.5 hours', 'each <=90min'],
  ['ساعة وربع', 'each <=75min'],
  ['upper lower ta7t 45 d2i2a', 'ul, each <=45min'],
  ['ما يزيدش عن 60 دقيقة', 'each <=60min'],
  ['bosh bol leg', 'ppl'],
  ['chest twice back once', 'chest x2, back x1'],
  /* Numbers: at least, at most, between, how often, all of them. */
  ['at least 12 sets of chest a week', 'chest >=12sets'],
  ['12 sets chest minimum', 'chest >=12sets'],
  ['back 10-16 sets', 'back 10-16sets'],
  ['ضهر بين 10 و16 سيت', 'back 10-16sets'],
  ['dahr men 10 le 16 set', 'back 10-16sets'],
  ['chest more than 10 sets no more than 16', 'chest 11-16sets'],
  ['sadr 3ala el2a2al 12 set', 'chest >=12sets'],
  ['مش أقل من 12 سيت باك', 'back >=12sets'],
  ['مش اكتر من 8 سيت رجل', 'legs <=8sets'],
  ['back 2-3 times a week', 'back x2-3'],
  ['glutes 3 marrat fel osboo3', 'glutes x3'],
  [
    'hamstrings at least 6 sets, quads max 10 sets',
    'hamstrings >=6sets, quads <=10sets',
  ],
  [
    '4 days chest and back 10 to 16 back sets no deadlift under 60 min',
    'days 4, chest, back 10-16sets, no Deadlift, each <=60min',
  ],
  [
    '4 days chest and back, back 10-16 sets, no deadlift, under 1 hour',
    'days 4, chest, back 10-16sets, no Deadlift, each <=60min',
  ],
  [
    '4 أيام صدر وظهر 10 إلى 16 مجموعة ظهر بدون ديدليفت أقل من ساعة',
    'days 4, chest, back 10-16sets, no Deadlift, each <=60min',
  ],
  [
    '4 ayam sadr w dahr 10-16 magmou3at dahr men gheir deadlift a2al men 60 d2e2a',
    'days 4, chest, back 10-16sets, no Deadlift, each <=60min',
  ],
  ['7 days 40 chest sets', 'days 7, chest >=40sets'],
  ['chest and back 10-16 sets', 'chest 10-16sets, back 10-16sets'],
  ['calves 0 sets', 'no calves'],
  ['chest saved last month', 'chest, saved 30'],
  ['صدر آخر 7 أيام', 'chest, saved 7'],
  ['4 days last 90 days', 'days 4, saved 90'],
  ['weekly volume 60 to 80 sets', 'total 60-80'],
  ['back 10-16 sets, total up to 80 sets', 'back 10-16sets, total <=80'],
  ['under 60 total sets', 'total <=59'],
  ['at least 80 sets a week', 'total >=80'],
  ['إجمالي السيتات أقل من 60', 'total <=59'],
  ['الحجم الأسبوعي من 60 ل 80 مجموعة', 'total 60-80'],
  ['chest focus, total volume max 70 sets', 'chest, total <=70'],
  ['كل حصة أقل من ساعة', 'each <=60min'],
  ['أطول تمرينة 50 دقيقة', 'each <=50min'],
  ['kol tamrina a2al men 60 de2i2a', 'each <=60min'],
  ['no session longer than 50 min', 'each <=50min'],
  [
    'upper lower with 16 sets back and 12 sets chest no deadlift under 70 min',
    'ul, back >=16sets, chest >=12sets, no Deadlift, each <=70min',
  ],
  [
    'كتف 12 سيت على الأقل من غير بار 4 ايام تحت الساعة',
    'shoulders >=12sets, not barbell, days 4, each <=60min',
  ],
];
describe('reading a sentence', () => {
  it.each(SAID)('%s', (q, meant) => {
    expect(parse(q)).toBe(meant);
  });
});
const titles = (q: string) =>
  answer(facts, read(q, lex).conds).found.map((x) => x.f.p.title);
describe('answering', () => {
  it('stays quick with two thousand programs', () => {
    const many = Array.from({ length: 24 }, () =>
      programs('dense', NOW),
    ).flat();
    const a = performance.now();
    const all = factsOf(many, 'en');
    const b = performance.now();
    const l = lexiconOf(
      ['Karim'],
      many.map((r) => r.title),
    );
    const c = performance.now();
    for (const [q] of SAID) answer(all, read(q, l).conds);
    const d = performance.now();
    console.log(
      `${many.length} programs: index ${Math.round(b - a)} ms once, words ${Math.round(c - b)} ms once, a search ${((d - c) / SAID.length).toFixed(1)} ms`,
    );
    expect((d - c) / SAID.length).toBeLessThan(40);
  }, 60_000);
  it('counts a muscle as the Exercise Lab does', () => {
    for (const f of facts)
      for (const [m, v] of f.muscles) {
        expect(sumOf(f, [m]).sets).toBeCloseTo(v.sets, 5);
        expect(sumOf(f, [m]).times).toBeCloseTo(v.times, 1);
      }
  });
  it('keeps rest days, empty days and warm-up sets apart', () => {
    for (const rec of recs) {
      const f = factsOf([rec], 'en')[0]!;
      rec.document.days.forEach((d, i) => {
        const day = f.p.days[i]!;
        expect(day.rest).toBe(d.kind === 'rest');
        expect(day.sets).toBe(
          d.items.reduce(
            (n, x) => n + x.sets.filter((s) => s.type === 'working').length,
            0,
          ),
        );
        expect(f.p.empty.includes(i)).toBe(
          d.kind !== 'rest' && !d.items.length,
        );
      });
    }
  });
  it('never shows a program with an excluded exercise', () => {
    const conds = read('من غير ديدليفت وتي بار', lex).conds;
    const { found } = answer(facts, conds);
    expect(found.length).toBeGreaterThan(0);
    for (const { f } of found)
      expect(f.uses.every((u) => !/deadlift|t bar/.test(u.names))).toBe(true);
    expect(
      facts.some((f) => f.uses.some((u) => /deadlift|t bar/.test(u.names))),
    ).toBe(true);
  });
  it("leaves out a coach's own exercise by its name", () => {
    const f = facts.find((x) => x.uses.length > 0)!;
    const own = {
      ...f,
      uses: [
        {
          ...f.uses[0]!,
          ex: 'mine',
          own: true,
          equipment: [],
          names: fold('Barbell Back Squat'),
        },
      ],
      equipment: new Set<string>(),
    };
    const kept = (q: string) => answer([own], read(q, lex).conds).found.length;
    for (const q of [
      'no squats',
      'من غير سكوات',
      'من غير ديدليفت وسكوات',
      'no barbell',
    ])
      expect(kept(q), q).toBe(0);
    expect(kept('with squat')).toBe(1);
    expect(kept('no deadlift')).toBe(1);
    expect(kept('no dumbbells')).toBe(1);
  });
  it('knows a split by what the days train or by what they are called', () => {
    const all = titles('upper lower');
    expect(all).toContain('Upper / Lower');
    expect(all).toContain('Strength block, 4 days');
    expect(all).toContain('Summer block');
    expect(all).not.toContain('Push / Pull / Legs');
    expect(titles('ppl')).toContain('دفع / سحب / رجل');
    expect(titles('full body')).toContain('مبتدئ، فول بودي');
  });
  it('shorter first when asked', () => {
    const { found } = answer(facts, read('upper lower quick', lex).conds);
    const m = found.map((x) => x.f.average);
    expect(m).toEqual([...m].sort((a, b) => a - b));
  });
  it('a limit counts for the longest day', () => {
    for (const { f } of answer(facts, read('under 60 minutes', lex).conds)
      .found)
      expect(f.longest).toBeLessThanOrEqual(60);
  });
  it('says so when a word means nothing here', () => {
    const a = answer(facts, read('upper lower olympic', lex).conds);
    expect([...a.unsaid]).toEqual(['t:olympic']);
    expect(a.found.length).toBeGreaterThan(0);
  });
  it('offers steps when nothing fits, and they are true', () => {
    const conds = read('upper lower 4 days under 20 minutes chest', lex).conds;
    expect(answer(facts, conds).found).toHaveLength(0);
    const ways = relax(facts, conds);
    expect(ways.length).toBeGreaterThan(0);
    for (const w of ways) {
      const next = conds.flatMap((c) =>
        w.key ===
        (c.k === 'time'
          ? 'time'
          : c.k === 'days'
            ? 'days'
            : c.k === 'split'
              ? 'split'
              : 'm:chest')
          ? w.to
            ? [w.to]
            : []
          : [c],
      );
      expect(answer(facts, next).found.length).toBe(w.count);
    }
  });
});
