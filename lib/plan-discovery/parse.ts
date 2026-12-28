/**
 * Reads what a coach writes ("تنشيف 1800 سعر 4 وجبات", "cut <2000 150g protein") into conditions.
 * The text stays the only source of truth: every condition knows which characters it came from, so the
 * interface can mark the words where they stand, and editing a condition is editing its words.
 */
import { normalizeName, stemWord, words } from '../nutrition-lab/text';
import {
  CORRECTABLE,
  COUNT_WORDS,
  key,
  LEXICON,
  LONGEST_PHRASE,
  NUMBER_WORDS,
  type Lexeme,
} from './lexicon';
import type { Condition, NumberField, NumberOp, Part, Query } from './types';

export type ParseContext = {
  /** Foods that exist in this library, by search word. Lets "شوفان" be a food without "فيه". */
  foods?: ReadonlyMap<string, string>;
  /** Tags coaches added in this workspace. */
  tags?: readonly string[];
  /** Words that name the active client, so "هدف منى" is understood. */
  clientName?: string | null;
  /** Ranges the coach asked to be read as plain words (one Backspace on a wrong reading). */
  literal?: readonly string[];
};

type Token = {
  start: number;
  end: number;
  raw: string;
  norm: string;
  num?: number;
};
type Node =
  | {
      start: number;
      end: number;
      t: 'num';
      value: number;
      plus?: true;
      within?: number;
    }
  | { start: number; end: number; t: 'word'; norm: string; raw: string }
  | { start: number; end: number; t: 'symbol'; symbol: string }
  /** Words set aside on purpose: they stay text. */
  | { start: number; end: number; t: 'plain' }
  | ({ start: number; end: number; read?: string } & Lexeme);

const DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
/** Same length as the input, so positions keep pointing at what the coach typed. */
const plainDigits = (text: string) =>
  text.replace(/[٠-٩۰-۹٫]/g, (c) => {
    if (c === '٫') return '.';
    const at = DIGITS.indexOf(c);
    return String(at >= 0 ? at : PERSIAN.indexOf(c));
  });

const TOKEN =
  /\d{1,3}(?:[,٬،]\d{3})+(?!\d)|\d+(?:\.\d+)?|[\p{L}\p{M}ـ'’]+|<=|>=|=<|=>|[<>≤≥=~≈±+\-–—&]/gu;

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const found of plainDigits(text).matchAll(TOKEN)) {
    const start = found.index;
    const raw = found[0];
    const end = start + raw.length;
    if (/^\d/.test(raw))
      out.push({
        start,
        end,
        raw,
        norm: '',
        num: Number(raw.replace(/[,٬،]/g, '')),
      });
    else
      out.push({
        start,
        end,
        raw: text.slice(start, end),
        norm: stemWord(normalizeName(raw)),
      });
  }
  return out;
}

const SYMBOLS: Record<string, Lexeme> = {
  '<': { t: 'op', op: 'lt' },
  '>': { t: 'op', op: 'gt' },
  '<=': { t: 'op', op: 'lte' },
  '=<': { t: 'op', op: 'lte' },
  '≤': { t: 'op', op: 'lte' },
  '>=': { t: 'op', op: 'gte' },
  '=>': { t: 'op', op: 'gte' },
  '≥': { t: 'op', op: 'gte' },
  '=': { t: 'op', op: 'exact' },
  '~': { t: 'loose' },
  '≈': { t: 'loose' },
  '&': { t: 'and' },
};

/** At most one letter added, dropped, changed or swapped with its neighbour. */
export function oneLetterOff(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length)
    return (
      a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2) === b.slice(i + 2))
    );
  return a.length > b.length
    ? a.slice(i + 1) === b.slice(i)
    : a.slice(i) === b.slice(i + 1);
}

