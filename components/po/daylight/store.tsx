'use client';

/**
 * What the page knows. A platform with few workspaces has all of them here and never waits; one with hundreds is read a page
 * at a time, found and put in order by the database. The page itself cannot tell the difference.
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
import {
  finds,
  passes,
  PAGE,
  SHOWS,
  written,
  type Ask,
  type Change,
  type Deal,
  type Draft,
  type Listing,
  type Only,
  type Opened,
  type Saved,
  type Shows,
  type Sketch,
  type Workspace,
} from '../../../lib/platform-owner/directory';
import type { Locale } from '../../../lib/design/preferences';
import { useDeckContext } from '../deck/context';
import type { Act, Invited, Port, Start } from './port';
import { newId, without } from './ui';
import { words } from './words';

export type View = { by: Shows; q: string; only: Only | null };
/** What was changed about one and not saved yet. */
export type Over = Partial<Sketch>;
type Pages = { key: string; total: number; at: Record<number, Workspace[]> };

type Store = {
  port: Port;
  status: 'ready' | 'failed';
  busy: boolean;
  retry: () => Promise<void>;
  listing: Listing | null;
  /** In the order that was asked for. null: on its way. */
  rows: (Workspace | null)[];
  view: View;
  look: (v: Partial<View>) => void;
  /** Another order or another search is on its way; what is on the page is still the one before it. */
  pending: boolean;
  /** A hand is near the other orders. */
  warm: () => Promise<void>;
  /** These are about to be seen. */
  need: (from: number, to: number) => void;
  get: (id: string) => Workspace | undefined;
  /** Its place in the list, asked for when it is not on this page of it. */
  locate: (id: string) => Promise<void>;
  deal: (id: string) => Deal | undefined;
  lost: Record<string, 'missing' | 'failed'>;
  /** Makes sure it is here, and newly read when it has been a while. */
  want: (id: string, again?: boolean) => void;
  save: (id: string, change: Change, logo: string | null) => Promise<Saved>;
  act: (id: string, what: Act) => Promise<boolean>;
  invite: (id: string) => Promise<Invited['sent']>;
  held: Record<string, Over>;
  hold: (id: string, over: Over | null) => void;
  drafts: Draft[];
  keep: (d: Draft) => Promise<string>;
  drop: (id: string) => void;
  open: (d: Draft) => Promise<Opened>;
};
const Context = createContext<Store | null>(null);

const FRESH = 20_000;
const OLD = 120_000;
const HELD = 'lifter.workspaces.held';
const keyOf = (v: View) => JSON.stringify([v.by, v.q.trim(), v.only]);
/** The page may be put away or gone offline: an answer that never comes is an answer that did not come. */
const safe = <T,>(p: Promise<T>) => p.catch(() => null);

