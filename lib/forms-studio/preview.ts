/** What a preview needs in place of a real client: sample names to type, and answers a control depends on. */
import type { CatalogSuggestion } from '../forms/intake-suggestions';
import { resolveQuestionPresentation } from '../forms/presentation';
import type { StaffFormQuestion } from '../forms/staff-contracts';
import type { FormAnswer, FormAnswerSet } from '../forms/types';

/** Shaped like catalog ids, so a sample pick is stored and read exactly as a real one. */
const pair =
  (group: 1 | 2) =>
  (
    [name_ar, name_en]: readonly [string, string],
    i: number,
  ): CatalogSuggestion => ({
    id: `00000000-0000-4000-800${group}-${String(i + 1).padStart(12, '0')}`,
    name_ar,
    name_en,
  });
const NAMES = {
  exercises: (
    [
      ['سكوات', 'Squat'],
      ['ديدليفت', 'Deadlift'],
      ['بنش برس', 'Bench press'],
      ['ضغط كتف', 'Shoulder press'],
      ['سحب أمامي', 'Lat pulldown'],
      ['تجديف بالبار', 'Barbell row'],
      ['ليج برس', 'Leg press'],
      ['لانجز', 'Lunges'],
      ['هيب ثرست', 'Hip thrust'],
      ['بلانك', 'Plank'],
      ['عقلة', 'Pull-up'],
      ['ضغط', 'Push-up'],
    ] as const
  ).map(pair(1)),
  foods: (
    [
      ['صدور فراخ', 'Chicken breast'],
      ['بيض', 'Eggs'],
      ['رز', 'Rice'],
      ['شوفان', 'Oats'],
      ['زبادي', 'Yogurt'],
      ['تونة', 'Tuna'],
      ['بطاطا', 'Sweet potato'],
      ['فول', 'Fava beans'],
      ['موز', 'Banana'],
      ['جبنة قريش', 'Cottage cheese'],
      ['سلمون', 'Salmon'],
      ['خيار', 'Cucumber'],
    ] as const
  ).map(pair(2)),
};
/** The catalog, in miniature. Nothing leaves the page. */
export const sampleSuggestions = async (
  kind: 'exercises' | 'foods',
  query: string,
  limit: number,
): Promise<CatalogSuggestion[]> => {
  const asked = query.trim().toLowerCase();
  return NAMES[kind]
    .filter(
      (x) =>
        !asked ||
        x.name_ar.includes(asked) ||
        x.name_en.toLowerCase().includes(asked),
    )
    .slice(0, limit);
};

/**
 * Some controls are drawn from an earlier answer: meal times from the number of meals, body pictures from gender,
 * foods from the budget. Shown on their own, they get a sample of that answer. Real answers always win.
 */
export function withSources(
  q: StaffFormQuestion,
  all: readonly StaffFormQuestion[],
  answers: FormAnswerSet,
): FormAnswerSet {
  const look = resolveQuestionPresentation(q);
  const need: Record<string, FormAnswer> = {};
  const from = (id: string | undefined, prefer: string) => {
    if (!id || answers[id] !== undefined) return;
    const choices = all.find((x) => x.id === id)?.choices;
    need[id] =
      !choices || choices.includes(prefer) ? prefer : (choices[0] ?? prefer);
  };
  if (q.type === 'derivedChoice') from(q.derivedOptions?.sourceQuestionId, '4');
  if (look.renderer === 'elasticGallery')
    from(look.seriesSource ?? 'B06', 'male');
  if (look.renderer === 'anatomy')
    from(look.anatomyGenderSource ?? 'B06', 'male');
  if (q.id === 'N08.foods') from('N08', 'medium');
  return Object.keys(need).length ? { ...need, ...answers } : answers;
}
