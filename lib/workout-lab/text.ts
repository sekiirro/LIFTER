/* Arabic and English as coaches type them. Positions are kept, so recognised words can be lit where they stand. */
const FOLD: Record<string, string> = {
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ة: 'ه',
  ى: 'ي',
  ؤ: 'و',
  ئ: 'ي',
  ڤ: 'ف',
  پ: 'ب',
  چ: 'ج',
  گ: 'ك',
  ک: 'ك',
  ی: 'ي',
  '×': 'x',
  '✕': 'x',
  '✖': 'x',
  '–': '-',
  '—': '-',
  '−': '-',
  ـ: '',
  '،': ',',
  '٫': '.',
  '’': "'",
  '″': '"',
  '”': '"',
  '“': '"',
};
const DROP = /[\u064B-\u065F\u0670\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

export type Folded = { text: string; at: number[] };
/** Lower case, one spelling per letter, Latin digits. `at[i]` is where character i stood in the original. */
export function fold(input: string): Folded {
  let text = '';
  const at: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (DROP.test(c)) continue;
    const code = c.charCodeAt(0);
    const digit =
      code >= 0x660 && code <= 0x669
        ? code - 0x660
        : code >= 0x6f0 && code <= 0x6f9
          ? code - 0x6f0
          : -1;
    const out = digit >= 0 ? String(digit) : (FOLD[c] ?? c.toLowerCase());
    for (const o of out) {
      text += o;
      at.push(i);
    }
  }
  at.push(input.length);
  return { text, at };
}
export const plain = (input: string) => fold(input).text;
/** Words only, for matching names. */
export const words = (input: string) =>
  plain(input)
    .split(/[^a-z0-9\u0621-\u064a]+/)
    .filter(Boolean);
/** "الصدر" and "صدر" are one word. */
export const bare = (word: string) =>
  word.length > 4 && word.startsWith('ال') ? word.slice(2) : word;
