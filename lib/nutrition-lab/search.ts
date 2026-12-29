/**
 * Instant food search over the loaded catalogue, plus the amount a line asked for. Pure.
 * Ambiguity is returned, never resolved silently.
 */
import { omit } from '../omit';
import type { NutritionQuantity } from '../plans/nutrition/types';
import { defaultQuantity, macrosAt, pieceOf } from './foods';
import {
  isMealHeading,
  parseLine,
  splitFoods,
  type AmountUnit,
  type ParsedLine,
} from './parse';
import { normalizeName, toQuantityString } from './text';
import type { FoodState, LabFood, LabMemory, Macros } from './types';
import {
  CUTS,
  GROUP_WORDS,
  ideas,
  inside,
  nameWords,
  searchWords,
  spellings,
  type NameWord,
} from './words';
import { atOnce, type Work } from './turns';

export type SearchContext = {
  /** Last amount this coach used per food, and how often. */
  memory?: ReadonlyMap<string, { quantity: NutritionQuantity; uses: number }>;
  /** Foods already used in this plan come up again more easily. */
  inPlan?: ReadonlySet<string>;
  favourites?: ReadonlySet<string>;
  disliked?: ReadonlySet<string>;
  /** Client weighs before or after cooking: that state goes first. */
  weighing?: 'before' | 'after' | null;
};

/** A word, once for all foods that carry it. */
type Root = {
  raw: string;
  ideas: readonly string[];
  /** Other ways to write it, for a query that is still being typed. */
  spellings: readonly string[];
  latin: boolean;
};
type Word = {
  root: Root;
  /** How much a match here says about the food: its name most, its group least. */
  worth: number;
};
type Indexed = {
  food: LabFood;
  ar: string;
  /** Every full name as folded words, for "this is exactly what was written". */
  names: string[];
  aliases: string[];
  /** Words of the shown name. */
  length: number;
  words: Word[];
  /** Words this flavour does not share with the rest of its line. */
  own: ReadonlySet<string>;
  brand: ReadonlySet<string>;
};
export type SearchIndex = Indexed[];

const LATIN = /^[a-z]/;
const ROOTS = new Map<string, Root>();
function rootOf(raw: string): Root {
  let root = ROOTS.get(raw);
  if (!root) {
    root = {
      raw,
      ideas: ideas(raw),
      spellings: spellings(raw),
      latin: LATIN.test(raw),
    };
    ROOTS.set(raw, root);
  }
  return root;
}

const words2 = (value: string) => searchWords(value).join(' ');
const keyOf = (word: string) => ideas(word)[0]!;

/** What a word says about the state of a food: raw, dry, cooked, or cooked in one certain way. */
const STATE_WORDS: Record<string, { states: FoodState[]; way?: true }> = {
  ني: { states: ['raw', 'dry'] },
  ناشف: { states: ['dry'] },
  مطبوخ: { states: ['cooked'] },
  مصفي: { states: ['drained'] },
  مسلوق: { states: ['cooked'], way: true },
  مشوي: { states: ['cooked'], way: true },
  مقلي: { states: ['cooked'], way: true },
  فرن: { states: ['cooked'], way: true },
};

export const buildSearchIndex = (foods: readonly LabFood[]): SearchIndex =>
  atOnce(indexing(foods));

