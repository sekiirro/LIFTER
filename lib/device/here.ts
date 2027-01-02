/**
 * Whose browser this is, for work that is not saved yet. Small, and without the encryption: every signed-in page loads it.
 * A browser can be shared, a session can end without a sign-out, and a tab can stay open behind somebody else's. So a tab
 * belongs to the person it opened for, and stops the moment that is no longer who is here.
 */
export const DRAFT = 'lifter.draft:v1:';
/** Who is signed in, for every tab of this browser. After a sign-out it says so. */
const HERE = 'lifter.drafts.here';
const NOBODY = '-';
/** Whom this tab was used by last. */
const TAB = 'lifter.drafts.tab';
const CHANNEL = 'lifter.drafts';

/** Older copies anyone could read. The first group says whose they are, the second does not. */
const OLD_OWN = ['lifter.nx.backup.', 'lifter.ec.kept.', 'lifter.ec.template.'];
const OLD_NOBODY = ['lifter:releases:kept', 'lifter.tours.unsent'];
/** In this tab only. The first two stand under a person's id, the others do not. */
const NOTES = 'clients:drafts:';
const CALC = 'lifter.nx.calc.';
const HELD = 'lifter.workspaces.held';
const PENDING_NOTES = 'lifter-client-notes-pending-create:v1:';

export const attempt = <T>(run: () => T): T | null => {
  try {
    return run();
  } catch {
    // Storage can be off, full or closed. The pages work without it.
    return null;
  }
};
const names = (store: Storage) => attempt(() => Object.keys(store)) ?? [];

let person: string | null = null;
/** No room to write down who is here. Then the tab goes on by itself, and no copy is kept either. */
let unmarked = false;
let gone = false;
let listening = false;
/** Everything that holds a key or words of this person in memory. */
const closers = new Set<() => void>();
export type Standing = 'kept' | 'lost' | null;
/** Asked before a sign-out: is something unsaved here, and does a safe copy of it exist? */
const watchers = new Set<() => Standing>();

export const whenLeaving = (close: () => void) => {
  closers.add(close);
  return () => void closers.delete(close);
};
export const watch = (ask: () => Standing) => {
  watchers.add(ask);
  return () => void watchers.delete(ask);
};

/** Whether this person is still the one here, after something that took a while. */
export const isHere = (id: string) => person === id && stillHere();

const here = () => attempt(() => window.localStorage.getItem(HERE));
/** False once somebody else is signed in, or nobody. Then nothing of this tab may be kept or saved any more. */
export function stillHere(): boolean {
  if (gone) return false;
  if (!person || unmarked) return true;
  const now = here();
  // Cleared by the browser or its owner, not by a sign-out: work goes on.
  if (now === null) attempt(() => window.localStorage.setItem(HERE, person!));
  return now === null || now === person;
}

const closeAll = () => {
  for (const close of [...closers]) attempt(close);
  closers.clear();
};
/** This tab is no longer theirs: it forgets, and leaves the page without asking to stay. */
function lost() {
  if (gone || !person) return;
  gone = true;
  closeAll();
  dropTab(() => true, true);
  window.addEventListener(
    'beforeunload',
    (event) => event.stopImmediatePropagation(),
    { capture: true },
  );
  // The server says what the person who is here now may see, or shows the sign-in page.
  window.location.replace('/');
}

/** `rest`: also what does not say whose it is. */
function dropTab(whose: (id: string) => boolean, rest: boolean) {
  for (const key of names(window.sessionStorage))
    if (
      (key.startsWith(NOTES) && whose(key.slice(NOTES.length))) ||
      (key.startsWith(CALC) && whose(key.slice(CALC.length).split('.')[0]!)) ||
      ((key === HELD || key.startsWith(PENDING_NOTES)) && rest)
    )
      attempt(() => window.sessionStorage.removeItem(key));
}
const ownerOfOld = (key: string) => {
  const start = OLD_OWN.find((name) => key.startsWith(name));
  return start ? key.slice(start.length).split('.')[0]! : null;
};
export const oldCopiesOf = (id: string) =>
  names(window.localStorage).filter((key) => ownerOfOld(key) === id);
/** What anyone could read, of everybody `whose` answers for. */
function dropOld(whose: (id: string) => boolean) {
  for (const key of names(window.localStorage)) {
    const owner = ownerOfOld(key);
    if (OLD_NOBODY.includes(key) || (owner !== null && whose(owner)))
      attempt(() => window.localStorage.removeItem(key));
  }
}

