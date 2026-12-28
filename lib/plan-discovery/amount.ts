/** Amounts the way people say them: "3 شرايح", "رغيف ونص", "بيضتين", "1.5 loaves". */
type Forms = [two: string, few: string];
/** Two, and three to ten. From eleven up Arabic goes back to the single form. Units not listed keep their label. */
const ARABIC: Record<string, Forms> = {
  رغيف: ['رغيفين', 'أرغفة'],
  شريحة: ['شريحتين', 'شرايح'],
  بيضة: ['بيضتين', 'بيضات'],
  بياضة: ['بياضتين', 'بياضات'],
  قطعة: ['قطعتين', 'قطع'],
  معلقة: ['معلقتين', 'معالق'],
  'معلقة صغيرة': ['معلقتين صغيرين', 'معالق صغيرة'],
  'معلقة كبيرة': ['معلقتين كبار', 'معالق كبيرة'],
  كوب: ['كوبين', 'كوبايات'],
  كوباية: ['كوبايتين', 'كوبايات'],
  علبة: ['علبتين', 'علب'],
  حبة: ['حبتين', 'حبات'],
  ثمرة: ['ثمرتين', 'ثمرات'],
  تفاحة: ['تفاحتين', 'تفاحات'],
  موزة: ['موزتين', 'موزات'],
  برتقانة: ['برتقانتين', 'برتقانات'],
  تمرة: ['تمرتين', 'تمرات'],
  حصة: ['حصتين', 'حصص'],
};
const arabic = (value: number, label: string): string => {
  const whole = Math.floor(value);
  const half = Math.abs(value - whole - 0.5) < 0.001;
  if (value === 0.5) return `نص ${label}`;
  if (!half && whole !== value) return `${Number(value.toFixed(2))} ${label}`;
  const forms = ARABIC[label];
  const count =
    whole === 1
      ? label
      : whole === 2 && forms
        ? forms[0]
        : whole >= 3 && whole <= 10 && forms
          ? `${whole} ${forms[1]}`
          : `${whole} ${label}`;
  return half ? `${count} ونص` : count;
};
/** Measures, words that are many already ("chips"), and labels long enough to be a sentence stay as they were written. */
const FIXED = /^(tsp|tbsp|ml|g)$|[^s]s$|(\S+\s+){3}/;
const english = (value: number, label: string): string => {
  const shown = value === 0.5 ? '½' : String(Number(value.toFixed(2)));
  if (value <= 1 || FIXED.test(label)) return `${shown} ${label}`;
  return `${shown} ${/f$/.test(label) ? label.replace(/f$/, 'ves') : /(s|x|ch|sh)$/.test(label) ? `${label}es` : `${label}s`}`;
};
export const servings = (value: number, name: string, locale: 'ar' | 'en') => {
  // "2 large eggs", not "2 1 large eggs": the catalogue names some portions with their own one.
  const label = name.replace(/^1\s+/, '');
  return locale === 'ar' ? arabic(value, label) : english(value, label);
};
