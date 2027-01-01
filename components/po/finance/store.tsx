'use client';

/** The money pages' state: where they stand, what is in the book, and every change on its way to the server and back. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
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
import { useShellCopy } from '../../shell/wo/hooks';
import { useDeckContext } from '../deck/context';
import type { Figure } from '../people/figure';
import {
  before,
  daysOf,
  egpOf,
  history,
  isHere,
  monthOf,
  read,
  shareOf,
  pointsMonthOf,
  shiftMonth,
  type Book,
  type Client,
  type Cur,
  type Day,
  type Due,
  type Line,
  type Payment,
  type Price,
  type Purchase,
  type Refund,
  type Staff,
  type View,
  type Waiting,
  type Workspace,
} from './model';
import {
  emptyBook,
  lay,
  type Answer,
  type BaseRow,
  type Found,
  type Port,
  type RefundRow,
  type Slice,
  type UpgradeRow,
  type Why,
} from './port';
import { count, monthName, sayFor, type Noun, type Say } from './words';

export type PlaceId = 'money' | 'payments' | 'salaries';
export const PATH: Record<PlaceId, string> = {
  money: '/reports',
  payments: '/payments',
  salaries: '/payroll',
};
export type Note = { id: number; text: string; bad?: boolean };
/** Longer than any answer takes. After it nobody can say whether it arrived, so the page looks again and says what is there. */
const LONG = 20_000;
/** How long everybody walks from one page to the next. The router's own redraw waits until they have arrived. */
const WALK = 760;

export type Fin = {
  TODAY: string;
  /** Today is the last day of this month. */
  lastDay: boolean;
  THIS_MONTH: string;
  /** Nothing happened before it. */ FIRST_MONTH: string;
  /** What this browser remembers is kept under this name. */ memory: string;
  base: string;
  place: PlaceId | null;
  x: Say;
  locale: 'en' | 'ar';
  rtl: boolean;
  status: 'loading' | 'ready' | 'failed';
  retry: () => void;
  /** Another month is on its way. */ busy: boolean;
  book: Book;
  month: string;
  setMonth: (m: string) => void;
  /** One month back or on, counted from the last press even if the page has not caught up. */ stepMonth: (
    by: number,
  ) => void;
  ws: Workspace | null;
  now: View;
  was: View | null;
  year: ReturnType<typeof history>;
  days: Day[];
  figure: (s: Staff) => Figure;
  first: (name: string) => string;
  client: (id: string) => Client;
  wsOf: (id: string) => Workspace;
  n: (n: number, noun: Noun) => string;
  mName: (m?: string, short?: boolean) => string;
  /** Part of the address, so any inner state can be linked to. */
  param: (k: string) => string | null;
  setParam: (k: string, v: string | null) => void;
  href: (p: PlaceId, more?: Record<string, string>) => string;
  go: (p: PlaceId, more?: Record<string, string>) => void;
  teamLink: (person: string, month: string) => string;
  act: {
    rate: (w: Waiting, rate: number) => Promise<boolean>;
    record: (due: Due, on: string) => Promise<boolean>;
    undo: (p: Payment) => Promise<boolean>;
    paid: (ids: string[]) => Promise<boolean>;
    base: (id: string, minor: number, cur?: Cur) => Promise<boolean>;
    line: (
      id: string,
      kind: Line['kind'],
      minor: number,
      why: string,
    ) => Promise<boolean>;
    carry: () => Promise<boolean>;
    price: (list: Price[]) => Promise<boolean>;
    close: (
      month: string,
      ws: string,
    ) => Promise<{ unsettled: number; waiting: number } | null>;
    purchase: (sub: string) => Promise<Purchase | null>;
    /** `changed`: what was on screen is not true any more, so it has to be read again before asking again. */
    refund: (row: RefundRow, about: About) => Promise<boolean | 'changed'>;
    upgrade: (row: UpgradeRow, about: About) => Promise<boolean | 'changed'>;
    find: (term: string) => Promise<Found[] | null>;
    /** On-demand bounded line loader for large months (>2,000 lines). Merges returned page into `book`. */
    loadLines: (input: {
      month: string;
      workspaceId?: string | null;
      kind?: 'in' | 'back' | 'undo' | null;
      search?: string | null;
      page?: number;
      pageSize?: number;
    }) => Promise<{
      page: number;
      totalPages: number;
      totalMatched: number;
    } | null>;
    /** On-demand bounded open-dues loader when open dues exceed 1,000. Merges returned page into `book`. */
    loadDues: (input: {
      workspaceId?: string | null;
      search?: string | null;
      page?: number;
      pageSize?: number;
    }) => Promise<{
      page: number;
      totalPages: number;
      totalMatched: number;
    } | null>;
  };
  /** Why the last change was not kept, in words. */ whyNot: string;
  note: Note | null;
  say: (text: string, bad?: boolean) => void;
};
/** What the page writes down until the server's own lines are read: the package, and the owner's part. */
type About = { pack: string; share: number; coach?: string };
const Context = createContext<Fin | null>(null);
export function useFin(): Fin {
  const f = useContext(Context);
  if (!f) throw new Error('The money pages are used outside their store');
  return f;
}
const NOBODY: Client = { id: '', name: '', ws: '', pack: '', since: '' };
const NOWHERE: Workspace = { id: '', name: '', finish: 0, share: 0 };
let ids = 0;

