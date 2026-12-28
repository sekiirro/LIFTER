/**
 * Search over the catalogue. Pure and synchronous: it runs on every key in the Library and in the Exercise Lab.
 *
 * A query is read twice. As meaning: "صدر علوي دامبل" is a region and an equipment. As letters: "kelso" is part of a
 * name. The better reading of each word wins, an exact name always wins, and the answer says what matched and how
 * sure it is. It never decides between two movements that fit equally.
 */
import type { Catalogue, Equipment, Exercise, Muscle, Region } from './types';
import { EQUIPMENT, MUSCLES } from './types';
import {
  EQUIPMENT_WORDS,
  FILLER,
  REAL_WORDS,
  MOVEMENT_WORDS,
  MUSCLE_GROUP_WORDS,
  MUSCLE_WORDS,
  REGION_WORDS,
  TRAIT_WORDS,
} from './vocabulary';

/** One spelling for many: Arabic letter variants, digits, the article, doubled letters, hyphens. */
export function fold(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200e\u200f\u2066-\u2069]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/°/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .map((w) =>
      (/^ال[\u0600-\u06ff]{3,}$/.test(w) ? w.slice(2) : w).replace(
        /([\u0600-\u06ffa-z])\1+/g,
        '$1',
      ),
    )
    .join(' ');
}

export type ConceptKind =
  'muscle' | 'region' | 'equipment' | 'movement' | 'trait';
export type Concept = { kind: ConceptKind; codes: string[] };
export type Field = 'name' | 'alias' | ConceptKind | 'spelling';

/** What one stretch of the query was taken to mean. */
export type Understood = {
  words: string;
  concept: Concept | null;
  corrected: string | null;
};
export type Match = {
  exercise: Exercise;
  score: number;
  /** The most telling reason, for one quiet word beside the result. */
  reason: Field;
  /** Name words the query did not mention: what the coach still has to agree to. */
  unsaid: string[];
};
export type Confidence = 'exact' | 'clear' | 'several' | 'none';
export type SearchResult = {
  confidence: Confidence;
  understood: Understood[];
  matches: Match[];
  /** Fits everything except one part of the query, which `without` names. */
  near: { without: string; matches: Match[] } | null;
};
export type SearchOptions = {
  /** Hides everything else. Only for a filter the person chose. */
  muscle?: Muscle;
  equipment?: Equipment;
  movement?: string;
  /** Boosts, never hides. */
  prefer?: readonly Equipment[];
  recent?: readonly string[];
  near?: Exercise;
  limit?: number;
};

type Entry = {
  e: Exercise;
  /** Its place in the alphabet, so equal scores never need a language-aware comparison. */
  rank: number;
  names: string[];
  aliases: string[];
  nameWords: number[];
  aliasWords: number[];
  /** Words of the English name that its movement does not already say. */
  own: string[];
  ownWords: number[];
};
type Phrase = { words: string[]; text: string; concept: Concept };

