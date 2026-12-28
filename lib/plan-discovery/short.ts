/** What a coach calls a food in one breath: "صدور فراخ مشوية" is "فراخ", "Rice, white, cooked" is "Rice". */
import { normalizeName } from '../nutrition-lab/text';

/** A part of an animal says little by itself. */
const PART = /^(صدر|صدور|ورك|وراك|اوراك|جناح|اجنحه|دبوس|دبابيس|فيليه)$/;
/** These only mean something with the word after them. */
const PAIR =
  /^(جبنه|زبده|زيت|رايس|واي|شرايح|بياض|صفار|دقيق|عصير|بذور|كرات|بار|بودره)$/;

export function shortName(name: { ar: string; en: string }): {
  ar: string;
  en: string;
} {
  const [first = name.ar, second] = name.ar
    .split(/[،,(]/)[0]!
    .trim()
    .split(/\s+/);
  const bare = normalizeName(first);
  const ar = !second
    ? first
    : PART.test(bare)
      ? second
      : PAIR.test(bare)
        ? `${first} ${second}`
        : first;
  return { ar, en: name.en.split(/[,(]/)[0]!.trim() || name.en };
}
