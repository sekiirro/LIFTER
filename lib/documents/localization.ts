/**
 * Bilingual EN / AR dictionary and numeric/energy helpers matching the
 * authoritative Opus reference (`LIFTER-Digital-Books.html`).
 * Always uses Western digits (`0–9`) inside BiDi-isolated spans per LIFTER rules.
 */
import type { DocumentLocale, MacroTargets, MuscleCode } from './types';

export const DOC_COPY = {
  en: {
    nutritionProgram: 'Nutrition program',
    trainingProgram: 'Training program',
    preparedFor: 'Prepared for',
    coach: 'Coach',
    revision: 'Revision',
    issued: 'Issued',
    dayTypes: 'Day types',
    days: 'Days',
    sessions: 'Sessions',
    setsPerWeek: 'Sets / week',
    workingSetsByDay: 'Working sets by day',
    energySplit: 'Energy split',
    sampleNotice:
      'Sample data for design review. Not a nutrition prescription.',
    sampleWorkoutNotice:
      'Sample data for design review. Not a training prescription.',
    overview: 'Overview',
    nutritionValues: 'Nutrition values',
    yourWeek: 'Your week',
    trainingDay: 'Training Day',
    restDay: 'Rest Day',
    day: 'Day',
    dayRange: 'Days',
    continued: 'continued',
    kcal: 'kcal',
    kcalPlanned: 'kcal · Planned',
    planned: 'Planned',
    target: 'Target',
    targetPlanned: 'Target · Planned',
    protein: 'Protein',
    carbs: 'Carbohydrates',
    fat: 'Fat',
    energy: 'Energy',
    macroShort: { p: 'P', c: 'C', f: 'F' },
    energyByMeal: 'Energy by meal',
    meals: 'meals',
    meal: 'meal',
    prep: 'Prep',
    or: 'or',
    recipe: 'Recipe',
    nutritionFootnote:
      'Planned values describe the plan, not what has been eaten. Alternatives replace the food above them and are not counted in totals.',
    workoutFootnote:
      'Prescribed working sets only — not completed training. Primary muscles are counted once; secondary muscles are listed for context.',
    prescribedSetsByMuscle: 'Prescribed sets by primary muscle',
    sets: 'sets',
    set: 'set',
    exercises: 'exercises',
    exercise: 'exercise',
    programNotes: 'Program notes',
    coachNotes: 'Coach notes',
    coachLabel: 'Coach',
    watchTechnique: 'Watch technique',
    rir: 'RIR',
    rest: 'Rest',
    restBandTitle: 'Rest day',
    restBandSub: 'Recovery, steps, hydration and sleep.',
    grams: 'g',
    ml: 'ml',
    sec: 's',
    bodyweight: 'Bodyweight',
    addedWeight: '+',
    assisted: '−',
    warmup: 'W',
    notes: 'Notes',
    originalCoachPick: 'Original',
  },
  ar: {
    nutritionProgram: 'برنامج التغذية',
    trainingProgram: 'برنامج التدريب',
    preparedFor: 'أُعدّت خصيصًا لـ',
    coach: 'المدرب',
    revision: 'النسخة',
    issued: 'التاريخ',
    dayTypes: 'أنواع الأيام',
    days: 'أيام',
    sessions: 'جلسات',
    setsPerWeek: 'مجموعات / أسبوع',
    workingSetsByDay: 'المجموعات الفعلية حسب اليوم',
    energySplit: 'توزيع السعرات',
    sampleNotice: 'بيانات تجريبية لمراجعة التصميم. ليست وصفة تغذية.',
    sampleWorkoutNotice: 'بيانات تجريبية لمراجعة التصميم. ليست وصفة تدريب.',
    overview: 'نظرة عامة',
    nutritionValues: 'القيم الغذائية',
    yourWeek: 'أسبوعك',
    trainingDay: 'اليوم التدريبي',
    restDay: 'يوم الراحة',
    day: 'يوم',
    dayRange: 'أيام',
    continued: 'تابع',
    kcal: 'سعرة',
    kcalPlanned: 'سعرة · مخطط',
    planned: 'المخطط',
    target: 'الهدف',
    targetPlanned: 'الهدف · المخطط',
    protein: 'البروتين',
    carbs: 'الكربوهيدرات',
    fat: 'الدهون',
    energy: 'الطاقة',
    macroShort: { p: 'ب', c: 'ك', f: 'د' },
    energyByMeal: 'توزيع السعرات على الوجبات',
    meals: 'وجبات',
    meal: 'وجبة',
    prep: 'التحضير',
    or: 'أو',
    recipe: 'الوصفة',
    nutritionFootnote:
      'القيم المخططة تصف الخطة لا ما تم تناوله. البدائل تحل محل الطعام الذي فوقها ولا تُحسب ضمن الإجماليات.',
    workoutFootnote:
      'مجموعات العمل المقررة فقط — وليست تمارين مكتملة. تُحسب العضلة الأساسية مرة واحدة؛ الثانوية للعلم فقط.',
    prescribedSetsByMuscle: 'المجموعات المقررة حسب العضلة الأساسية',
    sets: 'مجموعات',
    set: 'مجموعة',
    exercises: 'تمارين',
    exercise: 'تمرين',
    programNotes: 'ملاحظات البرنامج',
    coachNotes: 'ملاحظات المدرب',
    coachLabel: 'المدرب',
    watchTechnique: 'شاهد التمرين',
    rir: 'RIR',
    rest: 'راحة',
    restBandTitle: 'يوم راحة',
    restBandSub: 'استشفاء، خطوات، ترطيب ونوم.',
    grams: 'غ',
    ml: 'مل',
    sec: 'ث',
    bodyweight: 'وزن الجسم',
    addedWeight: '+',
    assisted: '−',
    warmup: 'ت',
    notes: 'ملاحظات',
    originalCoachPick: 'الأصل',
  },
} as const;