/** The same index, made in steps: with thousands of foods it takes long enough to be felt. */
export function* indexing(foods: readonly LabFood[]): Work<SearchIndex> {
  // The same names, groups and brands come again and again: each is read once.
  const texts = new Map<string, NameWord[]>();
  const readOnce = (text: string) => {
    let words = texts.get(text);
    if (!words) texts.set(text, (words = nameWords(text)));
    return words;
  };
  const wordsIn = (text: string) => readOnce(text).map(({ word }) => word);
  const joined = (text: string) => wordsIn(text).join(' ');
  const shared = new Map<string, Map<string, number>>();
  const members = new Map<string, number>();
  for (const food of foods) {
    yield;
    if (!food.line) continue;
    members.set(food.line, (members.get(food.line) ?? 0) + 1);
    const seen = shared.get(food.line) ?? new Map<string, number>();
    for (const key of new Set(
      wordsIn(`${food.names.ar} ${food.names.en}`).map(keyOf),
    ))
      seen.set(key, (seen.get(key) ?? 0) + 1);
    shared.set(food.line, seen);
  }
  const index: SearchIndex = [];
  for (const food of foods) {
    yield;
    const words = new Map<string, Word>();
    const add = (raw: string, worth: number) => {
      const old = words.get(raw);
      if (old && old.worth >= worth) return;
      words.set(raw, { root: rootOf(raw), worth });
    };
    // The first word of a name is what the food is: "رز مفلفل" is rice, "كفتة رز" is not.
    const read = (text: string, worth: number, lead = 0) => {
      let head = true;
      for (const { word, aside } of readOnce(text)) {
        add(word, aside ? worth * 0.72 : worth + (head ? lead : 0));
        head &&= CUTS.has(keyOf(word));
        const within = inside(word);
        if (within) add(within, worth * 0.72);
      }
    };
    read(food.names.ar, 1, 0.2);
    read(food.names.en, 0.94, 0.1);
    if (food.brand) read(`${food.brand.ar} ${food.brand.en}`, 0.96);
    // On a product, a word outside its name is a flavour: good to find it by, not what it is.
    for (const alias of food.aliases) read(alias, food.brand ? 0.7 : 0.86);
    // Nobody who writes "سمك" means a tin.
    const tin =
      food.state === 'drained' || (food.group === 'fish' && food.brand);
    if (food.group && !tin) read(GROUP_WORDS[food.group] ?? '', 0.98);
    const line = food.line ? shared.get(food.line) : undefined;
    index.push({
      food,
      ar: joined(food.names.ar),
      names: [joined(food.names.ar), joined(food.names.en)],
      aliases: food.aliases.map(joined),
      length: readOnce(food.names.ar).length,
      words: [...words.values()],
      brand: new Set(
        food.brand
          ? wordsIn(`${food.brand.ar} ${food.brand.en}`).map(keyOf)
          : [],
      ),
      own: new Set(
        line
          ? [...words.values()]
              .map((word) => keyOf(word.root.raw))
              .filter((key) => line.get(key) !== members.get(food.line!))
          : [],
      ),
    });
  }
  // "كبدة" or "سوداني" fits several foods, so it is a search word and never the name of one of them.
  const holders = new Map<string, Set<Indexed>>();
  for (const entry of index) {
    yield;
    for (const word of entry.words)
      for (const key of word.root.ideas)
        (holders.get(key) ?? holders.set(key, new Set()).get(key)!).add(entry);
  }
  for (const entry of index) {
    yield;
    entry.aliases = entry.aliases.filter((alias) => {
      const sets = alias
        .split(' ')
        .map((word) => holders.get(keyOf(word)) ?? new Set<Indexed>());
      // Whoever carries all of them is among the holders of the rarest.
      const few = sets.reduce((a, b) => (b.size < a.size ? b : a));
      for (const other of few)
        if (other !== entry && sets.every((set) => set.has(other)))
          return false;
      return true;
    });
  }
  return index;
}

/** One missing or swapped letter is forgiven in words of four letters or more. */
function nearly(a: string, b: string): boolean {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  if (a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1))
    return true;
  return (
    a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
  );
}

type Term = {
  /** What was already found out about a word, for the next food that carries it. */
  met: Map<Root, number>;
  raw: string;
  ideas: readonly string[];
  /** The word being typed right now may stop anywhere. */
  open: boolean;
  /** A complete word on its own: longer words that start with it are second choice. */
  known: boolean;
  latin: boolean;
  state: (typeof STATE_WORDS)[string] | undefined;
};