export type StoreProps = {
  port: Port;
  /** What was read before the page was drawn. Null: it could not be read. Undefined: it is still on its way. */
  start: Book | null | undefined;
  today: string;
  base?: string;
  memory: string;
  /** Where the Team page is. */
  team?: string;
  children: ReactNode;
};
export function FinanceStore({
  port,
  start,
  today,
  base = '',
  memory,
  team = '',
  children,
}: StoreProps) {
  const blank = useMemo(() => emptyBook(today), [today]);
  const [book, setBook] = useState<Book>(start ?? blank);
  const [status, setStatus] = useState<Fin['status']>(
    start === undefined ? 'loading' : start ? 'ready' : 'failed',
  );
  const [note, setNote] = useState<Note | null>(null),
    [why, setWhy] = useState<Why>('failed'),
    lastWhy = useRef<Why>('failed');
  const { locale: l, dir } = useShellCopy(),
    locale = l === 'ar' ? 'ar' : 'en',
    x = sayFor(locale),
    deck = useDeckContext(),
    router = useRouter();
  const TODAY = book.today,
    THIS_MONTH =
      monthOf(
        TODAY,
      ) /* The month before this one can always be opened: salaries are often paid a few days late. */,
    FIRST_MONTH =
      book.first < shiftMonth(THIS_MONTH, -1)
        ? book.first
        : shiftMonth(THIS_MONTH, -1);

  /* ---- where we are */
  const routed = useSearchParams(),
    path = usePathname() ?? '/',
    search = routed?.toString() ?? '',
    outside = `${path}?${search}`;
  /**
   * Kept here as well as in the address. The router redraws the whole shell when the address changes, which a press should not
   * have to wait for: the drawing answers at once and the address follows.
   */
  const [loc, setLoc] = useState({ from: outside, path, q: search });
  if (loc.from !== outside) setLoc({ from: outside, path, q: search });
  const query = useMemo(() => new URLSearchParams(loc.q), [loc.q]);
  const tail = loc.path.startsWith(base)
    ? loc.path.slice(base.length)
    : loc.path;
  const place: PlaceId | null =
    tail === '' || tail === '/' || tail === PATH.money
      ? 'money'
      : tail === PATH.payments
        ? 'payments'
        : tail === PATH.salaries
          ? 'salaries'
          : null;
  /** The address the page is on its way to. The browser gets it when everybody has arrived. */
  const walk = useRef<{
    path: string;
    q: string;
    timer: number;
    sent: boolean;
  } | null>(null);
  const write = (p: string, q: string) => {
    if (window.location.search !== (q ? `?${q}` : ''))
      History.prototype.replaceState.call(
        window.history,
        window.history.state,
        '',
        `${p}${q ? `?${q}` : ''}`,
      );
  };
  useEffect(() => {
    const w = walk.current;
    if (!w) return;
    /* It has arrived, or somebody went elsewhere in the meantime. */
    if (path === w.path) {
      if (w.sent) write(w.path, w.q);
      walk.current = null;
    } else if (w.sent) walk.current = null;
  }, [outside, path]);
  useEffect(
    () => () => {
      if (walk.current) window.clearTimeout(walk.current.timer);
    },
    [],
  );
  const visit = useCallback(
    (to: string) => {
      const u = new URL(to, window.location.origin),
        q = u.searchParams.toString();
      if (walk.current) window.clearTimeout(walk.current.timer);
      setLoc((s) => ({ ...s, path: u.pathname, q }));
      const w = { path: u.pathname, q, sent: false, timer: 0 };
      walk.current = w;
      w.timer = window.setTimeout(() => {
        w.sent = true;
        if (window.location.pathname === w.path) {
          write(w.path, w.q);
          walk.current = null;
          return;
        }
        router.push(`${w.path}${w.q ? `?${w.q}` : ''}`, { scroll: false });
      }, WALK);
    },
    [router],
  );
  /* The shell's own links to these pages walk inside the drawing too, instead of loading it again. */
  useEffect(() => {
    const go = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.(
        'a[href]',
      ) as HTMLAnchorElement | null;
      if (
        !a ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        a.target === '_blank' ||
        a.origin !== window.location.origin
      )
        return;
      const u = new URL(a.href);
      if (
        !Object.values(PATH).some((p) => u.pathname === base + p) ||
        u.searchParams.get('view') === 'legacy' ||
        u.searchParams.has('drilldown')
      ) {
        if (walk.current && !walk.current.sent) {
          window.clearTimeout(walk.current.timer);
          walk.current = null;
        }
        return;
      }
      /* Another workspace is the shell's to choose. */
      if (
        u.pathname !== base + PATH.salaries &&
        (u.searchParams.get('workspace') ?? '') !==
          (new URLSearchParams(window.location.search).get('workspace') ?? '')
      )
        return;
      e.preventDefault();
      visit(u.pathname + u.search);
    };
    document.addEventListener('click', go, true);
    return () => document.removeEventListener('click', go, true);
  }, [base, visit]);
  const setParam = useCallback((k: string, v: string | null) => {
    const w = walk.current,
      q = new URLSearchParams(w ? w.q : window.location.search);
    if (v === null) q.delete(k);
    else q.set(k, v);
    const s = q.toString();
    /* Straight to the browser, not through the router: nothing outside this drawing depends on it. */
    if (w) w.q = s;
    else write(window.location.pathname, s);
    setLoc((o) => ({ ...o, q: s }));
  }, []);

  /* ---- the book */
  const here = useRef({ book, port });
  useEffect(() => {
    here.current = { book, port };
  });
  const put = useCallback((s: Slice) => {
    setBook((b) => lay(b, s));
  }, []);
  const reading = useRef(0),
    later = useRef(0);
  /** Refreshes the active month (and open dues) without re-downloading up to 6 historical months. */
  const refresh = useCallback(async (): Promise<Book | null> => {
    const at = ++reading.current,
      { book: b, port: p } = here.current,
      now = monthOf(b.today);
    const active = new URLSearchParams(window.location.search).get('month');
    const target =
      active && /^20\d\d-(0[1-9]|1[0-2])$/.test(active) ? active : now;
    const s = await p.read([target], true).catch(() => null);
    if (!s) return null;
    if (at === reading.current) put(s);
    return lay(b, s);
  }, [put]);
  const soon = useCallback(() => {
    if (!here.current.port.live) return;
    reading.current += 1;
    window.clearTimeout(later.current);
    later.current = window.setTimeout(() => void refresh(), 1600);
  }, [refresh]);
  useEffect(() => () => window.clearTimeout(later.current), []);
  const retry = useCallback(() => {
    setStatus('loading');
    void refresh().then((b) => setStatus(b ? 'ready' : 'failed'));
  }, [refresh]);
  /* Somebody else records payments too: whoever comes back to this window sees it. */
  useEffect(() => {
    let seen = Date.now();
    const look = () => {
      if (document.hidden) {
        seen = Date.now();
        return;
      }
      if (
        here.current.port.live &&
        Date.now() - seen > 45_000 &&
        !flying.current.size
      ) {
        seen = Date.now();
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [refresh]);

  const wish = query.get('month'),
    want =
      wish &&
      /^20\d\d-(0[1-9]|1[0-2])$/.test(wish) &&
      wish >= FIRST_MONTH &&
      wish <= THIS_MONTH
        ? wish
        : THIS_MONTH;
  /* A month that is not here yet is fetched while the one before it stays on screen. */
  const [shown, setShown] = useState(want),
    ready = isHere(book, want);
  if (ready && shown !== want) setShown(want);
  const month = ready ? want : isHere(book, shown) ? shown : THIS_MONTH,
    busy = status === 'ready' && !ready;
  const asked = useRef(new Set<string>());
  const fetchMonths = useCallback(
    (list: string[]) => {
      const need = list.filter(
        (m) => !isHere(here.current.book, m) && !asked.current.has(m),
      );
      if (!need.length) return;
      need.forEach((m) => asked.current.add(m));
      void here.current.port
        .read(need, false)
        .catch(() => null)
        .then((s) => {
          need.forEach((m) => asked.current.delete(m));
          if (s) put(s);
          else {
            setNote({ id: ++ids, text: sayFor(locale).monthLost, bad: true });
            setShown((q) => {
              setParam(
                'month',
                q === monthOf(here.current.book.today) ? null : q,
              );
              return q;
            });
          }
        });
    },
    [locale, put, setParam],
  );
  useEffect(() => {
    if (status !== 'ready') return;
    if (!ready) {
      fetchMonths([want].filter((m) => m >= FIRST_MONTH));
      return;
    }
    /* Load only the immediate previous month lazily for MoM comparison; never prefetch -2 eagerly. */
    const prev = shiftMonth(want, -1);
    if (prev < FIRST_MONTH || isHere(book, prev)) return;
    const t = window.setTimeout(() => fetchMonths([prev]), 800);
    return () => window.clearTimeout(t);
  }, [status, ready, want, FIRST_MONTH, fetchMonths, book]);

  /* Salaries belong to the platform, never to one workspace. */
  const deckWs = place === 'salaries' ? null : (deck?.ws?.id ?? null),
    ws = useMemo(
      () => book.workspaces.find((w) => w.id === deckWs) ?? null,
      [book.workspaces, deckWs],
    );
  const now = useMemo(
    () => read(book, month, ws?.id ?? null),
    [book, month, ws],
  );
  const was = useMemo(
    () => before(book, month, ws?.id ?? null),
    [book, month, ws],
  );
  const year = useMemo(() => history(book, ws?.id ?? null), [book, ws]);
  const days = useMemo(() => daysOf(now), [now]);
  const say = useCallback(
    (text: string, bad = false) => setNote({ id: ++ids, text, bad }),
    [],
  );
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(
      () => setNote((n) => (n?.id === note.id ? null : n)),
      note.bad ? 7000 : 4600,
    );
    return () => clearTimeout(t);
  }, [note]);

  /* ---- changes */
  const flying = useRef(new Map<string, Promise<unknown>>()),
    keys = useRef(new Map<string, string>()),
    held = useRef(new Map<string, object>());
  /** The same request keeps its key until it has an answer, so that asking again can never do it twice. */
  const keyOf = (what: string) => {
    let k = keys.current.get(what);
    if (!k) keys.current.set(what, (k = crypto.randomUUID()));
    return k;
  };
  /**
   * What went out and was not answered goes out again as it was, whatever was read since: with a new version of the plan and a new key
   * the same refund or upgrade would count twice.
   */
  const asSent = <T extends object>(what: string, row: T): T => {
    const had = held.current.get(what) as T | undefined;
    if (!had) held.current.set(what, row);
    return had ?? row;
  };
  const answered = (what: string) => {
    keys.current.delete(what);
    held.current.delete(what);
  };
  /**
   * Every change goes the same way: to the server, and only then into the book. An answer that never comes is not a no: the page
   * reads again and looks whether it is there.
   */
  function run<T extends object, R>(
    what: string,
    ask: (key: string) => Promise<Answer<T>>,
    change: (b: Book, got: T) => Book,
    done: (b: Book) => boolean,
    give: (got: T | null) => R,
    /** The book can't tell this change from somebody else's: the same request is sent once more, and the server knows its own. */
    twice = false,
  ): Promise<R | null> {
    /* The same thing asked twice, before the first has landed, is one thing. */
    const on = flying.current.get(what);
    if (on) return on as Promise<R | null>;
    const go = (async (): Promise<R | null> => {
      const send = () =>
        Promise.race([
          ask(keyOf(what)).catch((): Answer<T> => ({ ok: false, why: 'lost' })),
          new Promise<Answer<T>>((r) =>
            setTimeout(() => r({ ok: false, why: 'lost' }), LONG),
          ),
        ]);
      let got = await send();
      if (twice && !got.ok && got.why === 'lost') {
        got = await send();
        if (got.ok) {
          answered(what);
          await refresh();
          return give(got);
        }
        if (got.why === 'lost') {
          await refresh();
          lastWhy.current = 'lost';
          setWhy('lost');
          return null;
        }
      }
      if (got.ok) {
        answered(what);
        setBook((b) => change(b, got));
        soon();
        return give(got);
      }
      if (got.why === 'lost') {
        const b = await refresh();
        if (b && done(b)) {
          answered(what);
          return give(null);
        }
        lastWhy.current = b ? 'failed' : 'lost';
        setWhy(lastWhy.current);
        return null;
      }
      if (got.why !== 'failed') answered(what);
      if (got.why === 'changed' || got.why === 'blocked') await refresh();
      lastWhy.current = got.why;
      setWhy(got.why);
      return null;
    })().finally(() => {
      flying.current.delete(what);
    });
    flying.current.set(what, go);
    return go;
  }
  const yes = () => true,
    no = (r: boolean | null) => r === true;
  const person = (b: Book, id: string, f: (s: Staff) => Staff): Book => ({
    ...b,
    staff: b.staff.map((s) => (s.id === id ? f(s) : s)),
  });
  const payOf = (id: string) =>
    book.staff.find((s) => s.id === id)?.pay[month] ?? null;
  const setBases = (what: string, rows: Omit<BaseRow, 'key'>[]) =>
    run(
      what,
      (key) =>
        port.bases(
          month,
          rows.map((r, i) => ({
            ...r,
            key: i ? keyOf(`${what}|${r.id}`) : key,
          })),
        ),
      (b, got: { revs: Record<string, number> }) => {
        rows.forEach((r) => keys.current.delete(`${what}|${r.id}`));
        return {
          ...b,
          staff: b.staff.map((s) => {
            const r = rows.find((q) => q.id === s.id),
              p = s.pay[month];
            return r && p
              ? {
                  ...s,
                  cur: month === THIS_MONTH ? r.cur : s.cur,
                  pay: {
                    ...s.pay,
                    [month]: {
                      ...p,
                      base: r.minor,
                      cur: r.cur,
                      market: r.market,
                      rev: got.revs[r.id] ?? r.rev + 1,
                      total: undefined,
                    },
                  },
                }
              : s;
          }),
        };
      },
      (b) =>
        rows.every(
          (r) =>
            b.staff.find((s) => s.id === r.id)?.pay[month]?.base === r.minor,
        ),
      yes,
    ).then(no);
  const act: Fin['act'] = {
    rate: (w, rate) =>
      run(
        `rate|${w.id}|${rate}`,
        () => port.rate(w.cur, w.day, rate),
        (b) => {
          const is = (p: { cur: Cur; rate: number | null; on: string }) =>
            p.rate === null && p.cur === w.cur && p.on === w.day;
          return {
            ...b,
            rates: { ...b.rates, [w.cur]: rate / 10_000 },
            payments: b.payments.map((p) =>
              is({ ...p, on: p.day ?? p.on })
                ? { ...p, rate, fresh: true, typed: TODAY }
                : p,
            ),
            refunds: b.refunds.map((r) =>
              r.undo && is(r) ? { ...r, rate, typed: TODAY } : r,
            ),
          };
        },
        (b) => !read(b, month).waiting.some((q) => q.id === w.id),
        yes,
      ).then(no),
    record: (d, on) =>
      run(
        `record|${d.id}|${d.ref?.rev ?? 0}|${on}`,
        (key) => port.record(d, on, key),
        (b, got) => {
          const share = d.ref
              ? d.share
              : shareOf(
                  d.minor,
                  b.workspaces.find((w) => w.id === d.ws)!.share,
                ),
            { waits, on: due, ref, ...same } = d;
          void waits;
          const pay: Payment = {
            ...same,
            id: d.id.replace(/^d-/, 'p-'),
            why: d.seq > 1 ? 'next' : d.why,
            rate: d.cur === 'EGP' ? 10_000 : null,
            ...(d.cur === 'EGP'
              ? {}
              : { day: got.day, ...(port.live ? { bankMay: true } : {}) }),
            share,
            on: got.day,
            ...(got.day === on ? {} : { paidOn: on }),
            due,
            fresh: true,
            ...(ref ? { ref: { ...ref, rev: got.rev, tail: got.event } } : {}),
          };
          return {
            ...b,
            plans: stepped(b, d.plan, d.seq, on),
            dues: b.dues.flatMap((q) =>
              q.id === d.id
                ? []
                : [
                    q.plan && q.plan === d.plan && q.seq === d.seq + 1 && due
                      ? { ...q, waits: undefined }
                      : q,
                  ],
            ),
            payments: [
              ...b.payments.filter((p) => p.id !== pay.id || p.undone),
              pay,
            ],
          };
        },
        (b) => !b.dues.some((q) => q.id === d.id),
        yes,
      ).then(no),
    undo: (p) =>
      run(
        `undo|${p.id}|${p.ref?.rev ?? 0}`,
        (key) => port.undo(p, key),
        (b, got) => {
          const back: Due = {
            id: p.id.replace(/^p-/, 'd-'),
            client: p.client,
            ws: p.ws,
            why: p.why,
            seq: p.seq,
            of: p.of,
            minor: p.minor,
            cur: p.cur,
            share: p.share,
            on: p.due === undefined ? (p.paidOn ?? p.on) : p.due,
            ...(p.pack ? { pack: p.pack } : {}),
            ...(p.plan ? { plan: p.plan } : {}),
            ...(p.ref
              ? { ref: { ...p.ref, rev: got.rev, tail: got.event } }
              : {}),
          };
          /* Taken back in a later month: that month loses it, and the month it came in stays as it was. */
          const same = monthOf(p.on) === monthOf(got.day),
            gone = {
              id: `u-${p.id}`,
              pay: p.id,
              client: p.client,
              ws: p.ws,
              minor: p.minor,
              cur: p.cur,
              rate: p.cur === 'EGP' ? 10_000 : null,
              share: p.share,
              on: got.day,
              undo: true,
              ...(port.live && p.cur !== 'EGP' ? { bankMay: true } : {}),
            };
          return {
            ...b,
            plans: stepped(b, p.plan, p.seq, null),
            payments: b.payments.map((q) =>
              q.id === p.id
                ? same
                  ? { ...q, undone: got.day }
                  : { ...q, id: `${q.id}-${p.ref?.rev ?? 0}`, kept: true }
                : q,
            ),
            refunds: same ? b.refunds : [...b.refunds, gone],
            dues: [...b.dues.filter((q) => q.id !== back.id), back],
          };
        },
        (b) => b.dues.some((q) => q.id === p.id.replace(/^p-/, 'd-')),
        yes,
      ).then(no),
    paid: (who) => {
      const rows = now.salaries.rows
          .filter(
            (r) => who.includes(r.staff.id) && r.net !== null && !r.pay.paid,
          )
          .map((r) => ({ id: r.staff.id, minor: r.net!, cur: r.staff.cur })),
        what = `paid|${month}|${rows.map((r) => `${r.id}:${r.minor}`).join()}`;
      if (!rows.length) return Promise.resolve(false);
      return run(
        what,
        () =>
          port.pay(
            month,
            rows.map((r) => ({
              ...r,
              key: keyOf(`paid|${month}|${r.id}|${r.minor}`),
            })),
          ),
        (b, got) => {
          rows.forEach((r) =>
            keys.current.delete(`paid|${month}|${r.id}|${r.minor}`),
          );
          return {
            ...b,
            staff: b.staff.map((s) => {
              const r = rows.find((q) => q.id === s.id),
                p = s.pay[month];
              return r && p
                ? {
                    ...s,
                    pay: {
                      ...s.pay,
                      [month]: { ...p, paid: got.day, total: r.minor },
                    },
                  }
                : s;
            }),
          };
        },
        (b) =>
          rows.every(
            (r) => b.staff.find((s) => s.id === r.id)?.pay[month]?.paid,
          ),
        yes,
      ).then(no);
    },
    base: (id, minor, cur) => {
      const p = payOf(id),
        s = book.staff.find((q) => q.id === id);
      if (!s) return Promise.resolve(false);
      const c = cur ?? p?.cur ?? s.cur;
      return setBases(`base|${month}|${id}|${minor}|${c}|${p?.rev ?? 0}`, [
        {
          id,
          minor,
          cur: c,
          market: marketOf(c, p?.market ?? p?.last?.market),
          rev: p?.rev ?? 0,
        },
      ]);
    },
    line: (id, kind, minor, text) => {
      const cur =
        now.salaries.rows.find((r) => r.staff.id === id)?.staff.cur ?? 'EGP';
      return run(
        `line|${month}|${id}|${kind}|${minor}|${text}`,
        (key) => port.line({ id, month, kind, minor, cur, why: text, key }),
        (b, got) =>
          person(b, id, (s) => {
            const p = s.pay[month]!;
            return {
              ...s,
              pay: {
                ...s.pay,
                [month]: {
                  ...p,
                  total: undefined,
                  lines: [
                    ...p.lines,
                    { id: got.line, kind, minor, why: text, on: b.today },
                  ],
                },
              },
            };
          }),
        (b) =>
          (b.staff.find((s) => s.id === id)?.pay[month]?.lines.length ?? 0) >
          (payOf(id)?.lines.length ?? 0),
        yes,
      ).then(no);
    },
    carry: () => {
      const rows = book.staff.flatMap((s) => {
        const p = s.pay[month],
          q = lastPay(s, month);
        return p?.base === null && q
          ? [
              {
                id: s.id,
                minor: q.minor,
                cur: q.cur,
                market: marketOf(q.cur, q.market),
                rev: p.rev ?? 0,
              },
            ]
          : [];
      });
      return rows.length
        ? setBases(
            `carry|${month}|${rows.map((r) => `${r.id}:${r.minor}`).join()}`,
            rows,
          )
        : Promise.resolve(false);
    },
    /* A value is a new row. The rows before it stay, so an older month keeps the value it had. */
    price: (list) => {
      const what = `price|${list.map((p) => `${p.person}:${p.from}:${p.minor}`).join()}`,
        rows = list.map((p) => ({
          ...p,
          rev:
            book.prices.find((q) => q.person === p.person && q.from === p.from)
              ?.rev ?? 0,
        }));
      return run(
        what,
        () =>
          port.prices(
            rows.map((r) => ({
              ...r,
              key: keyOf(`price|${r.person}|${r.from}|${r.minor}|${r.rev}`),
            })),
          ),
        (b) => {
          rows.forEach((r) =>
            keys.current.delete(
              `price|${r.person}|${r.from}|${r.minor}|${r.rev}`,
            ),
          );
          return valued(b, rows);
        },
        (b) =>
          rows.every((r) =>
            b.prices.some(
              (q) =>
                q.person === r.person &&
                q.from === r.from &&
                q.minor === r.minor,
            ),
          ),
        yes,
      ).then(no);
    },
    close: (m, id) =>
      run(
        `close|${m}|${id}`,
        () => port.close(m, id),
        (b) => ({
          ...b,
          points: Object.fromEntries(
            Object.entries(b.points).map(([k, p]) => [
              k,
              p.month === m
                ? { ...p, open: p.open.filter((w) => w !== id) }
                : p,
            ]),
          ),
          staff: b.staff.map((s) => {
            /* The salary these points are in: that month's for a coach, the next for sales. */
            const at = [m, shiftMonth(m, 1)].find(
                (x) => pointsMonthOf(x, s) === m,
              ),
              p = at ? s.pay[at] : undefined;
            return p && !p.paid
              ? { ...s, pay: { ...s.pay, [at!]: { ...p, total: undefined } } }
              : s;
          }),
        }),
        (b) =>
          !Object.values(b.points).some(
            (p) => p.month === m && p.open.includes(id),
          ),
        (got) => ({
          unsettled: got?.unsettled ?? 0,
          waiting: got?.waiting ?? 0,
        }),
      ),
    purchase: (sub) => port.purchase(sub).catch(() => null),
    find: (term) => port.find(term).catch(() => null),
    refund: (now, about) => {
      const what = `refund|${now.sub}|${now.minor}|${now.about}|${now.coach}|${now.points}|${now.reason}`,
        row = asSent(what, now);
      return run(
        what,
        (key) => port.refund(row, key),
        (b, got) => {
          const share = Math.round(row.minor * about.share),
            line: Refund = {
              id: `r-${row.sub}-${row.back + row.minor}`,
              pay: '',
              sub: row.sub,
              client: row.client,
              ws: row.ws,
              minor: row.minor,
              cur: row.cur,
              rate: row.cur === 'EGP' ? 10_000 : null,
              ...(row.cur === 'EGP' ? {} : { bankMay: true }),
              share,
              on: got.day,
              pack: about.pack,
              ...(row.reason ? { said: row.reason } : {}),
              ...(about.coach
                ? { coach: about.coach, points: row.points }
                : {}),
            },
            same = (p: { client: string; ref?: { sub: string } }) =>
              p.ref ? p.ref.sub === row.sub : p.client === row.client;
          return {
            ...b,
            refunds: [...b.refunds, line],
            /* All of it: what was not paid yet is cancelled. A part: it stays to be paid. Until it is read again nothing paid here can be taken back. */
            dues: row.whole ? b.dues.filter((d) => !same(d)) : b.dues,
            payments: b.payments.map((p) =>
              same(p) ? { ...p, kept: true } : p,
            ),
          };
        },
        yes,
        yes,
        true,
      ).then((ok) =>
        ok ? true : lastWhy.current === 'changed' ? 'changed' : false,
      );
    },
    upgrade: (now, about) => {
      const what = `upgrade|${now.sub}|${now.offer}|${now.add}`,
        row = asSent(what, now);
      return run(
        what,
        (key) => port.upgrade(row, key),
        (b, got) =>
          !row.add
            ? b
            : {
                ...b,
                payments: [
                  ...b.payments,
                  {
                    id: `p-${got.id}`,
                    client: row.client,
                    ws: row.ws,
                    why: 'upgrade',
                    seq: 1,
                    of: 1,
                    minor: row.add,
                    cur: row.cur,
                    share: about.share,
                    pack: about.pack,
                    rate: row.cur === 'EGP' ? 10_000 : null,
                    ...(row.cur === 'EGP'
                      ? {}
                      : { day: got.day, bankMay: true }),
                    on: got.day,
                    fresh: true,
                    kept: true,
                    ref: { ob: '', sub: row.sub, raw: 0, rev: 0, tail: got.id },
                  },
                ],
              },
        yes,
        yes,
        true,
      ).then((ok) =>
        ok ? true : lastWhy.current === 'changed' ? 'changed' : false,
      );
    },
    loadLines: async (input) => {
      if (!here.current.port.readLines) return null;
      const res = await here.current.port.readLines(input).catch(() => null);
      if (!res) return null;
      setBook((b) => {
        const payIds = new Set(b.payments.map((p) => p.id));
        const refIds = new Set(b.refunds.map((r) => r.id));
        return {
          ...b,
          clients: { ...b.clients, ...res.clients },
          plans: { ...b.plans, ...res.plans },
          payments: [
            ...b.payments,
            ...res.payments.filter((p) => !payIds.has(p.id)),
          ],
          refunds: [
            ...b.refunds,
            ...res.refunds.filter((r) => !refIds.has(r.id)),
          ],
        };
      });
      return {
        page: res.page,
        totalPages: res.totalPages,
        totalMatched: res.totalMatched,
      };
    },
    loadDues: async (input) => {
      if (!here.current.port.readDues) return null;
      const res = await here.current.port.readDues(input).catch(() => null);
      if (!res) return null;
      setBook((b) => {
        const dueIds = new Set(b.dues.map((d) => d.id));
        return {
          ...b,
          clients: { ...b.clients, ...res.clients },
          plans: { ...b.plans, ...res.plans },
          dues: [...b.dues, ...res.dues.filter((d) => !dueIds.has(d.id))],
        };
      });
      return {
        page: res.page,
        totalPages: res.totalPages,
        totalMatched: res.totalMatched,
      };
    },
  };

  const href = (p: PlaceId, more: Record<string, string> = {}) => {
    const q = new URLSearchParams();
    if (ws && p !== 'salaries') q.set('workspace', ws.id);
    if (want !== THIS_MONTH) q.set('month', want);
    for (const [k, v] of Object.entries(more)) q.set(k, v);
    const s = q.toString();
    return `${base}${PATH[p]}${s ? `?${s}` : ''}`;
  };
  const byId = useMemo(
    () => new Map(book.workspaces.map((w) => [w.id, w])),
    [book.workspaces],
  );
  const value: Fin = {
    TODAY,
    THIS_MONTH,
    lastDay: new Date(Date.parse(TODAY) + 86_400_000).getUTCDate() === 1,
    FIRST_MONTH,
    memory,
    base,
    place,
    x,
    locale,
    rtl: dir === 'rtl',
    status,
    retry,
    busy,
    book,
    month,
    setMonth: (m) => setParam('month', m === THIS_MONTH ? null : m),
    ws,
    stepMonth: (by) => {
      const at = shiftMonth(
        (walk.current
          ? new URLSearchParams(walk.current.q)
          : new URLSearchParams(window.location.search)
        ).get('month') ?? THIS_MONTH,
        by,
      );
      if (at >= FIRST_MONTH && at <= THIS_MONTH)
        setParam('month', at === THIS_MONTH ? null : at);
    },
    now,
    was,
    year,
    days,
    figure: (s) => s.look,
    first: (name) => name.trim().split(/\s+/)[0]!,
    client: (id) => book.clients[id] ?? NOBODY,
    wsOf: (id) => byId.get(id) ?? NOWHERE,
    n: (q, noun) => count(locale, q, noun),
    mName: (m = month, short = false) => monthName(m, locale, short),
    param: (k) => query.get(k),
    setParam,
    href,
    go: (p, more) => visit(href(p, more)),
    teamLink: (id, m) =>
      `${team}/team?person=${id}&month=${m}&show=points&from=finance`,
    act,
    whyNot: x.troubles[why],
    note,
    say,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The market a currency can be paid in; the one they already have, wherever it allows that currency. */
const marketOf = (cur: Cur, had?: string) =>
  had && (cur === 'EGP' || had === 'International')
    ? had
    : cur === 'EGP'
      ? 'Egypt'
      : 'International';
/** The salary a month can start from: the one set most recently before it. */
export function lastPay(
  s: Staff,
  month: string,
): { month: string; minor: number; cur: Cur; market?: string } | null {
  const p = s.pay[month];
  if (p?.last) return p.last;
  const m = shiftMonth(month, -1),
    q = s.pay[m];
  return q?.base
    ? { month: m, minor: q.base, cur: q.cur ?? s.cur, market: q.market }
    : null;
}
const stepped = (
  b: Book,
  plan: string | undefined,
  seq: number,
  on: string | null,
): Book['plans'] =>
  plan && b.plans[plan]
    ? {
        ...b.plans,
        [plan]: b.plans[plan]!.map((s) =>
          s.seq === seq ? { ...s, paid: on } : s,
        ),
      }
    : b.plans;
/** New values, and what they make of the points that are not paid yet. */
export function valued(b: Book, rows: Price[]): Book {
  const prices = [
      ...b.prices.filter(
        (p) => !rows.some((q) => q.person === p.person && q.from === p.from),
      ),
      ...rows.map((r) => ({ ...r, rev: (r.rev ?? 0) + 1 })),
    ],
    points = { ...b.points };
  for (const r of rows)
    for (const [k, p] of Object.entries(points)) {
      const month = k.slice(-7);
      if (
        !k.startsWith(`${r.person}|`) ||
        p.month < r.from ||
        b.staff.find((s) => s.id === r.person)?.pay[month]?.paid
      )
        continue;
      const at = prices
        .filter((q) => q.person === r.person && q.from <= p.month)
        .sort((m, n) => n.from.localeCompare(m.from))[0];
      if (at?.from !== r.from) continue;
      const own =
        Math.sign(p.own) * Math.floor((Math.abs(p.own) * r.minor + 50) / 100);
      points[k] = {
        ...p,
        value: r.minor ? { minor: r.minor, cur: r.cur } : null,
        minor: Math.max(0, own + p.older.reduce((n, o) => n + o.minor, 0)),
      };
    }
  const who = new Set(rows.map((r) => r.person));
  return {
    ...b,
    prices,
    points,
    staff: b.staff.map((s) =>
      who.has(s.id)
        ? {
            ...s,
            pay: Object.fromEntries(
              Object.entries(s.pay).map(([m, p]) => [
                m,
                p.paid ? p : { ...p, total: undefined },
              ]),
            ),
          }
        : s,
    ),
  };
}
export { egpOf };
