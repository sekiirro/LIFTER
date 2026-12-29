/**
 * Once: copies written before they were encrypted, by the person who is here. They are encrypted, and the readable ones
 * go. A place they may no longer work in, or that is gone, has nothing to give back: that copy goes too.
 */
import { openShelf, type DraftPlace } from './drafts';
import { attempt, isHere, oldCopiesOf } from './here';

type Found = { place: DraftPlace; id: string };
/** Null: not theirs any more. Undefined: nobody answered, so it is asked again next time. */
async function placeOf(
  person: string,
  key: string,
): Promise<Found | null | undefined> {
  if (key.startsWith('lifter.ec.template.')) {
    const [, workspace, id] = key
      .slice('lifter.ec.template.'.length)
      .split('.');
    return workspace && id
      ? { place: { kind: 'workout_template', workspace }, id }
      : null;
  }
  const nutrition = key.startsWith('lifter.nx.backup.');
  const rest = key.slice(
    (nutrition ? 'lifter.nx.backup.' : 'lifter.ec.kept.').length +
      person.length +
      1,
  );
  if (nutrition && rest.startsWith('new.'))
    return {
      place: { kind: 'nutrition_template', workspace: rest.slice(4) },
      id: 'new',
    };
  try {
    const reply = await fetch('/api/draft-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: nutrition ? 'nutrition' : 'workout',
        item: rest,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (reply.status === 403) return null;
    if (!reply.ok || reply.redirected) return undefined;
    const { place } = (await reply.json()) as {
      place: { kind: string; workspace: string; client: string | null };
    };
    return {
      id: rest,
      place: (place.client
        ? place
        : { kind: place.kind, workspace: place.workspace }) as DraftPlace,
    };
  } catch {
    return undefined;
  }
}

export async function protectOldCopies(person: string) {
  for (const key of oldCopiesOf(person)) {
    const text = attempt(() => window.localStorage.getItem(key));
    const value = text ? attempt(() => JSON.parse(text) as unknown) : null;
    const found = value ? await placeOf(person, key) : null;
    // Signed out while it was asked: what is readable is gone already, and the browser is somebody else's.
    if (!isHere(person)) return;
    if (found === undefined) continue;
    if (found) {
      const shelf = openShelf(person, found.place);
      const open = await shelf.ready(12_000);
      // Written again meanwhile by a tab with the page of before: the next load takes that one.
      const same = attempt(() => window.localStorage.getItem(key)) === text;
      // An encrypted copy of the same thing is always newer than a readable one.
      const safe =
        open && same && (shelf.waits(found.id) || shelf.write(found.id, value));
      const denied = !open && shelf.denied();
      shelf.close();
      if (!safe && !denied) continue;
    }
    attempt(() => window.localStorage.removeItem(key));
  }
}
