/**
 * What a page keeps in this browser for the person signed in: the food lists, copied form questions, the last searches
 * among programs. Everything stands under the person's own id. A browser can be shared, and a session can end without
 * anyone signing out, so three things hold: only the person who is here reads or writes, what others left goes when
 * somebody else opens such a page, and signing out takes everything along.
 */
export const LISTS = { db: 'lifter-nutrition-lab', store: 'catalogue' };
const KEPT = 'lifter.kept:';
/** Whose browser this is right now. Taken away when they sign out, in every tab at once. */
const HERE = 'lifter.kept-for';
/** Names from before anything was kept under a person. */
const OLD = ['fs-questions', 'lifter.wt.recent'];
/** Written by other pages, and only a convenience: clients a coach opened last (names), each under a person's id. */
const RECENT = 'lifter.tp.recent.';
/** The clients ticked in the list, in this tab. It does not say whose they are. */
const TICKED = 'clients:ticked';

/** Whom this tab opened for. A tab left open by someone who signed out does not become theirs again by itself. */
let opened: string | null = null;

const attempt = <T>(run: () => T): T | null => {
  try {
    return run();
  } catch {
    // Storage can be off, full or closed. The pages work without it, they only forget.
    return null;
  }
};

/** Ends when the browser has really let go of the lists. Never fails. */
function dropLists(goes: (key: string) => boolean): Promise<void> {
  return new Promise((resolve) => {
    const open = attempt(() => indexedDB.open(LISTS.db, 1));
    if (!open) return resolve();
    open.onupgradeneeded = () => open.result.createObjectStore(LISTS.store);
    open.onerror = open.onblocked = () => resolve();
    open.onsuccess = () => {
      const db = open.result;
      const end = () => {
        db.close();
        resolve();
      };
      const work = attempt(() => db.transaction(LISTS.store, 'readwrite'));
      if (!work) return end();
      work.oncomplete = work.onerror = work.onabort = end;
      const lists = work.objectStore(LISTS.store);
      const keys = lists.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) if (goes(String(key))) lists.delete(key);
      };
    };
  });
}

function dropNotes(goes: (person: string) => boolean) {
  const keys = attempt(() => Object.keys(window.localStorage)) ?? [];
  for (const key of keys)
    if (
      OLD.includes(key) ||
      (key.startsWith(KEPT) && goes(key.slice(KEPT.length).split(':')[0]!)) ||
      (key.startsWith(RECENT) && goes(key.slice(RECENT.length).split('.')[0]!))
    )
      attempt(() => window.localStorage.removeItem(key));
}

const dropTicked = () =>
  attempt(() => window.sessionStorage.removeItem(TICKED));

const under = (person: string) => `${person}:`;

/** True while this browser is still this person's: asked before every reading and every writing. */
export const stillFor = (person: string): boolean =>
  typeof window !== 'undefined' &&
  opened === person &&
  attempt(() => window.localStorage.getItem(HERE)) === person;

/**
 * When a page opens for somebody, before anything is read: the first time in a tab the browser becomes theirs, and what
 * anybody else left is removed.
 */
export function keptFor(person: string): void {
  if (typeof window === 'undefined' || !person) return;
  if (opened !== person) {
    opened = person;
    const before = attempt(() => window.localStorage.getItem(HERE));
    if (before && before !== person) dropTicked();
    attempt(() => window.localStorage.setItem(HERE, person));
    dropNotes((whose) => whose !== person);
    void dropLists((key) => !key.startsWith(under(person)));
  }
}

/** The name of a kept list. */
export const listKey = (person: string, name: string) => under(person) + name;

const noteKey = (person: string, name: string) => KEPT + under(person) + name;
export const readNote = (person: string, name: string): string | null =>
  stillFor(person)
    ? attempt(() => window.localStorage.getItem(noteKey(person, name)))
    : null;
export function writeNote(person: string, name: string, value: string) {
  if (stillFor(person))
    attempt(() => window.localStorage.setItem(noteKey(person, name), value));
}

/** At sign-out, whoever it was. One thing that cannot be removed never keeps the others, or the sign-out, waiting. */
export function forgetKept(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  opened = null;
  attempt(() => window.localStorage.removeItem(HERE));
  dropNotes(() => true);
  dropTicked();
  return dropLists(() => true);
}
