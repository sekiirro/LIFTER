'use client';

/** The three pages on the gym's own data. */
import { use, useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { confirmTrainerFollowupAction } from '../../../app/(app)/workforce/check-ins/actions';
import { loadCheckinDetailAction } from '../../../app/(app)/workforce/check-ins/detail-actions';
import type { Read } from '../../../lib/leaderboard/month';
import { invalidatePriorities } from '../../../lib/priorities/invalidate';
import type { Item, Reviewed, Work } from '../../../lib/team/work';
import { Arena } from './board/Arena';
import type { MonthPort } from './board/pick';
import { Lanes } from './follow/Lanes';
import { Empty, Failed, Head, Refused, useWords } from './kit';
import { WorkDesk, type WorkPort } from './store';
import { LineUp } from './team/LineUp';
import { BOARD_MARK, FOLLOW_MARK, TEAM_MARK } from './marks';
import './base.css';
import './board/board.css';

/** What the page came with. null: it did not arrive. */
type First<T> = T | 'denied' | null;

async function get<T>(ws: string, q: Record<string, string | undefined>) {
  const p = new URLSearchParams({ workspace: ws });
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  try {
    const r = await fetch(`/api/gym-team?${p}`);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}
function useWorkPort(ws: string, kind?: 'checkin'): WorkPort {
  const { l } = useWords();
  return useMemo(
    (): WorkPort => ({
      work: (q) =>
        get<Work>(ws, { read: 'work', kind, search: q.search, id: q.item }),
      rows: (coach, q) =>
        get<Item[]>(ws, {
          read: 'rows',
          coach,
          kind: q.kind,
          search: q.search,
          at: q.after.stamp,
          client: q.after.client,
          of: q.after.kind,
        }),
      reviewed: (coach, before) =>
        get<Reviewed[]>(ws, {
          read: 'reviewed',
          coach,
          at: before?.stamp,
          id: before?.id,
        }),
      answers: async (i) => {
        try {
          const got = await loadCheckinDetailAction({
            workspaceId: ws,
            clientId: i.client,
            assignmentId: i.id,
            locale: l,
          });
          return got.status === 'ok' ? got.answers : null;
        } catch {
          return null;
        }
      },
      review: async (i) => {
        try {
          const got = await confirmTrainerFollowupAction({
            workspaceId: ws,
            assignmentId: i.id,
            currentFollowupStatus: 'Pending',
          });
          return got.status === 'ok' || got.status === 'already_recorded'
            ? 'ok'
            : got.status === 'denied'
              ? 'denied'
              : 'lost';
        } catch {
          return 'lost';
        }
      },
      changed: () => invalidatePriorities(ws),
    }),
    [kind, l, ws],
  );
}

export function LiveTeam({
  ws,
  first,
}: {
  ws: string;
  first: Promise<First<Work>>;
}) {
  const { t } = useWords();
  const port = useWorkPort(ws);
  const work = use(first);
  if (work === 'denied') return <Refused mark={TEAM_MARK} title={t.team} />;
  return (
    <WorkDesk ws={ws} first={work} port={port} mark={TEAM_MARK} title={t.team}>
      <main className="gec">
        <LineUp />
      </main>
    </WorkDesk>
  );
}
export function LiveFollowUps({
  ws,
  first,
}: {
  ws: string;
  first: Promise<First<Work>>;
}) {
  const { t } = useWords();
  const port = useWorkPort(ws, 'checkin');
  const work = use(first);
  if (work === 'denied') return <Refused mark={FOLLOW_MARK} title={t.follow} />;
  return (
    <WorkDesk
      ws={ws}
      first={work}
      port={port}
      mark={FOLLOW_MARK}
      title={t.follow}
    >
      <main className="gec">
        <Lanes />
      </main>
    </WorkDesk>
  );
}

export function LiveBoard({
  ws,
  first,
}: {
  ws: string;
  first: Promise<First<Read>>;
}) {
  const { t } = useWords();
  const port = useCallback<MonthPort>(
    (month, after) =>
      get<Read>(ws, { read: 'month', month, after: after ? `${after}` : '' }),
    [ws],
  );
  const read = use(first);
  if (read === 'denied') return <Refused mark={BOARD_MARK} title={t.board} />;
  return (
    <Board
      first={read}
      port={port}
      again={() => get<Read>(ws, { read: 'month' })}
      at={(q) =>
        `/workspace-leaderboard?${new URLSearchParams({ workspace: ws, ...q })}`
      }
    />
  );
}
export function Board({
  first,
  port,
  again,
  at,
}: {
  first: Read | null;
  port: MonthPort;
  again: () => Promise<Read | null>;
  at: (q: Record<string, string>) => string;
}) {
  const { t } = useWords();
  const q = useSearchParams();
  const [got, setGot] = useState(first);
  const [busy, setBusy] = useState(false);
  if (got?.status === 'ok')
    return (
      <main className="gec">
        <Arena
          first={got.month}
          port={port}
          place={Number(q.get('place')) || null}
          note={(month, place) =>
            history.replaceState(
              null,
              '',
              at({ month, ...(place ? { place: `${place}` } : {}) }),
            )
          }
        />
      </main>
    );
  if (got && got.status !== 'no_month')
    return (
      <main className="gec">
        <Head mark={BOARD_MARK} title={t.board} />
        {got.status === 'off' ? (
          <Empty title={t.off} why={t.offWhy} />
        ) : (
          <Empty title={t.noMonth} why={t.noMonthWhy} />
        )}
      </main>
    );
  return (
    <Failed
      mark={BOARD_MARK}
      title={t.board}
      why={t.boardWhy}
      busy={busy}
      onAgain={() => {
        setBusy(true);
        void again().then((x) => {
          setBusy(false);
          if (x) setGot(x);
        });
      }}
    />
  );
}