/** Damerau-Levenshtein, given up as soon as it exceeds `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(row[j - 1]! + 1, last[j]! + 1, last[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, before[j - 2]! + 1);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    before = last;
    last = row;
  }
  return last[b.length]!;
}

const unique = <T>(list: readonly T[]) => [...new Set(list)];

export type CatalogueIndex = ReturnType<typeof createIndex>;

export function createIndex(catalogue: Catalogue) {
  const byKey = new Map(catalogue.exercises.map((e) => [e.key, e]));
  const phrases = new Map<string, Concept[]>();
  const add = (
    words: readonly string[],
    kind: ConceptKind,
    codes: string[],
  ) => {
    for (const raw of words) {
      const text = fold(raw);
      if (!text) continue;
      const list = phrases.get(text) ?? [];
      const same = list.find((c) => c.kind === kind);
      if (same) same.codes = unique([...same.codes, ...codes]);
      else list.push({ kind, codes: [...codes] });
      phrases.set(text, list);
    }
  };
  for (const m of MUSCLES) add(MUSCLE_WORDS[m], 'muscle', [m]);
  for (const g of MUSCLE_GROUP_WORDS) add(g.words, 'muscle', g.muscles);
  for (const q of EQUIPMENT) add(EQUIPMENT_WORDS[q], 'equipment', [q]);
  for (const [r, w] of Object.entries(REGION_WORDS)) add(w, 'region', [r]);
  for (const [m, name] of Object.entries(catalogue.movements))
    add([name.en, name.ar, ...(MOVEMENT_WORDS[m] ?? [])], 'movement', [m]);
  for (const [t, name] of Object.entries(catalogue.traits))
    add([name.en, name.ar, ...(TRAIT_WORDS[t] ?? [])], 'trait', [t]);
  const longest = Math.max(
    ...[...phrases.keys()].map((k) => k.split(' ').length),
  );
  const all: Phrase[] = [...phrases].flatMap(([text, list]) =>
    list.map((concept) => ({ text, words: text.split(' '), concept })),
  );

  /* Every word of every name is a number, so a key compares each different word once, not once per exercise. */
  const spelled: string[] = [];
  const ids = new Map<string, number>();
  const id = (w: string) =>
    ids.get(w) ?? (ids.set(w, spelled.length), spelled.push(w) - 1);
  const places = new Map(
    [...catalogue.exercises]
      .sort((a, b) => a.en.localeCompare(b.en))
      .map((e, i) => [e, i]),
  );
  const entries: Entry[] = catalogue.exercises.map((e) => {
    const names = [e.en, e.ar ?? ''].map(fold).filter(Boolean);
    const aliases = e.aliases.map(fold).filter(Boolean);
    const movement = catalogue.movements[e.movement];
    const common = new Set(
      [movement?.en, movement?.ar].flatMap((x) => fold(x ?? '').split(' ')),
    );
    const own = fold(e.en)
      .split(' ')
      .filter((w) => !common.has(w));
    return {
      e,
      names,
      aliases,
      own,
      rank: places.get(e)!,
      nameWords: unique(names.flatMap((n) => n.split(' '))).map(id),
      aliasWords: unique(aliases.flatMap((n) => n.split(' '))).map(id),
      ownWords: own.map(id),
    };
  });
  const lexicon = unique([...spelled, ...all.flatMap((p) => p.words)]).filter(
    (w) => w.length > 2,
  );

  type Word = {
    long: boolean;
    /** Per known word: 2 the same, 1 begins with it. */ hit: Uint8Array;
  };
  const wordOf = (w: string): Word => ({
    long: w.length > 1,
    hit: Uint8Array.from(spelled, (n) =>
      n === w ? 2 : n.startsWith(w) ? 1 : 0,
    ),
  });
  /* Only some of the known words mean anything by themselves; those are asked, not all. */
  const meant = spelled.flatMap((w, i) => {
    const c = phrases.get(w);
    return c ? [[i, c] as const] : [];
  });
  /** Every known word that says the same as this concept: "db" covers "dumbbell" in a name. */
  const saying = (c: Concept, words: readonly string[]) => {
    const out = new Uint8Array(spelled.length);
    for (const [i, list] of meant)
      if (
        list.some(
          (x) => x.kind === c.kind && x.codes.some((k) => c.codes.includes(k)),
        )
      )
        out[i] = 1;
    for (const w of words) {
      const i = ids.get(w);
      if (i !== undefined) out[i] = 1;
    }
    return out;
  };
  const reach = (list: readonly number[], hit: Uint8Array) => {
    let best = 0;
    for (const n of list) if (hit[n]! > best && (best = hit[n]!) === 2) break;
    return best;
  };

  /** Cuts the query into the longest stretches that mean something. The last word may still be half typed. */
  function read(query: string): {
    parts: { words: string[]; concepts: Concept[]; corrected: string | null }[];
    folded: string;
  } {
    const words = fold(query).split(' ').filter(Boolean);
    const kept = words.filter((w) => !FILLER.has(w));
    const list = kept.length ? kept : [];
    const parts: {
      words: string[];
      concepts: Concept[];
      corrected: string | null;
    }[] = [];
    for (let i = 0; i < list.length;) {
      let taken = 0;
      for (let n = Math.min(longest, list.length - i); n > 0; n--) {
        const found = phrases.get(list.slice(i, i + n).join(' '));
        if (found) {
          parts.push({
            words: list.slice(i, i + n),
            concepts: found,
            corrected: null,
          });
          taken = n;
          break;
        }
      }
      if (!taken) {
        const word = list[i]!;
        const typing = i === list.length - 1;
        const known =
          lexicon.includes(word) ||
          (typing &&
            word.length > 1 &&
            lexicon.some((w) => w.startsWith(word)));
        let fixed: string | null = null;
        if (!known && word.length > 3 && !REAL_WORDS.has(word)) {
          const max = word.length > 6 ? 2 : 1;
          let best = max + 1;
          for (const w of lexicon) {
            if (w[0] !== word[0] && w[1] !== word[1]) continue;
            const d = distance(word, w, max);
            if (d < best) [best, fixed] = [d, w];
            if (best === 1) break;
          }
        }
        const starts =
          typing && !fixed && word.length > 1
            ? all
                .filter((p) => p.words.length === 1 && p.text.startsWith(word))
                .map((p) => p.concept)
            : [];
        const merged: Concept[] = [];
        for (const c of starts) {
          const same = merged.find((x) => x.kind === c.kind);
          if (same) same.codes = unique([...same.codes, ...c.codes]);
          else merged.push({ kind: c.kind, codes: [...c.codes] });
        }
        parts.push({
          words: [fixed ?? word],
          concepts: fixed ? (phrases.get(fixed) ?? []) : merged,
          corrected: fixed ? word : null,
        });
        taken = 1;
      }
      i += taken;
    }
    // "رفرفه" then "جانبي" corrected apart may still be one phrase: read the corrected words once more.
    if (parts.some((p) => p.corrected)) {
      const again = parts.flatMap((p) => p.words);
      const whole = phrases.get(again.join(' '));
      if (whole && again.length > 1)
        return {
          folded: again.join(' '),
          parts: [
            {
              words: again,
              concepts: whole,
              corrected: parts
                .filter((p) => p.corrected)
                .map((p) => p.corrected)
                .join(' '),
            },
          ],
        };
    }
    return { parts, folded: words.join(' ') };
  }

  const has = (e: Exercise, c: Concept): number => {
    switch (c.kind) {
      case 'muscle':
        return e.primary && c.codes.includes(e.primary)
          ? 9
          : e.secondary.some((m) => c.codes.includes(m))
            ? 2
            : 0;
      case 'region':
        return e.region && c.codes.includes(e.region) ? 11 : 0;
      case 'equipment':
        return e.equipment.some((q) => c.codes.includes(q)) ? 8 : 0;
      case 'movement':
        return c.codes.includes(e.movement) ? 10 : 0;
      case 'trait':
        return e.traits.some((t) => c.codes.includes(t)) ? 8 : 0;
    }
  };

  function letters(
    x: Entry,
    words: readonly Word[],
  ): { score: number; field: 'name' | 'alias' } | null {
    let sum = 0;
    let alias = false;
    for (const { long, hit } of words) {
      const name = reach(x.nameWords, hit);
      if (name) {
        sum += name === 2 ? 9 : long ? 6 : 3;
        continue;
      }
      const other = reach(x.aliasWords, hit);
      if (!other || (other === 1 && !long)) return null;
      alias = true;
      sum += other === 2 ? 7 : 5;
    }
    return { score: sum / words.length, field: alias ? 'alias' : 'name' };
  }

  function allowed(e: Exercise, o: SearchOptions) {
    return (
      (!o.muscle || e.primary === o.muscle) &&
      (!o.equipment || e.equipment.includes(o.equipment)) &&
      (!o.movement || e.movement === o.movement)
    );
  }

  function search(query: string, options: SearchOptions = {}): SearchResult {
    const { parts, folded } = read(query);
    const understood = parts.map((p) => ({
      words: p.words.join(' '),
      concept: p.concepts[0] ?? null,
      corrected: p.corrected,
    }));
    type Found = Match & {
      exact: boolean;
      rank: number;
      /** About another movement or muscle; only its letters fit. */ stray: boolean;
    };
    let full: Found[] = [];
    const missing = new Map<number, Found[]>();
    /* What each stretch says is worked out once per known word, before any exercise is looked at. */
    const asked = parts.map((p) => ({
      ...p,
      letters: p.words.map(wordOf),
      about: p.concepts.some(
        (c) => c.kind === 'movement' || c.kind === 'muscle',
      ),
      means: p.concepts.map((c) => saying(c, p.words)),
    }));
    if (parts.length)
      for (const x of entries) {
        if (!allowed(x.e, options)) continue;
        const named = x.names.includes(folded);
        const called = !named && x.aliases.includes(folded);
        let score = named ? 120 : called ? 100 : 0;
        let reason: Field = called ? 'alias' : 'name';
        let best = named || called ? 99 : 0;
        const missed: number[] = [];
        let stray = false;
        const said = new Set<number>();
        asked.forEach((p, i) => {
          const text = letters(x, p.letters);
          // "بنش" in "باي على بنش مايل" is furniture and "باي" in "باي عكسي" is a nickname: a word that names a
          // movement or a muscle counts for little in a record that is about another one.
          const other = p.about && !p.concepts.some((c) => has(x.e, c) > 2);
          let top = other ? Math.min(text?.score ?? 0, 4) : (text?.score ?? 0);
          let field: Field = text?.field ?? 'name';
          p.concepts.forEach((c, j) => {
            const s = has(x.e, c);
            if (s > top) [top, field] = [s, c.kind];
            if (s) for (const w of x.ownWords) if (p.means[j]![w]) said.add(w);
          });
          for (const { long, hit } of p.letters)
            for (const w of x.ownWords)
              if (hit[w] === 2 || (long && hit[w])) said.add(w);
          if (!top) return void missed.push(i);
          // A helping muscle alone is not what "biceps" asks for.
          if (top === 2) missed.push(i);
          // "Leg Press" is no answer to "DB press" with the dumbbell left out.
          if (other) stray = true;
          score += top - (p.corrected ? 2 : 0);
          if (top > best)
            [best, reason] = [top, p.corrected ? 'spelling' : field];
        });
        const unsaid = x.own.filter((_, i) => !said.has(x.ownWords[i]!));
        score -= unsaid.length * 0.7;
        if (
          options.prefer?.length &&
          x.e.equipment.some((q) => options.prefer!.includes(q))
        )
          score += 3;
        if (options.recent?.includes(x.e.key)) score += 2;
        if (options.near && options.near.movement === x.e.movement) score += 4;
        if (options.near && options.near.primary === x.e.primary) score += 2;
        const match = {
          exercise: x.e,
          score,
          reason,
          unsaid: named || called ? [] : unsaid,
          exact: named || called,
          rank: x.rank,
          stray,
        };
        if (!missed.length || match.exact) full.push(match);
        else if (missed.length === 1 && parts.length > 1 && !stray) {
          const beside = missing.get(missed[0]!);
          if (beside) beside.push(match);
          else missing.set(missed[0]!, [match]);
        }
      }
    const order = (a: Found, b: Found) => b.score - a.score || a.rank - b.rank;
    const plain = ({ exercise, score, reason, unsaid }: Found): Match => ({
      exercise,
      score,
      reason,
      unsaid,
    });
    // A curl on an incline bench is no answer to "incline bench" while a press is.
    if (parts.length > 1 && full.some((m) => !m.stray))
      full = full.filter((m) => !m.stray || m.exact);
    full.sort(order);
    const limit = options.limit ?? Infinity;
    const exact = full.filter((m) => m.exact);
    const [first, second] = full;
    const confidence: Confidence = !first
      ? 'none'
      : exact.length === 1
        ? 'exact'
        : exact.length === 0 &&
            !first.unsaid.length &&
            !understood.some((u) => u.corrected) &&
            (!second || first.score - second.score >= 6)
          ? 'clear'
          : 'several';
    let near: SearchResult['near'] = null;
    if (full.length < 6 && missing.size) {
      // Prefer the reading that keeps the movement or the muscle and drops the tool.
      const weight = (i: number) =>
        parts[i]!.concepts[0]?.kind === 'equipment'
          ? 2
          : parts[i]!.concepts[0]?.kind === 'trait'
            ? 1
            : 0;
      const [i, list] = [...missing].sort(
        (a, b) => weight(b[0]) - weight(a[0]) || b[1].length - a[1].length,
      )[0]!;
      near = {
        without: parts[i]!.words.join(' '),
        matches: list.sort(order).slice(0, Math.min(limit, 12)).map(plain),
      };
    }
    return {
      confidence,
      understood,
      matches: full.slice(0, limit).map(plain),
      near,
    };
  }

  type AlternativeReason =
    | 'chosen'
    | 'same_movement'
    | 'same_muscle'
    | 'same_region'
    | 'other_equipment';
  function alternatives(
    e: Exercise,
    o: {
      prefer?: readonly Equipment[];
      avoid?: readonly Equipment[];
      limit?: number;
    } = {},
  ) {
    const out: {
      exercise: Exercise;
      reasons: AlternativeReason[];
      score: number;
      rank: number;
    }[] = [];
    for (const { e: x, rank } of entries) {
      if (x.key === e.key || x.kind !== e.kind || x.state !== 'active')
        continue;
      if (o.avoid?.length && x.equipment.some((q) => o.avoid!.includes(q)))
        continue;
      const reasons: AlternativeReason[] = [];
      let score = 0;
      const because = (reason: AlternativeReason, worth: number) => {
        reasons.push(reason);
        score += worth;
      };
      const chosen = e.alternatives.indexOf(x.key);
      if (chosen > -1) because('chosen', 60 - chosen);
      if (x.movement === e.movement) because('same_movement', 20);
      if (e.primary && x.primary === e.primary) because('same_muscle', 10);
      if (e.region && x.region === e.region) because('same_region', 6);
      if (!score || (x.primary !== e.primary && chosen < 0)) continue;
      if (!x.equipment.some((q) => e.equipment.includes(q)))
        because('other_equipment', 3);
      if (o.prefer?.length && x.equipment.some((q) => o.prefer!.includes(q)))
        score += 8;
      score += x.secondary.filter((m) => e.secondary.includes(m)).length;
      score -= Math.abs(x.traits.length - e.traits.length) * 0.5;
      out.push({ exercise: x, reasons, score, rank });
    }
    return out
      .sort((a, b) => b.score - a.score || a.rank - b.rank)
      .slice(0, o.limit ?? 6)
      .map(({ exercise, reasons, score }) => ({ exercise, reasons, score }));
  }

  /** Reads a new name before it exists: what it is, what it repeats, what it can take from its family. */
  function describe(name: string) {
    const { parts, folded } = read(name);
    const pick = (kind: ConceptKind) =>
      unique(
        parts.flatMap((p) =>
          p.concepts.filter((c) => c.kind === kind).map((c) => c.codes),
        ),
      );
    const equipment = pick('equipment').flatMap((c) => c) as Equipment[];
    /* "Dumbbell SLDL": without its tool it is a name someone already has. That one says the movement and the rest. */
    const bare = parts
      .filter((p) => !p.concepts.some((c) => c.kind === 'equipment'))
      .flatMap((p) => p.words)
      .join(' ');
    const known = bare
      ? entries
          .filter((x) => x.aliases.includes(bare) || x.names.includes(bare))
          .map((x) => x.e)
      : [];
    const shared =
      known.length && known.every((x) => x.movement === known[0]!.movement)
        ? known[0]!
        : null;
    const traits = unique([
      ...parts.flatMap((p) =>
        p.concepts.filter((c) => c.kind === 'trait').map((c) => c.codes[0]!),
      ),
      ...(shared
        ? shared.traits.filter((t) => known.every((x) => x.traits.includes(t)))
        : []),
    ]);
    const named = entries
      .filter((x) => x.names.includes(folded))
      .map((x) => x.e);
    const same = unique([
      ...named,
      ...entries.filter((x) => x.aliases.includes(folded)).map((x) => x.e),
    ]);
    const scored = new Map<string, number>();
    for (const p of parts)
      for (const c of p.concepts.filter((c) => c.kind === 'movement'))
        for (const code of c.codes)
          scored.set(
            code,
            (scored.get(code) ?? 0) +
              p.words.length * 2 +
              (c.codes.length === 1 ? 2 : 0),
          );
    const muscles = parts.flatMap((p) =>
      p.concepts.filter((c) => c.kind === 'muscle').flatMap((c) => c.codes),
    );
    for (const code of scored.keys())
      if (
        entries.some(
          (x) =>
            x.e.movement === code &&
            x.e.primary &&
            muscles.includes(x.e.primary),
        )
      )
        scored.set(code, scored.get(code)! + 3);
    const ranked = [...scored].sort((a, b) => b[1] - a[1]);
    const movement =
      ranked[0] && ranked[0][1] > (ranked[1]?.[1] ?? 0)
        ? ranked[0][0]
        : (shared?.movement ?? null);
    const family = movement
      ? entries.filter((x) => x.e.movement === movement).map((x) => x.e)
      : [];
    const lead =
      family.find((x) => x.equipment[0] === equipment[0] && x.primary) ??
      family.find((x) => x.primary) ??
      null;
    // Same movement, same tool, same differing words: a repeat under another name.
    const repeats =
      movement && equipment.length
        ? family.filter(
            (x) =>
              !same.includes(x) &&
              x.equipment[0] === equipment[0] &&
              x.traits.length === traits.length &&
              x.traits.every((t) => traits.includes(t)),
          )
        : [];
    return {
      movement,
      choices: ranked.map(([m]) => m),
      equipment: unique(equipment),
      traits,
      family,
      same,
      /** The name itself is taken, not only a nickname. */ taken:
        named.length > 0,
      repeats,
      /** Words that only say the tool or how it is done: what is left is the movement's own name. */
      aside: parts
        .filter((p) =>
          p.concepts.some((c) => c.kind === 'equipment' || c.kind === 'trait'),
        )
        .flatMap((p) => p.words),
      primary:
        lead?.primary ?? (muscles.length === 1 ? (muscles[0] as Muscle) : null),
      secondary: lead?.secondary ?? [],
      region: (lead?.region ?? null) as Region | null,
      unknown: parts.filter((p) => !p.concepts.length).flatMap((p) => p.words),
    };
  }

  return {
    catalogue,
    search,
    alternatives,
    describe,
    get: (key: string) => byKey.get(key) ?? null,
  };
}
