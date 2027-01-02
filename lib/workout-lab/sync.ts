/*
 * What the lab shows against what the server last confirmed. One write at a time, the newest state wins, and nothing is
 * dropped: a write that failed is tried again, and one the server refused because the plan changed somewhere else is
 * never forced over it. A plan written here first gets its place on the server with its first content.
 */
import type { Id } from './types';

export type Page = {
  id: Id;
  name: string;
  archived: boolean;
  /** The stored document, as text. */ document: string;
  /** Nothing in it yet. */ blank: boolean;
};
export type Reply = { status: string; version?: number; planId?: string };
export type SyncApi = {
  save(input: {
    planId: Id;
    version: number;
    document: unknown;
    key: string;
  }): Promise<Reply>;
  label(input: {
    planId: Id;
    title: string;
    position: number | null;
    archived: boolean;
    removed: boolean;
  }): Promise<Reply>;
  create(input: {
    title: string;
    document: unknown;
    key: string;
  }): Promise<Reply>;
};
/** saved: all of it is on the server. offline: it waits for a connection. failed: the server did not take it, and it is
 *  tried again. stale: the plan was changed somewhere else since it was opened. refused: this person may not write. */
export type SaveState =
  'saved' | 'saving' | 'offline' | 'failed' | 'stale' | 'refused';

type Label = { title: string; archived: boolean; removed: boolean };
type Known = {
  version: number;
  document: string;
  label: Label;
  position: number | null;
  stale?: boolean;
  /** The text that waits on this device while the plan is stale. */ held?: string;
  refused?: boolean;
  try?: { document: string; key: string };
};

