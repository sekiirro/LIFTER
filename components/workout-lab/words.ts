/* Names and small phrases. Egyptian Arabic first; the English is written, not translated. Digits stay Western. */
import { REGION_NAMES } from '../../lib/exercise-catalog/vocabulary';
import type { Range } from '../../lib/workout-lab/types';
import type { Locale } from './store';

export const MUSCLE: Record<string, { ar: string; en: string }> = {
  chest: { ar: 'صدر', en: 'Chest' },
  lats: { ar: 'مجنص', en: 'Lats' },
  upper_back: { ar: 'ضهر علوي', en: 'Upper back' },
  traps: { ar: 'ترابيس', en: 'Traps' },
  front_delts: { ar: 'كتف أمامي', en: 'Front delts' },
  side_delts: { ar: 'كتف جانبي', en: 'Side delts' },
  rear_delts: { ar: 'كتف خلفي', en: 'Rear delts' },
  biceps: { ar: 'باي', en: 'Biceps' },
  triceps: { ar: 'تراي', en: 'Triceps' },
  forearms: { ar: 'ساعد', en: 'Forearms' },
  abs: { ar: 'بطن', en: 'Abs' },
  spinal_erectors: { ar: 'قطنية', en: 'Lower back' },
  quads: { ar: 'رجل أمامي', en: 'Quads' },
  hamstrings: { ar: 'رجل خلفي', en: 'Hamstrings' },
  glutes: { ar: 'جلوتس', en: 'Glutes' },
  adductors: { ar: 'ضامّة', en: 'Adductors' },
  abductors: { ar: 'مبعّدة', en: 'Abductors' },
  calves: { ar: 'سمانة', en: 'Calves' },
};
export const MUSCLES = Object.keys(MUSCLE);
/** An exercise that left the library and took its facts with it. */
MUSCLE.unknown = { ar: '', en: '' };
export const EQUIP: Record<string, { ar: string; en: string }> = {
  barbell: { ar: 'بار', en: 'Barbell' },
  dumbbell: { ar: 'دمبل', en: 'Dumbbells' },
  cable: { ar: 'كابل', en: 'Cable' },
  machine: { ar: 'جهاز', en: 'Machine' },
  smith_machine: { ar: 'سميث', en: 'Smith machine' },
  bodyweight: { ar: 'وزن الجسم', en: 'Bodyweight' },
  kettlebell: { ar: 'كيتل بل', en: 'Kettlebell' },
  resistance_band: { ar: 'أستك', en: 'Band' },
  suspension_trainer: { ar: 'TRX', en: 'TRX' },
  other: { ar: 'أداة تانية', en: 'Other' },
};

/** 1 تمرين، 2 تمرينين، 3–10 تمارين، 11+ تمرين */
export function count(
  n: number,
  locale: Locale,
  ar: [one: string, two: string, few: string, many: string],
  en: [one: string, many: string],
): string {
  const whole = Number.isInteger(n) ? n : Math.round(n * 10) / 10;
  if (locale === 'en') return `${whole} ${whole === 1 ? en[0] : en[1]}`;
  if (whole === 1) return ar[0];
  if (whole === 2) return ar[1];
  const tail = whole % 100;
  return `${whole} ${Number.isInteger(whole) && tail >= 3 && tail <= 10 ? ar[2] : ar[3]}`;
}
export const sets = (n: number, l: Locale) =>
  count(
    n,
    l,
    ['مجموعة واحدة', 'مجموعتين', 'مجموعات', 'مجموعة'],
    ['set', 'sets'],
  );
export const exercises = (n: number, l: Locale) =>
  count(
    n,
    l,
    ['تمرين واحد', 'تمرينين', 'تمارين', 'تمرين'],
    ['exercise', 'exercises'],
  );
export const days = (n: number, l: Locale) =>
  count(n, l, ['يوم واحد', 'يومين', 'أيام', 'يوم'], ['day', 'days']);
export const times = (n: number, l: Locale) =>
  count(n, l, ['مرة واحدة', 'مرتين', 'مرات', 'مرة'], ['time', 'times']);
export const hours = (n: number, l: Locale) =>
  count(n, l, ['ساعة', 'ساعتين', 'ساعات', 'ساعة'], ['hour', 'hours']);
export const newDays = (n: number, l: Locale) =>
  count(
    n,
    l,
    ['يوم جديد', 'يومين جداد', 'أيام جديدة', 'يوم جديد'],
    ['new day', 'new days'],
  );
export const changes = (n: number, l: Locale) =>
  count(
    n,
    l,
    ['تعديل واحد', 'تعديلين', 'تعديلات', 'تعديل'],
    ['change', 'changes'],
  );

export const half = (n: number) => String(Math.round(n * 2) / 2);
export const one = (n: number) =>
  (Math.round(n * 10) / 10).toFixed(1).replace('-', '−');
export const rangeText = (r: Range | null) =>
  !r ? '' : r.min === r.max ? String(r.min) : `${r.min}-${r.max}`;
/** 1, or 2·1·0 when each set has its own. */
export const rirText = (r: number | number[] | null, by = '·') =>
  r === null ? '' : Array.isArray(r) ? r.join(by) : String(r);
/** Where there is room for four: 5…0 says a long run by its two ends. */
export const rirShort = (r: number | number[] | null) =>
  Array.isArray(r) && r.length > 4 ? `${r[0]}…${r.at(-1)}` : rirText(r);
export const REGION: Record<string, { ar: string; en: string }> = REGION_NAMES;
/** Always minutes and seconds, so 1:00 and 2:00 are read as the same kind of thing. */
export const restText = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const minutes = (seconds: number) => Math.round(seconds / 60);
export const span = ([low, , high]: readonly number[]) => {
  const a = minutes(low!),
    b = minutes(high!);
  return a === b ? String(a) : `${a}-${b}`;
};
/** Numbers as one word, kept left to right inside an Arabic line: 3×8-12 · RIR 1 · 2:00 */
export const numbersText = (
  n: {
    sets: number | null;
    reps: Range | null;
    seconds?: Range | null;
    rir: number | number[] | null;
    rest: number | null;
    warm?: number;
  },
  l: Locale,
) => {
  const range = rangeText(n.seconds ?? n.reps),
    unit = n.seconds ? (l === 'ar' ? ' ث' : ' s') : '';
  return `\u2066${[n.sets && range ? `${n.sets}×${range}${unit}` : n.sets ? `${n.sets}×` : range ? `${range}${unit}` : '', n.rir !== null ? `RIR ${rirText(n.rir)}` : '', n.rest !== null ? restText(n.rest) : ''].filter(Boolean).join(' · ')}\u2069${n.warm ? (l === 'ar' ? ` و${n.warm} إحماء` : ` + ${n.warm} warm-up`) : ''}`;
};
