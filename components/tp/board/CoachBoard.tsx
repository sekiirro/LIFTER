'use client';

/** The published leaderboard for a coach: the shared stage through T02-B's `/api/coach-ranking` alone. */
import { use, useCallback, useMemo } from 'react';
import type { Ranking } from '../../../lib/trainer-portal/coach-reads';
import { Board } from '../../wo/coaches/board/Board';
import type { MonthPort } from '../../wo/coaches/board/pick';
import { Refused, useWords } from '../../wo/coaches/kit';
import { BOARD_MARK } from '../../wo/coaches/marks';
import { boardFrom } from './month';
import { boardWords } from './words';

/** null: it could not be read, which the page says; it is never drawn as a month without people. */
async function ask(ws: string, month: string | null, after: number) {
  const q = new URLSearchParams({ workspace: ws });
  if (month) q.set('month', month);
  if (after) q.set('after', `${after}`);
  try {
    const r = await fetch(`/api/coach-ranking?${q}`, {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    return r.ok ? boardFrom((await r.json()) as Ranking, after) : null;
  } catch {
    return null;
  }
}

export function CoachBoard({
  ws,
  first,
}: {
  ws: string;
  first: Promise<Ranking | 'denied' | null>;
}) {
  const { t, ar } = useWords();
  const port = useCallback<MonthPort>(
    (month, after) => ask(ws, month, after),
    [ws],
  );
  const plain = useMemo(() => boardWords(ar), [ar]);
  const read = use(first);
  if (read === 'denied') return <Refused mark={BOARD_MARK} title={t.board} />;
  return (
    <Board
      first={boardFrom(read)}
      port={port}
      plain={plain}
      again={() => ask(ws, null, 0)}
      at={(q) =>
        `/workspace-leaderboard?${new URLSearchParams({ workspace: ws, ...q })}`
      }
    />
  );
}
