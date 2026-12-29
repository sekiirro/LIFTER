/** The one way a package's length is written: months only when it is sold by the month (S91 P12). Pure. */
export type DurationOption = {
  /** Stable key, e.g. `m3` (3 months) or `d45` (45 days). */
  key: string;
  days: number;
  months: number | null;
};

/** Egyptian-Arabic and English duration labels (count forms follow Egyptian usage). */
export function durationLabel(
  option: DurationOption,
  locale: 'en' | 'ar',
): string {
  const unit = option.months === null ? 'day' : 'month';
  const n = option.months ?? option.days;
  if (locale === 'en') return `${n} ${unit}${n === 1 ? '' : 's'}`;
  const forms =
    unit === 'month'
      ? { one: 'شهر', two: 'شهرين', few: 'شهور', many: 'شهر' }
      : { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' };
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  return `${n} ${n <= 10 ? forms.few : forms.many}`;
}