export type Sync = ReturnType<typeof createSync>;
export function createSync(
  api: SyncApi,
  on: {
    state(state: SaveState): void;
    created(local: Id, real: Id): void;
    pages(): Page[];
    online?: () => boolean;
    /** What may not be sent, because the plan was changed somewhere else, is kept beside it. False when it could not be. */
    hold?(input: {
      planId: Id;
      version: number;
      document: string;
      key: string;
    }): boolean;
  },
  {
    delay = 700,
    again = [4000, 10000, 30000],
    uuid = () => crypto.randomUUID() as string,
  } = {},
) {
  const known = new Map<Id, Known>(),
    born = new Map<Id, string>();
  /** Plans made here, by the name they had before the server gave them one. */
  const real = new Map<Id, Id>();
  let timer: ReturnType<typeof setTimeout> | undefined,
    queue: Promise<unknown> = Promise.resolve(),
    misses = 0,
    dirty = false,
    closed = false;

  /** `sent` is a write whose answer never came, such as one on its way when the page closed. Sent again with its own key
   *  it counts once, whether or not the first one arrived. */
  const track = (
    p: Page,
    version: number,
    position: number | null = null,
    sent?: { document: string; key: string },
    /** Written here on an older version than the server has now: `version` is the one it was written on. */
    behind = false,
  ) =>
    known.set(p.id, {
      version,
      document: p.document,
      label: { title: p.name, archived: p.archived, removed: false },
      position,
      ...(sent ? { try: sent } : {}),
      ...(behind ? { stale: true, held: sent?.document } : {}),
    });
  const hold = (id: Id, k: Known, document: string) => {
    if (k.held === document) return;
    const key = k.try?.document === document ? k.try.key : uuid();
    k.try = { document, key };
    if (on.hold?.({ planId: id, version: k.version, document, key }))
      k.held = document;
  };
  const same = (a: Label, b: Label) =>
    a.title === b.title && a.archived === b.archived && a.removed === b.removed;

  /** 'ok' when the server has it, otherwise why not. */
  async function one(p: Page): Promise<SaveState | null> {
    let k = known.get(p.id);
    if (!k) {
      if (p.blank && !p.name) return null;
      on.state('saving');
      const key = born.get(p.id) ?? uuid();
      born.set(p.id, key);
      const made = await api.create({
        title: p.name,
        document: JSON.parse(p.document),
        key,
      });
      if (made.status !== 'ok' || !made.planId)
        return made.status === 'not_permitted' ? 'refused' : 'failed';
      born.delete(p.id);
      real.set(p.id, made.planId);
      k = {
        version: made.version ?? 1,
        document: p.document,
        label: { title: p.name, archived: false, removed: false },
        position: null,
      };
      known.set(made.planId, k);
      on.created(p.id, made.planId);
      p = { ...p, id: made.planId };
    }
    if (k.stale) {
      hold(p.id, k, p.document);
      return 'stale';
    }
    if (k.refused) return 'refused';
    const label = { title: p.name, archived: p.archived, removed: false };
    if (!same(label, k.label)) {
      on.state('saving');
      const r = await api.label({
        planId: p.id,
        position: k.position,
        ...label,
      });
      if (r.status !== 'ok')
        return r.status === 'not_permitted' ? 'refused' : 'failed';
      k.label = label;
    }
    if (p.document === k.document) return null;
    on.state('saving');
    /* The same text again keeps its key, so an answer lost on the way is not a second write. */
    const key = k.try?.document === p.document ? k.try.key : uuid();
    k.try = { document: p.document, key };
    const r = await api.save({
      planId: p.id,
      version: k.version,
      document: JSON.parse(p.document),
      key,
    });
    if (r.status === 'ok' && r.version !== undefined) {
      k.version = r.version;
      k.document = p.document;
      delete k.try;
      return null;
    }
    if (r.status === 'stale_version') {
      k.stale = true;
      hold(p.id, k, p.document);
      return 'stale';
    }
    if (r.status === 'not_permitted') {
      k.refused = true;
      return 'refused';
    }
    return 'failed';
  }
  async function run(): Promise<boolean> {
    clearTimeout(timer);
    dirty = false;
    let worst: SaveState | null = null;
    const rank = (s: SaveState | null) =>
      ['saved', 'saving', 'offline', 'failed', 'refused', 'stale'].indexOf(
        s ?? 'saved',
      );
    try {
      const pages = on.pages();
      for (const p of pages) {
        const s = await one(p);
        if (rank(s) > rank(worst)) worst = s;
      }
      const here = new Set(on.pages().map((p) => p.id));
      for (const [id, k] of known) {
        if (here.has(id) || k.label.removed) continue;
        on.state('saving');
        const label = { ...k.label, removed: true };
        const r = await api.label({
          planId: id,
          position: k.position,
          ...label,
        });
        if (r.status === 'ok') k.label = label;
        else if (rank('failed') > rank(worst)) worst = 'failed';
      }
    } catch {
      worst = 'failed';
    }
    if (closed) return worst === null;
    if (worst === 'failed' && on.online?.() === false) worst = 'offline';
    if (worst === 'failed' || worst === 'offline') {
      dirty = true;
      timer = setTimeout(
        () => void flush(),
        again[Math.min(misses++, again.length - 1)],
      );
    } else if (worst === null) misses = 0;
    if (worst) on.state(worst);
    else if (!dirty) on.state('saved');
    return worst === null;
  }
  const flush = (): Promise<boolean> => {
    const next = queue.then(run, run);
    queue = next;
    return next;
  };
  return {
    track,
    flush,
    /** When everything asked for so far has been tried. */
    flushed: () =>
      queue.then(
        () => undefined,
        () => undefined,
      ),
    changed() {
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    /** Published, so the server has moved on by itself. */
    version: (id: Id) => known.get(real.get(id) ?? id)?.version,
    realOf: (id: Id) => real.get(id) ?? id,
    /** What the server does not have, as it would be sent. Null when some of it could not be sent again later. */
    unsent():
      { planId: Id; version: number; document: string; key: string }[] | null {
      const list = [];
      for (const p of on.pages()) {
        const id = real.get(p.id) ?? p.id,
          k = known.get(id);
        if (!k) {
          if (p.blank && !p.name) continue;
          return null;
        }
        if (p.document === k.document) continue;
        // Not theirs to write: coming back would not bring it back.
        if (k.refused) return null;
        const key = k.try?.document === p.document ? k.try.key : uuid();
        k.try = { document: p.document, key };
        list.push({
          planId: id,
          version: k.version,
          document: p.document,
          key,
        });
      }
      return list;
    },
    isDirty: () =>
      dirty ||
      [...known.values()].some(
        (k) => k.stale && k.try && k.held !== k.try.document,
      ),
    isStale: (id: Id) => Boolean(known.get(id)?.stale),
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
