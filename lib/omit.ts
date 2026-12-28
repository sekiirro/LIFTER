/** A copy of `source` without the named keys. */
export function omit<T extends object, K extends keyof T>(
  source: T,
  ...keys: K[]
): Omit<T, K> {
  const copy: Partial<T> = { ...source };
  for (const key of keys) delete copy[key];
  return copy as Omit<T, K>;
}