/** Says it to the other tabs directly too: a browser that stores nothing sends no word of a change. */
const me = Math.random().toString(36).slice(2);
const tellTabs = (news: { left: string } | { came: string }) =>
  attempt(() => {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ ...news, from: me });
    channel.close();
  });

/** Another tab asks whether a sign-out would lose something here. */
function answer(channel: BroadcastChannel, id: unknown) {
  const standing = standingHere();
  if (standing) channel.postMessage({ answer: id, standing });
}
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('storage', (event) => {
    if ((event.key === HERE || event.key === null) && !stillHere()) lost();
  });
  // A page the browser kept aside comes back as it was, without having heard of anything.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && !stillHere()) lost();
  });
  attempt(() => {
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = ({ data }) => {
      if (!person || !data || data.from === me) return;
      if (data.ask && data.who === person) answer(channel, data.ask);
      if (data.left === person || (data.came && data.came !== person)) lost();
    };
  });
}

/** A signed-in page opened for this person. Says whether the tab is theirs. */
export function arrive(id: string): boolean {
  if (typeof window === 'undefined' || !id || gone) return false;
  listen();
  if (person === id) {
    if (stillHere()) return true;
    lost();
    return false;
  }
  if (person) closeAll();
  const before = here();
  const tab = attempt(() => window.sessionStorage.getItem(TAB));
  person = id;
  attempt(() => window.localStorage.setItem(HERE, id));
  unmarked = here() !== id;
  attempt(() => window.sessionStorage.setItem(TAB, id));
  dropTab(
    (whose) => whose !== id,
    tab ? tab !== id : before !== null && before !== id && before !== NOBODY,
  );
  dropOld((whose) => whose !== id);
  tellTabs({ came: id });
  return true;
}

/** After a sign-out that really happened: keys, readable copies and what stands in the tab go. Encrypted work stays. */
export function depart() {
  if (typeof window === 'undefined') return;
  closeAll();
  if (person) tellTabs({ left: person });
  person = null;
  attempt(() => window.localStorage.setItem(HERE, NOBODY));
  attempt(() => window.sessionStorage.removeItem(TAB));
  dropTab(() => true, true);
  dropOld(() => true);
}

/** Put on the question a sign-out asks the editors, which otherwise is the one the browser asks before leaving a page. */
const SIGN_OUT = 'lifterSignOut';
export const isSignOut = (event: Event) => SIGN_OUT in event;

const written = () =>
  names(window.sessionStorage).some((key) => {
    if (!key.startsWith(NOTES)) return false;
    const kept = attempt(
      () => JSON.parse(window.sessionStorage.getItem(key) ?? '{}') as unknown,
    );
    return (
      !!kept &&
      Object.values(kept as object).some(
        (text) => typeof text === 'string' && text.trim() !== '',
      )
    );
  });
function standingHere(): Standing {
  const ask = Object.assign(new Event('beforeunload', { cancelable: true }), {
    [SIGN_OUT]: true,
  });
  window.dispatchEvent(ask);
  if (ask.defaultPrevented || written()) return 'lost';
  const all = [...watchers].map((one) => attempt(one) ?? null);
  return all.includes('lost') ? 'lost' : all.includes('kept') ? 'kept' : null;
}

/** What a sign-out would do to unsaved work, in this tab and in the others that answer in time. */
export async function beforeSignOut(wait = 250): Promise<Standing> {
  const mine = standingHere();
  if (mine === 'lost') return mine;
  const others = await new Promise<Standing>((resolve) => {
    const channel = attempt(() => new BroadcastChannel(CHANNEL));
    if (!channel || !person) return resolve(null);
    const id = Math.random().toString(36).slice(2);
    let heard: Standing = null;
    const end = () => {
      clearTimeout(timer);
      channel.close();
      resolve(heard);
    };
    const timer = setTimeout(end, wait);
    channel.onmessage = ({ data }) => {
      if (data?.answer !== id) return;
      heard = data.standing === 'lost' ? 'lost' : (heard ?? 'kept');
      if (heard === 'lost') end();
    };
    channel.postMessage({ ask: id, who: person });
  });
  return others ?? mine;
}
