/** Text and number helpers shared by the parser, search and calculators. Pure. */

/** Arabic-Indic and Persian digits to Western, Arabic decimal and thousands marks to plain ones. */
export function toWesternDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, '.')
    .replace(/\u066a/g, '%')
    .replace(/\u066c/g, '');
}

/** Search form of a name: one spelling for the common Arabic variants, no marks, lower case. */
export function normalizeName(value: string): string {
  return (
    toWesternDigits(value)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[^\p{L}\p{N}.%]+/gu, ' ')
      // "5 %" and "%5" are the same fat level as "5%".
      .replace(/(\d) +%/g, '$1%')
      .replace(/(^| )%(\d+(?:\.\d+)?)/g, '$1$2%')
      .trim()
  );
}

/** Word without the Arabic article or a leading conjunction, so "الفراخ" finds "فراخ". */
export function stemWord(word: string): string {
  if (/^وال.{2,}/.test(word)) return word.slice(3);
  if (/^(ال|لل).{2,}/.test(word)) return word.slice(2);
  return word;
}

export function words(value: string): string[] {
  return normalizeName(value).split(' ').filter(Boolean).map(stemWord);
}

/** Document quantities are positive decimal strings with at most three decimals. */
export function toQuantityString(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(3)));
}

/**
 * Separators as they are written here. "1,250" is a thousand and a bit, never one and a quarter; "0,5" and "12,5" are
 * decimals.
 */
export const plainNumber = (value: string) =>
  plainNumbers(toWesternDigits(value).trim());

/** The same inside a written line, where a comma between words stays what it is. */
export const plainNumbers = (line: string) =>
  toWesternDigits(line).replace(
    /(?<![\d.,])(?:([1-9]\d{0,2}(?:,\d{3})+)|(\d+),(\d+))(?![\d,])/g,
    (_, thousands: string | undefined, whole: string, part: string) =>
      thousands ? thousands.replaceAll(',', '') : `${whole}.${part}`,
  );

/** Reads what a person typed in a number field. Returns null when it is not a usable amount. */
export function readAmount(value: string): number | null {
  const text = plainNumber(value);
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number > 0 && number < 100000
    ? Number(number.toFixed(3))
    : null;
}

/**
 * Which way a typed change goes. A sign that was written always counts. Without one it keeps the way that stood: "650"
 * over "−500" is 650 less. A phone's number pad often has no minus at all. From nothing it goes the goal's way.
 */
export const wayOf = (
  typed: string,
  was: number | null,
  goal: -1 | 1 = 1,
): -1 | 1 => {
  const sign = typed.trim()[0];
  if (sign === '-' || sign === '−') return -1;
  if (sign === '+') return 1;
  return was ? (was < 0 ? -1 : 1) : goal;
};