/** Step 1: words and phrases become meanings. The longest phrase wins. */
function read(tokens: Token[], context: ParseContext): Node[] {
  const out: Node[] = [];
  const client = context.clientName ? words(context.clientName) : [];
  for (let i = 0; i < tokens.length;) {
    const token = tokens[i]!;
    if (token.num !== undefined) {
      const next = tokens[i + 1];
      const thousand =
        next && next.start === token.end && /^k$/i.test(next.raw);
      out.push({
        start: token.start,
        end: thousand ? next.end : token.end,
        t: 'num',
        value: thousand ? token.num * 1000 : token.num,
      });
      i += thousand ? 2 : 1;
      continue;
    }
    if (!token.norm) {
      const lexeme = SYMBOLS[token.raw];
      out.push(
        lexeme
          ? { start: token.start, end: token.end, ...lexeme }
          : {
              start: token.start,
              end: token.end,
              t: 'symbol',
              symbol: token.raw,
            },
      );
      i += 1;
      continue;
    }
    // "هدف منى": the client's own name after the word target.
    if (
      token.norm === 'هدف' &&
      client.length &&
      tokens[i + 1] &&
      client.includes(tokens[i + 1]!.norm)
    ) {
      let end = i + 1;
      while (tokens[end + 1] && client.includes(tokens[end + 1]!.norm))
        end += 1;
      out.push({ start: token.start, end: tokens[end]!.end, t: 'target' });
      i = end + 1;
      continue;
    }
    let taken = 0;
    for (
      let size = Math.min(LONGEST_PHRASE, tokens.length - i);
      size > 0;
      size--
    ) {
      const slice = tokens.slice(i, i + size);
      if (slice.some((t) => t.num !== undefined || !t.norm)) continue;
      const lexeme = LEXICON.get(slice.map((t) => t.norm).join(' '));
      if (!lexeme) continue;
      out.push({ start: token.start, end: slice[size - 1]!.end, ...lexeme });
      taken = size;
      break;
    }
    if (!taken) {
      taken = spokenNumber(tokens, i, out);
    }
    if (!taken) {
      // "بشوفان", "وتثبيت": one attached letter in front of a known word.
      const bare = /^(?:[وبلف](?=.{3})|و(?=.{2}$))(.+)$/.exec(token.norm)?.[1];
      const attached =
        bare && bare.length > 2 ? LEXICON.get(stemWord(bare)) : undefined;
      if (attached) {
        out.push({ start: token.start, end: token.end, ...attached });
        taken = 1;
      } else if (
        bare &&
        !context.foods?.has(token.norm) &&
        context.foods?.has(stemWord(bare))
      ) {
        out.push({
          start: token.start,
          end: token.end,
          t: 'word',
          norm: stemWord(bare),
          raw: token.raw,
        });
        taken = 1;
      }
    }
    if (!taken && token.norm.length >= 4 && !context.foods?.has(token.norm)) {
      const near = CORRECTABLE.filter((word) => oneLetterOff(token.norm, word));
      const lexemes = new Set(
        near.map((word) => JSON.stringify(LEXICON.get(word))),
      );
      if (lexemes.size === 1) {
        out.push({
          start: token.start,
          end: token.end,
          read: near[0]!,
          ...LEXICON.get(near[0]!)!,
        });
        taken = 1;
      }
    }
    if (!taken) {
      out.push({
        start: token.start,
        end: token.end,
        t: 'word',
        norm: token.norm,
        raw: token.raw,
      });
      taken = 1;
    }
    i += taken;
  }
  return out;
}

/** "الف وتمنميه", "ميه وخمسين", and small counts right before a unit. */
function spokenNumber(tokens: Token[], from: number, out: Node[]): number {
  const bare = (norm: string) =>
    NUMBER_WORDS.has(norm) ? norm : stemWord(norm.replace(/^و/, ''));
  let total = 0;
  let used = 0;
  let last = Infinity;
  for (let i = from; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (
      token.num !== undefined &&
      used &&
      /^و$/.test(tokens[i - 1]!.norm) &&
      token.num < last
    ) {
      total += token.num;
      used = i - from + 1;
      break;
    }
    if (used && token.norm === 'و') continue;
    const value = NUMBER_WORDS.get(used ? bare(token.norm) : token.norm);
    if (value === undefined || value >= last) break;
    total += value;
    last = value;
    used = i - from + 1;
  }
  if (used) {
    out.push({
      start: tokens[from]!.start,
      end: tokens[from + used - 1]!.end,
      t: 'num',
      value: total,
    });
    return used;
  }
  const count = COUNT_WORDS.get(tokens[from]!.norm);
  const next = tokens[from + 1];
  const unit = next ? LEXICON.get(next.norm) : undefined;
  if (count !== undefined && unit?.t === 'unit') {
    out.push({
      start: tokens[from]!.start,
      end: tokens[from]!.end,
      t: 'num',
      value: count,
    });
    return 1;
  }
  return 0;
}

