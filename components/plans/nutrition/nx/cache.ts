/**
 * The food list on this device. Foods typed by a team are offered to that team only, so a list belongs to one person: see
 * lib/device/kept. It is the same list for all their gyms, in the Lab, in templates and in the Food Library.
 *
 * It is kept in parts. Opening reads what is here; asking for news brings only parts that changed, a few hundred foods at
 * a time, and each piece is kept as it comes: a first load that was cut off goes on where it stopped.
 */
import { LISTS, listKey, stillFor } from '../../../../lib/device/kept';
import {
  have,
  listOf,
  NO_PARTS,
  readAnswer,
  takeParts,
  type FoodPart,
  type FoodParts,
  type Have,
} from '../../../../lib/nutrition-lab/food-parts';
import type { LabFood } from '../../../../lib/nutrition-lab/types';

type Head = {
  prints: (string | null)[];
  order: string | null;
  places: number[];
};
const HEAD = 'foods';
const partKey = (person: string, part: number) =>
  listKey(person, `${HEAD}:${part}`);

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(LISTS.db, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(LISTS.store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
const got = <T>(request: IDBRequest): Promise<T | undefined> =>
  new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => resolve(undefined);
  });

/** What this device has for this person. Each part is taken out on its own, so a long list never holds the page up. */
export async function readFoods(person: string): Promise<FoodParts> {
  if (!stillFor(person)) return NO_PARTS;
  const db = await open();
  if (!db) return NO_PARTS;
  try {
    const store = () => db.transaction(LISTS.store).objectStore(LISTS.store);
    const head = await got<Head>(store().get(listKey(person, HEAD)));
    if (!Array.isArray(head?.prints) || !Array.isArray(head.places))
      return NO_PARTS;
    const parts = await Promise.all(
      head.prints.map(async (print, i) => {
        const part = await got<FoodPart>(store().get(partKey(person, i)));
        // Written by another tab in between, or cut off: asked for again.
        return print !== null &&
          part?.print === print &&
          Array.isArray(part.foods)
          ? part
          : null;
      }),
    );
    return { parts, order: head.order, places: head.places };
  } catch {
    return NO_PARTS;
  } finally {
    db.close();
  }
}

async function writeFoods(
  person: string,
  kept: FoodParts,
  changed: readonly number[],
) {
  const db = await open();
  if (!db) return;
  try {
    const tx = db.transaction(LISTS.store, 'readwrite');
    const store = tx.objectStore(LISTS.store);
    const done = new Promise<void>((resolve) => {
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
    // Asked at the last moment: this person may have signed out in another tab while the foods were on their way.
    if (stillFor(person)) {
      const head: Head = {
        prints: kept.parts.map((part) => part?.print ?? null),
        order: kept.order,
        places: kept.places,
      };
      store.put(head, listKey(person, HEAD));
      for (const i of changed)
        if (kept.parts[i]) store.put(kept.parts[i], partKey(person, i));
      // Parts beyond the list, and lists from before there were parts.
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) {
          const name = String(key);
          if (!name.startsWith(listKey(person, ''))) continue;
          const part = /:foods:(\d+)$/.exec(name);
          if (
            part
              ? Number(part[1]) >= kept.parts.length
              : name !== listKey(person, HEAD)
          )
            store.delete(key);
        }
      };
    }
    await done;
  } catch {
    // A full or closed storage only means that the list is asked for again.
  } finally {
    db.close();
  }
}

export type News =
  { status: 'same' | 'failed' } | { status: 'new'; foods: LabFood[] };

/**
 * What changed since `kept`. `first` is an answer that is already on its way with other things. Nothing is handed out until
 * the list is whole. When everything is here and still makes no list, what this device kept is spoiled: the fingerprints
 * would say "nothing changed" for ever, so it is forgotten and asked for once more from the beginning.
 */
export async function foodNews(
  person: string,
  kept: FoodParts,
  first: string,
  more: (have: Have) => Promise<string | null>,
): Promise<News> {
  let now = kept;
  let text: string | null = first;
  let changed = false;
  let afresh = false;
  // Far more pieces than any list has: a list that changes all the time must come to an end too.
  for (let piece = 0; piece < 60; piece++) {
    const answer = text === null ? null : readAnswer(text);
    if (!answer) return { status: 'failed' };
    if (
      answer.parts.length ||
      answer.order ||
      answer.size !== now.parts.length
    ) {
      now = takeParts(now, answer);
      changed = true;
      await writeFoods(
        person,
        now,
        answer.parts.map(({ part }) => part),
      );
    }
    if (!answer.more) {
      const foods = listOf(now);
      if (foods) return changed ? { status: 'new', foods } : { status: 'same' };
      if (afresh) return { status: 'failed' };
      afresh = true;
      now = NO_PARTS;
    }
    text = await more(have(now)).catch(() => null);
  }
  return { status: 'failed' };
}