/** How well one word answers another, whichever food carries it. */
function meets(term: Term, word: Root): number {
  let hit = 0;
  if (word.raw === term.raw) hit = 1;
  else if (word.ideas[0] === term.ideas[0]) hit = 0.97;
  // "بلح" may also mean dried dates, after the fresh ones.
  else if (word.ideas.some((key) => term.ideas.includes(key))) hit = 0.8;
  else if (/\d/.test(term.raw)) return 0;
  else if (
    term.raw.length > 1 &&
    word.spellings.some((form) => form.startsWith(term.raw))
  )
    hit = term.known ? 0.5 : term.open ? 0.84 : 0.6;
  else if (term.known) return 0;
  else if (term.raw.length > 2 && word.raw.includes(term.raw)) hit = 0.4;
  else if (word.spellings.some((form) => nearly(term.raw, form))) hit = 0.55;
  // An Arabic word is answered by the Arabic name; the English one only helps out.
  if (hit && !term.latin && word.latin) hit *= 0.85;
  return hit;
}

/** How well one word of the query is answered by a food, 0 to about 1.1. null when the food contradicts it. */
function answer(term: Term, entry: Indexed): number | null {
  let best = 0;
  const { state } = term;
  for (const word of entry.words) {
    let hit = term.met.get(word.root);
    if (hit === undefined)
      term.met.set(word.root, (hit = meets(term, word.root)));
    best = Math.max(best, hit * word.worth);
  }
  if (!state) return best;
  // "رز مطبوخ" finds boiled rice although its name says "مسلوق"; "فراخ مشوية" must not find boiled chicken.
  if (!state.states.includes(entry.food.state))
    return best >= 0.9 ? best : null;
  if (best >= 0.9) return best;
  if (!state.way) return 0.95;
  return entry.words.some(
    (word) => word.worth >= 0.94 && STATE_WORDS[keyOf(word.root.raw)]?.way,
  )
    ? null
    : 0.6;
}

export type Hit = {
  food: LabFood;
  score: number;
  /** The part of the score that comes from the words alone, 0 to about 150. */
  text: number;
  /** Not every word was found: the closest foods, never a silent answer. */
  near?: true;
  /** Other flavours of the same product that were folded into this one. */
  more?: number;
};

/** Sorts as `localeCompare` does, without setting itself up for every pair. */
const NAMES = new Intl.Collator();

type Found = Hit & { entry: Indexed; least: number; words: number };

/**
 * One row for what is one thing to the coach. Flavours of a product stay together until a flavour is written. When
 * no brand was written and plain foods answer well, each brand gets one row after them, three brands at most.
 */
function fold(found: Found[], terms: Term[], named: boolean): Found[] {
  const plain = found.filter((hit) => !hit.food.brand).length;
  const byBrand = !named && plain >= 3;
  const rows = new Map<string, Found>();
  const out: Found[] = [];
  const later: Found[] = [];
  for (const hit of found) {
    const { food, entry } = hit;
    const flavour = terms.some((term) =>
      term.ideas.some((key) => entry.own.has(key)),
    );
    const key =
      byBrand && food.brand
        ? `brand:${food.brand.en}`
        : food.line && !flavour
          ? `line:${food.line}`
          : null;
    const first = key ? rows.get(key) : undefined;
    if (first) {
      first.more = (first.more ?? 0) + 1;
      continue;
    }
    if (key) rows.set(key, hit);
    if (byBrand && food.brand) {
      if (later.length < 3) later.push(hit);
    } else out.push(hit);
  }
  return [...out.slice(0, 5), ...later, ...out.slice(5)];
}

/**
 * A short word fits many foods. Where a food is offered both raw and cooked, the best of each comes first and the
 * other ways to cook it wait, so "فراخ" shows breast, thigh and whole chicken instead of five kinds of breast.
 */
