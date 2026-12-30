'use client';

/** The leaderboard on made-up records inside the real shell. For the showcase only: nothing here reaches a server. */
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import '../leaderboard.css';
import { useShellCopy } from '../../../shell/wo/hooks';
import type { DeckWorkspace } from '../../deck/core';
import { DeckShell } from '../../deck/DeckView';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../deck/port';
import { WsTile } from '../../deck/shared';
import { All } from '../All';
import { Board, type Answer, type Place } from '../Board';
import { copyOf, words } from '../copy';
import {
  lookOf,
  settledOf,
  waitingOf,
  type Kind,
  type Ledger,
  type Out,
} from '../model';
import { Failed, Loading } from '../Waiting';
import {
  OUT,
  prepared,
  SITUATIONS,
  TODAY,
  without,
  type SampleState,
} from './data';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CARDS: DeckWorkspace[] = SITUATIONS.map((s) => ({
  id: s.id,
  label: s.label,
  finish: s.finish as DeckWorkspace['finish'],
  clients: s.clients,
  since: 2025,
}));
const fresh = () =>
  Object.fromEntries(SITUATIONS.map((s) => [s.id, s.ledger()])) as Record<
    string,
    Ledger
  >;

const kindsOf = (b: Record<string, Ledger>) =>
  new Map(SITUATIONS.map((s) => [s.id, lookOf(s.id, b[s.id]!, TODAY).kind]));

