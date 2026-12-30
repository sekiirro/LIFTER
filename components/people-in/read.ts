/** Reading what somebody already has: a message, a copied table or a file. Nothing is guessed silently: what can't be told is said. */
import type { LinkOffer } from '../../lib/registration-links/list-model';
import { latin } from './model';

/* ------------------------------------------------------------------ tables */

/** Cells of a CSV or of cells copied from a sheet. Quotes may hold commas and line breaks. */
export function table(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const line = t.slice(0, t.search(/[\r\n]|$/));
  const by = ['\t', ';', ','].reduce((a, b) =>
    line.split(b).length > line.split(a).length ? b : a,
  );
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    open = false;
  const end = () => {
    row.push(cell.trim());
    cell = '';
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (open) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') {
        cell += '"';
        i++;
      } else open = false;
    } else if (c === '"' && !cell) open = true;
    else if (c === by) end();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      end();
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) {
    end();
    rows.push(row);
  }
  return rows.filter((r) => r.some(Boolean));
}

/** The letters of a file. Excel in Egypt still writes Windows-1256. */
export function letters(bytes: ArrayBuffer): string {
  /* What Excel calls Unicode Text says so in its first two bytes. */
  const [a, b] = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (a === 0xff && b === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes);
  if (a === 0xfe && b === 0xff)
    return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1256').decode(bytes);
  }
}
/** Arabic that was saved with the wrong letters somewhere before it got here. It can't be brought back for sure. */
export const broken = (s: string) =>
  /\uFFFD|[ØÙÃ][\u0080-\u00BF§©†‡ª±²]|\?{3,}/.test(s);

/* ------------------------------------------------------------------- dates */

export type Order = 'dmy' | 'mdy';
/** 3/4/1998, 1998-04-03, 3.4.98: in the order the file uses. */
export function dayFrom(text: string, order: Order): string | null {
  const s = latin(text).trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  const own = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{2}|\d{4})$/.exec(s);
  let y: string, m: string, d: string;
  if (iso) [, y, m, d] = iso as unknown as [string, string, string, string];
  else if (own) {
    const [, a, b, c] = own as unknown as [string, string, string, string];
    [d, m] = order === 'dmy' ? [a, b] : [b, a];
    y = c.length === 4 ? c : (Number(c) > 26 ? '19' : '20') + c;
  } else return null;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}
/** Which number is the day: told by the first date that leaves no doubt, or not at all. */
export function orderOf(dates: readonly string[]): Order | null {
  for (const x of dates) {
    const p = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]/.exec(latin(x).trim());
    if (!p) continue;
    if (Number(p[1]) > 12) return 'dmy';
    if (Number(p[2]) > 12) return 'mdy';
  }
  return null;
}

/* ----------------------------------------------------------------- columns */

