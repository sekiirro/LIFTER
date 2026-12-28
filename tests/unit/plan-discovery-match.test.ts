import { describe, expect, it } from 'vitest';
import {
  ACTIVE_CLIENT,
  sampleLibrary,
} from '../fixtures/plan-discovery/samples';
import { foodWordsOf } from '../../lib/plan-discovery/context';
import {
  nearBand,
  search,
  waysOut,
  wideBand,
} from '../../lib/plan-discovery/match';
import { parseQuery } from '../../lib/plan-discovery/parse';
import { nextWords } from '../../lib/plan-discovery/suggest';
import { write } from '../../lib/plan-discovery/write';
import type { Source } from '../../lib/plan-discovery/types';

const run = (
  text: string,
  source: Source = 'templates',
  size: 'full' | 'huge' = 'full',
) => {
  const { entries } = sampleLibrary(source, size);
  const conditions = parseQuery(text, {
    foods: foodWordsOf(entries),
  }).parts.map((p) => p.condition);
  return {
    conditions,
    entries,
    result: search(entries, conditions, { target: ACTIVE_CLIENT.target }),
  };
};
const names = (list: { entry: { name: string } }[]) =>
  list.map((m) => m.entry.name);

describe('search', () => {
  it('puts the exact plan first, then the nearest', () => {
    const { result } = run('تنشيف 1800');
    const whole = result.matches.filter(
      (m) => !['rest', 'one-day'].includes(m.numbers[0]!.which.kind),
    );
    expect(result.matches.slice(0, whole.length)).toEqual(whole);
    const diffs = whole.map((m) => Math.abs(m.numbers[0]!.diff));
    expect(diffs).toEqual([...diffs].sort((a, b) => a - b));
    expect(diffs[0]).toBe(0);
    expect(Math.max(...diffs)).toBeLessThanOrEqual(54);
  });
  it('keeps the wider look apart, and never mixes it in', () => {
    const { result } = run('تنشيف 1800');
    for (const m of result.wider)
      expect(Math.abs(m.numbers[0]!.diff)).toBeGreaterThan(54);
    for (const m of result.wider)
      expect(Math.abs(m.numbers[0]!.diff)).toBeLessThanOrEqual(108);
  });
  it('shows plans nobody classified in their own group instead of dropping them', () => {
    const { result } = run('تنشيف 1800');
    expect(names(result.noGoal)).toEqual(
      expect.arrayContaining(['دايت البحر', 'نظام كريم القديم']),
    );
    expect(result.matches.every((m) => m.entry.goal === 'cut')).toBe(true);
  });
  it('finds a plan by the number in its name after its food has drifted', () => {
    const { result } = run('تنشيف 1800');
    expect(names(result.byName)).toEqual(['تنشيف 1800']);
  });
  it.each(['أقل من 1800', '<1800', 'under 1800 kcal'])(
    'keeps "%s" as a promise on every day',
    (text) => {
      const { result } = run(text);
      expect(result.matches.length).toBeGreaterThan(0);
      for (const m of result.matches)
        for (const d of m.version.days)
          expect(Math.round(d.all.kcal)).toBeLessThan(1800);
      expect(result.wider).toEqual([]);
      expect(names(result.matches)).not.toContain('تنشيف كلاسيك');
    },
  );
  it('names the day that breaks a limit', () => {
    const { result } = run('أقل من 2000');
    const cycle = result.someDays.find(
      (m) => m.entry.name === 'تنشيف تدوير كارب',
    )!;
    expect(cycle.brokenBy).toMatchObject({
      field: 'kcal',
      which: { kind: 'one-day' },
    });
    expect(cycle.brokenBy!.value).toBeGreaterThanOrEqual(2000);
  });
  it('treats a range as closed at both ends', () => {
    for (const m of run('1800-2200').result.matches)
      for (const d of m.version.days) {
        expect(Math.round(d.all.kcal)).toBeGreaterThanOrEqual(1800);
        expect(Math.round(d.all.kcal)).toBeLessThanOrEqual(2200);
      }
  });
  it('says which figure matched when it is the rest day', () => {
    const plan = sampleLibrary('templates', 'full').entries.find(
      (e) => e.name === 'تنشيف مع تمرين بالليل',
    )!;
    const rest = Math.round(plan.versions[0]!.days[0]!.rest!.kcal);
    const found = run(String(rest)).result.matches.find(
      (m) => m.entry.id === plan.id,
    )!;
    expect(found.numbers[0]!.which).toEqual({ kind: 'rest' });
  });
  it('remembers old versions of a client plan', () => {
    const { result } = run('تنشيف 1950', 'clients');
    const mona = result.matches.find((m) => m.entry.name === 'منى السيد')!;
    expect(mona.version.version).toBe(2);
  });
  it('finds a client plan by what it was, without the name', () => {
    const { result } = run('تنشيف 1800 4 وجبات', 'clients');
    expect(result.matches.length).toBeGreaterThan(2);
    for (const m of result.matches)
      expect(
        m.version.days.every((d) => d.meals === 4 || d.rest?.meals === 4),
      ).toBe(true);
  });
  it('finds a client by name in either spelling', () => {
    expect(names(run('مني السيد', 'clients').result.matches)).toEqual([
      'منى السيد',
    ]);
    expect(names(run('omar', 'clients').result.matches)).toEqual([
      'Omar Khaled',
    ]);
  });
  it('excludes a food, and admits when it is still an alternative', () => {
    const { result } = run('من غير تونة');
    expect(
      result.matches.every((m) =>
        m.version.foods.every(
          (f) => f.onlyAlternative || !f.ar.startsWith('تونة'),
        ),
      ),
    ).toBe(true);
    expect(
      result.matches.some((m) => m.excludedInAlternatives.length > 0),
    ).toBe(true);
  });
  it('never claims figures for a plan with an unreadable food', () => {
    expect(names(run('أقل من 5000').result.matches)).not.toContain(
      'قالب ناقص أكلة',
    );
    expect(names(run('ناقص').result.matches)).toContain('قالب ناقص أكلة');
  });
  it('ranks by calories, then protein, for a client target', () => {
    const { result } = run('هدف العميل');
    expect(result.matches.length).toBeGreaterThan(0);
    for (const m of result.matches) {
      expect(Math.abs(m.numbers[0]!.diff)).toBeLessThanOrEqual(
        nearBand('kcal', 1850),
      );
      expect(Math.abs(m.numbers[1]!.diff)).toBeLessThanOrEqual(10);
    }
  });
  it('never offers a wider look that is narrower than near', () => {
    for (let kcal = 800; kcal <= 6000; kcal += 50)
      expect(wideBand('kcal', kcal)).toBeGreaterThan(nearBand('kcal', kcal));
  });
  it('gives the same answer in Arabic and English', () => {
    for (const source of ['templates', 'clients'] as const)
      expect(names(run('cut 1800 4 meals', source).result.matches)).toEqual(
        names(run('تنشيف ١٨٠٠ سعرة ٤ وجبات', source).result.matches),
      );
  });
});

