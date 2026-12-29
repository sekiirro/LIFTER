/**
 * The food list as a device keeps it: in parts, each with the fingerprint the database gave it. Asking for news sends the
 * fingerprints and brings only parts that differ, so a food that changed, went or is no longer shared needs no word of its
 * own. Pure: where it is kept and how it is asked is somebody else's.
 */
import type { LabFood } from './types';

export type FoodPart = { print: string; foods: LabFood[] };
export type FoodParts = {
  /** null: not here yet, or not to be trusted. */
  parts: (FoodPart | null)[];
  /** The order of the whole list, which decides ties: for each food by its id, its place. */
  order: string | null;
  places: number[];
};
export type Have = {
  v: 1;
  parts: (string | null)[];
  order: string | null;
} | null;
export type FoodsAnswer = {
  v: number;
  size: number;
  more: boolean;
  parts: { part: number; print: string; foods: LabFood[] }[];
  order?: string;
  places?: number[];
};

export const NO_PARTS: FoodParts = { parts: [], order: null, places: [] };

export const have = (kept: FoodParts): Have =>
  kept.parts.length
    ? {
        v: 1,
        parts: kept.parts.map((part) => part?.print ?? null),
        order: kept.order,
      }
    : null;

/** What the database sent, or null when it is not what was agreed. */
export function readAnswer(text: string): FoodsAnswer | null {
  try {
    const answer = JSON.parse(text) as FoodsAnswer;
    return answer?.v === 1 &&
      Number.isInteger(answer.size) &&
      answer.size > 0 &&
      Array.isArray(answer.parts)
      ? answer
      : null;
  } catch {
    return null;
  }
}

export function takeParts(kept: FoodParts, answer: FoodsAnswer): FoodParts {
  const parts: (FoodPart | null)[] =
    kept.parts.length === answer.size
      ? [...kept.parts]
      : Array.from({ length: answer.size }, () => null);
  for (const { part, print, foods } of answer.parts)
    if (part >= 0 && part < parts.length) parts[part] = { print, foods };
  return answer.order && answer.places
    ? { parts, order: answer.order, places: answer.places }
    : { ...kept, parts };
}

/** The whole list in its order, or null while something of it is missing. Never half a list. */
export function listOf(kept: FoodParts): LabFood[] | null {
  if (!kept.parts.length || !kept.order) return null;
  const all: LabFood[] = [];
  for (const part of kept.parts) {
    if (!part) return null;
    for (const food of part.foods) all.push(food);
  }
  if (all.length !== kept.places.length) return null;
  // Ids are written in small letters and digits: sorted as text they stand as the database sorts them.
  all.sort((a, b) => (a.id < b.id ? -1 : 1));
  const list = new Array<LabFood>(all.length);
  for (let i = 0; i < all.length; i++) {
    const place = kept.places[i]!;
    if (!(place >= 0 && place < all.length) || list[place]) return null;
    list[place] = all[i]!;
  }
  return list;
}