function spread(rows: Found[]): Found[] {
  const sideOf = ({ food }: Found) =>
    food.state === 'raw' || food.state === 'dry' ? 'raw' : 'eaten';
  const sides = new Map<string, Set<string>>();
  for (const hit of rows) {
    const { family, brand } = hit.food;
    if (!family || brand) continue;
    sides.set(family, (sides.get(family) ?? new Set()).add(sideOf(hit)));
  }
  if (sides.size < 3) return rows;
  const seen = new Set<string>();
  const first: Found[] = [];
  const rest: Found[] = [];
  for (const hit of rows) {
    const { family, brand } = hit.food;
    const key = `${family}:${sideOf(hit)}`;
    const waits =
      !brand && family && sides.get(family)!.size > 1 && seen.has(key);
    seen.add(key);
    (waits ? rest : first).push(hit);
  }
  return [...first, ...rest];
}

export function searchFoods(
  index: SearchIndex,
  query: string,
  context: SearchContext = {},
  limit = 40,
): Hit[] {
  const written = searchWords(query);
  const text = written.join(' ');
  const vocabulary = (raw: string) =>
    ideas(raw)[0] !== raw ||
    spellings(raw).length > 1 ||
    index.some((entry) => entry.words.some((word) => word.root.raw === raw));
  const terms: Term[] = written.map((raw, at) => ({
    met: new Map(),
    raw,
    ideas: ideas(raw),
    open: at === written.length - 1,
    known: vocabulary(raw),
    latin: LATIN.test(raw),
    state: STATE_WORDS[keyOf(raw)],
  }));
  const asked = terms.some((term) => term.state);
  const branded = (entry: Indexed) =>
    terms.some(
      (term) =>
        entry.brand.size > 0 && term.ideas.some((key) => entry.brand.has(key)),
    );
  const personal = (food: LabFood) => {
    let bonus = 0;
    const used = context.memory?.get(food.id);
    if (used) bonus += 6 + Math.min(8, Math.log2(1 + used.uses) * 2.4);
    if (context.inPlan?.has(food.id)) bonus += 3;
    if (context.favourites?.has(food.id)) bonus += 8;
    if (context.disliked?.has(food.id)) bonus -= 14;
    if (context.weighing && !asked) {
      const raw = food.state === 'raw' || food.state === 'dry';
      if (raw && context.weighing === 'before') bonus += 14;
      if (food.state === 'cooked' && context.weighing === 'after') bonus += 14;
    }
    return bonus;
  };
  const hits: Found[] = [];
  const close: Found[] = [];
  const rare: Found[] = [];
  for (const entry of index) {
    const { food } = entry;
    const base = food.weight * 0.45 + personal(food);
    if (!terms.length) {
      if (!food.exact)
        hits.push({ food, entry, least: 1, words: 1, text: 0, score: base });
      continue;
    }
    const answers = terms.map((term) => answer(term, entry));
    if (answers.includes(null)) continue;
    const mean =
      (answers as number[]).reduce((a, b) => a + b, 0) / terms.length;
    if (answers.includes(0)) {
      if (terms.length > 1 && answers.some((value) => value! >= 0.9))
        close.push({
          food,
          entry,
          least: 0,
          words: mean,
          near: true,
          text: mean * 100,
          score: mean * 100 + base,
        });
      continue;
    }
    const whole = entry.names.includes(text);
    const called = !whole && entry.aliases.includes(text);
    const said =
      mean * 100 +
      (whole ? 34 : called ? 22 : 0) +
      Math.min(1, terms.length / entry.length) * 10;
    // Something rare is offered when it is called by its name, its brand or several of its words.
    const meant =
      !food.exact ||
      whole ||
      called ||
      branded(entry) ||
      (terms.length > 1 && mean > 0.8);
    (meant ? hits : rare).push({
      food,
      entry,
      least: Math.min(...(answers as number[])),
      words: mean,
      text: said,
      score: said + base,
    });
  }
  const order = (a: Hit, b: Hit) =>
    b.score - a.score || NAMES.compare(a.food.names.ar, b.food.names.ar);
  // A word that only begins like another ("بيض" and "أبيض") does not stand beside real answers.
  const sure = hits.filter((hit) => hit.least >= 0.55);
  // Rare foods fill in only where the usual ones have little to say: "بسب" is on its way to "بسبوسة".
  if (sure.length < 4)
    sure.push(...rare.filter((hit) => hit.words >= (sure.length ? 0.8 : 0.55)));
  const found = sure.length ? sure : hits.length ? hits : close;
  found.sort(order);
  // Far weaker matches are noise next to good ones.
  const best = Math.max(...found.map((hit) => hit.words), 0);
  const kept = found.filter((hit) => hit.words >= best * 0.75);
  const named = kept.some((hit) => branded(hit.entry));
  // Foods the words are about are arranged; foods that only mention them follow as they are.
  const about = kept.filter((hit) => hit.words >= best * 0.9);
  const mention = kept.filter((hit) => hit.words < best * 0.9);
  const out = terms.length
    ? [...spread(fold(about, terms, named)), ...fold(mention, terms, true)]
    : kept;
  return out
    .slice(0, found === close ? Math.min(limit, 5) : limit)
    .map((hit) => omit(hit, 'entry', 'least', 'words'));
}

