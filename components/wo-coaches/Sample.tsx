'use client';

/** The three pages inside the approved frame. Nothing reaches a server; a review is answered here after a moment. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { OwnerFixtures } from '../po/deck-showcase/OwnerFixtures';
import { useDeckContext } from '../po/deck/context';
import { Shelf } from './board/Shelf';
import { Stage } from './board/Stage';
import { Steps } from './board/Steps';
import { worldOf, type Case, type Item } from './data';
import { DeskBoard } from './follow/Desk';
import { Names } from './follow/Names';
import { Pile } from './follow/Pile';
import { Sheets } from './follow/Sheets';
import { byAge, DeskContext, type Act, type Desk } from './kit';
import { Days } from './team/Days';
import { LineUp } from './team/LineUp';
import { LoadMap } from './team/LoadMap';
import { wordsFor } from './words';
import './base.css';

const PAGES = {
  team: [LineUp, LoadMap, Days],
  follow: [Names, Sheets, DeskBoard, Pile],
  board: [Steps, Shelf, Stage],
} as const;

export function Sample({
  kind,
  children,
}: {
  kind: Case;
  children: ReactNode;
}) {
  return (
    <OwnerFixtures
      kind={kind === 'twin' ? 'twin' : 'orange'}
      quiet={kind === 'quiet'}
      base={`/showcase/wo-coaches/${kind}`}
    >
      <Gym kind={kind}>{children}</Gym>
    </OwnerFixtures>
  );
}
function Gym({ kind, children }: { kind: Case; children: ReactNode }) {
  const ws = useDeckContext()?.ws?.id;
  return (
    <Room key={ws} kind={kind} small={kind === 'twin' && ws === 'gym-nile'}>
      {children}
    </Room>
  );
}
function Room({
  kind,
  small,
  children,
}: {
  kind: Case;
  small: boolean;
  children: ReactNode;
}) {
  const deck = useDeckContext()!;
  const path = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const [world] = useState(() => worldOf(kind, small));
  const [acts, setActs] = useState<Record<string, Act>>({});
  const [done, setDone] = useState<Item[]>([]);
  const l = deck.locale;
  const look = search.get('look') ?? (/check-ins$/.test(path) ? '4' : '1');
  const lose = search.get('answer') === 'lost';
  const wsId = deck.ws?.id;
  const put = useCallback(
    (i: Item, a: Act) => setActs((x) => ({ ...x, [i.id]: a })),
    [],
  );
  const saved = useCallback(
    (i: Item) => {
      put(i, 'done');
      setDone((d) => (d.includes(i) ? d : [...d, i]));
    },
    [put],
  );
  const desk = useMemo((): Desk => {
    const open = world.items.filter((i) => acts[i.id] !== 'done').sort(byAge);
    return {
      l,
      ar: l === 'ar',
      t: wordsFor(l),
      world,
      open,
      acts,
      done,
      review: (i) => {
        if (acts[i.id] && acts[i.id] !== 'idle') return;
        put(i, 'busy');
        setTimeout(
          () => (lose && !done.length ? put(i, 'lost') : saved(i)),
          650,
        );
      },
      check: (i) => {
        put(i, 'checking');
        setTimeout(() => saved(i), 800);
      },
      coach: (id) => world.coaches.find((c) => c.id === id)!,
      q: (k) => search.get(k),
      look,
      go: (page, q = {}, keep) => {
        const p = new URLSearchParams();
        if (wsId) p.set('workspace', wsId);
        if (keep && search.get('look')) p.set('look', look);
        if (lose) p.set('answer', 'lost');
        for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
        const to = `/showcase/wo-coaches/${kind}/${page}?${p}`;
        if (keep) history.replaceState(null, '', to);
        else router.push(to);
      },
    };
  }, [
    acts,
    done,
    kind,
    l,
    look,
    lose,
    put,
    router,
    saved,
    search,
    world,
    wsId,
  ]);
  const page = /\/team$/.test(path)
    ? 'team'
    : /(trainer-check-ins|workforce\/check-ins)$/.test(path)
      ? 'follow'
      : /workspace-leaderboard$/.test(path)
        ? 'board'
        : null;
  if (!page) return children;
  const View = PAGES[page][(Number(look) || 1) - 1] ?? PAGES[page][0];
  return (
    <DeskContext.Provider value={desk}>
      <main className="ec" key={page + look}>
        <View />
      </main>
    </DeskContext.Provider>
  );
}
