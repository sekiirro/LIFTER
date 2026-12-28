/* How calories divide between the three macros. Plain arithmetic, so it can be checked on its own. */
type Macros = { kcal: number; protein: number; carbs: number; fat: number };
const KEYS = ['protein', 'carbs', 'fat'] as const;

/** Calories split by what they come from. Drawn from grams, sized to the recorded calories. */
export function macroShares(macros: Macros) {
  const parts = [macros.protein * 4, macros.carbs * 4, macros.fat * 9];
  const sum = parts.reduce((a, b) => a + b, 0);
  return sum > 0 ? parts.map((part) => part / sum) : [0, 0, 0];
}

/** What a food is mostly for: chicken is protein, rice is carbs, oil is fat. Null when nothing leads. */
export function mainMacro(macros: Macros) {
  const shares = macroShares(macros);
  const top = Math.max(...shares);
  return top > 0.42 ? KEYS[shares.indexOf(top)]! : null;
}

/** Whole percentages that always make a hundred: what rounding leaves over goes to whoever lost most. */
export function wholeShares(parts: number[]): number[] {
  const all = parts.reduce((sum, part) => sum + part, 0);
  if (all <= 0) return parts.map(() => 0);
  const exact = parts.map((part) => (part / all) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((sum, n) => sum + n, 0);
  for (const [i] of exact
    .map((n, at) => [at, n - Math.floor(n)] as const)
    .sort((a, b) => b[1] - a[1])) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}
