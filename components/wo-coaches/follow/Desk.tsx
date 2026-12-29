'use client';

/** The queue at the side, the answer in the middle. The familiar way, made as well as the others so it can win. */
import { Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { isLate, type Item } from '../data';
import { Answer, useSettle } from '../kit';
import { Top, Who } from './parts';
import { useQueue } from './pick';
import { Coaches } from './Sheets';
import './follow.css';

export function DeskBoard() {
  const q = useQueue();
  const { d, mine, on, open, next, coach, only } = q;
  const { t } = d;
  const settle = useSettle();
  const list = mine.filter((i) => d.acts[i.id] !== 'done' || i === on);
  const row = (i: Item) => (
    <motion.li
      key={i.id}
      layout="position"
      transition={settle}
      exit={{ opacity: 0 }}
    >
      <button type="button" aria-pressed={i === on} onClick={() => open(i)}>
        {i === on ? <motion.i layoutId="f3-on" transition={settle} /> : null}
        <span>
          <b>
            <bdi>{i.name}</bdi>
          </b>
          {coach ? null : (
            <small>
              <bdi>{d.coach(i.coach).name}</bdi>
            </small>
          )}
        </span>
        <strong className="ec-num">
          {d.acts[i.id] === 'done' ? (
            <Check size={18} strokeWidth={3} aria-hidden />
          ) : (
            t.wait(i.hours)
          )}
        </strong>
      </button>
    </motion.li>
  );
  const late = list.filter(isLate);
  const fresh = list.filter((i) => !isLate(i));
  return (
    <>
      <Top q={q} />
      <Coaches coach={coach} only={only} />
      <div className="f3">
        <div className="f3-list">
          <ul>
            <AnimatePresence mode="popLayout" initial={false}>
              {late.map(row)}
              {late.length && fresh.length ? (
                <motion.li key="line" layout="position" className="f3-line">
                  {d.ar ? 'أقل من 24 ساعة' : 'Under 24 hours'}
                </motion.li>
              ) : null}
              {fresh.map(row)}
            </AnimatePresence>
          </ul>
        </div>
        <section className="f3-read">
          {on ? (
            <motion.div
              key={on.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18 }}
            >
              <Who i={on} big />
              <Answer i={on} next={next} onNext={() => next && open(next)} />
            </motion.div>
          ) : next ? (
            <div className="f3-first">
              <p>{t.next}</p>
              <Who i={next} big />
              <button
                type="button"
                className="ec-do"
                onClick={() => open(next)}
              >
                {t.read}
              </button>
            </div>
          ) : (
            <p className="fo-none">{t.none}</p>
          )}
        </section>
      </div>
    </>
  );
}
