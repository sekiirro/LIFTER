/** Energy share of each macro (4/4/9 kcal per gram) — composition, never "consumed". */
export function macroShares(
  day: Record<'protein' | 'carbs' | 'fat', number | string>,
) {
  const p = Number(day.protein) * 4;
  const c = Number(day.carbs) * 4;
  const f = Number(day.fat) * 9;
  const sum = p + c + f;
  if (!Number.isFinite(sum) || sum <= 0) return null;
  // Allocate remaining percentage points by fractional remainder. The bar
  // continues to use exact energy shares, even for values below one percent.
  const exact = { protein: p / sum, carbs: c / sum, fat: f / sum };
  const labels = {
    protein: Math.floor(exact.protein * 100),
    carbs: Math.floor(exact.carbs * 100),
    fat: Math.floor(exact.fat * 100),
  };
  const remaining = 100 - labels.protein - labels.carbs - labels.fat;
  const keys: (keyof typeof labels)[] = ['protein', 'carbs', 'fat'];
  const remainder = (key: keyof typeof labels) =>
    exact[key] * 100 - labels[key];
  for (const key of keys
    .sort((a, b) => remainder(b) - remainder(a))
    .slice(0, remaining)) {
    labels[key]++;
  }
  return { ...exact, labels };
}
