'use client';

/** The coach's leaderboard on invented people. What a coach is not sent is taken out before the page gets it, as the database does. */
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import type { Ranking } from '../../../lib/trainer-portal/coach-reads';
import { Board } from '../../wo/coaches/board/Board';
import { useWords } from '../../wo/coaches/kit';
import { monthOf, sampleOf, type Case } from '../../wo/coaches/samples';
import { boardFrom } from './month';
import { boardWords } from './words';

const PAGE = 60;
export function rankingOf(kind: Case, id?: string, after = 0): Ranking | null {
  if (kind === 'off' || kind === 'empty') return { status: kind };
  const world = sampleOf(kind, false),
    m = monthOf(world, id, 0, 1e6) ?? monthOf(world, undefined, 0, 1e6);
  if (!m) return null;
  const seen = m.rows.flatMap((r) =>
    r.name === null || r.n === null
      ? []
      : [{ n: r.n, name: r.name, drawing: r.drawing }],
  );
  return {
    status: 'ok',
    month: m.month,
    months: m.months,
    current: m.current,
    named: seen.length,
    places: seen.slice(after, after + PAGE),
    next: seen.length > after + PAGE ? after + PAGE : null,
  };
}

export function CoachBoardSample({
  kind,
  base,
  lost,
  pace,
}: {
  kind: Case;
  base: string;
  lost?: boolean;
  pace: number;
}) {
  const q = useSearchParams();
  const { ar } = useWords();
  const plain = useMemo(() => boardWords(ar), [ar]);
  const get = async (month: string | undefined, after: number) => {
    await new Promise((r) => setTimeout(r, pace));
    return boardFrom(rankingOf(kind, month, after), after);
  };
  const month = q.get('month') ?? undefined;
  return (
    <Board
      first={lost ? null : boardFrom(rankingOf(kind, month))}
      port={get}
      plain={plain}
      again={() => get(month, 0)}
      at={(x) => `${base}/workspace-leaderboard?${new URLSearchParams(x)}`}
    />
  );
}
