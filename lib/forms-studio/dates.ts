/** Cairo calendar dates as plain YYYY-MM-DD strings; no clock arithmetic. */
export type Day = string;
export type Lang = 'en' | 'ar';

const utc = (day: Day) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: Day, n: number): Day =>
  new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
export const diffDays = (from: Day, to: Day) =>
  Math.round((utc(to) - utc(from)) / 86_400_000);
export const weekday = (day: Day) => new Date(utc(day)).getUTCDay();
export const nextWeekday = (from: Day, dow: number): Day =>
  addDays(from, (dow - weekday(from) + 7) % 7);

const tag = (lang: Lang) => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const fmt = (day: Day, lang: Lang, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(tag(lang), { ...o, timeZone: 'UTC' }).format(
    utc(day),
  );

export const dayMonth = (day: Day, lang: Lang) =>
  fmt(day, lang, { day: 'numeric', month: 'short' });
export const dayName = (
  day: Day,
  lang: Lang,
  style: 'long' | 'short' = 'long',
) => fmt(day, lang, { weekday: style });
export const weekdayName = (
  dow: number,
  lang: Lang,
  style: 'long' | 'short' = 'long',
) => dayName(addDays('2026-01-04', dow), lang, style);
/** "Today", "Tomorrow", then "Sunday 27 Dec". */
export function friendly(day: Day, today: Day, lang: Lang): string {
  const d = diffDays(today, day);
  if (d === 0) return lang === 'ar' ? 'النهارده' : 'Today';
  if (d === 1) return lang === 'ar' ? 'بكرة' : 'Tomorrow';
  if (d === -1) return lang === 'ar' ? 'امبارح' : 'Yesterday';
  return `${dayName(day, lang)} ${dayMonth(day, lang)}`;
}
/** How long somebody has waited for an answer of ours. */
export function waiting(since: Day, today: Day, lang: Lang): string {
  const d = diffDays(since, today);
  if (d <= 0) return lang === 'ar' ? 'وصل النهارده' : 'Came today';
  return `${lang === 'ar' ? 'مستني من' : 'Waiting'} ${count(d, lang, ['day', 'days'], ['يوم', 'يومين', 'أيام', 'يوم'])}`;
}
export function ago(day: Day, today: Day, lang: Lang): string {
  const d = diffDays(day, today);
  if (d <= 1) return friendly(day, today, lang);
  if (d < 7)
    return lang === 'ar'
      ? d === 2
        ? 'من يومين'
        : `من ${d} أيام`
      : `${d} days ago`;
  return dayMonth(day, lang);
}

/** What `friendly` or `ago` says, inside a sentence: "tomorrow" goes small, "Friday 1 Jan" keeps its capitals. */
export const midway = (said: string) =>
  /^(Today|Tomorrow|Yesterday)$/.test(said) ? said.toLowerCase() : said;

/** Arabic counted nouns, written properly: one, two, 3 to 10, 11 and more. */
export function count(
  n: number,
  lang: Lang,
  en: [one: string, many: string],
  ar: [one: string, two: string, few: string, many: string],
): string {
  const said = n.toLocaleString('en-US');
  if (lang === 'en') return n === 1 ? `1 ${en[0]}` : `${said} ${en[1]}`;
  if (n === 1) return ar[0];
  if (n === 2) return ar[1];
  const rest = n % 100;
  return `${said} ${rest >= 3 && rest <= 10 ? ar[2] : ar[3]}`;
}
export const clientsCount = (n: number, lang: Lang) =>
  n === 0
    ? lang === 'ar'
      ? 'مفيش عملاء'
      : 'no clients'
    : count(
        n,
        lang,
        ['client', 'clients'],
        ['عميل واحد', 'عميلين', 'عملاء', 'عميل'],
      );
export const questionsCount = (n: number, lang: Lang) =>
  n === 0
    ? lang === 'ar'
      ? 'من غير أسئلة'
      : 'no questions'
    : count(
        n,
        lang,
        ['question', 'questions'],
        ['سؤال واحد', 'سؤالين', 'أسئلة', 'سؤال'],
      );
export const daysCount = (n: number, lang: Lang) =>
  count(n, lang, ['day', 'days'], ['يوم', 'يومين', 'أيام', 'يوم']);
