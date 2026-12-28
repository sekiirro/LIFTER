/* The Exercise Library does the finding; this only carries its answers over in the Lab's own shape. */
import type { CatalogueIndex, Confidence } from '../exercise-catalog/search';
import type { Equipment } from '../exercise-catalog/types';

export type Entry = { id: string; key: string; equip: string };
export type Hit<T extends Entry = Entry> = {
  entry: T;
  /** Words of the name the coach did not say. */ unsaid: string[];
};
export type Found<T extends Entry = Entry> = {
  hits: Hit<T>[];
  confidence: Confidence;
  /** Fits everything but one part of what was written. */
  near: { without: string; hits: Hit<T>[] } | null;
  /** Nothing has this word; the answers only spell something like it. */
  guess: string | null;
};
export type FindOptions = {
  prefer?: ReadonlySet<string>;
  recent?: ReadonlyMap<string, number>;
  limit?: number;
  skip?: ReadonlySet<string>;
};
export type Index<T extends Entry> = {
  catalogue: CatalogueIndex;
  byKey: ReadonlyMap<string, T>;
  byId: ReadonlyMap<string, T>;
};
export type Reason = ReturnType<
  CatalogueIndex['alternatives']
>[number]['reasons'][number];

export const buildIndex = <T extends Entry>(
  catalogue: CatalogueIndex,
  entries: readonly T[],
): Index<T> => ({
  catalogue,
  byKey: new Map(entries.map((e) => [e.key, e])),
  byId: new Map(entries.map((e) => [e.id, e])),
});

export function search<T extends Entry>(
  index: Index<T>,
  query: string,
  o: FindOptions = {},
): Found<T> {
  const recent =
    o.recent &&
    [...o.recent.keys()]
      .map((id) => index.byId.get(id)?.key)
      .filter((k): k is string => Boolean(k));
  const limit = o.limit ?? 8;
  const r = index.catalogue.search(query, {
    limit: limit + (o.skip?.size ?? 0),
    ...(o.prefer ? { prefer: [...o.prefer] as Equipment[] } : {}),
    ...(recent ? { recent } : {}),
  });
  const carry = (list: typeof r.matches): Hit<T>[] =>
    list
      .flatMap((m) => {
        const entry = index.byKey.get(m.exercise.key);
        return entry && !o.skip?.has(entry.id)
          ? [{ entry, unsaid: m.unsaid }]
          : [];
      })
      .slice(0, limit);
  const guess = r.matches.length
    ? (r.understood.find((u) => u.corrected)?.corrected ?? null)
    : null;
  return {
    hits: carry(r.matches),
    confidence: r.confidence,
    near: r.near
      ? { without: r.near.without, hits: carry(r.near.matches) }
      : null,
    guess,
  };
}

export function alternatives<T extends Entry>(
  index: Index<T>,
  id: string,
  o: FindOptions = {},
): { entry: T; reasons: Reason[] }[] {
  const key = index.byId.get(id)?.key;
  const e = key ? index.catalogue.get(key) : null;
  if (!e) return [];
  const limit = o.limit ?? 6;
  return index.catalogue
    .alternatives(e, {
      limit: limit + (o.skip?.size ?? 0),
      ...(o.prefer ? { prefer: [...o.prefer] as Equipment[] } : {}),
    })
    .flatMap((a) => {
      const entry = index.byKey.get(a.exercise.key);
      return entry && !o.skip?.has(entry.id)
        ? [{ entry, reasons: a.reasons }]
        : [];
    })
    .slice(0, limit);
}