describe('several numbers at once', () => {
  it('must all be true of the same day', () => {
    for (const m of run('1800 سعر 150 بروتين').result.matches)
      expect(new Set(m.numbers.map((n) => JSON.stringify(n.which))).size).toBe(
        1,
      );
  });
});

describe('foods', () => {
  it('does not take white cheese for eggs', () => {
    const plan = 'تنشيف الموظفين، غدا في الشغل';
    expect(names(run('تنشيف من غير بيض').result.matches)).toContain(plan);
    expect(names(run('تنشيف فيه بيض').result.matches)).not.toContain(plan);
  });
  it('reads a short food behind an attached و', () => {
    expect(names(run('تضخيم فراخ ورز').result.matches)).toEqual(
      names(run('تضخيم فيه فراخ فيه رز').result.matches),
    );
    expect(run('تضخيم فراخ ورز').result.matches.length).toBeGreaterThan(0);
  });
  it('gives the same plans for a food in Arabic and in English', () => {
    for (const [ar, en] of [
      ['من غير بيض', 'no egg'],
      ['فيه شوفان', 'with oats'],
    ] as const)
      expect([ar, names(run(ar).result.matches).sort()]).toEqual([
        ar,
        names(run(en).result.matches).sort(),
      ]);
  });
});

describe('next words', () => {
  it('promise exactly what they deliver', () => {
    for (const source of ['templates', 'clients'] as const)
      for (const start of ['', 'تنشيف', '1800', 'تنشيف 4 وجبات']) {
        const { entries, conditions } = run(start, source);
        for (const s of nextWords(entries, conditions)) {
          const text = `${start} ${write(s.condition, 'ar')}`.trim();
          expect([text, run(text, source).result.matches.length]).toEqual([
            text,
            s.count,
          ]);
        }
      }
  });
  it('names the one word that is in the way', () => {
    const { entries, conditions } = run('تنشيف 1800 فيه جمبري 6 وجبات');
    const ways = waysOut(entries, conditions);
    for (const way of ways) {
      const left = conditions.filter((_, i) => !way.drop.includes(i));
      expect(search(entries, left).matches.length).toBe(way.count);
      expect(way.count).toBeGreaterThan(0);
    }
    expect(new Set(ways.map((w) => w.drop.length)).size).toBe(1);
  });
  it('finds a way out even when no single word is to blame', () => {
    const { entries, conditions } = run(
      'تنشيف تحت 900 فوق 3000 بروتين 6 وجبات',
    );
    const ways = waysOut(entries, conditions);
    expect(ways.length).toBeGreaterThan(0);
    expect(ways[0]!.drop.length).toBeGreaterThan(1);
  });
});

describe('speed', () => {
  it('answers inside a frame for a normal library and stays quick for 1,500 clients', () => {
    const time = (text: string, source: Source, size: 'full' | 'huge') => {
      run(text, source, size);
      const { entries, conditions } = run(text, source, size);
      const start = performance.now();
      for (let i = 0; i < 20; i++) search(entries, conditions);
      return (performance.now() - start) / 20;
    };
    const report = {
      full: time('تنشيف 1800 4 وجبات فيه رز', 'templates', 'full'),
      templates600: time('تنشيف 1800 4 وجبات فيه رز', 'templates', 'huge'),
      clients1500: time('تنشيف 1800 4 وجبات فيه رز', 'clients', 'huge'),
    };
    const { entries } = run('', 'templates', 'huge');
    const start = performance.now();
    nextWords(entries, []);
    console.log(
      report,
      'next words, 600 plans, empty query',
      performance.now() - start,
    );
    expect(report.full).toBeLessThan(4);
    expect(report.clients1500).toBeLessThan(40);
  }, 30_000);
});
