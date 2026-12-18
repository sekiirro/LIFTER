import type { Locale } from '../../../lib/design/preferences';
import type { DetailData } from '../../../lib/registration-approval/read';
import { amountText, cairoIso } from '../inbox/format';
import { COPY, UNITS } from './copy';

export const PAGE_SIZE = 15;
const DAY = 864e5;

export const dayNum = (iso: string) =>
  Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
export const isoOfDay = (d: number) =>
  new Date(d * DAY).toISOString().slice(0, 10);
export const cairoDay = (ms: number) => dayNum(cairoIso(new Date(ms)));
export const money = (minor: string, currency: string) =>
  `${amountText(minor)} ${currency}`;

export function translator(locale: Locale) {
  const ar = locale === 'ar';
  const loc = ar ? 'ar-EG-u-nu-latn' : 'en-US';
  const num = (n: number) => new Intl.NumberFormat('en-US').format(n);
  const t = (key: string, values?: Record<string, string>) => {
    let s = COPY[locale][key] ?? COPY.en[key] ?? key;
    for (const k in values) s = s.split(`{${k}}`).join(values[k]!);
    return s;
  };
  const pl = (n: number, unit: keyof (typeof UNITS)['en']) => {
    const u = UNITS[locale][unit] as readonly string[];
    if (!ar) return `${num(n)} ${n === 1 ? u[0] : u[1]}`;
    if (n === 1) return u[0]!;
    if (n === 2) return u[1]!;
    return `${num(n)} ${n <= 10 ? u[2] : u[3]}`;
  };
  const day = (d: number, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }).format(
      d * DAY + DAY / 2,
    );
  const short = (d: number) => day(d, { month: 'short', day: 'numeric' });
  const weekday = (d: number, year: boolean) =>
    day(d, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(year ? { year: 'numeric' } : {}),
    });
  /** Today / Yesterday / Thu, Dec 10 */
  const calDay = (d: number, today: number, year = false) =>
    d === today
      ? t('today')
      : d === today - 1
        ? t('yest')
        : weekday(d, year || Math.abs(d - today) > 300);
  /** The same day inside a sentence. */
  const onDay = (d: number, today: number, year = false) =>
    d === today
      ? t('todayL')
      : d === today - 1
        ? t('yestL')
        : t('onDay', { d: weekday(d, year || Math.abs(d - today) > 300) });
  const time = (ms: number) =>
    new Intl.DateTimeFormat(loc, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    }).format(ms);
  const when = (ms: number, today: number) => {
    const d = cairoDay(ms);
    if (d === today) return t('todayAt', { t: time(ms) });
    if (d === today - 1) return t('yestAt', { t: time(ms) });
    return t('dayAt', { d: weekday(d, false), t: time(ms) });
  };
  const waited = (ms: number) => {
    const x = Math.max(0, ms);
    if (x < 36e5) return pl(Math.max(1, Math.floor(x / 6e4)), 'minute');
    if (x < DAY) return pl(Math.floor(x / 36e5), 'hour');
    return pl(Math.floor(x / DAY), 'day');
  };
  return {
    t,
    pl,
    num,
    ar,
    locale,
    day,
    short,
    calDay,
    onDay,
    time,
    when,
    waited,
  };
}
export type Tr = ReturnType<typeof translator>;

export const initials = (name: string) => {
  const w = name
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .map((x) => (/^ال./.test(x) && x.length > 3 ? x.slice(2) : x));
  return `${w[0]?.[0] ?? ''}${w.length > 1 ? (w[w.length - 1]?.[0] ?? '') : ''}`;
};
export const hue = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
};
export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export type StopKind =
  'now' | 'paid' | 'after' | 'due' | 'passed' | 'unset' | 'none';
export type Stop = {
  seq: number;
  amount: string;
  offset: number | null;
  kind: StopKind;
  day: number | null;
};

/** Nothing is called paid, due or late unless the record says so. */
export function stops(d: DetailData, today: number): Stop[] {
  return d.installments.map((i) => {
    const o = d.obligations?.find((x) => x.seq === i.seq);
    const base = { seq: i.seq, amount: i.amount_minor, offset: i.day_offset };
    const due = o?.due_on ? dayNum(o.due_on) : null;
    const got = o?.collected_on && o.paid ? dayNum(o.collected_on) : null;
    if (i.seq === 1) {
      if (d.approval_state === 'approved')
        return {
          ...base,
          kind: 'paid',
          day: got ?? (d.receipt_date ? dayNum(d.receipt_date) : null),
        };
      return {
        ...base,
        kind: d.approval_state === 'rejected' ? 'none' : 'now',
        day: null,
      };
    }
    if (d.approval_state === 'rejected')
      return { ...base, kind: 'none', day: null };
    if (o?.paid) return { ...base, kind: 'paid', day: got };
    if (due != null)
      return { ...base, kind: due < today ? 'passed' : 'due', day: due };
    return {
      ...base,
      kind: i.day_offset == null ? 'unset' : 'after',
      day: null,
    };
  });
}

/** Activation day, only when an authoritative due date exists to derive it from. */
export function activationDay(d: DetailData): number | null {
  if (d.approval_state !== 'approved') return null;
  for (const i of d.installments) {
    const due = d.obligations?.find((x) => x.seq === i.seq)?.due_on;
    if (i.seq > 1 && due && i.day_offset != null)
      return dayNum(due) - i.day_offset;
  }
  return null;
}
