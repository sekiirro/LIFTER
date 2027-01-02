/** A list of people as the owner has it, and what the product would say about each row. */
import type { LinkOffer } from '../../lib/registration-links/list-model';
import { parseSchedule } from '../../lib/registration-links/validation';
import {
  faultOf,
  latin,
  national,
  NOBODY,
  passwordFits,
  placed,
  telegramFits,
  usernameFits,
  type Person,
} from './model';
import {
  broken,
  COLS,
  dayFrom,
  extras,
  hasHead,
  match,
  orderOf,
  packageFor,
  packageNamed,
  table,
  type Col,
  type Extra,
  type Map5,
  type Order,
} from './read';
import type { Issue } from './words';

export const MAX_ROWS = 500;
export const MAX_BYTES = 1_000_000;
export type Sheet = {
  file: string;
  head: string[];
  rows: string[][];
  /** The number of the first person's line in the file. */
  first: number;
  map: Map5;
  more: Partial<Record<Extra, number>>;
  /** null: the file never says which number is the day. */
  order: Order | null;
  /** What the owner said these words mean, for every row that uses them. */
  means: Record<string, string>;
  /** What was corrected for one person only. */
  edits: Record<number, Partial<Record<Col, string>>>;
  /** Rows whose payments were set aside by somebody: all of it when they are approved. */
  whole: Record<number, true>;
};
export type Refused = 'big' | 'many' | 'empty' | 'kind';

export function open(file: string, text: string): Sheet | Refused {
  if (new TextEncoder().encode(text).length > MAX_BYTES) return 'big';
  if (/^(PK\u0003|%PDF|\uFFFDPNG|\u0089PNG)/.test(text) || text.includes('\0'))
    return 'kind';
  const all = table(text);
  const titled = hasHead(all);
  const rows = titled ? all.slice(1) : all;
  if (!rows.length) return 'empty';
  if (rows.length > MAX_ROWS) return 'many';
  const wide = Math.max(...rows.map((r) => r.length));
  const head = Array.from(
    { length: wide },
    (_, i) => (titled && all[0]![i]) || `${i + 1}`,
  );
  const map = match(head, rows);
  return {
    file,
    head,
    rows,
    first: titled ? 2 : 1,
    map,
    more: titled ? extras(head) : {},
    order:
      map.birth === null
        ? 'dmy'
        : orderOf(rows.map((r) => r[map.birth!] ?? '')),
    means: {},
    edits: {},
    whole: {},
  };
}
export const cell = (s: Sheet, i: number, c: Col) =>
  s.edits[i]?.[c] ?? (s.map[c] === null ? '' : (s.rows[i]![s.map[c]!] ?? ''));

