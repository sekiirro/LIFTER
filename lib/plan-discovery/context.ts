/** What the parser needs to know about a library: the foods in it, by any word a coach may use. */
import { words } from '../nutrition-lab/text';
import type { PlanEntry } from './types';

const cache = new WeakMap<readonly PlanEntry[], ReadonlyMap<string, string>>();

export function foodWordsOf(
  entries: readonly PlanEntry[],
): ReadonlyMap<string, string> {
  let known = cache.get(entries);
  if (known) return known;
  const map = new Map<string, string>();
  const seen = new Set<string>();
  for (const entry of entries)
    for (const version of entry.versions)
      for (const food of version.foods) {
        if (seen.has(food.id)) continue;
        seen.add(food.id);
        for (const name of [
          food.ar,
          food.en,
          food.short.ar,
          ...(food.words ?? []),
        ]) {
          const parts = words(name);
          // The first word names the food ("فراخ"), the pair narrows it ("فراخ وراك").
          if (parts[0] && parts[0].length >= 2) map.set(parts[0], parts[0]);
          if (parts.length > 1)
            map.set(`${parts[0]} ${parts[1]}`, `${parts[0]} ${parts[1]}`);
          if (/[a-z]/.test(name))
            for (const part of parts) if (part.length >= 4) map.set(part, part);
        }
      }
  known = map;
  cache.set(entries, known);
  return known;
}