export const MUSCLE_LABELS: Record<string, { en: string; ar: string }> = {
  chest: { en: 'Chest', ar: 'الصدر' },
  back: { en: 'Back', ar: 'الظهر' },
  shoulders: { en: 'Shoulders', ar: 'الأكتاف' },
  quads: { en: 'Quads', ar: 'الأمامية' },
  hamstrings: { en: 'Hamstrings', ar: 'الخلفية' },
  glutes: { en: 'Glutes', ar: 'المؤخرة' },
  biceps: { en: 'Biceps', ar: 'البايسبس' },
  triceps: { en: 'Triceps', ar: 'الترايسبس' },
  calves: { en: 'Calves', ar: 'السمانة' },
  abs: { en: 'Abs', ar: 'البطن' },
  core: { en: 'Core', ar: 'الجذع' },
  forearms: { en: 'Forearms', ar: 'الساعد' },
  traps: { en: 'Traps', ar: 'الترابيس' },
  adductors: { en: 'Adductors', ar: 'الضامة' },
  abductors: { en: 'Abductors', ar: 'المبعدة' },
};

export function muscleLabel(code: MuscleCode, locale: DocumentLocale): string {
  const entry = MUSCLE_LABELS[code.toLowerCase()];
  if (entry) return entry[locale];
  return code.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Always format with Western digits (`en-US`) for LIFTER consistency. */
export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function fmtPad2(n: number): string {
  return String(Math.max(0, Math.round(n))).padStart(2, '0');
}

export function fmtDelta(actual: number, target: number): string {
  const diff = Math.round(actual) - Math.round(target);
  if (diff === 0) return '0';
  return diff > 0 ? `+${diff}` : `−${Math.abs(diff)}`;
}

/**
 * 4/4/9 energy split rounded with largest-remainder method so parts always sum to 100%.
 * Handles zero-energy safely without division-by-zero or NaN.
 */
export function energySplit449(macros: MacroTargets): {
  p: number;
  c: number;
  f: number;
} {
  const pe = Math.max(0, macros.protein) * 4;
  const ce = Math.max(0, macros.carbs) * 4;
  const fe = Math.max(0, macros.fat) * 9;
  const total = pe + ce + fe;
  if (total <= 0) return { p: 0, c: 0, f: 0 };
  const exact = [
    { key: 'p' as const, v: (pe / total) * 100 },
    { key: 'c' as const, v: (ce / total) * 100 },
    { key: 'f' as const, v: (fe / total) * 100 },
  ];
  const floored = exact.map((item) => ({
    key: item.key,
    floor: Math.floor(item.v),
    rem: item.v - Math.floor(item.v),
  }));
  let left = 100 - floored.reduce((acc, item) => acc + item.floor, 0);
  const byRem = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < byRem.length && left > 0; i++) {
    const target = byRem[i];
    if (target) {
      target.floor += 1;
      left -= 1;
    }
  }
  const map = Object.fromEntries(
    floored.map((x) => [x.key, x.floor]),
  ) as Record<'p' | 'c' | 'f', number>;
  return { p: map.p, c: map.c, f: map.f };
}

export function formatDayNumbers(
  nums: number[],
  locale: DocumentLocale,
): string {
  if (nums.length === 0) return '';
  const c = DOC_COPY[locale];
  if (nums.length === 1) return `${c.day} ${nums[0]}`;
  return `${c.dayRange} ${nums.join(' · ')}`;
}