export function SampleBoard({
  state,
  children,
}: {
  state: SampleState;
  children: ReactNode;
}) {
  const base = `/showcase/po-leaderboard/${state}`;
  const { boot, port } = useMemo(() => shell(state), [state]);
  const [books, setBooks] = useState(fresh),
    [ok, setOk] = useState(state !== 'failed');
  const { locale } = useShellCopy(),
    path = usePathname().slice(base.length),
    query = useSearchParams();
  const c = copyOf(locale),
    w = useMemo(() => words(locale, TODAY), [locale]);
  const here = path.startsWith('/workspace-leaderboard');
  const ws = SITUATIONS.find((s) => s.id === query.get('workspace'));
  const book = ws ? books[ws.id]! : null;

  const hrefTo = useCallback(
    (id: string, to: Place) => {
      const q = new URLSearchParams({ workspace: id }),
        wm = waitingOf(books[id]!)?.month,
        review = !!to.month && to.month === wm;
      if (to.month) q.set('month', to.month);
      if (to.view) q.set('view', to.view);
      if (to.client) q.set('client', to.client);
      return `${base}/workspace-leaderboard${review ? '/review' : ''}?${q}`;
    },
    [base, books],
  );
  const go = useCallback(
    (to: Place, how?: 'replace') => {
      const url = hrefTo(ws!.id, to);
      if (how) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    },
    [hrefTo, ws],
  );
  const write = (id: string, f: (l: Ledger) => Ledger) =>
    setBooks((b) => ({ ...b, [id]: f(b[id]!) }));

  const [before, setBefore] = useState<ReadonlyMap<string, Kind>>(new Map());
  const prepare = async (
    id: string,
  ): Promise<{ answer: Answer; out?: Out[] }> => {
    await wait(1300);
    if (state === 'trouble') return { answer: 'failed' };
    if (SITUATIONS.find((s) => s.id === id)!.nobody)
      return { answer: 'nobody', out: OUT.slice(1, 6) };
    write(id, (l) => ({ ...l, results: [...l.results, prepared(id)] }));
    return { answer: 'done' };
  };
  let page: ReactNode = children;
  if (here && state === 'loading') page = <Loading label={c.loading} />;
  else if (here && !ok) page = <Failed c={c} onAgain={() => setOk(true)} />;
  else if (here && !ws)
    page = (
      <All
        rows={SITUATIONS.map((s, i) => ({
          label: s.label,
          tile: <WsTile w={CARDS[i]} size={40} />,
          ...lookOf(s.id, books[s.id]!, TODAY),
        }))}
        before={before}
        onPrepare={prepare}
        today={TODAY}
        href={(id) => hrefTo(id, {})}
        onOpen={(id) => {
          window.history.pushState(null, '', hrefTo(id, {}));
          window.scrollTo({ top: 0, behavior: 'instant' });
        }}
        c={c}
        w={w}
      />
    );
  else if (here && ws && book)
    page = (
      <Board
        key={ws.id}
        ws={ws}
        ledger={book}
        today={TODAY}
        place={{
          month: query.get('month') ?? undefined,
          client: query.get('client') ?? undefined,
          view: query.get('view') === 'out' ? 'out' : undefined,
        }}
        go={go}
        hrefs={{
          features: `${base}/workspaces/${ws.id}?section=features`,
          client: (id) => `${base}/clients/${id}?workspace=${ws.id}`,
        }}
        decide={async (id, v, shown): Promise<Answer> => {
          setBefore(kindsOf(books));
          await wait(900);
          if (state === 'trouble') return 'failed';
          if (ws.leaves && v === 'approve' && shown.includes(ws.leaves)) {
            write(ws.id, (l) => without(l, `c-${ws.leaves}`));
            return 'changed';
          }
          const taken = ws.taken === true && v === 'approve';
          write(ws.id, (l) => ({
            ...l,
            results: l.results.map((r) =>
              r.id === id
                ? {
                    ...r,
                    state: v === 'approve' ? 'approved' : 'rejected',
                    decided: TODAY,
                  }
                : r,
            ),
          }));
          return taken ? 'taken' : 'done';
        }}
        look={async (id, v) => {
          await wait(500);
          return settledOf(book, id, v);
        }}
        prepare={() => prepare(ws.id)}
        next={(() => {
          const other = SITUATIONS.find(
            (x) => x.id !== ws.id && books[x.id]!.on && waitingOf(books[x.id]!),
          );
          return (
            other && {
              label: other.label,
              open: () => {
                window.history.pushState(null, '', hrefTo(other.id, {}));
                window.scrollTo({ top: 0, behavior: 'instant' });
              },
            }
          );
        })()}
        c={c}
        w={w}
      />
    );
  return (
    <DeckShell boot={boot} port={port} base={base}>
      {page}
      <aside className="lb-lab">
        <span>Prototype, sample data</span>
        <select
          aria-label="Situation"
          value={state === 'demo' ? (ws?.id ?? '') : state}
          onChange={(e) => {
            const v = e.target.value,
              to = ['loading', 'failed', 'trouble'].includes(v)
                ? `/showcase/po-leaderboard/${v}/workspace-leaderboard?workspace=ws-nile`
                : `/showcase/po-leaderboard/demo/workspace-leaderboard${v ? `?workspace=${v}` : ''}`;
            window.location.assign(to);
          }}
        >
          <option value="">All workspaces</option>
          {SITUATIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.shows}
            </option>
          ))}
          <option value="trouble">Saving fails</option>
          <option value="loading">Loading</option>
          <option value="failed">Cannot load</option>
        </select>
      </aside>
    </DeckShell>
  );
}
function shell(state: SampleState): { boot: DeckBoot; port: DeckPort } {
  const facts = { items: [], unread: 0, asOf: `${TODAY}T10:00:00Z` };
  return {
    boot: {
      userId: `leaderboard-${state}`,
      profile: { name: 'Mariam Samy', email: 'owner@example.test' },
      workspaces: CARDS,
      total: CARDS.length,
      prefs: { ...parsePrefs(undefined), pins: [CARDS[0]!.id] },
      facts: Promise.resolve({ decisions: facts, clients: null }),
    },
    port: {
      decisions: async () => facts,
      markRead: async () => true,
      signOut: async () => false,
      findClients: async () => [],
      findWorkspaces: async (term) =>
        CARDS.filter((x) => x.label.toLowerCase().includes(term.toLowerCase())),
      resolveWorkspace: async (id) =>
        CARDS.find((x) => x.id === id) ?? 'missing',
    },
  };
}