/** Beyond these it is a phone number or a slip, not a diet: it stays text. */
const LARGEST: Record<NumberField, number> = {
  kcal: 20_000,
  protein: 2_000,
  carbs: 4_000,
  fat: 2_000,
  meals: 20,
  days: 31,
};
const INTEGER: ReadonlySet<NumberField> = new Set(['meals', 'days']);

const OPPOSITE: Partial<Record<NumberOp, NumberOp>> = {
  lt: 'gte',
  gte: 'lt',
  gt: 'lte',
  lte: 'gt',
};
/**
 * "مش تحت 1500" is at least 1,500. A "not" is never dropped: either the condition is turned around, or, where that
 * has no meaning here ("مش تنشيف"), the words stay plain text and nothing is claimed to be understood.
 */
function negate(nodes: Node[]): Node[] {
  const out: Node[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const next = nodes[i + 1];
    const not =
      node.t === 'without' || (node.t === 'word' && node.norm === 'مش');
    if (!not || !next) {
      out.push(node);
      continue;
    }
    if (next.t === 'op' && OPPOSITE[next.op]) {
      out.push({
        start: node.start,
        end: next.end,
        t: 'op',
        op: OPPOSITE[next.op]!,
      });
      i += 1;
    } else if (next.t === 'has') {
      out.push({ start: node.start, end: next.end, t: 'without' });
      i += 1;
    } else if (next.t === 'word')
      out.push({ start: node.start, end: node.end, t: 'without' });
    else if (
      ['num', 'goal', 'trait', 'tag', 'pair', 'loose', 'op', 'target'].includes(
        next.t,
      )
    ) {
      const number =
        next.t !== 'num' &&
        nodes[i + 2]?.t === 'num' &&
        (next.t === 'loose' || next.t === 'op');
      out.push({
        start: node.start,
        end: number ? nodes[i + 2]!.end : next.end,
        t: 'plain',
      });
      i += number ? 2 : 1;
    } else out.push(node);
  }
  return out;
}