export type Judged = {
  i: number;
  /** Its line in the file. */
  row: number;
  person: Person;
  offer: LinkOffer | null;
  /** `of`: the line this row shares it with. */
  issues: { col: Col; issue: Issue; of?: number }[];
  repeatOf: number | null;
  /** This very person is in the gym: the number and the e-mail both. */
  already: boolean;
  /** The password the sheet brought, when it can be used. */
  password: string | null;
  /** How it is paid, when the sheet says so and it adds up. */
  parts: ReturnType<typeof parseSchedule> | null;
  /** The sheet brought a sign-in or Telegram that can't be used: a new one is made. */
  odd: boolean;
};
const said = (w: string) => latin(w).trim().toLowerCase();
/** A name as it sounds: the letters people write either way count as one. */
const plain = (name: string) =>
  said(name)
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ');
export type Used = ReadonlyMap<string, 'here' | 'taken' | 'format'>;
const NOTHING: Used = new Map();
export const usedKeys = (p: Person) => ({
  phone: `p${p.country}${national(p.country, p.phone, '20')}`,
  email: `e${p.email.trim().toLowerCase()}`,
  username: `u${p.username}`,
});
/** Every row falls in exactly one of three: ready, needs somebody, repeated. */
export function judge(
  s: Sheet,
  offers: readonly LinkOffer[],
  /** What LIFTER has said about these numbers, e-mails and usernames. */
  used: Used = NOTHING,
): Judged[] {
  type One = { row: number; name: string };
  const phones = new Map<string, One>(),
    mails = new Map<string, One>();
  const known = new Map<string, LinkOffer | null>();
  const names = new Set<string>(),
    grams = new Set<string>();
  return s.rows.map((_, i) => {
    const birth = cell(s, i, 'birth');
    const person: Person = {
      ...NOBODY,
      name: cell(s, i, 'name'),
      ...placed(cell(s, i, 'phone')),
      email: cell(s, i, 'email'),
      birth: dayFrom(birth, s.order ?? 'dmy') ?? '',
    };
    const also = (k: Extra) =>
      s.more[k] === undefined ? '' : (s.rows[i]![s.more[k]!] ?? '').trim();
    const user = also('username').normalize('NFKC').toLowerCase(),
      gram = also('telegram').replace(/^@/, ''),
      pass = also('password');
    const userOk =
        usernameFits(user) && !names.has(user) && !used.has(`u${user}`),
      gramOk = telegramFits(gram) && !grams.has(gram.toLowerCase());
    if (userOk) {
      person.username = user;
      names.add(user);
    }
    if (gramOk) {
      person.telegram = gram;
      grams.add(gram.toLowerCase());
    }
    const odd =
      (!!user && !userOk) ||
      (!!gram && !gramOk) ||
      (!!pass && !passwordFits(pass));
    const words = cell(s, i, 'package');
    if (!known.has(words)) {
      const own = s.means[said(words)];
      known.set(
        words,
        own
          ? (offers.find((o) => o.versionId === own) ?? null)
          : packageFor(words, offers),
      );
    }
    const offer = known.get(words)!;
    const issues: Judged['issues'] = [];
    for (const col of COLS) {
      if (col === 'package') {
        if (!offer)
          issues.push({
            col,
            issue: !words
              ? 'missing'
              : packageNamed(words, offers)
                ? 'length'
                : 'unknown',
          });
        continue;
      }
      if (col === 'name' && broken(person.name)) {
        issues.push({ col, issue: 'broken' });
        continue;
      }
      const f = faultOf(person, col);
      if (f)
        issues.push({
          col,
          issue: col === 'birth' && f === 'missing' && birth ? 'format' : f,
        });
    }
    /* The payments of the sheet hold whichever package is chosen. They go only when somebody says so. */
    const plan = s.whole[i] ? '' : also('parts');
    let parts: Judged['parts'] = null;
    if (plan && offer) {
      try {
        parts = parseSchedule(JSON.parse(plan), offer.priceMinor);
      } catch {
        parts = undefined;
      }
      if (parts === undefined) issues.push({ col: 'package', issue: 'parts' });
    }
    const row = i + s.first;
    const ask = usedKeys(person),
      phoneIs = used.get(ask.phone),
      mailIs = used.get(ask.email);
    const already = phoneIs === 'here' && mailIs === 'here';
    if (!already) {
      if (phoneIs && !issues.some((x) => x.col === 'phone'))
        issues.push({ col: 'phone', issue: phoneIs });
      if (mailIs && !issues.some((x) => x.col === 'email'))
        issues.push({ col: 'email', issue: mailIs });
    }
    let repeatOf: number | null = null;
    const n = person.country + national(person.country, person.phone, '20'),
      m = person.email.trim().toLowerCase();
    if (!issues.length && !already) {
      const name = plain(person.name),
        p = phones.get(n),
        e = mails.get(m);
      /* The same name again is the same person. Another name on the same number is a brother or a child with a father's
         number: a person, who needs one of their own. */
      if (p?.name === name || e?.name === name)
        repeatOf = (p?.name === name ? p : e)!.row;
      else if (p || e) {
        if (p) issues.push({ col: 'phone', issue: 'shared', of: p.row });
        if (e) issues.push({ col: 'email', issue: 'shared', of: e.row });
      } else {
        phones.set(n, { row, name });
        mails.set(m, { row, name });
      }
    }
    return {
      i,
      row,
      person,
      offer,
      issues: already ? [] : issues,
      repeatOf,
      already,
      password: pass && passwordFits(pass) ? pass : null,
      parts,
      odd,
    };
  });
}
/** What is worth settling first: one answer, many rows. */
export function questions(
  s: Sheet,
  all: readonly Judged[],
  offers: readonly LinkOffer[],
) {
  const packs = new Map<
    string,
    { words: string; rows: number[]; name: string | null }
  >();
  for (const j of all)
    if (j.issues.some((x) => x.issue === 'unknown' || x.issue === 'length')) {
      const words = cell(s, j.i, 'package');
      const q = packs.get(said(words)) ?? {
        words,
        rows: [],
        name: packageNamed(words, offers),
      };
      q.rows.push(j.i);
      packs.set(said(words), q);
    }
  const doubt =
    s.order === null
      ? all.find((j) => {
          const p = /^(\d{1,2})\D+(\d{1,2})/.exec(
            latin(cell(s, j.i, 'birth')).trim(),
          );
          return p && p[1] !== p[2];
        })
      : undefined;
  return {
    day: doubt ? cell(s, doubt.i, 'birth') : null,
    packs: [...packs].map(([key, q]) => ({ key, ...q })),
  };
}
/** Only the rows that stay out, as they were, with the reason at the end. */
export function onlyThese(
  s: Sheet,
  rows: readonly Judged[],
  why: (j: Judged) => string,
) {
  const q = (v: string) =>
    /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
  return `\uFEFF${[
    [...s.head, 'السبب / Reason'],
    ...rows.map((j) => [
      ...s.head.map((_, k) => s.rows[j.i]![k] ?? ''),
      why(j),
    ]),
  ]
    .map((r) => r.map(q).join(','))
    .join('\r\n')}\r\n`;
}
