/** Examples a library can answer. One that finds nothing teaches the wrong thing. */
import { plansFrom } from './answer';
import { foodWordsOf } from './context';
import { parseQuery } from './parse';
import type { Condition, PlanEntry } from './types';
import { write } from './write';

const IDEAS = {
  ar: [
    'تنشيف 1800 سعرة 4 وجبات',
    'أقل من 2000 من غير لبن',
    'تضخيم 3000 فيه رز',
    '1800 سعرة 150 بروتين',
  ],
  en: [
    'cut 1800 kcal 4 meals',
    'under 2000 no milk',
    'bulk 3000 with rice',
    '1800 kcal 150g protein',
  ],
};
const MOST = 3;
export function examplesFor(
  entries: readonly PlanEntry[],
  lang: 'ar' | 'en',
): string[] {
  const foods = foodWordsOf(entries);
  const answers = (text: string) =>
    plansFrom(entries, {
      conditions: parseQuery(text, { foods }).parts.map((p) => p.condition),
      options: {},
      lang,
    }).counts.matches > 0;
  const known = IDEAS[lang].filter(answers).slice(0, MOST);
  if (known.length) return known;
  // A library the usual questions do not fit: ask for plans it really has, in the same words.
  const own = new Set<string>();
  for (const { goal, archived, versions } of entries) {
    const day = versions[0]?.days[0];
    if (
      own.size >= MOST ||
      archived ||
      !day ||
      versions[0]!.unreadable ||
      day.all.kcal < 500
    )
      continue;
    const conditions: Condition[] = [
      ...(goal ? [{ kind: 'goal' as const, goal }] : []),
      {
        kind: 'number',
        field: 'kcal',
        op: 'about',
        value: Math.round(day.all.kcal / 100) * 100,
      },
      { kind: 'number', field: 'meals', op: 'exact', value: day.meals },
    ];
    const text = conditions.map((c) => write(c, lang)).join(' ');
    if (answers(text)) own.add(text);
  }
  return [...own];
}
