/** Finding words inside written text, the way a coach types them, and where they stand so they can be marked. Pure. */
import { stemWord, toWesternDigits } from './text';

/** One letter in its search form: Arabic spelling variants become one, marks and joins disappear, digits are Western. */
function plain(letter: string): string {
  return toWesternDigits(letter)
    .toLowerCase()
    .normalize('NFKD')
    .replace(
      /[\u0300-\u036f\u064b-\u065f\u0670\u0640\u2066-\u2069\u200e\u200f]/g,
      '',
    )
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

/** The text in its search form, and which letter of the original each of its letters came from. */
function folded(text: string): { text: string; from: number[] } {
  let out = '';
  const from: number[] = [];
  let at = 0;
  for (const letter of text) {
    const form = plain(letter);
    out += form;
    /* One entry for each unit: an emoji takes two. */
    for (let i = 0; i < form.length; i++) from.push(at);
    at += letter.length;
  }
  return { text: out, from };
}

/** What was typed, as the words that must all be found. "الوزن" also finds "وزن". */
export function searchWords(query: string): string[] {
  const list = [...query]
    .map(plain)
    .join('')
    .split(/[^\p{L}\p{N}.%]+/u)
    .filter(Boolean)
    .map(stemWord);
  return [...new Set(list)];
}

/** Whether every word is somewhere in these texts, not necessarily in the same one. */
export function hasWords(texts: string[], words: string[]): boolean {
  const all = texts.map((text) => folded(text).text);
  return words.every((word) => all.some((text) => text.includes(word)));
}

/** Where the words stand in a text, from start to end, in order and never overlapping. */
export function findWords(text: string, words: string[]): [number, number][] {
  const { text: plainText, from } = folded(text);
  const spots: [number, number][] = [];
  for (const word of words) {
    if (!word) continue;
    let at = plainText.indexOf(word);
    while (at >= 0) {
      const last = at + word.length - 1;
      const start = from[at]!;
      /* To the next letter that counts, so the marks over the last one go with it. */
      const next = plainText.length > last + 1 ? from[last + 1]! : text.length;
      let end = next;
      while (end > from[last]! + 1 && /[\s\p{P}\p{Cf}]/u.test(text[end - 1]!))
        end--;
      spots.push([start, Math.max(end, from[last]! + 1)]);
      at = plainText.indexOf(word, at + 1);
    }
  }
  spots.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const spot of spots) {
    const before = merged.at(-1);
    if (before && spot[0] <= before[1])
      before[1] = Math.max(before[1], spot[1]);
    else merged.push(spot);
  }
  return merged;
}
