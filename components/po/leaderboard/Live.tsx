'use client';

/** The leaderboard on real records: what the page opens with, its address, and its two decisions. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  decideMonthAction,
  prepareMonthAction,
  readLeaderboardsAction,
  readLedgerAction,
  type Changed,
} from '../../../app/(app)/po-leaderboard';
import type { LedgerRead } from '../../../lib/platform-owner/leaderboard';
import type { LeaderboardFirst } from '../../../lib/platform-owner/leaderboard.server';
import { useShellCopy } from '../../shell/wo/hooks';
import { useDeckContext } from '../deck/context';
import { WsTile } from '../deck/shared';
import { All } from './All';
import { Board, type Place } from './Board';
import { copyOf, words } from './copy';
import './leaderboard.css';
import { lookOf, settledOf, waitingOf, type Kind } from './model';
import { Failed, Loading } from './Waiting';

const PAGE = '/workspace-leaderboard';
/** Read again when the page comes back into view after a while: somebody else may have decided meanwhile. */
const STALE = 60_000;
function useReturning(read: () => void) {
  const last = useRef(0),
    go = useRef(read);
  useEffect(() => {
    go.current = read;
  });
  useEffect(() => {
    last.current = Date.now();
    const on = () => {
      if (document.hidden || Date.now() - last.current < STALE) return;
      last.current = Date.now();
      go.current();
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
}

/** Where every workspace stood when the overview was last on screen, for this visit only. */
let stood: ReadonlyMap<string, Kind> = new Map();

export function LiveLeaderboards({
  first,
}: {
  first: Promise<LeaderboardFirst | null>;
}) {
  const { locale } = useShellCopy(),
    c = copyOf(locale);
  return (
    <Suspense fallback={<Loading all label={c.loading} />}>
      <Leaderboards first={first} />
    </Suspense>
  );
}
function Leaderboards({ first }: { first: Promise<LeaderboardFirst | null> }) {
  const opened = use(first),
    [read, setRead] = useState(opened),
    [before] = useState(() => stood),
    { locale } = useShellCopy(),
    router = useRouter(),
    c = copyOf(locale),
    today = read?.today ?? '2000-01-01',
    w = useMemo(() => words(locale, today), [locale, today]);
  const again = async () => {
    const next = await readLeaderboardsAction();
    if (next) setRead(next);
  };
  useReturning(() => void again());
  useEffect(() => {
    if (read) stood = new Map(read.rows.map((r) => [r.id, r.kind]));
  }, [read]);
  if (!read) return <Failed c={c} onAgain={() => void again()} />;
  return (
    <All
      rows={read.rows.map((r) => ({
        ...r,
        tile: (
          <WsTile
            w={{
              id: r.id,
              label: r.label,
              finish: r.finish,
              clients: null,
              since: null,
            }}
            size={40}
          />
        ),
      }))}
      before={before}
      today={read.today}
      href={(id) => `${PAGE}?workspace=${id}`}
      onOpen={(id) => router.push(`${PAGE}?workspace=${id}`)}
      onPrepare={async (id) => {
        const {
          answer,
          read: ledger,
          out,
        } = await safe(prepareMonthAction(id));
        if (ledger)
          setRead(
            (r) =>
              r && {
                ...r,
                today: ledger.today,
                rows: r.rows.map((x) =>
                  x.id === id
                    ? { ...x, ...lookOf(id, ledger.ledger, ledger.today) }
                    : x,
                ),
              },
          );
        return { answer, out };
      }}
      c={c}
      w={w}
    />
  );
}

/** A request that never came back is an answer too. */
const safe = (p: Promise<Changed>): Promise<Changed> =>
  p.catch(() => ({ answer: 'lost', read: null }) as const);

export function LiveLeaderboard({
  ws,
  first,
}: {
  ws: string;
  first: Promise<LedgerRead | null>;
}) {
  const { locale } = useShellCopy(),
    c = copyOf(locale);
  return (
    <Suspense key={ws} fallback={<Loading label={c.loading} />}>
      <Workspace ws={ws} first={first} />
    </Suspense>
  );
}
function Workspace({
  ws,
  first,
}: {
  ws: string;
  first: Promise<LedgerRead | null>;
}) {
  const opened = use(first),
    [read, setRead] = useState(opened),
    { locale } = useShellCopy(),
    shell = useDeckContext(),
    path = usePathname(),
    query = useSearchParams(),
    router = useRouter(),
    c = copyOf(locale),
    today = read?.today ?? '2000-01-01',
    w = useMemo(() => words(locale, today), [locale, today]),
    working = useRef(false),
    waiting = read && waitingOf(read.ledger)?.month;
  const again = async () => {
    if (working.current) return;
    const next = await readLedgerAction(ws).catch(() => null);
    if (next && !working.current) setRead(next);
  };
  useReturning(() => void again());
  const change = async (p: Promise<Changed>) => {
    working.current = true;
    const done = await safe(p);
    if (done.read) setRead(done.read);
    working.current = false;
    return done;
  };
  /* The next workspace that waits is asked for only once this one is decided. */
  const [next, setNext] = useState<{ id: string; label: string } | null>(null);
  const others = () =>
    void readLeaderboardsAction()
      .then((all) => {
        const r = all?.rows.find((x) => x.kind === 'wait' && x.id !== ws);
        setNext(r ? { id: r.id, label: r.label } : null);
      })
      .catch(() => {});
  const go = useCallback(
    (to: Place, how?: 'replace') => {
      const q = new URLSearchParams({ workspace: ws });
      if (to.month) q.set('month', to.month);
      if (to.view) q.set('view', to.view);
      if (to.client) q.set('client', to.client);
      const url = `${PAGE}${to.month && to.month === waiting ? '/review' : ''}?${q}`;
      if (how) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    },
    [ws, waiting],
  );
  if (!read) return <Failed c={c} onAgain={() => void again()} />;
  const month = query.get('month');
  return (
    <Board
      ws={{ id: ws, label: shell?.byId.get(ws)?.label ?? '' }}
      ledger={read.ledger}
      today={read.today}
      place={{
        /* `/review` without a month is the month that waits. */
        month:
          month ??
          (path.endsWith('/review') ? waiting : undefined) ??
          undefined,
        client: query.get('client') ?? undefined,
        view: query.get('view') === 'out' ? 'out' : undefined,
      }}
      go={go}
      decide={async (id, v, shown) => {
        const { answer: a } = await change(decideMonthAction(ws, id, v, shown));
        if (a === 'done') others();
        return a;
      }}
      look={async (id, v) => {
        working.current = true;
        const now = await readLedgerAction(ws).catch(() => null);
        working.current = false;
        if (!now) return 'lost';
        setRead(now);
        const a = settledOf(now.ledger, id, v);
        if (a === 'done') others();
        return a;
      }}
      prepare={() => change(prepareMonthAction(ws))}
      hrefs={{
        features: `/workspaces/${ws}?section=features`,
        client: (id) => `/clients/${id}?workspace=${ws}`,
      }}
      next={
        next
          ? {
              label: next.label,
              open: () => router.push(`${PAGE}/review?workspace=${next.id}`),
            }
          : undefined
      }
      c={c}
      w={w}
    />
  );
}

/** The page while its address is still opening. */
export function OpeningLeaderboard() {
  const { locale } = useShellCopy(),
    one = useSearchParams().has('workspace');
  return <Loading all={!one} label={copyOf(locale).loading} />;
}
