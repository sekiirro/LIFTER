import type { Locale } from '../../../lib/design/preferences';

const DAY = 864e5;
/** One, two, three to ten, more: Arabic needs all four, English the first two. */
const UNITS = {
  en: {
    day: ['day', 'days'],
    hour: ['hour', 'hours'],
    minute: ['minute', 'minutes'],
  },
  ar: {
    day: ['يوم', 'يومين', 'أيام', 'يوم'],
    hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
    minute: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'],
  },
} as const;

export function countOf(
  n: number,
  unit: keyof (typeof UNITS)['en'],
  locale: Locale,
) {
  const words = UNITS[locale][unit];
  const num = new Intl.NumberFormat('en-US').format(n);
  if (locale === 'en') return `${num} ${n === 1 ? words[0] : words[1]}`;
  if (n === 1) return words[0];
  if (n === 2) return words[1];
  return `${num} ${n <= 10 ? words[2] : words[3]}`;
}

/** How long somebody has been waiting, in the largest whole unit. */
export function waited(ms: number, locale: Locale) {
  const x = Math.max(0, ms);
  if (x < 36e5)
    return countOf(Math.max(1, Math.floor(x / 6e4)), 'minute', locale);
  if (x < DAY) return countOf(Math.floor(x / 36e5), 'hour', locale);
  return countOf(Math.floor(x / DAY), 'day', locale);
}
