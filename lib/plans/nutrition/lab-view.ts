import type { NutritionSnapshotEntry } from './macros';

/**
 * Display-only shaping for the Nutrition Lab (S92 P06). Totals themselves are
 * always computed by `computeDocumentValues`; these helpers only derive a
 * presentation split from already-computed macro strings and filter the food
 * options a coach can pick from. Nothing here is persisted or authoritative.
 */

export type MacroSplit = { protein: number; carbs: number; fat: number };

const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 } as const;

/**
 * Share of energy (whole percents summing to 100, or all 0) from P/C/F grams.
 * Uses largest-remainder allocation with a zero-share invariant so a 0 g macro
 * never receives rounding residue and non-zero inputs always sum to 100 (S06-13).
 */
export function macroSplit(grams: {
  protein: string;
  carbs: string;
  fat: string;
}): MacroSplit {
  const raw = [
    Math.max(0, Number(grams.protein) || 0) * KCAL_PER_GRAM.protein,
    Math.max(0, Number(grams.carbs) || 0) * KCAL_PER_GRAM.carbs,
    Math.max(0, Number(grams.fat) || 0) * KCAL_PER_GRAM.fat,
  ] as const;
  const total = raw[0] + raw[1] + raw[2];
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 };

  const exact = raw.map((v) => (v / total) * 100);
  const allocated = exact.map((v) => Math.floor(v));
  const leftover = 100 - (allocated[0]! + allocated[1]! + allocated[2]!);

  const candidates = [0, 1, 2]
    .filter((i) => raw[i]! > 0)
    .sort((a, b) => {
      const remDiff = exact[b]! - allocated[b]! - (exact[a]! - allocated[a]!);
      if (Math.abs(remDiff) > 1e-12) return remDiff;
      const rawDiff = raw[b]! - raw[a]!;
      if (Math.abs(rawDiff) > 1e-12) return rawDiff;
      return a - b;
    });

  for (let i = 0; i < leftover && i < candidates.length; i++) {
    allocated[candidates[i]!] = allocated[candidates[i]!]! + 1;
  }

  return {
    protein: allocated[0]!,
    carbs: allocated[1]!,
    fat: allocated[2]!,
  };
}

export type FoodOption = {
  value: string;
  label: string;
  description: string;
  names: string;
};

/** Case-insensitive match on any authored name; empty query keeps all. */
export function filterFoodOptions<T extends { names: string }>(
  options: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...options];
  return options.filter((option) =>
    option.names.toLocaleLowerCase().includes(needle),
  );
}

/** Every authored name of an entry, joined for search. */
export function entrySearchText(entry: NutritionSnapshotEntry): string {
  const names = entry.kind === 'basis' ? entry.names : entry.snapshot.names;
  return [names.en, names.ar].filter(Boolean).join(' ');
}
