/**
 * Unsaved work, kept in this browser so that a lost connection or a closed tab takes nothing away, and readable only by
 * the person who wrote it, while they may still work there. Each copy is encrypted. The key is made by the server for one
 * person and one place, and lives in this tab's memory only. Without a key nothing is written: never a readable copy.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import {
  arrive,
  attempt,
  DRAFT,
  stillHere,
  watch,
  whenLeaving,
  type Standing,
} from './here';

export type DraftPlace =
  | {
      kind: 'nutrition_plan' | 'workout_plan';
      workspace: string;
      client: string;
    }
  | { kind: 'nutrition_template' | 'workout_template'; workspace: string }
  | { kind: 'release' | 'tour' };

const NONCE = 24;
const encoder = new TextEncoder();
const toText = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
const toBytes = (text: string) =>
  Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

/** `where` is the full name it is stored under: person, kind, place, item and writer. A copy put elsewhere does not open. */
export function lock(key: Uint8Array, where: string, at: number, text: string) {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
  const shut = xchacha20poly1305(
    key,
    nonce,
    encoder.encode(`${where}|${at}`),
  ).encrypt(encoder.encode(text));
  const whole = new Uint8Array(NONCE + shut.length);
  whole.set(nonce);
  whole.set(shut, NONCE);
  return `${at}.${toText(whole)}`;
}
/** Null for anything changed, cut, swapped or made with another key. */
export function unlock(
  key: Uint8Array,
  where: string,
  value: string,
): string | null {
  return attempt(() => {
    const dot = value.indexOf('.');
    const at = Number(value.slice(0, dot));
    const whole = toBytes(value.slice(dot + 1));
    return new TextDecoder('utf-8', { fatal: true }).decode(
      xchacha20poly1305(
        key,
        whole.subarray(0, NONCE),
        encoder.encode(`${where}|${at}`),
      ).decrypt(whole.subarray(NONCE)),
    );
  });
}

