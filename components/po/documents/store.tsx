'use client';

/**
 * The draft of a workspace's books. Every change is kept here at once and saved by itself a moment later; publishing is the
 * only act. A save that fails or that somebody else overtook never loses what is on the screen.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  DocumentConfig,
  DocumentDesignId,
  DocumentKind,
  DocumentSlotConfig,
} from '../../../lib/documents/types';
import {
  DEFAULT_DOCUMENT_CONFIG,
  onCurrentEdition,
} from '../../../lib/documents/validation';
import type {
  AddAnswer,
  BooksPort,
  BooksReading,
  NewPage,
  OwnDesign,
} from './port';

export const KINDS: readonly DocumentKind[] = ['nutrition', 'workout'];
const slotKey = (s: DocumentSlotConfig) =>
  `${s.edition ?? 1}|${s.templateId}|${s.colorMode}|${s.accentColor?.toUpperCase() ?? ''}|${s.artwork ?? ''}`;
const keyOf = (c: DocumentConfig) =>
  [
    slotKey(c.nutrition),
    slotKey(c.workout),
    c.useWorkspaceLogo,
    c.showCover,
    c.localeMode,
  ].join('/');
export const sameBooks = (a: DocumentConfig, b: DocumentConfig) =>
  keyOf(a) === keyOf(b);

/** What a publication would change for clients, one line each. */
export type Difference =
  | { what: 'artwork' }
  | {
      what: 'design' | 'colour';
      kind: DocumentKind;
      from: DocumentSlotConfig;
      to: DocumentSlotConfig;
    }
  | { what: 'logo' | 'cover'; to: boolean }
  | {
      what: 'lang';
      from: DocumentConfig['localeMode'];
      to: DocumentConfig['localeMode'];
    };
export function differences(
  live: DocumentConfig,
  draft: DocumentConfig,
): Difference[] {
  const out: Difference[] = [];
  if (KINDS.some((k) => (live[k].edition ?? 1) !== (draft[k].edition ?? 1)))
    out.push({ what: 'artwork' });
  for (const kind of KINDS) {
    const [from, to] = [live[kind], draft[kind]];
    if (from.templateId !== to.templateId || from.artwork !== to.artwork)
      out.push({ what: 'design', kind, from, to });
    /* An own design has its colours in it: there is none to change. */
    if (from.templateId === 'own' || to.templateId === 'own') continue;
    if (
      from.colorMode !== to.colorMode ||
      from.accentColor?.toUpperCase() !== to.accentColor?.toUpperCase()
    )
      out.push({ what: 'colour', kind, from, to });
  }
  if (live.useWorkspaceLogo !== draft.useWorkspaceLogo)
    out.push({ what: 'logo', to: draft.useWorkspaceLogo });
  if (live.showCover !== draft.showCover)
    out.push({ what: 'cover', to: draft.showCover });
  if (live.localeMode !== draft.localeMode)
    out.push({ what: 'lang', from: live.localeMode, to: draft.localeMode });
  return out;
}

/** This kind's own book is not the one clients get. What both books share is told apart from it. */
export const kindAhead = (
  live: DocumentConfig,
  draft: DocumentConfig,
  kind: DocumentKind,
) => slotKey(live[kind]) !== slotKey(draft[kind]);

/** What stands under a design's name. Live is said only of exactly what clients get, LIFTER's book included. */
export function stateOf(
  { live, draft }: Pick<Books, 'live' | 'draft'>,
  kind: DocumentKind,
  style: DocumentDesignId,
): 'live' | 'draft' | null {
  if (draft[kind].templateId === style)
    return kindAhead(live, draft, kind) ? 'draft' : 'live';
  return live[kind].templateId === style ? 'live' : null;
}

export type Keeping = 'kept' | 'saving' | 'failed' | 'theirs';
export type Books = {
  phase: 'loading' | 'failed' | 'ready';
  draft: DocumentConfig;
  /** What clients get. */
  live: DocumentConfig;
  /** false: nothing was ever published, and clients get LIFTER's book. */
  everLive: boolean;
  keeping: Keeping;
  /** Nobody has touched the draft in this visit. */
  untouched: boolean;
  /** Publishing would change something. */
  ahead: boolean;
  edit: (change: (c: DocumentConfig) => DocumentConfig) => void;
  /** One change back, in this visit. Says what the draft is again. */
  undo: () => DocumentConfig | null;
  canUndo: boolean;
  retry: () => void;
  answer: (mine: boolean) => void;
  reload: () => void;
  publish: () => Promise<'ok' | 'failed' | 'theirs'>;
  /** The workspace's own designs, the newest first. null while they are not known. */
  designs: OwnDesign[] | null;
  addDesign: (
    file: File,
    pages: NewPage[],
    step: (arrived: number) => void,
  ) => Promise<AddAnswer>;
  putAwayDesign: (id: string) => Promise<'ok' | 'in_use' | 'failed'>;
  /** Something here would be lost if the page closed now. */
  unsaved: boolean;
};
const Context = createContext<Books | null>(null);
export const useBooks = () => {
  const books = useContext(Context);
  if (!books) throw new Error('Plan books outside their provider');
  return books;
};

