/** Stands in for the server and for the page's memory in the sample: who was settled, and where the reader stood. */
export type Stood = { key: string; id: string; name: string; at: number };
type Kept = { done: Set<string>; stood: Stood | null };
const all = new Map<string, Kept>();
export function kept(ws: string): Kept {
  const had = all.get(ws);
  if (had) return had;
  const made: Kept = { done: new Set(), stood: null };
  if (typeof window !== 'undefined') all.set(ws, made);
  return made;
}