export function DaylightStore({
  port,
  start,
  first,
  onShell,
  children,
}: {
  port: Port;
  start: Start;
  first: View;
  /** The workspaces themselves changed, so whoever lists them reads them again. */
  onShell?: () => void;
  children: ReactNode;
}) {
  const [listing, setListing] = useState(start?.listing ?? null);
  const [view, setView] = useState(first);
  const [pages, setPages] = useState<Pages>(() => ({
    key: keyOf(first),
    total: start?.listing.total ?? 0,
    at: start ? { [start.listing.offset / PAGE]: start.listing.rows } : {},
  }));
  const [status, setStatus] = useState<Store['status']>(
    start ? 'ready' : 'failed',
  );
  const [busy, setBusy] = useState(false);
  const [deals, setDeals] = useState<Record<string, Deal>>(() =>
    start?.deal ? { [start.deal.row.id]: start.deal } : {},
  );
  const [lost, setLost] = useState<Store['lost']>({});
  const [drafts, setDrafts] = useState<Draft[]>(start?.drafts ?? []);
  const key = keyOf(view);
  const now = useRef({ view, key, listing, pages, deals });
  useEffect(() => {
    now.current = { view, key, listing, pages, deals };
  });

  /* ------------------------------------------------------------ the list */

  const near = useRef(start ? start.listing.offset / PAGE : 0);
  const asking = useRef(new Map<string, AbortController>());
  /** Views that were here a moment ago come back at once, and are read again behind the page. */
  const before = useRef(new Map<string, Pages>());
  /** Reads one page of the list. `whole` puts away the pages around it, because the order may have changed. */
  const read = useCallback(
    async (ask: Ask, whole: boolean) => {
      const k = keyOf(ask);
      const slot = ask.find ? 'find' : `${k}:${ask.offset}`;
      if (asking.current.has(slot) && !whole) return true;
      asking.current.get(slot)?.abort();
      const stop = new AbortController();
      asking.current.set(slot, stop);
      const got = await safe(
        port.list({ ...ask, q: ask.q.trim() }, stop.signal),
      );
      if (asking.current.get(slot) === stop) asking.current.delete(slot);
      if (stop.signal.aborted) return true;
      if (!got) return false;
      setListing(got);
      setStatus('ready');
      if (!got.complete && k === now.current.key) {
        const at = got.offset / PAGE;
        if (whole) near.current = at;
        setPages((old) => ({
          key: k,
          total: got.total,
          at:
            whole || old.key !== k
              ? { [at]: got.rows }
              : { ...old.at, [at]: got.rows },
        }));
      }
      return true;
    },
    [port],
  );
  const refresh = useCallback(
    (find?: string) => {
      before.current.clear();
      return read(
        {
          ...now.current.view,
          offset: near.current * PAGE,
          ...(find ? { find } : null),
        },
        true,
      );
    },
    [read],
  );
  const complete = listing?.complete ?? false;
  /** The other orders are asked for as a hand comes near them, so choosing one does not have to wait. */
  const warming = useRef(false);
  const warm = useCallback(async () => {
    if (complete || warming.current) return;
    warming.current = true;
    for (const by of SHOWS) {
      const ask = { ...now.current.view, by, offset: 0 };
      const k = keyOf(ask);
      if (k === now.current.key || before.current.has(k)) continue;
      const got = await safe(port.list({ ...ask, q: ask.q.trim() }));
      if (!got || got.complete) break;
      before.current.set(k, { key: k, total: got.total, at: { 0: got.rows } });
    }
    warming.current = false;
  }, [complete, port]);
  /* With all of them here nothing has to be asked. Otherwise the last thing that was typed is what counts. */
  useEffect(() => {
    if (complete || !now.current.listing || now.current.pages.key === key)
      return;
    const was = now.current.pages;
    if (Object.keys(was.at).length) before.current.set(was.key, was);
    const known = before.current.get(key);
    if (known) setPages(known);
    const typed = JSON.parse(was.key)[1] !== view.q.trim();
    const id = window.setTimeout(
      () => void read({ ...view, offset: 0 }, !known),
      typed ? 170 : 0,
    );
    return () => window.clearTimeout(id);
  }, [complete, key, view, read]);
  const need = useCallback(
    (from: number, to: number) => {
      const { listing: l, pages: p, view: v, key: k } = now.current;
      if (!l || l.complete || p.key !== k) return;
      near.current = Math.floor((from + to) / 2 / PAGE);
      const last = Math.min(
        Math.floor((p.total - 1) / PAGE),
        Math.floor((to + PAGE / 2) / PAGE),
      );
      for (
        let i = Math.max(0, Math.floor((from - PAGE / 3) / PAGE));
        i <= last;
        i++
      )
        if (!p.at[i]) void read({ ...v, offset: i * PAGE }, false);
    },
    [read],
  );
  const rows = useMemo<Store['rows']>(() => {
    if (!listing) return [];
    if (!listing.complete) {
      const out: (Workspace | null)[] = Array.from(
        { length: pages.total },
        () => null,
      );
      for (const [i, list] of Object.entries(pages.at))
        list.forEach((w, n) => (out[Number(i) * PAGE + n] = w));
      return out;
    }
    const q = view.q.trim();
    return listing.rows
      .filter((w) => passes(w, view.only) && (!q || finds(w, q)))
      .sort((a, b) => a.place[view.by] - b.place[view.by]);
  }, [listing, pages, view]);
  const get = useCallback<Store['get']>(
    (id) =>
      listing?.rows.find((w) => w.id === id) ??
      Object.values(pages.at)
        .flat()
        .find((w) => w.id === id) ??
      deals[id]?.row,
    [listing, pages, deals],
  );
  const locate = useCallback<Store['locate']>(
    async (id) => {
      const { listing: l, pages: p } = now.current;
      if (
        !l ||
        l.complete ||
        Object.values(p.at).some((x) => x.some((w) => w.id === id))
      )
        return;
      await refresh(id);
    },
    [refresh],
  );
  const retry = useCallback(async () => {
    setBusy(true);
    const [ok, kept] = await Promise.all([
      read({ ...now.current.view, offset: 0 }, true),
      safe(port.drafts()),
    ]);
    if (kept) setDrafts(kept);
    setStatus(ok ? 'ready' : 'failed');
    setBusy(false);
  }, [read, port]);
  /* Left open and come back to: the figures are read again, quietly. */
  useEffect(() => {
    const see = () => {
      const l = now.current.listing;
      if (!document.hidden && l && Date.now() - l.at > OLD) void refresh();
    };
    document.addEventListener('visibilitychange', see);
    return () => document.removeEventListener('visibilitychange', see);
  }, [refresh]);

  /* -------------------------------------------------- one of them */

  /** Something newer is known about one. Its place in the orders is only known by the list. */
  const learn = useCallback((d: Deal) => {
    const put = (w: Workspace) =>
      w.id === d.row.id ? { ...d.row, place: w.place, hay: w.hay } : w;
    const { id } = d.row;
    setDeals((old) => ({ ...old, [id]: d }));
    setLost((old) => {
      if (!old[id]) return old;
      return without(old, id);
    });
    setListing((l) => l && { ...l, rows: l.rows.map(put) });
    setPages((p) => ({
      ...p,
      at: Object.fromEntries(
        Object.entries(p.at).map(([k, x]) => [k, x.map(put)]),
      ),
    }));
  }, []);
  const reading = useRef(new Set<string>());
  /** When it was last heard of by this browser's clock, which need not agree with the server's. */
  const heard = useRef(new Map<string, number>());
  const want = useCallback<Store['want']>(
    (id, again) => {
      if (reading.current.has(id)) return;
      const at = heard.current.get(id);
      if (!again && now.current.deals[id] && at && Date.now() - at < FRESH)
        return;
      reading.current.add(id);
      void safe(port.deal(id)).then((d) => {
        reading.current.delete(id);
        if (d && d !== 'missing') {
          heard.current.set(id, Date.now());
          learn(d);
        } else if (d === 'missing' || !now.current.deals[id])
          setLost((old) => ({ ...old, [id]: d ?? 'failed' }));
      });
    },
    [port, learn],
  );
  const save = useCallback<Store['save']>(
    async (id, change, logo) => {
      const seen = now.current.deals[id]?.seen;
      if (!seen) return { ok: false, why: 'failed' };
      const got: Saved = (await safe(port.save(id, seen, change, logo))) ?? {
        ok: false,
        why: 'failed',
      };
      if (got.deal) {
        heard.current.set(id, Date.now());
        learn(got.deal);
      }
      if (got.ok) void refresh();
      return got;
    },
    [port, learn, refresh],
  );
  const act = useCallback<Store['act']>(
    async (id, what) => {
      const d = await safe(port.act(id, what));
      if (!d) return false;
      learn(d);
      void refresh();
      onShell?.();
      return true;
    },
    [port, learn, refresh, onShell],
  );
  const invite = useCallback<Store['invite']>(
    async (id) => {
      const got = await safe(port.invite(id));
      if (got?.deal) learn(got.deal);
      return got?.sent ?? 'failed';
    },
    [port, learn],
  );

  /* ------------------------------------------------ not saved yet */

  const [held, setHeld] = useState<Store['held']>({});
  /* It outlives a visit to another page. A picture stays behind: it is too large to be kept here. */
  useEffect(() => {
    try {
      const was = JSON.parse(window.sessionStorage.getItem(HELD) ?? 'null') as
        Store['held'] | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- kept in the browser, so it cannot be known while the page is drawn on the server
      if (was) setHeld((old) => ({ ...was, ...old }));
    } catch {
      // Storage blocked: then it lasts as long as the page does.
    }
  }, []);
  const hold = useCallback<Store['hold']>((id, over) => {
    setHeld((old) => {
      if (!over && !old[id]) return old;
      const rest = without(old, id);
      const next = over ? { ...rest, [id]: over } : rest;
      try {
        window.sessionStorage.setItem(
          HELD,
          JSON.stringify(next, (k, v: unknown) =>
            k === 'logo' && typeof v === 'string' ? undefined : v,
          ),
        );
      } catch {
        // As above.
      }
      return next;
    });
  }, []);

  /* -------------------------------------------------------- drafts */

  const revisions = useRef(
    new Map((start?.drafts ?? []).map((d) => [d.id, d.revision])),
  );
  /* One draft is kept one time after another, so an older one never lands on a newer one. */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const gone = useRef(new Set<string>());
  const keep = useCallback<Store['keep']>(
    (d) => {
      const next = line.current.then(async () => {
        if (gone.current.has(d.id) || !written(d)) return d.id;
        setDrafts((old) =>
          old.some((x) => x.id === d.id)
            ? old.map((x) => (x.id === d.id ? d : x))
            : [d, ...old],
        );
        const revision = revisions.current.get(d.id) ?? 0;
        const got = await safe(port.keep({ ...d, revision }));
        if (got?.ok) revisions.current.set(d.id, got.revision);
        else if (got?.why === 'opened') {
          gone.current.add(d.id);
          setDrafts((old) => old.filter((x) => x.id !== d.id));
        } else if (got?.why === 'changed_elsewhere') {
          /* Written in two windows: both stay, each as its own. */
          const mine = { ...d, id: newId(), revision: 0 };
          const theirs = got.theirs;
          setDrafts((old) => [
            mine,
            ...old.flatMap((x) =>
              x.id === d.id ? (theirs ? [theirs] : []) : [x],
            ),
          ]);
          if (theirs) revisions.current.set(d.id, theirs.revision);
          const again = await safe(port.keep(mine));
          if (again?.ok) revisions.current.set(mine.id, again.revision);
          return mine.id;
        }
        return d.id;
      });
      line.current = next;
      return next;
    },
    [port],
  );
  const drop = useCallback<Store['drop']>(
    (id) => {
      gone.current.add(id);
      setDrafts((old) => old.filter((x) => x.id !== id));
      line.current = line.current.then(() => safe(port.drop(id)));
    },
    [port],
  );
  const open = useCallback<Store['open']>(
    async (d) => {
      await line.current;
      const got: Opened = (await safe(port.open(d))) ?? {
        ok: false,
        why: 'failed',
      };
      if (!got.ok) return got;
      gone.current.add(d.id);
      setDrafts((old) => old.filter((x) => x.id !== d.id));
      heard.current.set(d.id, Date.now());
      learn(got.deal);
      /* The list is read again with it in it, so its light has a place to go to. */
      setView((v) => ({ ...v, q: '', only: null }));
      now.current.view = { ...now.current.view, q: '', only: null };
      now.current.key = keyOf(now.current.view);
      await Promise.race([
        refresh(d.id),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
      onShell?.();
      return got;
    },
    [port, learn, refresh, onShell],
  );

  const deal = useCallback((id: string) => deals[id], [deals]);
  const look = useCallback(
    (v: Partial<View>) => setView((old) => ({ ...old, ...v })),
    [],
  );
  const pending = Boolean(listing && !complete && pages.key !== key);
  const value = useMemo<Store>(
    () => ({
      port,
      status,
      busy,
      retry,
      listing,
      rows,
      view,
      look,
      pending,
      warm,
      need,
      get,
      locate,
      deal,
      lost,
      want,
      save,
      act,
      invite,
      held,
      hold,
      drafts,
      keep,
      drop,
      open,
    }),
    [
      port,
      status,
      busy,
      retry,
      listing,
      rows,
      view,
      look,
      pending,
      warm,
      need,
      get,
      locate,
      deal,
      lost,
      want,
      save,
      act,
      invite,
      held,
      hold,
      drafts,
      keep,
      drop,
      open,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDay() {
  const store = useContext(Context);
  const deck = useDeckContext();
  if (!store || !deck) throw new Error('The Workspaces page outside its shell');
  return { ...store, locale: deck.locale as Locale, n: words(deck.locale) };
}