/* ---- Amounts -------------------------------------------------------------------------------- */

const UNIT_WORDS: Record<Exclude<AmountUnit, 'g' | 'ml' | 'spoon'>, RegExp> = {
  piece:
    /بيض|حب|واحد|قطع|موز|تفاح|تمر|برتق|ثمر|وحد|piece|egg|medium|large|small|fruit|whole|each|unit|date|bar|cake/,
  cup: /كوب|cup/,
  tbsp: /معلقه(?! صغير)|ملعقه(?! صغير)|tbsp|tablespoon/,
  tsp: /معلقه صغير|ملعقه صغير|tsp|teaspoon/,
  scoop: /سكوب|مكيال|scoop/,
  loaf: /رغيف|loaf|pita/,
  slice: /شريح|توست|slice/,
  can: /علب|can|tin/,
  pack: /كيس|باك|عبو|ظرف|زجاج|ازاز|لوح|pack|sachet|pot|bottle/,
  plate: /طبق|plate/,
};

export type ResolvedAmount =
  | {
      ok: true;
      quantity: NutritionQuantity;
      basis: number;
      from: 'typed' | 'memory' | 'default';
    }
  | { ok: false; reason: 'unsupported-unit' };

/** The amount a line means for one food. A unit the food does not have is reported, not guessed. */
export function resolveAmount(
  food: LabFood,
  line: Pick<ParsedLine, 'amount' | 'unit'>,
  context: SearchContext = {},
): ResolvedAmount {
  const basis = (value: number, from: 'typed' | 'default') => ({
    ok: true as const,
    quantity: {
      value: toQuantityString(value),
      unit: { kind: 'basis' as const, value: food.basis },
    },
    basis: value,
    from,
  });
  if (line.amount === null) {
    const last = context.memory?.get(food.id)?.quantity;
    if (last) {
      const unit = last.unit;
      const size =
        unit.kind === 'basis'
          ? unit.value === food.basis
            ? 1
            : null
          : (food.servings.find((s) => s.unitKey === unit.unitKey)?.quantity ??
            null);
      if (size !== null)
        return {
          ok: true,
          quantity: last,
          basis: Number(last.value) * size,
          from: 'memory',
        };
    }
    const fallback = defaultQuantity(food);
    const size =
      fallback.unit.kind === 'basis'
        ? 1
        : food.servings.find(
            (s) =>
              fallback.unit.kind === 'serving' &&
              s.unitKey === fallback.unit.unitKey,
          )!.quantity;
    return {
      ok: true,
      quantity: {
        value: toQuantityString(fallback.value),
        unit: fallback.unit,
      },
      basis: fallback.value * size,
      from: 'default',
    };
  }
  if (line.unit === 'g' || line.unit === 'ml')
    return line.unit === food.basis
      ? basis(line.amount, 'typed')
      : { ok: false, reason: 'unsupported-unit' };
  const typed = (serving: LabFood['servings'][number]) => ({
    ok: true as const,
    quantity: {
      value: toQuantityString(line.amount!),
      unit: { kind: 'serving' as const, unitKey: serving.unitKey },
    },
    basis: line.amount! * serving.quantity,
    from: 'typed' as const,
  });
  const piece = pieceOf(food);
  if (line.unit === null) {
    // A bare small number counts pieces: "2 توست", "3 تمر". Grams when that many pieces is not an amount to eat.
    const usual = defaultQuantity(food).unit;
    const counted =
      usual.kind === 'serving'
        ? food.servings.find((s) => s.unitKey === usual.unitKey)
        : piece;
    const most = (food.practical?.max ?? 300) * 1.5;
    if (
      counted &&
      line.amount <= (usual.kind === 'serving' ? 20 : 12) &&
      line.amount * counted.quantity <= most
    )
      return typed(counted);
    // "2 طعمية" is never two grams.
    const least = (food.practical?.min ?? 10) / 2;
    if (line.amount < 1 || (line.amount <= 5 && line.amount < least))
      return { ok: false, reason: 'unsupported-unit' };
    return basis(line.amount, 'typed');
  }
  const has = (unit: keyof typeof UNIT_WORDS) => {
    const match = food.servings.filter(
      (s) =>
        UNIT_WORDS[unit].test(normalizeName(s.ar)) ||
        UNIT_WORDS[unit].test(normalizeName(s.en)),
    );
    return match.find((s) => /وسط/.test(s.ar)) ?? match[0];
  };
  const spoons = (count: number) =>
    basis(Number((line.amount! * count).toFixed(1)), 'typed');
  // Three teaspoons are one tablespoon, whichever of them the food has.
  const big = has('tbsp');
  const small = has('tsp');
  if (line.unit === 'spoon' && (big || small)) return typed((big ?? small)!);
  if (line.unit === 'tbsp' && !big && small) return spoons(small.quantity * 3);
  if (line.unit === 'tsp' && !small && big) return spoons(big.quantity / 3);
  const serving =
    line.unit === 'spoon'
      ? undefined
      : line.unit === 'piece'
        ? (piece ?? has('piece'))
        : (has(line.unit) ??
          (line.unit === 'can' || line.unit === 'pack'
            ? (has('can') ?? has('pack'))
            : undefined));
  if (!serving) return { ok: false, reason: 'unsupported-unit' };
  return typed(serving);
}

