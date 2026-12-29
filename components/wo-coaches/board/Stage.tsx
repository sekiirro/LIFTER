'use client';

/** One place at a time, as tall as the page, with its neighbours. Moving on passes the light to the next one. */
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useKeys, useSettle } from '../kit';
import { monthName } from '../words';
import { Out, Top } from './parts';
import { useMonths } from './pick';
import './board.css';

export function Stage() {
  const { d, months, on, choose, named } = useMonths();
  const { t, l } = d;
  const [[at, by], set] = useState<[number, number]>([0, 1]);
  const settle = useSettle();
  const move = (k: number) => {
    const to = Math.max(0, Math.min(named.length - 1, at + k));
    if (to !== at) set([to, k]);
  };
  useKeys(t.board, {
    KeyJ: [t.upNext, () => move(1)],
    KeyK: [t.before, () => move(-1)],
  });
  const r = named[at]!;
  return (
    <>
      <Top m={on}>
        {months.slice(0, 4).map((m) => (
          <button
            key={m.id}
            type="button"
            className="ec-chip"
            aria-pressed={m === on}
            onClick={() => {
              set([0, 1]);
              choose(m.month);
            }}
          >
            {monthName(m.month, l)}
          </button>
        ))}
      </Top>
      <div className="l3">
        <section className="l3-stage" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false} custom={by}>
            <motion.div
              key={r.key}
              custom={by}
              variants={{
                in: (k: number) => ({ y: k > 0 ? 160 : -160, opacity: 0 }),
                on: { y: 0, opacity: 1 },
                out: (k: number) => ({
                  y: k > 0 ? -160 : 160,
                  opacity: 0,
                  transition: { duration: 0.2 },
                }),
              }}
              initial="in"
              animate="on"
              exit="out"
              transition={settle}
            >
              <strong className="ec-num">{r.n}</strong>
              <h2>
                <bdi>{r.name}</bdi>
              </h2>
              <p>
                {r.how && r.below ? (
                  <>
                    <b>{t.whyAhead(r.name!, r.below)}</b> {t.rule[r.how]}
                  </>
                ) : at === named.length - 1 ? (
                  t.last
                ) : (
                  t.nameless
                )}
              </p>
            </motion.div>
          </AnimatePresence>
          <div className="l3-move">
            <button
              type="button"
              aria-label={t.before}
              aria-disabled={!at}
              onClick={() => move(-1)}
            >
              <ChevronUp size={22} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={t.upNext}
              aria-disabled={at === named.length - 1}
              onClick={() => move(1)}
            >
              <ChevronDown size={22} aria-hidden />
            </button>
          </div>
        </section>
        <ol className="l3-all">
          {named.slice(0, 14).map((x, i) => (
            <li key={x.key}>
              <button
                type="button"
                aria-pressed={i === at}
                onClick={() => i !== at && set([i, i - at])}
              >
                {i === at ? (
                  <motion.i layoutId="l3-on" transition={settle} />
                ) : null}
                <b className="ec-num">{x.n}</b>
                <bdi>{x.name}</bdi>
              </button>
            </li>
          ))}
        </ol>
        <Out m={on} />
      </div>
    </>
  );
}
