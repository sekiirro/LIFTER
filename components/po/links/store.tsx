'use client';

/** The page on real data: what was read, what is being looked for, and the one request that makes a link. */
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
  createLinkAction,
  readLinksAction,
} from '../../../app/(app)/po-registration-links';
import {
  EVERYTHING,
  TABS,
  type Kept,
  type Link,
  type LinksFirst,
  type LinksPage,
  type LinksQuery,
} from '../../../lib/platform-owner/registration-links';
import type { LinkOffer } from '../../../lib/registration-links/list-model';
import type { Installment } from '../../../lib/registration-links/validation';

/** Why a new link cannot be made at all, before anything is filled in. */
export type Block = 'off' | 'nopackages' | 'full' | 'daily' | null;
export type Outcome =
  | { status: 'ok'; link: Link; address: string }
  /** `to` is null when the package is not on sale any more. */
  | { status: 'stale'; from: string; to: string | null }
  | {
      status:
        | 'full'
        | 'daily'
        | 'duplicate'
        | 'denied'
        | 'invalid'
        | 'unsure'
        | 'offline';
    };
export type Finding = {
  q: LinksQuery;
  data: LinksPage | null;
  /** The tab the rows on screen belong to; they stay until the next ones are here. */
  shownTab: LinksQuery['tab'];
  busy: boolean;
  /** How many filters are on. */
  on: number;
  narrowed: boolean;
  set: (patch: Partial<LinksQuery>) => void;
  clear: () => void;
  /** Reads what a press would show before the press, so it is there at once. */
  warm: (patch: Partial<LinksQuery>) => void;
};
type Data = {
  status: 'loading' | 'ready' | 'failed';
  retrying: boolean;
  retry: () => void;
  /** Nothing could be read at all, so nothing can be made either. */
  blind: boolean;
  offers: LinkOffer[];
  /** What is true whatever the list is narrowed to. */
  facts: LinksPage | null;
  room: LinksPage['room'];
  allowance: { used: number; limit: number; free: number };
  block: Block;
  canSplit: boolean;
  messages: Kept;
  host: string;
  find: Finding;
  /** While a link is being made or handed over the list behind it stays as it is. */
  hold: (on: boolean) => void;
  /** A new attempt: asking again after this can make another link. */
  another: () => void;
  issue: (
    offer: LinkOffer,
    plan: Installment[] | null,
    note: string,
  ) => Promise<Outcome>;
  /** Puts a link that has just been made at the top of the whole list. */
  arrive: (link: Link) => void;
};
const DataContext = createContext<Data | null>(null);
/** The clock is its own context: a tick must not redraw a list or a form. It runs on the server's time. */
const NowContext = createContext(0);
export const useNow = () => useContext(NowContext);
export function useData(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error('Registration links outside its provider');
  return data;
}

const TICK = 20_000;
const FRESH = 15_000;
const EVERY = 2 * 60_000;
const keyOf = (q: LinksQuery) => JSON.stringify(q);
const HOME = keyOf(EVERYTHING);
/** A page number belongs to one way of looking: any other change starts from the first page. */
const next = (q: LinksQuery, patch: Partial<LinksQuery>): LinksQuery => ({
  ...q,
  page: 1,
  ...patch,
});
const NO_MESSAGES: Kept = { chosen: null, list: [] };
const NO_OFFERS: LinkOffer[] = [];

const sameOffer = (all: readonly LinkOffer[], was: LinkOffer) =>
  all.find((o) => o.versionId === was.versionId) ??
  all.find(
    (o) =>
      o.nameEn === was.nameEn &&
      o.nameAr === was.nameAr &&
      o.durationDays === was.durationDays &&
      o.currency === was.currency &&
      o.market === was.market,
  );