/* ---- Paste ---------------------------------------------------------------------------------- */

export type PasteReason =
  | 'exact'
  | 'probable'
  | 'ambiguous'
  | 'missing-food'
  | 'missing-quantity'
  | 'unsupported-unit';
export type PasteRow = {
  key: string;
  text: string;
  line: ParsedLine;
  reason: PasteReason;
  /** Candidates, best first. The first one is only preselected for exact and probable rows. */
  hits: LabFood[];
};
export type PasteMeal = { key: string; name: string | null; rows: PasteRow[] };

export function classify(
  index: SearchIndex,
  text: string,
  context: SearchContext = {},
): Omit<PasteRow, 'key'> {
  const line = parseLine(text);
  // Personal taste must not decide what a pasted word means: rank on the words alone.
  const ranked = line.query ? searchFoods(index, line.query, {}, 12) : [];
  const hits = ranked.map((hit) => hit.food);
  if (!hits.length) return { text, line, reason: 'missing-food', hits: [] };
  const wanted = words2(line.query);
  const named = new Set(
    index
      .filter(
        (entry) =>
          entry.names.includes(wanted) || entry.aliases.includes(wanted),
      )
      .map((entry) => entry.food.id),
  );
  const exact = hits.filter((food) => named.has(food.id));
  const lead = ranked[0]!.text - (ranked[1]?.text ?? -Infinity);
  let reason: PasteReason;
  if (ranked[0]!.near) reason = 'ambiguous';
  else if (exact.length === 1) reason = 'exact';
  else if (exact.length > 1) reason = 'ambiguous';
  else if (hits.length === 1 || lead >= 14) reason = 'probable';
  else reason = 'ambiguous';
  const ordered = exact.length
    ? [...exact, ...hits.filter((food) => !exact.includes(food))]
    : hits;
  if (reason !== 'ambiguous') {
    if (line.amount === null) reason = 'missing-quantity';
    else if (!resolveAmount(ordered[0]!, line, context).ok)
      reason = 'unsupported-unit';
  }
  return { text, line, reason, hits: ordered.slice(0, 8) };
}

