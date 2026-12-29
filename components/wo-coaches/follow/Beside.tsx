'use client';

/** The pile made small: the answer in the middle, and beside it everybody who comes next, one press from the top. */
import { Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { isLate } from '../data';
import { Answer, Face, useSettle } from '../kit';
import { Ratio } from './Lanes';
import { Top, Who } from './parts';
import { useQueue } from './pick';
import './follow.css';

export function Beside() {
  const q = useQueue();
  const { d, waiting, total, late, on, open, next, coach, only } = q;
  const { t } = d;
  const settle = useSettle();
  const front = on ?? waiting[0];
  return (
    <>
      <Top q={q} />
      <Ratio n={total.length} late={late} />
      <div className="be">
        <nav className="be-coaches" aria-label={t.team}>
          {[null, ...d.world.coaches].map((c) => (
            <button
              key={c?.id ?? 'all'}
              type="button"
              aria-pressed={coach === (c?.id ?? null)}
              onClick={() => only(c?.id ?? null)}
            >
              {c ? <Face f={c.figure} /> : null}
              <span>{c ? <bdi>{c.name}</bdi> : t.allCoaches}</span>
              <b className="ec-num">
                {total.filter((i) => !c || i.coach === c.id).length}
              </b>
            </button>
          ))}
        </nav>
        <div className="be-pile">
          <i aria-hidden />
          <i aria-hidden />
          <AnimatePresence mode="popLayout" initial={false}>
            {front ? (
              <motion.article
                key={front.id}
                initial={{ y: -14, scaleX: 0.97 }}
                animate={{ y: 0, scaleX: 1, zIndex: 2 }}
                exit={{
                  x: d.ar ? '-110%' : '110%',
                  zIndex: 3,
                  transition: { duration: 0.36 },
                }}
                transition={settle}
              >
                <header>
                  <Who i={front} big />
                  <strong className="ec-num">{t.wait(front.hours)}</strong>
                </header>
                {on ? (
                  <Answer
                    i={front}
                    next={next}
                    onNext={() => next && open(next)}
                  />
                ) : (
                  <button
                    type="button"
                    className="ec-do"
                    onClick={() => open(front)}
                  >
                    {t.read}
                  </button>
                )}
              </motion.article>
            ) : null}
          </AnimatePresence>
        </div>
        <ol className="be-next">
          {waiting
            .filter((i) => i !== front)
            .slice(0, 11)
            .map((i) => (
              <motion.li key={i.id} layout="position" transition={settle}>
                <button type="button" onClick={() => open(i)}>
                  <strong className="ec-num" data-late={isLate(i) || undefined}>
                    {t.wait(i.hours)}
                  </strong>
                  <bdi>{t.person(i.name)}</bdi>
                </button>
              </motion.li>
            ))}
          {d.done.slice(-2).map((i) => (
            <li key={`d${i.id}`} className="be-done">
              <Check size={16} strokeWidth={3} aria-hidden />{' '}
              <bdi>{i.name}</bdi>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
