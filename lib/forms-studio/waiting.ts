import type { Entry } from './review';

/**
 * Whom to start with: the clients who have waited longest for somebody to read them, one reply each. The day decides and
 * nothing else, so standing first says nothing of what was written.
 */
export function longestWaiting(
  entries: readonly Entry[],
  most: number,
): Entry[] {
  const before = (a: Entry, b: Entry) =>
    (a.answeredOn ?? '').localeCompare(b.answeredOn ?? '') ||
    a.id.localeCompare(b.id);
  const first = new Map<string, Entry>();
  for (const e of entries) {
    if (e.state !== 'new' || !e.answeredOn) continue;
    const had = first.get(e.clientId);
    if (!had || before(e, had) < 0) first.set(e.clientId, e);
  }
  return [...first.values()].sort(before).slice(0, most);
}
