/**
 * How a serving is written after its amount. The food library names many servings with an amount of their own ("1 large egg",
 * "1/4 cup", "85 g pot"), which read as another number when one stands before them.
 */
import type { LocalizedText } from './types';

/** Counted by their first word: "3 cups chopped". Everything else by its last: "3 large eggs". */
const FIRST = new Set(
  'cup slice piece serving bottle can pot bag pack packet carton scoop wedge stick bar box jar tub tin bowl glass sachet tbsp tsp'.split(
    ' ',
  ),
);
const SAME = new Set(
  'tbsp tsp g ml kg l oz lb small medium large shrimp fish half halves'.split(
    ' ',
  ),
);
const ODD: Record<string, string> = {
  leaf: 'leaves',
  loaf: 'loaves',
  potato: 'potatoes',
  tomato: 'tomatoes',
};
const many = (word: string) => {
  const w = word.toLowerCase();
  if (SAME.has(w) || !/^[a-z]+$/.test(w) || /[^s]s$/.test(w)) return word;
  if (ODD[w]) return ODD[w];
  if (/[^aeiou]y$/.test(w)) return `${word.slice(0, -1)}ies`;
  return word + (/(?:ss|x|ch|sh)$/.test(w) ? 'es' : 's');
};
function englishUnit(name: string, amount: number) {
  if (!(amount > 1)) return name;
  const end = name.search(/[,(]/);
  const words = (end < 0 ? name : name.slice(0, end)).trimEnd().split(' ');
  const at = FIRST.has(words[0]!.toLowerCase()) ? 0 : words.length - 1;
  words[at] = many(words[at]!);
  return (
    words.join(' ') + (end < 0 ? '' : name.slice(end).replace(/^\(/, ' ('))
  );
}
/** A measure that begins with a figure is said to be taken so many times: "2 × 1/4 cup", never "2 1/4 cup". */
const alone = (label: string) => label.trim().replace(/^1\s+(?!\/)/, '');
const measured = (name: string) => /^(?:\d|about\b|حوالي)/i.test(name);

export function servingUnit(
  labels: LocalizedText,
  amount: string,
): LocalizedText {
  const [en, ar] = [alone(labels.en), alone(labels.ar)];
  return {
    en: measured(en) ? `× ${en}` : englishUnit(en, Number(amount)),
    ar: measured(ar) ? `× ${ar}` : ar,
  };
}
