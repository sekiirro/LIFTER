'use client';

/** One hall with everybody in it: the first three on their blocks, the next ones on the floor before them. The camera goes to whoever is asked about. */
import { ArrowRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useSettle } from '../kit';
import { Out, Standings, Top } from './parts';
import { Person } from './Person';
import { useMonths } from './pick';
import './board.css';
import './others.css';

export function Hall() {
  const s = useMonths();
  const { d, on, rows, at, pick } = s;
  const { t, ar } = d;
  const settle = useSettle();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const read = () => setW(box.current!.clientWidth);
    read();
    const o = new ResizeObserver(read);
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const phone = w < 560;
  const crowd = rows.slice(3, phone ? 8 : 11);
  const back = [0.5, 0.29, 0.71];
  const place = (i: number) =>
    i < 3
      ? { x: back[i]!, y: 0.42 + i * 0.06 }
      : { x: (i - 3 + 0.5) / crowd.length, y: 0.8 };
  const far = at >= 3 + crowd.length;
  const spot = at >= 0 && !far ? place(at) : null;
  const zoom = spot ? (at < 3 ? 1.35 : 1.9) : 1;
  const h = phone ? 420 : 620;
  const px = (x: number) => (ar ? 1 - x : x) * w;
  const goal = ar ? 0.72 : 0.28;
  const me = rows[at];
  const below = rows[at + 1];
  const above = rows[at - 1];
  return (
    <>
      <Top m={on} choose={s.month} />
      <section ref={box} className="ha" style={{ blockSize: h }}>
        <i className="ar-light" aria-hidden />
        <motion.div
          className="ha-world"
          animate={{
            scale: zoom,
            x: spot ? goal * w - px(spot.x) * zoom : 0,
            y: spot
              ? 0.5 * h - (spot.y - (at < 3 ? 0.02 : 0.05)) * h * zoom
              : 0,
          }}
          transition={settle}
        >
          {rows.slice(0, 3 + crowd.length).map((r, i) => {
            const p = place(i);
            const size =
              i < 3
                ? Math.min(200, w * 0.2)
                : Math.min(130, (w / crowd.length) * 0.96);
            return (
              <button
                key={r.key}
                type="button"
                className={i < 3 ? 'ha-top' : 'ha-floor'}
                data-dim={(at >= 0 && at !== i) || undefined}
                style={{ left: px(p.x) - size / 2, top: p.y * h, width: size }}
                onClick={() => pick(r)}
                aria-label={
                  r.name ? `${t.place(r.n!)}، ${r.name}` : t.hiddenRow
                }
              >
                <span className="ha-body">
                  <Person name={r.name} glad={i === at || !i} cheer={!i} />
                </span>
                <span className="ha-name">
                  <strong className="ec-num">{r.n}</strong>
                  <bdi>{r.name ?? t.hiddenRow}</bdi>
                </span>
              </button>
            );
          })}
        </motion.div>
        <AnimatePresence initial={false}>
          {me ? (
            <motion.div
              key={me.key}
              className="ha-say"
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                transition: { delay: 0.16, duration: 0.2 },
              }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
            >
              <button
                type="button"
                className="ec-chip"
                onClick={() => pick(null)}
              >
                <ArrowRight
                  size={17}
                  className="fo-arrow dk-flip"
                  aria-hidden
                />{' '}
                {t.stage}
              </button>
              <h2>{me.n ? t.whyPlace(me.n) : t.hiddenRow}</h2>
              {above?.how ? (
                <p>
                  <bdi>{above.name}</bdi>{' '}
                  {above.how === 'score'
                    ? t.won.score
                    : `${t.same}، ${t.won[above.how]}`}
                </p>
              ) : null}
              {me.how && below ? (
                <p>
                  <bdi>{me.name}</bdi>{' '}
                  {me.how === 'score'
                    ? t.won.score
                    : `${t.same}، ${t.won[me.how]}`}
                </p>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>
      <div className="ha-rest">
        <Standings
          rows={rows}
          from={rows.slice(0, 3 + crowd.length).filter((r) => r.name).length}
          on={me?.key}
          pick={pick}
        />
        <Out m={on} />
      </div>
    </>
  );
}