export function readPaste(
  index: SearchIndex,
  input: string,
  context: SearchContext = {},
): PasteMeal[] {
  const meals: PasteMeal[] = [];
  let count = 0;
  for (const text of splitFoods(input).slice(0, 200)) {
    if (isMealHeading(text)) {
      meals.push({
        key: `m${meals.length}`,
        name: text.replace(/[:：\-–—*#\s]+$/g, '').replace(/^[\s*#\-–—•]+/, ''),
        rows: [],
      });
      continue;
    }
    if (!meals.length) meals.push({ key: 'm0', name: null, rows: [] });
    meals.at(-1)!.rows.push({
      key: `r${count++}`,
      ...classify(index, text, context),
    });
  }
  return meals.filter((meal) => meal.rows.length || meal.name);
}

/** True when pasted text is worth a review instead of going into the search field. */
export const looksLikeList = (input: string) =>
  splitFoods(input).filter((part) => !isMealHeading(part)).length > 1;

/* ---- Search by numbers ---------------------------------------------------------------------- */

export type NutrientQuery = {
  protein?: number;
  carbs?: number;
  fat?: number;
  /** Upper limit. */
  maxKcal?: number;
};
export type NutrientHit = {
  food: LabFood;
  amount: number;
  got: Macros;
  score: number;
};

/** Foods that give about the asked macro in an amount a person would eat, inside the calories. */
export function searchByNumbers(
  foods: readonly LabFood[],
  query: NutrientQuery,
  context: SearchContext = {},
  limit = 24,
): NutrientHit[] {
  const lead = (['protein', 'carbs', 'fat'] as const).find(
    (key) => (query[key] ?? 0) > 0,
  );
  const out: NutrientHit[] = [];
  for (const food of foods) {
    if (!food.practical || food.diet?.pork || food.diet?.alcohol || food.exact)
      continue;
    if (context.disliked?.has(food.id)) continue;
    let amount: number;
    if (lead) {
      if (!(food.per100[lead] > 0)) continue;
      amount = (query[lead]! / food.per100[lead]) * 100;
    } else if (query.maxKcal && food.per100.kcal > 0)
      amount = Math.min(
        food.practical.typical,
        (query.maxKcal / food.per100.kcal) * 100,
      );
    else continue;
    amount =
      Math.round(amount / food.practical.step) * food.practical.step ||
      food.practical.step;
    if (amount < food.practical.min || amount > food.practical.max) continue;
    const got = macrosAt(food, amount);
    if (query.maxKcal && got.kcal > query.maxKcal * 1.03) continue;
    let miss = 0;
    for (const key of ['protein', 'carbs', 'fat'] as const) {
      const want = query[key];
      if (want === undefined) continue;
      miss += Math.abs(got[key] - want) / Math.max(want, 10);
    }
    if (miss > 0.6) continue;
    out.push({
      food,
      amount,
      got,
      score:
        miss +
        got.kcal / Math.max(query.maxKcal ?? 600, 100) / 4 -
        ((food.popularity ?? 1) - 1) * 0.12 -
        (context.memory?.has(food.id) ? 0.1 : 0),
    });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, limit);
}

export function memoryMap(memory: LabMemory | null) {
  return new Map(
    (memory?.foods ?? []).map((row) => [
      row.foodId,
      { quantity: row.quantity, uses: row.uses },
    ]),
  );
}
