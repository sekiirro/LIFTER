'use client';

/**
 * The studio on real data. The page streams the first reading; every save goes to the server and is followed by a new
 * reading, so what is on the screen is always something the database said.
 */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  lifecycleAction,
  olderChangesAction,
  type Saved,
} from '../../../app/(app)/po-workspace-studio';
import type { Locale } from '../../../lib/design/preferences';
import { decisionHref } from '../../../lib/platform-owner/decision-href';
import {
  inPriorityOrder,
  isOpenDecision,
  waitingSince,
} from '../../../lib/platform-owner/priority-order';
import type { PoPriorityKind } from '../../../lib/platform-owner/priority-types';
import {
  sectionFrom,
  SECTIONS,
  type Look,
  type Section,
  type Status,
  type StudioModel,
} from '../../../lib/platform-owner/workspace-studio-model';
import { useDeckContext } from '../deck/context';
import type { DeckWorkspace } from '../deck/core';
import { studioCopy, type StudioCopy } from './copy';
import type { StudioLookPort } from './look-port';
import { words, type Words } from './words';

/** Kept beside React: a limit being dragged redraws its own section, not the page and the shell around it. */
function makeDrafts() {
  let all: Drafts = {};
  const subs = new Set<() => void>();
  return {
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    of: (section: Section) => all[section],
    set(section: Section, value: unknown) {
      all = { ...all, [section]: value };
      subs.forEach((f) => f());
    },
    edited: () => SECTIONS.filter((s) => all[s] !== undefined).join(),
  };
}
type DraftStore = ReturnType<typeof makeDrafts>;
type Drafts = Readonly<Partial<Record<Section, unknown>>>;

/** `changed`: somebody else saved first, and nothing of ours was written. */
export type SaveResult = Saved;
export type Act = 'suspend' | 'archive' | 'resume' | 'unarchive';
/** Something that waits in this workspace, from the shell's own list. */
export type Waiting = {
  kind: PoPriorityKind;
  n: number;
  /** null when nobody recorded when it began. */
  since: number | null;
  href: string;
};
type Reading = StudioModel | null;
type Live = {
  /** null until something was read. */
  data: Reading;
  status: 'loading' | 'ready' | 'failed';
  /** The last refresh failed; the figures are from `data.now`. */
  stale: boolean;
  busy: boolean;
  /** How often loading was tried again by hand, and when the last try ended. */
  tries: number;
  lastTry: number | null;
  /** Fresh figures just arrived after old ones. */
  fresh: boolean;
  retry: () => Promise<void>;
  act: (what: Act) => Promise<SaveResult>;
  /** Runs a save and reads the page again. The answer comes once the new figures are here. */
  commit: (save: () => Promise<SaveResult>) => Promise<SaveResult>;
  /** The newest reading, for the moment right after a save, before the page has drawn it. */
  latest: () => StudioModel;
  drafts: DraftStore;
  /** Where the look is read and published, part by part. */
  look: StudioLookPort;
};
const Context = createContext<Live | null>(null);

const STALE_AFTER = 5 * 60_000;

