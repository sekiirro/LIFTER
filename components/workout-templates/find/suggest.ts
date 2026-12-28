/* What could come next in the sentence, each with how many programs it would leave. */
import { fold } from '../../../lib/exercise-catalog/search';
import { CATALOGUE } from '../../workout-lab/data/library';
import { EQUIP } from '../../workout-lab/words';
import type { Locale } from './program';
import { PARTS, merge, read, segment, type Cond, type Lexicon } from './conds';
import type { Fact } from './facts';
import { keeps } from './rank';
import { SPLITS, condText } from './say';

export type Idea =
  | {
      k: 'cond';
      key: string;
      text: string;
      cond: Cond;
      count: number;
      cut: number;
    }
  | { k: 'program'; key: string; text: string; id: string; days: number }
  | { k: 'said'; key: string; text: string; count: number; recent?: boolean };

const SENTENCES: Record<Locale, string[]> = {
  ar: [
    'أبر لور شيست وباك سريعة',
    'باك فوليوم عالي من غير ديدليفت',
    'صدر مرتين في الأسبوع',
    '3 أيام فول بودي تحت ساعة',
    'بوش بول ليج من غير تي بار',
    'دمبل بس',
  ],
  en: [
    'Upper lower, chest and back, quick',
    'High volume back without deadlifts',
    '4 days under 75 minutes',
    'PPL without T-bar',
    'Chest twice a week',
    'Dumbbells only',
  ],
};
const count = (all: readonly Fact[], conds: readonly Cond[]) =>
  all.reduce((n, f) => n + Number(conds.every((c) => keeps(f, c))), 0);

/** Sentences that find something here. */
export function examples(
  all: readonly Fact[],
  lex: Lexicon,
  l: Locale,
  most = 4,
): Extract<Idea, { k: 'said' }>[] {
  return SENTENCES[l]
    .map((text) => ({
      k: 'said' as const,
      key: text,
      text,
      count: count(all, read(text, lex).conds),
    }))
    .filter((s) => s.count > 0)
    .slice(0, most);
}

const muscle = (
  m: string,
  more: Partial<Extract<Cond, { k: 'muscle' }>> = {},
): Cond => ({
  k: 'muscle',
  m,
  level: 'focus',
  sets: null,
  times: null,
  ...more,
});
let whole: { words: string[]; cond: Cond }[] | null = null;
function book(): { words: string[]; cond: Cond }[] {
  return (whole ??= [
    ...Object.entries(SPLITS).map(([v, n]) => ({
      words: [n.en, n.ar],
      cond: { k: 'split', v: [v] } as Cond,
    })),
    ...Object.entries(PARTS).map(([m, n]) => ({
      words: [n.en, n.ar],
      cond: muscle(m),
    })),
    ...[2, 3, 4, 5, 6].map((n) => ({
      words: [`${n} days`, `${n} ايام`],
      cond: { k: 'days', v: { min: n, max: n } } as Cond,
    })),
    ...[45, 60, 75, 90].map((n) => ({
      words: [
        `${n} minutes`,
        `under ${n} minutes`,
        `${n} دقيقه`,
        `تحت ${n} دقيقه`,
      ],
      cond: { k: 'time', v: { min: null, max: n }, per: 'each' } as Cond,
    })),
    ...(['short', 'long', 'high', 'low', 'new'] as const).map((v) => ({
      words: {
        short: ['shortest', 'quick', 'fast', 'سريعه', 'قصيره'],
        long: ['longest', 'طويله'],
        high: ['high volume', 'most sets', 'فوليوم عالي'],
        low: ['low volume', 'فوليوم قليل'],
        new: ['newest', 'الاحدث'],
      }[v],
      cond: { k: 'order', v } as Cond,
    })),
    ...Object.entries(EQUIP).flatMap(([g, n]) => [
      { words: [n.en, n.ar], cond: { k: 'gear', v: [g], how: 'only' } as Cond },
      {
        words: [
          `without ${n.en}`,
          `no ${n.en}`,
          `من غير ${n.ar}`,
          `بدون ${n.ar}`,
        ],
        cond: { k: 'gear', v: [g], how: 'not' } as Cond,
      },
    ]),
    ...CATALOGUE.exercises.flatMap((e) => {
      const said = [e.en, e.ar ?? '', ...e.aliases].filter(Boolean);
      return [
        {
          words: said,
          cond: { k: 'exercise', ids: [e.id], said: e.en, not: false } as Cond,
        },
        {
          words: said.flatMap((s) => [
            `without ${s}`,
            `no ${s}`,
            `من غير ${s}`,
            `بدون ${s}`,
          ]),
          cond: { k: 'exercise', ids: [e.id], said: e.en, not: true } as Cond,
        },
      ];
    }),
  ].map((x) => ({ words: x.words.map(fold), cond: x.cond })));
}