type Answer = Uint8Array | 'refused' | null;
/** By POST: the answer is in no address, no page and no cache. */
async function askKey(place: DraftPlace): Promise<Answer> {
  try {
    const reply = await fetch('/api/draft-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(place),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (reply.redirected || reply.status === 403) return 'refused';
    if (!reply.ok) return null;
    const { key } = (await reply.json()) as { key?: unknown };
    const bytes = typeof key === 'string' ? toBytes(key) : null;
    return bytes?.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export type Shelf = ReturnType<typeof openShelf>;
const AGAIN = [2_000, 8_000, 30_000];

export function openShelf(
  person: string,
  place: DraftPlace,
  ask: (place: DraftPlace) => Promise<Answer> = askKey,
) {
  const scope =
    'client' in place
      ? place.client
      : 'workspace' in place
        ? place.workspace
        : '-';
  const base = `${DRAFT}${person}:${place.kind}:${scope}:`;
  /** This opening of this page. Two tabs never write over, or remove, each other's copy. */
  const writer = crypto.randomUUID();
  const of = (id: string) => `${base}${encodeURIComponent(id)}:`;
  const mine = (id: string) => of(id) + writer;
  const inStore = (start: string) =>
    (attempt(() => Object.keys(window.localStorage)) ?? []).filter((name) =>
      name.startsWith(start),
    );

  let key: Uint8Array | null = null;
  let closed = !arrive(person);
  let refused = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Not in the browser's storage: the key is still on its way, or there was no room. */
  const loose = new Map<string, string>();
  const written = new Set<string>();
  /** Copies of an earlier visit that this page brought back: they go together with its own. */
  const taken = new Map<string, Set<string>>();
  const heard = new Set<() => void>();

  const put = (id: string, text: string): boolean => {
    if (closed || !key || !stillHere()) return false;
    const name = mine(id);
    const done =
      attempt(() => {
        window.localStorage.setItem(name, lock(key!, name, Date.now(), text));
        return true;
      }) ?? false;
    if (!done) return false;
    written.add(id);
    // What was brought back is in the new copy.
    for (const old of taken.get(id) ?? [])
      attempt(() => window.localStorage.removeItem(old));
    taken.delete(id);
    return true;
  };
  const settle = () => {
    for (const [id, text] of [...loose]) if (put(id, text)) loose.delete(id);
  };

  let tell: (open: boolean) => void = () => undefined;
  const opened = new Promise<boolean>((resolve) => (tell = resolve));
  let tries = 0;
  const fetchKey = async () => {
    clearTimeout(timer);
    if (closed || key || refused) return;
    const got = await ask(place);
    if (closed) {
      if (got instanceof Uint8Array) got.fill(0);
      return;
    }
    if (got === 'refused') {
      refused = true;
      tell(false);
    } else if (got) {
      key = got;
      settle();
      tell(true);
    } else timer = setTimeout(fetchKey, AGAIN[Math.min(tries++, 2)]);
    heard.forEach((run) => run());
  };
  const online = () => void fetchKey();
  if (closed) tell(false);
  else {
    window.addEventListener('online', online);
    void fetchKey();
  }

  const standing = (): Standing => {
    settle();
    if (loose.size) return 'lost';
    // Another opening of the page may have taken a copy over since.
    return [...written].some(
      (id) => attempt(() => window.localStorage.getItem(mine(id))) !== null,
    )
      ? 'kept'
      : null;
  };
  const forgetKey = () => {
    closed = true;
    clearTimeout(timer);
    key?.fill(0);
    key = null;
    loose.clear();
    tell(false);
  };
  const unwatch = watch(standing);
  const unleave = whenLeaving(forgetKey);

  return {
    /** Something kept here, for one item or for any. It says nothing about whether it can be opened. */
    waits: (id?: string) =>
      !closed && inStore(id === undefined ? base : of(id)).length > 0,
    /** Resolves when the key is here or will not come. With `ms` the page goes on without it after that long. */
    ready: (ms?: number) =>
      ms === undefined
        ? opened
        : Promise.race([
            opened,
            new Promise<boolean>((resolve) => setTimeout(resolve, ms, false)),
          ]),
    ids: () => [
      ...new Set(
        inStore(base).map((name) =>
          decodeURIComponent(name.slice(base.length).split(':')[0]!),
        ),
      ),
    ],
    /** The newest copy that opens, or null. */
    read<T>(id: string): T | null {
      if (closed || !key || !stillHere()) return null;
      const all = inStore(of(id))
        .map((name) => ({
          name,
          value: attempt(() => window.localStorage.getItem(name)) ?? '',
        }))
        .sort((a, b) => parseInt(b.value, 10) - parseInt(a.value, 10));
      for (const { name, value } of all) {
        const text = unlock(key, name, value);
        const said =
          text === null ? null : attempt(() => JSON.parse(text) as T);
        if (said === null) continue;
        if (name !== mine(id))
          taken.set(id, (taken.get(id) ?? new Set()).add(name));
        return said;
      }
      return null;
    },
    /** True when a copy only this person can open is in the browser now. */
    write(id: string, value: unknown): boolean {
      if (closed) return false;
      const text = JSON.stringify(value);
      if (put(id, text)) {
        loose.delete(id);
        return true;
      }
      loose.set(id, text);
      return false;
    },
    drop(id: string) {
      loose.delete(id);
      written.delete(id);
      if (closed) return;
      for (const name of [mine(id), ...(taken.get(id) ?? [])])
        attempt(() => window.localStorage.removeItem(name));
      taken.delete(id);
    },
    standing,
    /** Whether a copy can be made here now. What a page says about "this device" follows this. */
    able: () => key !== null && loose.size === 0,
    /** The server said no: this person may not work here. */
    denied: () => refused,
    onChange(run: () => void) {
      heard.add(run);
      return () => void heard.delete(run);
    },
    /** The page closes. What is written stays. */
    close() {
      settle();
      forgetKey();
      window.removeEventListener('online', online);
      heard.clear();
      unwatch();
      unleave();
    },
  };
}