export type Col = 'name' | 'phone' | 'email' | 'birth' | 'package';
export const COLS: readonly Col[] = [
  'name',
  'phone',
  'email',
  'birth',
  'package',
];
const HEAD: Record<Col, RegExp> = {
  name: /^(ال)?[اإ]سم( ?(ال)?(عميل|عضو|مشترك|كامل|ثلاثي))*$|^(full |client |member |customer )?name$/i,
  phone: /موبا?يل|تليفون|هاتف|واتس|محمول|phone|mobile|whats/i,
  email: /[اإ]يميل|بريد|e-?mail/i,
  birth: /ميلاد|birth|dob/i,
  package: /باق[ةه]|اشتراك|package|plan|membership/i,
};
const LOOKS: Partial<Record<Col, (v: string) => boolean>> = {
  phone: (v) =>
    /^[+()\d\s.-]{8,18}$/.test(v) && !/^\d{1,4}[-/.]\d{1,2}[-/.]\d/.test(v),
  email: (v) => /^\S+@\S+\.\S+$/.test(v),
  birth: (v) => /^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(v),
  name: (v) => /^[\p{L}\s.'-]+$/u.test(v) && v.trim().split(/\s+/).length > 1,
};
/** Columns a sheet may also bring. Without them a sign-in is made and the whole price is one payment. */
export type Extra = 'username' | 'password' | 'telegram' | 'parts';
const MORE: Record<Extra, RegExp> = {
  username: /^user ?name$|[اإ]سم ?(ال)?مستخدم/i,
  password: /password|كلم[ةه] ?(ال)?(سر|مرور)|باسورد/i,
  telegram: /tele?gram|تي?لي?جرام/i,
  parts: /instal?lments?|دفعات|[أا]قساط/i,
};
export const extras = (head: readonly string[]) =>
  Object.fromEntries(
    (Object.keys(MORE) as Extra[])
      .map((k) => [k, head.findIndex((h) => MORE[k].test(h.trim()))] as const)
      .filter(([, i]) => i >= 0),
  ) as Partial<Record<Extra, number>>;
export type Map5 = Record<Col, number | null>;
/** By the heading first, then by what stands in the column. */
export function match(
  head: readonly string[],
  rows: readonly string[][],
): Map5 {
  const out = {
    name: null,
    phone: null,
    email: null,
    birth: null,
    package: null,
  } as Map5;
  /* What the sheet brings besides is never taken for a name or a number. */
  const used = new Set<number>(Object.values(extras(head)));
  for (const c of COLS) {
    const i = head.findIndex((h, k) => !used.has(k) && HEAD[c].test(h.trim()));
    if (i >= 0) {
      out[c] = i;
      used.add(i);
    }
  }
  const some = rows.slice(0, 30);
  for (const c of ['email', 'birth', 'phone', 'name'] as const) {
    if (out[c] !== null) continue;
    const i = head.findIndex((_, k) => {
      if (used.has(k)) return false;
      const v = some.map((r) => latin(r[k] ?? '')).filter(Boolean);
      return v.length > 0 && v.filter(LOOKS[c]!).length / v.length > 0.7;
    });
    if (i >= 0) {
      out[c] = i;
      used.add(i);
    }
  }
  return out;
}
/** A first row of headings, or people from the first line on. */
export const hasHead = (rows: readonly string[][]) =>
  !!rows[0] &&
  !rows[0].some(
    (v) => LOOKS.email!(v) || LOOKS.phone!(latin(v)) || LOOKS.birth!(latin(v)),
  );

/* ---------------------------------------------------------------- packages */

const plain = (s: string) =>
  latin(s)
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
const SAID: [RegExp, string][] = [
  [/اسنشيال|إسنشيال|essen/i, 'essential'],
  [/بلس|plus/i, 'plus'],
  [/ايليت|إيليت|اليت|elite/i, 'elite'],
];
/** How long, in the words people use: months, or days when it says days. */
function lengthIn(s: string): { months: number } | { days: number } | null {
  if (/نص سنه|half a? ?year/.test(s)) return { months: 6 };
  const days = /(\d{1,3}) ?(?:days?|d\b|يوم|ايام)/.exec(s);
  if (days) return { days: Number(days[1]) };
  const years = /(\d) ?(?:years?|سنين|سنوات)/.exec(s);
  if (years) return { months: Number(years[1]) * 12 };
  const months = /(\d{1,2}) ?(?:m|شه)/.exec(s);
  if (months) return { months: Number(months[1]) };
  if (/شهرين/.test(s)) return { months: 2 };
  if (/سنتين/.test(s)) return { months: 24 };
  if (/ربع سنه|(تلات|ثلاث)\S* (شه|اشه)|quarter/.test(s)) return { months: 3 };
  if (/(ست|سته) (شه|اشه)/.test(s)) return { months: 6 };
  if (/سنه|سنوي|year|annual/.test(s)) return { months: 12 };
  return /شهر|month/.test(s) ? { months: 1 } : null;
}
/** The package these words name, whatever its length: one of the gym's own names, or a level as it is said in Arabic. */
export function packageNamed(
  text: string,
  offers: readonly LinkOffer[],
): string | null {
  const s = ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  let best: { name: string; size: number } | null = null;
  for (const o of offers)
    for (const n of [o.nameEn, o.nameAr]) {
      const words = plain(n)
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
      if (words && words.length > (best?.size ?? 0) && s.includes(` ${words} `))
        best = { name: o.nameEn, size: words.length };
    }
  if (best) return best.name;
  const level = SAID.find(([r]) => r.test(s))?.[1];
  return offers.find((o) => plain(o.nameEn) === level)?.nameEn ?? null;
}
/** The one package on sale that these words can only mean, or nothing. */
export function packageFor(
  text: string,
  offers: readonly LinkOffer[],
): LinkOffer | null {
  const id = text.trim().toLowerCase();
  const known = offers.find((o) => o.versionId.toLowerCase() === id);
  if (known) return known;
  const name = packageNamed(text, offers);
  if (!name) return null;
  const of = offers.filter((o) => o.nameEn === name);
  /* What is left once the name is out: a number in the name is not a length. */
  let rest = plain(text);
  for (const n of [of[0]!.nameEn, of[0]!.nameAr])
    if (plain(n)) rest = rest.replace(plain(n), ' ');
  const long = lengthIn(rest);
  const egp = !/usd|\$|دولار/.test(rest);
  const fits = of.filter(
    (o) =>
      (!long ||
        ('days' in long
          ? o.durationDays === long.days
          : o.durationMonths
            ? o.durationMonths === long.months
            : o.durationDays === long.months * 30)) &&
      (o.currency === 'EGP') === egp,
  );
  if (fits.length === 1) return fits[0]!;
  /* Sold in one currency only: nobody has to say which. */
  if (!fits.length && egp) {
    const other = of.filter(
      (o) =>
        long &&
        ('days' in long
          ? o.durationDays === long.days
          : (o.durationMonths ?? o.durationDays / 30) === long.months),
    );
    if (other.length === 1 && !of.some((o) => o.currency === 'EGP'))
      return other[0]!;
  }
  return null;
}

/* ---------------------------------------------------------------- messages */

export type Piece = {
  kind: 'name' | 'phone' | 'email' | 'birth';
  from: number;
  to: number;
  value: string;
};
const FIND: [Piece['kind'], RegExp][] = [
  ['email', /[^\s@,،:]+@[^\s@,،]+\.[^\s@,،]+/g],
  [
    'birth',
    /(?<!\d)(\d{1,2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*(?:\d{4}|\d{2})|\d{4}-\d{1,2}-\d{1,2})(?!\d)/g,
  ],
  ['phone', /(?:\+|00)?\d(?:[\s-]?\d){7,14}/g],
];
const LABELS =
  /^(الاسم( بالكامل)?|اسمي|انا|أنا|name|my name is|موبايل|الموبايل|رقمي|الرقم|ايميل|الايميل|الإيميل|email|تاريخ الميلاد|الميلاد|مواليد|birthday|dob|mobile|phone)\s*[:：-]?\s*/i;
const ENDS =
  /(\s+(موبايل\S*|الموبايل|رقم\S*|ايميل\S*|إيميل\S*|الايميل|الإيميل|مواليد|تاريخ|الميلاد|تليفون\S*|mobile|phone|email|born|birthday))+$/i;
/** Finds a name, a mobile, an e-mail and a birthday in ordinary words, each with its place in the text. */
export function pieces(text: string): Piece[] {
  const t = latin(text);
  const out: Piece[] = [];
  const free = Array.from(t, () => true);
  /* What one kind has taken is closed to the next, so a date after a number never becomes its last digits. */
  let rest = t;
  for (const [kind, re] of FIND) {
    const m = [...rest.matchAll(re)][0];
    if (!m) continue;
    const from = m.index,
      to = from + m[0].length;
    free.fill(false, from, to);
    rest = rest.slice(0, from) + '\n'.repeat(to - from) + rest.slice(to);
    out.push({ kind, from, to, value: m[0].trim() });
  }
  /* What is left and reads like two words or more is the name. */
  let at = 0;
  let best: Piece | null = null;
  const words = Array.from(t, (c, i) => (free[i] ? c : '\n')).join('');
  for (const part of words.split(/[\n,،|]/)) {
    const label = LABELS.exec(part.trimStart());
    const lead =
      part.length - part.trimStart().length + (label?.[0].length ?? 0);
    const value = part
      .slice(lead)
      .replace(/[\s.:-]+$/, '')
      .replace(ENDS, '');
    if (
      /^[\p{L}\s.'-]+$/u.test(value) &&
      value.split(/\s+/).length >= 2 &&
      value.length > (best?.value.length ?? 0)
    )
      best = {
        kind: 'name',
        from: at + lead,
        to: at + lead + value.length,
        value,
      };
    at += part.length + 1;
  }
  if (best) out.push(best);
  return out.sort((a, b) => a.from - b.from);
}
