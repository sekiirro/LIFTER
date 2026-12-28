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
import { Changed, Late, Records } from './Below';
import { Head } from './bits';
import type { Cut } from './pieces';
import { Stage } from './Stage';

export const CUTS = ['whole', 'packs', 'days'] as const;

export function Length({ money }: { money: Money }) {
  const w = useWords();
  const { t } = w;
  const { month } = money;
  const [cut, setCut] = useState<Cut>('whole');
  /** What a pointer or the focus is on, and what was chosen. */
  const [over, setOver] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const choose = useCallback((next: Cut) => {
    setCut(next);
    setOver(null);
    setPicked(null);
  }, []);
  const labels = useMemo(
    () => ({ whole: t.whole, packs: t.packs, days: t.days }),
    [t],
  );
  useNumberedOptions(t.money, CUTS, labels, choose);
  /* Something is always open under the drawing: the best day, the largest package. */
  const first = useMemo(() => {
    const day = byDay(month).reduce((a, b) => (b.sums.net > a.sums.net ? b : a));
    return { packs: byPack(month)[0]?.id ?? '', days: String(day.day), whole: '' };
  }, [month]);
  return (
    <main className="mn" data-look="a" data-cut={cut}>
      <Head w={w} money={money} />
      <Stage
        w={w}
        money={money}
        cut={cut}
        choose={choose}
        labels={labels}
        on={over ?? picked}
        picked={picked}
        setOver={setOver}
        pick={(k) => setPicked((p) => (p === k ? null : k))}
      />
      <div className="mn-low">
        {cut === 'whole' ? (
          <Changed w={w} money={money} />
        ) : (
          <Records w={w} money={money} cut={cut} at={picked ?? first[cut]} best={picked === null} />
        )}
        <Late w={w} money={money} />
      </div>
    </main>
  );
}
