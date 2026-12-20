import { evaluateProgression } from './progression';
import {
  APPROVED_FORM_BOUNDS,
  countTextAnswer,
  measureTextAnswerBytes,
  type FormAnswerSet,
  type FormAnswer,
  type FormQuestion,
} from './validation';

export function setClientAnswer(
  answers: FormAnswerSet,
  questionId: string,
  value: FormAnswer | undefined,
): FormAnswerSet {
  const next = { ...answers };
  if (value === undefined) delete next[questionId];
  else next[questionId] = value;
  return next;
}

/** Keep only food chips that belong to the currently selected N08 budget. */
export function answersForBudgetSelection(
  answers: FormAnswerSet,
  budget: string | undefined,
): FormAnswerSet {
  const selectedFoods = answers['N08.foods'];
  if (!Array.isArray(selectedFoods)) return answers;
  if (!budget) {
    const next = { ...answers };
    delete next['N08.foods'];
    return next;
  }
  const prefix = `${budget}:`;
  const stillValid = selectedFoods.filter((food) => food.startsWith(prefix));
  const next = { ...answers };
  if (stillValid.length > 0) next['N08.foods'] = stillValid;
  else delete next['N08.foods'];
  return next;
}

/** Drop a saved N12 body-fat choice if it no longer matches the selected gender (B06). */
export function answersForGenderSelection(
  answers: FormAnswerSet,
  sex: string | undefined,
): FormAnswerSet {
  const currentN12 = answers.N12;
  if (typeof currentN12 !== 'string') return answers;
  if (!sex || (sex !== 'male' && sex !== 'female')) return answers;
  const prefix = `${sex}-`;
  if (currentN12.startsWith(prefix)) return answers;
  const next = { ...answers };
  delete next.N12;
  return next;
}

/** Drop a saved N07.training_timing value when the selected N07.meal_count no longer allows it. */
export function answersForMealCountSelection(
  answers: FormAnswerSet,
  mealCount: string | number | undefined,
): FormAnswerSet {
  const currentTiming = answers['N07.training_timing'];
  if (typeof currentTiming !== 'string') return answers;
  if (currentTiming === 'before-first' || currentTiming === 'no-fixed-time') {
    return answers;
  }
  const count =
    typeof mealCount === 'number'
      ? mealCount
      : typeof mealCount === 'string' && /^[2-5]$/.test(mealCount)
        ? Number(mealCount)
        : Number.NaN;
  const match = /^meal-([1-5])$/.exec(currentTiming);
  if (!Number.isInteger(count) || !match || Number(match[1]) > count) {
    const next = { ...answers };
    delete next['N07.training_timing'];
    return next;
  }
  return answers;
}

/**
 * Normalize Arabic-Indic (٠-٩) and Persian (۰-۹) digits and Arabic decimal
 * separators (٫ / ، / ,) to ASCII numeric form for validation and parsing.
 */
export function normalizeLocalizedNumberInput(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.')
    .replace(/٬/g, '')
    .trim();
}

export function answersForClientProgression<T extends FormQuestion>(
  questions: readonly T[],
  answers: FormAnswerSet,
): FormAnswerSet {
  const safe = { ...answers };
  for (const question of questions) {
    const answer = safe[question.id];
    if (typeof answer !== 'string') continue;
    const cap =
      question.type === 'shortText'
        ? Math.min(question.charLimit ?? 150, 150)
        : question.type === 'longText'
          ? Math.min(question.charLimit ?? 1_000, 1_000)
          : Number.POSITIVE_INFINITY;
    if (
      countTextAnswer(answer, cap).over ||
      measureTextAnswerBytes(answer) > APPROVED_FORM_BOUNDS.maxTextBytes
    ) {
      delete safe[question.id];
    }
  }
  return safe;
}

/** Keeps the client's in-memory and mocked-persistence answer set branch-current. */
export function applicableClientAnswers<T extends FormQuestion>(
  questions: readonly T[],
  answers: FormAnswerSet,
): FormAnswerSet {
  const runtimeQuestions = questions.map(
    (question) =>
      Object.fromEntries(
        Object.entries(question).filter(
          ([key]) =>
            key !== 'title' && key !== 'description' && key !== 'label',
        ),
      ) as unknown as FormQuestion,
  );
  const progression = evaluateProgression({
    questions: runtimeQuestions,
    answers: answersForClientProgression(runtimeQuestions, answers),
  });
  if (progression.errors.length > 0) return answers;
  const applicable = new Set(progression.applicableQuestionIds);
  return Object.fromEntries(
    Object.entries(answers).filter(([questionId]) =>
      applicable.has(questionId),
    ),
  );
}