export function StudioProvider({
  id,
  first,
  look,
  children,
}: {
  id: string;
  look: StudioLookPort;
  /** Streamed by the page, so the figures are on their way before this code has loaded. */
  first: Promise<Reading>;
  children: ReactNode;
}) {
  const deck = useDeckContext();
  const router = useRouter();
  const [data, setData] = useState<Reading>(null);
  const [status, setStatus] = useState<Live['status']>('loading');
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [tries, setTries] = useState(0);
  const [lastTry, setLastTry] = useState<number | null>(null);
  const [drafts] = useState(makeDrafts);
  const asked = useRef(0);
  const readAt = useRef(0);
  const known = useRef<Reading>(null);
  const latest = useCallback(() => known.current!, []);

  /* The newest question wins; an answer that took too long to be the newest is dropped. */
  const take = useCallback(
    async (from: Promise<Reading | 'missing'>): Promise<boolean> => {
      const n = ++asked.current;
      let next: Reading | 'missing' = null;
      try {
        next = await from;
      } catch {
        // Unanswered. The last good answer stays.
      }
      if (n !== asked.current) return true;
      if (next === 'missing') {
        router.replace('/workspaces');
        return false;
      }
      readAt.current = Date.now();
      if (next) {
        known.current = next;
        setData(next);
        setStatus('ready');
      } else if (!known.current) setStatus('failed');
      setStale(!next && known.current !== null);
      return next !== null;
    },
    [router],
  );
  useEffect(() => {
    const open = async () => {
      await take(first);
    };
    void open();
  }, [first, take]);

  const again = useCallback(() => look.read(), [look]);
  const refreshShell = deck?.refresh;
  const retry = useCallback(async () => {
    setBusy(true);
    const got = await take(again());
    setBusy(false);
    setTries((n) => n + 1);
    setLastTry(Date.now());
    if (!got) return;
    void refreshShell?.(true);
    setFresh(true);
    setTimeout(() => setFresh(false), 2200);
  }, [again, take, refreshShell]);

  /* Back after a while: look again, unless something here is being edited. */
  useEffect(() => {
    const look = () => {
      if (
        document.visibilityState === 'visible' &&
        known.current !== null &&
        Date.now() - readAt.current > STALE_AFTER &&
        !drafts.edited()
      )
        void take(again());
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [again, take, drafts]);

  /* The look is also changed by the workspace's owner. Coming back to the page, or simply leaving it open, shows what is
     true now; never while something here is being edited. */
  useEffect(() => {
    const idle = () =>
      document.visibilityState === 'visible' &&
      known.current !== null &&
      !drafts.edited();
    const mark = (l: Look | undefined) => JSON.stringify(l?.rev ?? null);
    const see = async () => {
      if (!idle()) return;
      const now = await look.peek().catch(() => null);
      if (now && idle() && mark(now) !== mark(known.current?.look))
        void take(again());
    };
    const timer = window.setInterval(() => void see(), 20_000);
    window.addEventListener('focus', see);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', see);
    };
  }, [look, again, take, drafts]);

  /* Older records follow by themselves, so counts and filters are over everything that is recorded. */
  const older = data?.older;
  useEffect(() => {
    if (!older) return;
    let on = true;
    void olderChangesAction(id, older)
      .catch(() => null)
      .then((page) => {
        if (!on || !page) return;
        setData((d) =>
          d && d.older === older
            ? {
                ...d,
                changes: [...d.changes, ...page.changes],
                older: page.older,
              }
            : d,
        );
      });
    return () => {
      on = false;
    };
  }, [id, older]);

  const commit = useCallback<Live['commit']>(
    async (save) => {
      let got: SaveResult = 'failed';
      try {
        got = await save();
      } catch {
        // No answer. The new reading below says what was really saved.
      }
      await take(again());
      if (got === 'ok') void refreshShell?.(true);
      return got;
    },
    [again, take, refreshShell],
  );
  const act = useCallback<Live['act']>(
    async (what) => {
      const got = await commit(() =>
        lifecycleAction(id, what === 'resume' ? 'reactivate' : what),
      );
      /* The shell lists the workspaces and says which are closed. */
      if (got === 'ok') router.refresh();
      return got;
    },
    [commit, id, router],
  );

  const value = useMemo<Live>(
    () => ({
      data,
      status,
      stale,
      busy,
      tries,
      lastTry,
      fresh,
      retry,
      act,
      commit,
      latest,
      drafts,
      look,
    }),
    [
      data,
      status,
      stale,
      busy,
      tries,
      lastTry,
      fresh,
      retry,
      act,
      commit,
      latest,
      drafts,
      look,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** What the client list calls each state in its address. */
export const STATE_PARAM: Record<Status, string> = {
  pending: 'pending',
  awaiting: 'awaiting',
  active: 'active',
  ending: 'expiring',
  frozen: 'frozen',
  expired: 'expired',
  other: 'other',
};
/** Edits of one section. Kept while another section is open; forgotten once they match what is saved. */
export function useDraft<T>(section: Section, saved: T) {
  const { drafts } = useContext(Context)!;
  const read = () => drafts.of(section) as T | undefined;
  const mine = useSyncExternalStore(drafts.subscribe, read, () => undefined);
  const set = useCallback(
    (next: T | null) => drafts.set(section, next ?? undefined),
    [drafts, section],
  );
  return [mine ?? saved, set] as const;
}
/** Which sections hold an edit that is not saved. */
export function useEdited() {
  const { drafts } = useContext(Context)!;
  return useSyncExternalStore(drafts.subscribe, drafts.edited, () => '');
}

/** Whose page this is, from the shell and the address alone. Works before anything was read. */
export function useHere() {
  const deck = useDeckContext();
  const path = usePathname();
  if (!deck) throw new Error('Workspace Studio outside the platform shell');
  const encoded = /\/workspaces\/([^/]+)/.exec(path)?.[1] ?? '';
  const id = decodeURIComponent(encoded);
  const ws: DeckWorkspace = deck.byId.get(id) ?? {
    id,
    label: '',
    finish: 0,
    clients: null,
    since: null,
  };
  return {
    ws,
    locale: deck.locale as Locale,
    t: studioCopy(deck.locale),
    w: words(deck.locale),
    /** An address inside this workspace's other pages. */
    to: (p: string) => `${p}?workspace=${encoded}`,
  };
}
export function useStudioFrame() {
  const live = useContext(Context);
  const here = useHere();
  if (!live) throw new Error('Workspace Studio outside its page');
  /* A workspace the shell has not met yet is named by the page itself. */
  const ws =
    here.ws.label || !live.data
      ? here.ws
      : { ...here.ws, label: live.data.name };
  return { ...live, ...here, ws };
}

export type Studio = Omit<ReturnType<typeof useStudioFrame>, 'data'> & {
  model: StudioModel;
  waiting: Waiting[];
  t: StudioCopy;
  w: Words;
  section: Section;
  /** Opens a section: the address changes, the shell and the page around it stay. */
  go: (section: Section) => void;
  /** The client list of this workspace, already narrowed to a state, a coach, or both. */
  clients: (only?: { status?: Status; coach?: string }) => string;
};
export function useStudio(): Studio {
  const { data, ...frame } = useStudioFrame();
  const { decisions } = useDeckContext()!;
  const query = useSearchParams();
  const path = usePathname();
  if (!data) throw new Error('Workspace Studio read before its figures');
  const { id } = data;
  const waiting = useMemo<Waiting[]>(
    () =>
      inPriorityOrder(
        decisions.filter(
          (d) =>
            d.workspaceId === id &&
            (isOpenDecision(d.kind) || d.kind === 'fx_pending'),
        ),
      ).map((d) => {
        const since = waitingSince(d);
        return {
          kind: d.kind,
          n: d.quantity,
          since: since === null ? null : Date.parse(since),
          href: decisionHref(d, since),
        };
      }),
    [decisions, id],
  );
  const clients = useCallback<Studio['clients']>(
    ({ status, coach } = {}) =>
      status === 'pending'
        ? `/registration-approvals?workspace=${encodeURIComponent(id)}`
        : `/clients?${new URLSearchParams({
            workspace: id,
            ...(status ? { state: STATE_PARAM[status] } : null),
            ...(coach === 'none'
              ? { coach: 'none' }
              : coach
                ? { trainer: coach }
                : null),
          })}`,
    [id],
  );
  return {
    ...frame,
    model: data,
    waiting,
    clients,
    section: sectionFrom(query.get('section')),
    /* Every section is already on the page, so changing it never waits for the server. */
    go: (s) =>
      window.history.pushState(
        null,
        '',
        s === 'overview' ? path : `${path}?section=${s}`,
      ),
  };
}

export function useWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  /* Measured as it is attached, before the first paint, so what depends on it is never missing for a frame. */
  const ref = useCallback((node: T | null) => {
    setEl(node);
    if (node) setWidth(node.clientWidth);
  }, []);
  useEffect(() => {
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return [ref, width] as const;
}
