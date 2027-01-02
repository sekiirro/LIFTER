'use client';

/** The leaderboard page around its stage: a month, no month yet, switched off, or not arrived. It knows nothing of who asks. */
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Failed, Head, useWords } from '../kit';
import { BOARD_MARK } from '../marks';
import { Arena } from './Arena';
import type { BoardRead, MonthPort, PlainWords } from './pick';
import { Vacant } from './Vacant';
import '../base.css';
import './board.css';

export function Board({
  first,
  port,
  again,
  at,
  plain,
}: {
  first: BoardRead | null;
  port: MonthPort;
  again: () => Promise<BoardRead | null>;
  at: (q: Record<string, string>) => string;
  plain?: PlainWords;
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
          plain={plain}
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
        <Vacant off={got.status === 'off'} why={plain?.noMonthWhy} />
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
