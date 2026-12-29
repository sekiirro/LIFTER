'use client';

/** The three pages inside the approved frame. Nothing reaches a server; a review is answered here after a moment. */
import { MessageCircleReply, Trophy, UsersRound } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { OwnerFixtures } from '../po/deck-showcase/OwnerFixtures';
import { initialsOf } from '../shell/wo/types';
import { useDeckContext } from '../po/deck/context';
import { Arena } from './board/Arena';
import { Hall } from './board/Hall';
import { Stair } from './board/Stair';
import { worldOf, type Case, type Item } from './data';
import { Bands } from './follow/Bands';
import { Beside } from './follow/Beside';
import { Lanes } from './follow/Lanes';
import { byAge, DeskContext, Failed, type Act, type Desk } from './kit';
import { LineUp } from './team/LineUp';
import { wordsFor } from './words';
import './base.css';

const MARK = {
  team: <UsersRound size={28} strokeWidth={2.2} />,
  follow: <MessageCircleReply size={27} strokeWidth={2.2} />,
  board: <Trophy size={27} strokeWidth={2.2} />,
};
const Grouped = () => <LineUp groups />;
const PAGES = {
  team: [LineUp, Grouped],
  follow: [Lanes, Bands, Beside],
  board: [Arena, Hall, Stair],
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
  const look = search.get('look') ?? '1';
  const lose = search.get('answer') === 'lost';
  /* `?load=lost`: the roster itself does not arrive the first time. */
  const [arrived, setArrived] = useState(search.get('load') !== 'lost');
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
      drawn: search.get('faces') !== 'none',
      mark: initialsOf(deck.ws?.label ?? ''),
      loseAnswer: search.get('read') === 'lost',
      go: (page, q = {}, keep) => {
        const p = new URLSearchParams();
        if (wsId) p.set('workspace', wsId);
        if (keep && search.get('look')) p.set('look', look);
        if (lose) p.set('answer', 'lost');
        for (const k of ['faces', 'read'])
          if (search.get(k)) p.set(k, search.get(k)!);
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
    deck.ws?.label,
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
        {arrived ? (
          <View />
        ) : (
          <Failed
            title={
              { team: desk.t.team, follow: desk.t.follow, board: desk.t.board }[
                page
              ]
            }
            mark={MARK[page]}
            onDone={() => setArrived(true)}
          />
        )}
      </main>
    </DeskContext.Provider>
  );
}
