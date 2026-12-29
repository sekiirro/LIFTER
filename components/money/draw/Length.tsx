'use client';

/**
 * The month as one length. What clients paid lies there in one piece, with LIFTER's part cut off it and what hasn't come in
 * beside it. By package the body comes apart along that same cut; by day it stands up. No piece ever gets larger or smaller, and
 * the card below tells the same piece in words.
 */
import { CircleAlert } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';
import { useNumberedOptions } from '../../po/deck/pageKeys';
import { useBook } from '../book';
import { byDay, byPack } from '../model';
import { useWords } from '../words';
import { Head, useAddress, useBelow, useRoom } from './bits';
import { useDesk } from './desk-context';
import { Low } from './Low';
import type { Cut } from './pieces';
import { Stage } from './Stage';

export const CUTS = ['whole', 'packs', 'days'] as const;

/** When the pieces of each change are far enough apart, in thousandths of a second. */
const HOLDS: Record<string, number> = {
  'whole>packs': 50,
  'whole>days': 190,
  'packs>days': 330,
  'days>packs': 330,
  'packs>whole': 70,
  'days>whole': 70,
};
const HOLD = (from: string, to: string) => HOLDS[`${from}>${to}`] ?? 0;
const NEVER = () => 0;

export function Length() {
  const w = useWords();
  const room = useRoom();
  const still = useReducedMotion();
  const { t } = w;
  const { money, waiting, failed } = useBook();
  const { month } = money;
  const { show } = useDesk();
  const [params, put] = useAddress();
  const asked = params.get('cut');
  const cut: Cut = CUTS.find((c) => c === asked) ?? 'whole';
  const at = params.get('at');
  const picked =
    cut === 'days'
      ? Number(at) >= 1 && Number(at) <= month.upTo
        ? String(Number(at))
        : null
      : (month.packs.find((p) => p.id === at)?.id ?? null);
  /** What a pointer or the focus is on, above or below: both light up. */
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
      whole: null,
    };
  }, [month]);
  const pick = (k: string) =>
    put({ at: picked === k ? null : k, pay: null }, 'replace');
  const shown = picked ?? first[cut];
  const pay = params.get('pay');
  const best = picked === null;
  const now = useMemo(
    () => ({ money, cut, at: shown, best, pay }),
    [money, cut, shown, best, pay],
  );
  const [below, low] = useBelow(now, still ? NEVER : HOLD);
  return (
    <main
      className="mn"
      data-cut={cut}
      ref={room}
      aria-busy={waiting || undefined}
    >
      <Head
        w={w}
        money={money}
        go={(m) => {
          setOver(null);
          put({ month: m === money.months[0] ? null : m, at: null, pay: null });
        }}
        send={() => show({ report: true })}
      />
      {failed ? (
        <div className="mn-fail" role="alert">
          <CircleAlert size={20} aria-hidden />
          <p>
            <b>{t.noMonth}</b>
            <span>{t.noListSay}</span>
          </p>
          <button type="button" className="mn-do" onClick={failed}>
            {t.retry}
          </button>
        </div>
      ) : null}
      <Stage
        w={w}
        money={money}
        cut={cut}
        choose={choose}
        labels={labels}
        on={over ?? picked}
        picked={picked}
        setOver={setOver}
        pick={pick}
        owes={(o) => show({ who: o.id })}
      />
      <div ref={below}>
        <Low
          w={w}
          money={low.money}
          cut={low.cut}
          at={low.at}
          best={low.best}
          over={over}
          setOver={setOver}
          pick={pick}
          pay={low.pay}
          setPay={(id) =>
            put(
              {
                pay: id,
                at: low.at,
                cut: low.cut === 'whole' ? null : low.cut,
              },
              'replace',
            )
          }
          goPack={(id) => {
            setOver(null);
            put({ cut: 'packs', at: id, pay: null }, 'replace');
          }}
        />
      </div>
    </main>
  );
}