export function LinksProvider({
  ws,
  first,
  children,
}: {
  ws: string;
  first: Promise<LinksFirst | null>;
  children: ReactNode;
}) {
  const [fixed, setFixed] = useState<Pick<
    LinksFirst,
    'messages' | 'host'
  > | null>(null);
  const [offers, setOffers] = useState(NO_OFFERS);
  const [facts, setFacts] = useState<LinksPage | null>(null);
  const [shown, setShown] = useState<{ q: LinksQuery; page: LinksPage } | null>(
    null,
  );
  const [q, setQ] = useState(EVERYTHING);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  /* The server decides what has ended, so its clock is the one that is shown. */
  const skew = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  const time = useCallback(() => Date.now() + skew.current, []);

  const cache = useRef(new Map<string, { page: LinksPage; at: number }>());
  const running = useRef(new Map<string, Promise<LinksPage | null>>());
  const wanted = useRef(HOME);
  const here = useRef(true);
  const newest = useRef(0);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const keep = useCallback(
    (key: string, page: LinksPage) => {
      const at = Date.parse(page.now);
      cache.current.set(key, { page, at: Date.now() });
      if (at < newest.current) return;
      newest.current = at;
      skew.current = at - Date.now();
      setNow(time());
      setFacts(page);
    },
    [time],
  );
  const fetchPage = useCallback(
    (query: LinksQuery) => {
      const key = keyOf(query);
      const old = running.current.get(key);
      if (old) return old;
      const run = fetch('/api/po-registration-links', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId: ws, query }),
      })
        .then((r) => (r.ok ? (r.json() as Promise<LinksPage>) : null))
        .catch(() => null)
        .then((page) => {
          if (running.current.get(key) !== run) return null;
          running.current.delete(key);
          if (page && here.current) keep(key, page);
          return page;
        });
      running.current.set(key, run);
      return run;
    },
    [ws, keep],
  );

  const load = useCallback(
    async (query: LinksQuery) => {
      const key = keyOf(query);
      const page = await fetchPage(query);
      if (!here.current || wanted.current !== key) return !!page;
      setBusy(false);
      if (page) setShown({ q: query, page });
      setFailed(!page);
      return !!page;
    },
    [fetchPage],
  );
  const typing = useRef(0);
  const look = useCallback(
    (query: LinksQuery, wait = 0) => {
      const key = keyOf(query);
      wanted.current = key;
      window.clearTimeout(typing.current);
      setQ(query);
      const hit = cache.current.get(key);
      if (hit) {
        setShown({ q: query, page: hit.page });
        setFailed(false);
        setBusy(false);
        if (Date.now() - hit.at < FRESH) return;
      } else setBusy(true);
      if (wait)
        typing.current = window.setTimeout(() => void load(query), wait);
      else void load(query);
    },
    [load],
  );
  const current = useRef(q);
  useEffect(() => {
    current.current = q;
  }, [q]);
  const set = useCallback(
    (patch: Partial<LinksQuery>) =>
      look(
        next(current.current, patch),
        /* A word is searched once it has been typed, not letter by letter. */
        patch.search ? 160 : 0,
      ),
    [look],
  );
  const clear = useCallback(
    () => look({ ...EVERYTHING, tab: current.current.tab }),
    [look],
  );
  const warming = useRef(0);
  const warm = useCallback(
    (patch: Partial<LinksQuery>) => {
      window.clearTimeout(warming.current);
      warming.current = window.setTimeout(() => {
        const query = next(current.current, patch);
        if (!cache.current.has(keyOf(query))) void fetchPage(query);
      }, 70);
    },
    [fetchPage],
  );

  /* ------------------------------------------------------- the first reading */
  const open = useCallback(
    (all: LinksFirst | null) => {
      if (!here.current) return;
      if (all) {
        setFixed({ messages: all.messages, host: all.host });
        setOffers(all.offers);
        keep(HOME, all.page);
        wanted.current = HOME;
        setQ(EVERYTHING);
        setShown({ q: EVERYTHING, page: all.page });
      }
      setFailed(!all);
    },
    [keep],
  );
  useEffect(() => {
    let on = true;
    void (async () => {
      let all: LinksFirst | null = null;
      try {
        /* Awaited, not chained: a promise streamed by React has no working `catch`. */
        all = await first;
      } catch {
        // The page says that it could not be read.
      }
      if (on) open(all);
    })();
    return () => {
      on = false;
    };
  }, [first, open]);
  /* The other tabs are read while nothing else is happening, so changing to one shows it at once. */
  const read = !!fixed;
  useEffect(() => {
    if (!read) return;
    const id = window.setTimeout(() => {
      for (const tab of TABS)
        if (tab !== 'all') void fetchPage({ ...EVERYTHING, tab });
    }, 900);
    return () => window.clearTimeout(id);
  }, [read, fetchPage]);

  const retry = useCallback(async () => {
    setRetrying(true);
    if (read) await load(current.current);
    else open(await readLinksAction(ws).catch(() => null));
    if (here.current) setRetrying(false);
  }, [read, load, open, ws]);

  /* ------------------------------------------------------------ keeping up */
  const held = useRef(false);
  const hold = useCallback((on: boolean) => {
    held.current = on;
  }, []);
  const last = useRef(0);
  /** Everything read before now is old. What is on screen stays until the new answer is here. */
  const refresh = useCallback(async () => {
    last.current = Date.now();
    for (const x of cache.current.values()) x.at = 0;
    running.current.clear();
    const query = current.current;
    /* A failure in the background changes nothing on screen: the next one tries again. */
    const page = await fetchPage(query);
    if (page && here.current && wanted.current === keyOf(query))
      setShown({ q: query, page });
  }, [fetchPage]);
  useEffect(() => {
    if (!read) return;
    last.current = Date.now();
    const idle = () => document.visibilityState !== 'visible' || held.current;
    const back = () => {
      if (!idle() && Date.now() - last.current > 30_000) void refresh();
    };
    const beat = window.setInterval(() => !idle() && void refresh(), EVERY);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [read, refresh]);
  /* When a link ends, or the day's allowance opens again, the page looks again by itself. */
  const deadline = Math.min(
    facts?.next ? Date.parse(facts.next.valid_until) : Infinity,
    facts?.allowance.free_at && facts.allowance.used >= facts.allowance.limit
      ? Date.parse(facts.allowance.free_at)
      : Infinity,
  );
  const met = useRef(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(time());
      if (time() < deadline || met.current === deadline || held.current) return;
      met.current = deadline;
      void refresh();
    }, TICK);
    return () => window.clearInterval(id);
  }, [deadline, refresh, time]);

  /* ---------------------------------------------------------- making a link */
  const attempt = useRef('');
  const another = useCallback(() => {
    attempt.current = crypto.randomUUID();
  }, []);
  const issue = useCallback<Data['issue']>(
    async (offer, installments, note) => {
      if (navigator.onLine === false) return { status: 'offline' };
      attempt.current ||= crypto.randomUUID();
      const r = await createLinkAction({
        workspaceId: ws,
        versionId: offer.versionId,
        installments,
        note,
        requestKey: attempt.current,
      });
      if (r.status === 'ok') {
        /* The next press is another link; asking again for this one would be refused. */
        attempt.current = '';
        setNow(time());
        return r;
      }
      if (r.status === 'stale') {
        const all = r.offers;
        if (!all) return { status: 'unsure' };
        setOffers(all);
        const same = sameOffer(all, offer);
        return {
          status: 'stale',
          from: offer.priceMinor,
          to: same?.priceMinor ?? null,
        };
      }
      if (r.status === 'duplicate') attempt.current = '';
      /* The answer has to be on the page as well: no seat, no more links today, or a link that is in the list. */
      if (
        r.status === 'full' ||
        r.status === 'daily' ||
        r.status === 'duplicate'
      )
        await refresh();
      return r;
    },
    [ws, time, refresh],
  );
  const arrive = useCallback(
    (link: Link) => {
      const home = cache.current.get(HOME)?.page;
      if (!home) return;
      const known = home.items.some((x) => x.id === link.id);
      const page: LinksPage = known
        ? home
        : {
            ...home,
            total: home.total + 1,
            pool: home.pool + 1,
            page: 1,
            counts: {
              ...home.counts,
              all: home.counts.all + 1,
              open: home.counts.open + 1,
            },
            items: [link, ...home.items].slice(0, home.page_size),
            next: home.next ?? link,
            allowance: {
              ...home.allowance,
              used: home.allowance.used + 1,
            },
          };
      wanted.current = HOME;
      window.clearTimeout(typing.current);
      running.current.clear();
      cache.current.set(HOME, { page, at: 0 });
      setQ(EVERYTHING);
      setBusy(false);
      setFailed(false);
      setShown({ q: EVERYTHING, page });
      setFacts(page);
      /* Confirmed by the server once the row has landed. */
      window.setTimeout(() => {
        if (here.current && !held.current) void refresh();
      }, 1400);
    },
    [refresh],
  );

  const on =
    (q.payment ? 1 : 0) +
    (q.market ? 1 : 0) +
    (q.currency ? 1 : 0) +
    (q.duration ? 1 : 0) +
    (q.createdOn ? 1 : 0) +
    (q.sort !== 'newest' ? 1 : 0);
  const find = useMemo<Finding>(
    () => ({
      q,
      data: shown?.page ?? null,
      shownTab: shown?.q.tab ?? 'all',
      busy,
      on,
      narrowed: on > 0 || !!q.search.trim(),
      set,
      clear,
      warm,
    }),
    [q, shown, busy, on, set, clear, warm],
  );
  const allowance = useMemo(
    () => ({
      used: facts?.allowance.used ?? 0,
      limit: facts?.allowance.limit ?? 50,
      free: Date.parse(facts?.allowance.free_at ?? '') || 0,
    }),
    [facts],
  );
  const room = facts?.room ?? null;
  const daily = allowance.used >= allowance.limit && allowance.free > now;
  const block: Block = !facts
    ? null
    : !facts.can.links
      ? 'off'
      : !offers.length
        ? 'nopackages'
        : room && room.limit !== null && room.used >= room.limit
          ? 'full'
          : daily
            ? 'daily'
            : null;
  const value = useMemo<Data>(
    () => ({
      status: failed ? 'failed' : shown ? 'ready' : 'loading',
      retrying,
      retry: () => void retry(),
      blind: failed && !fixed,
      offers,
      facts,
      room,
      allowance,
      block,
      canSplit: facts?.can.split ?? false,
      messages: fixed?.messages ?? NO_MESSAGES,
      host: fixed?.host ?? '',
      find,
      hold,
      another,
      issue,
      arrive,
    }),
    [
      failed,
      shown,
      retrying,
      retry,
      fixed,
      offers,
      facts,
      room,
      allowance,
      block,
      find,
      hold,
      another,
      issue,
      arrive,
    ],
  );
  return (
    <DataContext.Provider value={value}>
      <NowContext.Provider value={now}>{children}</NowContext.Provider>
    </DataContext.Provider>
  );
}