const PAUSE = 450;
/** A colour being dragged is one change, not forty. */
const ONE_STROKE = 900;
const MOST_STEPS = 40;
const START = onCurrentEdition(DEFAULT_DOCUMENT_CONFIG);

export function BooksProvider({
  port,
  children,
}: {
  port: BooksPort;
  children: ReactNode;
}) {
  const [phase, setPhase] = useState<Books['phase']>('loading');
  const [draft, setDraft] = useState(START);
  const [live, setLive] = useState<DocumentConfig | null>(null);
  const [keeping, setKeeping] = useState<Keeping>('kept');
  const [untouched, setUntouched] = useState(true);
  const [designs, setDesigns] = useState<OwnDesign[] | null>(null);
  /* What the next save has to know, always newer than what is drawn. */
  const now = useRef({
    draft: START,
    saved: null as DocumentConfig | null,
    dirty: false,
    revision: 0,
    timer: 0,
    busy: null as Promise<void> | null,
    theirs: null as BooksReading | null,
  });

  const steps = useRef({ all: [] as DocumentConfig[], colour: false, at: 0 });
  const [canUndo, setCanUndo] = useState(false);
  const forget = useCallback(() => {
    steps.current.all = [];
    setCanUndo(false);
  }, []);

  const take = useCallback(
    (r: BooksReading) => {
      const c = onCurrentEdition(r.draft ?? r.live ?? DEFAULT_DOCUMENT_CONFIG);
      /* `saved` is what the server really holds. A draft from before the new artwork is not the one shown here. */
      Object.assign(now.current, {
        draft: c,
        saved: r.draft,
        dirty: false,
        revision: r.revision,
        theirs: null,
      });
      setDraft(c);
      setLive(r.live);
      setKeeping('kept');
      setPhase('ready');
      forget();
    },
    [forget],
  );
  const look = useCallback(async () => {
    const all = await port.designs().catch(() => null);
    if (all) setDesigns(all);
    return all;
  }, [port]);
  const open = useCallback(async () => {
    const [r, all] = await Promise.all([port.read().catch(() => null), look()]);
    /* A book in an own design cannot be shown without knowing the design. */
    const own =
      r &&
      KINDS.some((k) =>
        [r.draft, r.live].some((c) => c?.[k].templateId === 'own'),
      );
    if (r && (all || !own)) take(r);
    else setPhase('failed');
  }, [port, take, look]);
  useEffect(() => {
    const first = async () => {
      await open();
    };
    void first();
  }, [open]);

  /** Sends the newest draft until the server has it. One question at a time. Looking alone never writes. */
  const flush = useCallback(
    (all = false): Promise<void> => {
      const s = now.current;
      window.clearTimeout(s.timer);
      s.timer = 0;
      if (s.busy) return s.busy;
      const kept = () => s.saved !== null && sameBooks(s.draft, s.saved);
      if (s.theirs || kept() || !(all || s.dirty)) return Promise.resolve();
      setKeeping('saving');
      s.busy = (async () => {
        while (!kept()) {
          const sending = s.draft;
          const got = await port
            .save(s.revision, sending)
            .catch(() => ({ ok: false as const, code: 'failed' as const }));
          if (got.ok) {
            s.revision = got.revision;
            s.saved = sending;
            continue;
          }
          if (got.code === 'stale') {
            const r = await port.read().catch(() => null);
            if (r) {
              setLive(r.live);
              /* The same choice from two places, or our own save whose answer got lost: nothing to decide. */
              if (!r.draft || sameBooks(onCurrentEdition(r.draft), sending)) {
                s.revision = r.revision;
                s.saved = r.draft;
                continue;
              }
              s.theirs = r;
              setKeeping('theirs');
              return;
            }
          }
          setKeeping('failed');
          return;
        }
        s.dirty = false;
        setKeeping('kept');
      })().finally(() => {
        s.busy = null;
      });
      return s.busy;
    },
    [port],
  );

  const put = useCallback(
    (next: DocumentConfig) => {
      const s = now.current;
      s.draft = next;
      s.dirty = true;
      setDraft(next);
      setUntouched(false);
      if (s.theirs) return;
      if (s.saved && sameBooks(next, s.saved) && !s.busy) {
        s.dirty = false;
        window.clearTimeout(s.timer);
        s.timer = 0;
        setKeeping('kept');
        return;
      }
      setKeeping('saving');
      window.clearTimeout(s.timer);
      s.timer = window.setTimeout(() => void flush(), PAUSE);
    },
    [flush],
  );
  const edit = useCallback<Books['edit']>(
    (change) => {
      const before = now.current.draft;
      const next = change(before);
      if (sameBooks(next, before)) return;
      const s = steps.current;
      const colour = differences(before, next).every(
        (d) => d.what === 'colour',
      );
      const at = Date.now();
      if (!(colour && s.colour && at - s.at < ONE_STROKE))
        s.all = [...s.all.slice(1 - MOST_STEPS), before];
      Object.assign(s, { colour, at });
      setCanUndo(true);
      put(next);
    },
    [put],
  );
  const undo = useCallback<Books['undo']>(() => {
    const s = steps.current;
    const to = s.all.pop() ?? null;
    s.colour = false;
    setCanUndo(s.all.length > 0);
    if (to) put(to);
    return to;
  }, [put]);
  const answer = useCallback(
    (mine: boolean) => {
      const s = now.current;
      const r = s.theirs;
      if (!r) return;
      if (!mine) {
        take(r);
        return;
      }
      s.theirs = null;
      s.revision = r.revision;
      s.saved = r.draft;
      s.dirty = true;
      void flush();
    },
    [flush, take],
  );
  const publish = useCallback<Books['publish']>(async () => {
    const s = now.current;
    /* Only what is saved can be published, so a draft nobody has touched yet is saved first. */
    await flush(true);
    if (s.theirs) return 'theirs';
    if (!s.saved || !sameBooks(s.draft, s.saved)) return 'failed';
    const got = await port.publish(s.revision).catch(() => null);
    if (got?.ok) {
      s.revision = got.revision;
      setLive(s.draft);
      setKeeping('kept');
      forget();
      return 'ok';
    }
    if (got?.code === 'stale') {
      const r = await port.read().catch(() => null);
      if (r?.draft && !sameBooks(onCurrentEdition(r.draft), s.draft)) {
        s.theirs = r;
        setKeeping('theirs');
        return 'theirs';
      }
      if (r) s.revision = r.revision;
    }
    return 'failed';
  }, [flush, port, forget]);

  const addDesign = useCallback<Books['addDesign']>(
    async (file, pages, step) => {
      const got = await port.addDesign(file, pages, step);
      /* It counts once it can be seen here too. */
      if (got.ok && !(await look())?.some((d) => d.id === got.id))
        return { ok: false, problem: null };
      return got;
    },
    [port, look],
  );
  const putAwayDesign = useCallback<Books['putAwayDesign']>(
    async (id) => {
      const got = await port.putAwayDesign(id);
      if (got === 'ok') {
        setDesigns((all) => all?.filter((d) => d.id !== id) ?? null);
        /* Undo must not bring back a draft that asks for it. */
        forget();
      }
      return got;
    },
    [port, forget],
  );

  /* Back online: what waited is sent. Leaving: what waits is sent now. */
  useEffect(() => {
    const go = () => void flush();
    const hide = () => document.visibilityState === 'hidden' && void flush();
    window.addEventListener('online', go);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('online', go);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [flush]);

  const value = useMemo<Books>(() => {
    const clients = live ?? DEFAULT_DOCUMENT_CONFIG;
    return {
      phase,
      draft,
      live: clients,
      everLive: live !== null,
      keeping,
      untouched,
      ahead: !sameBooks(clients, draft),
      edit,
      undo,
      canUndo,
      retry: () => void flush(true),
      answer,
      reload: () => {
        setPhase('loading');
        void open();
      },
      publish,
      designs,
      addDesign,
      putAwayDesign,
      unsaved: keeping !== 'kept',
    };
  }, [
    phase,
    draft,
    live,
    keeping,
    untouched,
    edit,
    undo,
    canUndo,
    flush,
    answer,
    open,
    publish,
    designs,
    addDesign,
    putAwayDesign,
  ]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