export function ideas(
  text: string,
  conds: readonly Cond[],
  all: readonly Fact[],
  lex: Lexicon,
  l: Locale,
): Idea[] {
  const out: Idea[] = [];
  const whole = fold(text);
  if (!whole) return out;
  const typed = read(text, lex);
  const segs = segment(text, lex).filter((s) => s.words);
  const last = segs.at(-1);
  if (!last) return out;
  const programs = all
    .filter((f) => {
      const words = whole.split(' ');
      return (
        whole.length > 1 && words.every((w) => ` ${f.title}`.includes(` ${w}`))
      );
    })
    .slice(0, 3);
  const open = !/\s$/.test(text);
  /* The word being written, and with "without" in front of it. */
  const before = segs.at(-2);
  const starts: { from: number; w: string }[] = [];
  if (open) {
    if (before && before.t === 'not')
      starts.push({
        from: before.from,
        w: `${fold(before.words)} ${fold(last.words)}`,
      });
    starts.push({ from: last.from, w: fold(text.slice(last.from)) });
    if (before && before.t !== 'not')
      starts.push({ from: before.from, w: fold(text.slice(before.from)) });
  }
  /* What is already asked is not offered again. */
  const seen = new Set(merge(conds, typed.conds).map((c) => condText(c, l)));
  for (const { from, w } of starts) {
    if (w.length < 1 || out.length >= 6) break;
    const kept = [...conds, ...read(text.slice(0, from), lex).conds].reduce<
      Cond[]
    >((a, c) => merge(a, [c]), []);
    const hits = book()
      .map((b) => ({
        b,
        at: b.words.some((x) => x === w)
          ? 0
          : b.words.some((x) => x.startsWith(w))
            ? 1
            : w.length > 2 && b.words.some((x) => x.includes(` ${w}`))
              ? 2
              : 9,
      }))
      .filter((x) => x.at < 9)
      .sort((a, b) => a.at - b.at);
    for (const { b } of hits) {
      const label = condText(b.cond, l);
      if (seen.has(label)) continue;
      seen.add(label);
      const n = count(all, merge(kept, [b.cond]));
      if (n)
        out.push({
          k: 'cond',
          key: label,
          text: label,
          cond: b.cond,
          count: n,
          cut: from,
        });
      if (out.length >= 6) break;
    }
    if (before?.t === 'not') break;
  }
  /* A muscle that is already understood can be said more exactly. */
  if (
    last.t === 'muscle' &&
    typed.conds.some((c) => c.k === 'muscle' && c.m === last.m)
  ) {
    const kept = merge(conds, typed.conds);
    for (const more of [
      { times: { min: 2, max: null } },
      { sets: { min: 12, max: null } },
      { level: 'high' as const },
    ]) {
      const cond = muscle(last.m, more);
      const n = count(all, merge(kept, [cond]));
      const label = condText(cond, l);
      if (n && !seen.has(label))
        out.push({
          k: 'cond',
          key: label,
          text: label,
          cond,
          count: n,
          cut: last.from,
        });
    }
  }
  const titled: Idea[] = programs.map((f) => ({
    k: 'program',
    key: f.p.id,
    text: f.p.title,
    id: f.p.id,
    days: f.days,
  }));
  return [...out.slice(0, 6), ...titled];
}
