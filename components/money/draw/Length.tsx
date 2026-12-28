'use client';

/**
 * A: the month as one length. What clients paid lies there in one piece, with LIFTER's part cut off it and, past a gap and on
 * the same scale, what hasn't come in. By package the body comes apart along that same cut; by day it stands up. No piece ever
 * gets larger or smaller.
 */
import { useCallback, useMemo, useState } from 'react';
import { useNumberedOptions } from '../../po/deck/pageKeys';
import { byDay, byPack, type Money } from '../model';
import { useWords } from '../words';
import { Changed, Records, type ReadRecords } from './Below';
import { Head, useAddress } from './bits';
import type { Cut } from './pieces';
import { Stage } from './Stage';

export const CUTS = ['whole', 'packs', 'days'] as const;

export function Length({ money, read }: { money: Money; read: ReadRecords }) {
  const w = useWords();
  const { t } = w;
  const { month } = money;
  const [params, put] = useAddress();
  const asked = params.get('cut');
  const cut: Cut = CUTS.find((c) => c === asked) ?? 'whole';
  const at = params.get('at');
  const picked =
    cut === 'packs'
      ? (month.packs.find((p) => p.id === at)?.id ?? null)
      : cut === 'days' && Number(at) >= 1 && Number(at) <= month.upTo
        ? String(Number(at))
        : null;
  /** What a pointer or the focus is on. */
  const [over, setOver] = useState<string | null>(null);
  const choose = useCallback(
    (next: Cut) => {
      setOver(null);
      put(
        { cut: next === 'whole' ? null : next, at: null, pay: null },
        'replace',
      );
    },
    [put],
  );
  const labels = useMemo(
    () => ({ whole: t.whole, packs: t.packs, days: t.days }),
    [t],
  );
  useNumberedOptions(t.money, CUTS, labels, choose);
  /* Something is always open under the drawing: the best day, the largest package. */
  const first = useMemo(() => {
    const day = byDay(month).reduce((a, b) =>
      b.sums.net > a.sums.net ? b : a,
    );
    return {
      packs: byPack(month)[0]?.id ?? '',
      days: String(day.day),
      whole: '',
    };
  }, [month]);
  return (
    <main className="mn" data-look="a" data-cut={cut}>
      <Head
        w={w}
        money={money}
        go={(m) => {
          setOver(null);
          put({ month: m === money.months[0] ? null : m, at: null, pay: null });
        }}
      />
      <Stage
        w={w}
        money={money}
        cut={cut}
        choose={choose}
        labels={labels}
        on={over ?? picked}
        picked={picked}
        setOver={setOver}
        pick={(k) => put({ at: picked === k ? null : k, pay: null }, 'replace')}
      />
      <div className="mn-low">
        {cut === 'whole' ? (
          <Changed w={w} money={money} />
        ) : (
          <Records
            w={w}
            money={money}
            read={read}
            cut={cut}
            at={picked ?? first[cut]}
            best={picked === null}
            open={params.get('pay')}
            setOpen={(id) =>
              put({ pay: id, at: picked ?? first[cut] }, 'replace')
            }
          />
        )}
      </div>
    </main>
  );
}
