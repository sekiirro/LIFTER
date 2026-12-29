'use client';

/** The three pages on invented people, inside the approved frame. Nothing reaches a server; every answer comes from here after a moment. */
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import type { Read } from '../../../lib/leaderboard/month';
import { byAge, type Item, type Reviewed } from '../../../lib/team/work';
import { OwnerFixtures } from '../../po/deck-showcase/OwnerFixtures';
import { useDeckContext } from '../../po/deck/context';
import { Lanes } from './follow/Lanes';
import { useWords } from './kit';
import { Board } from './Live';
import { FOLLOW_MARK, TEAM_MARK } from './marks';
import {
  answersOf,
  monthOf,
  NOW,
  sampleOf,
  workOf,
  type Case,
} from './samples';
import { WorkDesk, type WorkPort } from './store';
import { LineUp } from './team/LineUp';

/** Words of the address that ask for a fault: `load`, `answer`, `read`, `more`, `month` = lost, once. `slow` makes every answer take its time. */
const KEEP = ['load', 'answer', 'read', 'more', 'lose', 'slow'] as const;
const worlds = new Map<string, ReturnType<typeof sampleOf>>();
const after = <T,>(ms: number, x: T) =>
  new Promise<T>((done) => setTimeout(() => done(x), ms));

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
  const ws = useDeckContext()?.ws?.id ?? 'gym';
  const path = usePathname();
  const page = /\/team$/.test(path)
    ? 'team'
    : /(trainer-check-ins|workforce\/check-ins)$/.test(path)
      ? 'follow'
      : /workspace-leaderboard$/.test(path)
        ? 'board'
        : null;
  if (!page) return children;
  return (
    <Room
      key={`${ws}.${page}`}
      ws={ws}
      page={page}
      kind={kind}
      small={kind === 'twin' && ws === 'gym-nile'}
    />
  );
}
function Room({
  ws,
  page,
  kind,
  small,
}: {
  ws: string;
  page: 'team' | 'follow' | 'board';
  kind: Case;
  small: boolean;
}) {
  const q = useSearchParams();
  const { t, ar } = useWords();
  /* What was reviewed on one page is gone from the other too, until the page is loaded again. */
  const [world] = useState(() => {
    const key = `${kind}.${ws}`;
    if (!worlds.has(key)) worlds.set(key, sampleOf(kind, small));
    return worlds.get(key)!;
  });
  const [faults] = useState(
    () => new Set(KEEP.filter((k) => q.get(k) === 'lost')),
  );
  const [pace] = useState(() => (q.get('slow') ? 1800 : 1));
  const base = `/showcase/wo-coaches/${kind}`;
  const only = page === 'follow' ? ('checkin' as const) : undefined;
  const { port, month } = useMemo(() => {
    const once = (k: (typeof KEEP)[number]) => faults.delete(k);
    const p: WorkPort = {
      work: (x) => after(90 * pace, workOf(world, only, x)),
      rows: (coach, x) => {
        const list = world.all.filter(
          (i) =>
            i.coach === coach &&
            (!x.kind || i.kind === x.kind) &&
            byAge(x.after, i) < 0,
        );
        return after(260 * pace, once('more') ? null : list.slice(0, 50));
      },
      answers: (i: Item) =>
        after(110 * pace, once('read') ? null : answersOf(i, ar)),
      review: (i: Item) => {
        const lost = once('answer');
        const at = world.all.findIndex((x) => x.id === i.id);
        if (at >= 0) world.all.splice(at, 1);
        const done: Reviewed = {
          id: i.id,
          client: i.client,
          name: i.name,
          at: NOW,
          stamp: '0',
          state: i.at < NOW - 24 * 36e5 ? 'late' : 'onTime',
          reason: null,
          you: true,
          by: null,
          lifter: false,
        };
        world.past.set(i.coach, [done, ...(world.past.get(i.coach) ?? [])]);
        return after(320 * pace, lost ? 'lost' : 'ok');
      },
      reviewed: (coach) => after(120 * pace, world.past.get(coach) ?? []),
    };
    const get = (m: string | undefined, from: number): Promise<Read | null> => {
      const got = monthOf(world, m, from);
      return after(
        140 * pace,
        !got || (from ? once('more') : once('lose'))
          ? null
          : { status: 'ok' as const, month: got },
      );
    };
    return { port: p, month: get };
  }, [ar, faults, only, pace, world]);
  const [lost] = useState(() => faults.delete('load'));
  if (page === 'board') {
    const m = q.get('month') ?? undefined;
    const got = monthOf(world, m) ?? monthOf(world, undefined)!;
    return (
      <Board
        first={
          lost
            ? null
            : kind === 'off' || kind === 'empty'
              ? { status: kind }
              : { status: 'ok', month: got }
        }
        port={month}
        again={() => month(m, 0)}
        at={(x) =>
          `${base}/workspace-leaderboard?${new URLSearchParams({ workspace: ws, ...x })}`
        }
      />
    );
  }
  const [View, mark, title] =
    page === 'team'
      ? ([LineUp, TEAM_MARK, t.team] as const)
      : ([Lanes, FOLLOW_MARK, t.follow] as const);
  return (
    <WorkDesk
      ws={ws}
      base={base}
      keep={KEEP}
      first={
        lost ? null : workOf(world, only, { item: q.get('open') ?? undefined })
      }
      port={port}
      mark={mark}
      title={title}
    >
      <main className="gec">
        <View />
      </main>
    </WorkDesk>
  );
}