/** Step 2: meanings become conditions. */
function build(meanings: Node[], text: string, context: ParseContext): Part[] {
  const nodes = negate(meanings);
  const parts: Part[] = [];
  const used = new Set<number>();
  const literal = new Set((context.literal ?? []).map((word) => word.trim()));
  const isLiteral = (start: number, end: number) =>
    literal.has(text.slice(start, end).trim());
  const firstNumber = nodes.findIndex((n) => n.t === 'num');
  const firstUnit = nodes.findIndex((n) => n.t === 'unit');
  /** "سعرات 1800 بروتين 150" names the measure first; most people write it after. */
  const unitFirst = firstUnit >= 0 && firstNumber > firstUnit;

  const unitAt = (index: number, step: 1 | -1) => {
    let i = index + step;
    const seen: number[] = [];
    while (
      nodes[i] &&
      (nodes[i]!.t === 'gram' ||
        (step === -1 && ['op', 'loose', 'from'].includes(nodes[i]!.t)))
    ) {
      if (nodes[i]!.t === 'gram') seen.push(i);
      i += step;
    }
    const node = nodes[i];
    return node?.t === 'unit' && !used.has(i)
      ? { index: i, field: node.field, seen }
      : null;
  };

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (used.has(i) || node.t !== 'num') continue;
    let start = node.start;
    let end = node.end;
    let op: NumberOp = 'about';
    let value = node.value;
    let max: number | undefined;
    let within: number | undefined;
    let loose: true | undefined;
    const claim = (index: number) => {
      used.add(index);
      start = Math.min(start, nodes[index]!.start);
      end = Math.max(end, nodes[index]!.end);
    };
    used.add(i);

    // Before the number: "أقل من", "<", "حوالي", "من".
    const before = nodes[i - 1];
    if (before && !used.has(i - 1)) {
      if (before.t === 'op') {
        op = before.op;
        claim(i - 1);
      } else if (before.t === 'loose') {
        loose = true;
        claim(i - 1);
      } else if (before.t === 'to') {
        // "لحد 2000" on its own is an upper limit; "ل 2000" alone is not.
        if (
          /^(لحد|لغايه|حتي|till|until)$/.test(
            key(text.slice(before.start, before.end)),
          )
        ) {
          op = 'lte';
          claim(i - 1);
        }
      }
    }
    // After the number: a second number, a tolerance, "+", "فأقل", "بالظبط".
    let last = i;
    const middleUnit = nodes[i + 1]?.t === 'unit' && nodes[i + 2] ? 1 : 0;
    const link = nodes[i + 1 + middleUnit];
    const second = nodes[i + 2 + middleUnit];
    const dash = link?.t === 'symbol' && /^[-–—]$/.test(link.symbol);
    const joins =
      link &&
      (dash || link.t === 'to' || (link.t === 'and' && before?.t === 'from'));
    if (
      joins &&
      second?.t === 'num' &&
      (op === 'about' || before?.t === 'from')
    ) {
      op = 'between';
      max = Math.max(value, second.value);
      value = Math.min(value, second.value);
      if (before?.t === 'from' && !used.has(i - 1)) claim(i - 1);
      if (middleUnit) claim(i + 1);
      claim(i + 1 + middleUnit);
      claim(i + 2 + middleUnit);
      last = i + 2 + middleUnit;
    } else if (
      nodes[i + 1]?.t === 'symbol' &&
      (nodes[i + 1] as { symbol: string }).symbol === '±' &&
      nodes[i + 2]?.t === 'num'
    ) {
      within = (nodes[i + 2] as { value: number }).value;
      claim(i + 1);
      claim(i + 2);
      last = i + 2;
    } else if (
      nodes[i + 1]?.t === 'symbol' &&
      (nodes[i + 1] as { symbol: string }).symbol === '+' &&
      nodes[i + 1]!.start === node.end
    ) {
      op = 'gte';
      claim(i + 1);
      last = i + 1;
    }

    // Which measure.
    const tryAfter = unitAt(last, 1);
    const tryBefore = unitAt(i, -1);
    const chosen =
      (unitFirst ? (tryBefore ?? tryAfter) : (tryAfter ?? tryBefore)) ?? null;
    let field: NumberField | null =
      middleUnit && op === 'between'
        ? (nodes[i + 1] as { field: NumberField }).field
        : (chosen?.field ?? null);
    if (chosen && field === chosen.field) {
      claim(chosen.index);
      chosen.seen.forEach(claim);
      // "بروتين أكتر من 150": the words between belong to the same condition.
      if (chosen.index < i) for (let j = chosen.index + 1; j < i; j++) claim(j);
      last = Math.max(last, chosen.index);
    }
    let assumed: true | undefined;
    const grams = nodes[last + 1]?.t === 'gram' && !used.has(last + 1);
    if (!field && grams) {
      // "150 جم" with no measure: grams of protein is what coaches count.
      claim(last + 1);
      last += 1;
      field = 'protein';
      assumed = true;
    }
    const top = max ?? value;
    if (!field) {
      if (top >= 500) field = 'kcal';
      else if (top >= 60) {
        const hasCalories = nodes.some(
          (n, j) => j !== i && n.t === 'num' && n.value >= 500,
        );
        field = hasCalories ? 'protein' : null;
        assumed = field ? true : undefined;
      } else if (top >= 2 && top <= 8 && Number.isInteger(top)) {
        field = 'meals';
        assumed = true;
      }
    }
    // Words after: "1800 فأقل", "1800 بالكتير", "1800 بالظبط", "1800 تقريبا".
    const tail = nodes[last + 1];
    if (tail && !used.has(last + 1) && op === 'about') {
      if (tail.t === 'after') {
        op = tail.op;
        claim(last + 1);
      } else if (
        tail.t === 'op' &&
        (tail.op === 'exact' ||
          (tail.op === 'gte' && nodes[last + 2]?.t !== 'num') ||
          (tail.op === 'lte' && nodes[last + 2]?.t !== 'num'))
      ) {
        op = tail.op;
        claim(last + 1);
      } else if (tail.t === 'loose' && nodes[last + 2]?.t !== 'num') {
        loose = true;
        claim(last + 1);
      }
    }
    if (field && INTEGER.has(field) && op === 'about') op = 'exact';
    if (!field || top > LARGEST[field] || isLiteral(start, end)) {
      parts.push({
        start,
        end,
        condition: { kind: 'text', text: plainDigits(text.slice(start, end)) },
      });
      continue;
    }
    parts.push({
      start,
      end,
      condition: {
        kind: 'number',
        field,
        op,
        value,
        ...(max !== undefined ? { max } : {}),
        ...(within !== undefined ? { within } : {}),
        ...(loose ? { loose } : {}),
      },
      ...(assumed ? { assumed } : {}),
    });
  }

  const tagWords = new Map((context.tags ?? []).map((tag) => [key(tag), tag]));
  const push = (
    start: number,
    end: number,
    condition: Condition,
    read?: string,
  ) =>
    parts.push(
      isLiteral(start, end)
        ? {
            start,
            end,
            condition: { kind: 'text', text: text.slice(start, end) },
          }
        : { start, end, condition, ...(read ? { read } : {}) },
    );
  for (let i = 0; i < nodes.length; i++) {
    if (used.has(i)) continue;
    const node = nodes[i]!;
    switch (node.t) {
      case 'goal':
        push(
          node.start,
          node.end,
          { kind: 'goal', goal: node.goal },
          node.read,
        );
        break;
      case 'trait':
        push(
          node.start,
          node.end,
          { kind: 'trait', trait: node.trait },
          node.read,
        );
        break;
      case 'tag':
        push(node.start, node.end, { kind: 'tag', tag: node.tag }, node.read);
        break;
      case 'plain':
        parts.push({
          start: node.start,
          end: node.end,
          condition: { kind: 'text', text: text.slice(node.start, node.end) },
        });
        break;
      case 'target':
        push(node.start, node.end, { kind: 'target' });
        break;
      case 'pair':
        push(node.start, node.end, {
          kind: 'number',
          field: node.field,
          op: 'exact',
          value: node.value,
        });
        break;
      case 'has':
      case 'without': {
        // The food may be two words: "فيه لبن رايب", "من غير جبنة قريش".
        const names: Node[] = [];
        for (let j = i + 1; j < nodes.length && names.length < 3; j++) {
          const n = nodes[j]!;
          if (used.has(j) || n.t !== 'word') break;
          const joined = [...names, n]
            .map((x) => (x as { norm: string }).norm)
            .join(' ');
          if (names.length && !context.foods?.has(joined)) break;
          names.push(n);
        }
        if (!names.length) break;
        names.forEach((_, k) => used.add(i + 1 + k));
        const end = names[names.length - 1]!.end;
        push(node.start, end, {
          kind: 'food',
          food: names.map((n) => (n as { norm: string }).norm).join(' '),
          exclude: node.t === 'without',
        });
        break;
      }
      case 'word': {
        const own = tagWords.get(node.norm);
        if (own) {
          push(node.start, node.end, { kind: 'tag', tag: own });
          break;
        }
        const pair = nodes[i + 1];
        const two = pair?.t === 'word' ? `${node.norm} ${pair.norm}` : null;
        if (two && context.foods?.has(two)) {
          used.add(i + 1);
          push(node.start, pair!.end, {
            kind: 'food',
            food: two,
            exclude: false,
          });
        } else if (context.foods?.has(node.norm))
          push(node.start, node.end, {
            kind: 'food',
            food: node.norm,
            exclude: false,
          });
        else {
          // Neighbouring unknown words are one name: "منى السيد".
          let end = node.end;
          let j = i + 1;
          while (
            nodes[j]?.t === 'word' &&
            !context.foods?.has((nodes[j] as { norm: string }).norm)
          ) {
            used.add(j);
            end = nodes[j]!.end;
            j += 1;
          }
          parts.push({
            start: node.start,
            end,
            condition: { kind: 'text', text: text.slice(node.start, end) },
          });
        }
        break;
      }
      default:
        break;
    }
  }
  return parts.sort((a, b) => a.start - b.start);
}

/** Two bare calorie numbers with nothing between them read as a range the coach can see and change. */
function joinTwoCalories(parts: Part[]): Part[] {
  const at = parts.flatMap((p, i) =>
    p.condition.kind === 'number' &&
    p.condition.field === 'kcal' &&
    p.condition.op === 'about' &&
    !p.condition.within
      ? [i]
      : [],
  );
  if (at.length !== 2 || at[1]! - at[0]! !== 1) return parts;
  const [a, b] = at.map((i) => parts[i]!) as [Part, Part];
  const values = [a, b]
    .map((p) => (p.condition as { value: number }).value)
    .sort((x, y) => x - y);
  if (values[0] === values[1]) return parts;
  return [
    ...parts.slice(0, at[0]),
    {
      start: a.start,
      end: b.end,
      assumed: true,
      condition: {
        kind: 'number',
        field: 'kcal',
        op: 'between',
        value: values[0]!,
        max: values[1]!,
      },
    },
    ...parts.slice(at[1]! + 1),
  ];
}

export function parseQuery(text: string, context: ParseContext = {}): Query {
  if (!text.trim()) return { text, parts: [] };
  return {
    text,
    parts: joinTwoCalories(build(read(tokenize(text), context), text, context)),
  };
}
