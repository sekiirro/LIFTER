'use client';

/** One queue in bands of delay, the oldest first. A week unfolds in its own row and the next person stays under it. */
import { Check, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { daysOf, type Item } from '../data';
import { Answer, dayText, Face, useSettle } from '../kit';
import { Ratio } from './Lanes';
import { Top } from './parts';
import { useQueue } from './pick';
import './follow.css';

export function Bands() {
  const q = useQueue();
  const { d, mine, total, late, on, open, next, coach, only } = q;
  const { t, l, ar } = d;
  const settle = useSettle();
  const list = mine.filter((i) => d.acts[i.id] !== 'done' || i === on);
  const bands: [string, (i: Item) => boolean][] = [
    [ar ? 'أسبوع وأكتر' : 'A week and more', (i) => daysOf(i) >= 7],
    [
      ar ? 'من 3 لـ 6 أيام' : '3 to 6 days',
      (i) => daysOf(i) >= 3 && daysOf(i) < 7,
    ],
    [
      ar ? 'يوم أو يومين' : '1 or 2 days',
      (i) => daysOf(i) >= 1 && daysOf(i) < 3,
    ],
    [t.under24, (i) => daysOf(i) < 1],
  ];
  return (
    <>
      <Top q={q} />
      <Ratio n={total.length} late={late} />
      <div className="ba-coaches" role="group" aria-label={t.team}>
        <button type="button" aria-pressed={!coach} onClick={() => only(null)}>
          {t.allCoaches}
        </button>
        {d.world.coaches.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={coach === c.id}
            onClick={() => only(c.id)}
          >
            <Face f={c.figure} />
            <bdi>{c.name}</bdi>
            <b className="ec-num">
              {total.filter((i) => i.coach === c.id).length}
            </b>
          </button>
        ))}
      </div>
      <div className="ba">
        {bands.map(([name, fits]) => {
          const here = list.filter(fits);
          return here.length ? (
            <section key={name}>
              <h2>
                {name} <span className="ec-num">{here.length}</span>
              </h2>
              <ul>
                {here.map((i) => {
                  const lit = i === on;
                  return (
                    <motion.li
                      key={i.id}
                      layout="position"
                      transition={settle}
                      data-lit={lit || undefined}
                    >
                      <button
                        type="button"
                        aria-expanded={lit}
                        onClick={() => open(lit ? null : i)}
                      >
                        <strong className="ec-num">
                          {d.acts[i.id] === 'done' ? (
                            <Check size={18} strokeWidth={3} aria-hidden />
                          ) : (
                            t.wait(i.hours)
                          )}
                        </strong>
                        <bdi>{t.person(i.name)}</bdi>
                        <small>
                          <bdi>{d.coach(i.coach).name}</bdi>
                        </small>
                        <ChevronDown size={18} aria-hidden />
                      </button>
                      <AnimatePresence initial={false}>
                        {lit ? (
                          <motion.div
                            className="la-open"
                            initial={{ height: 0 }}
                            animate={{ height: 'auto' }}
                            exit={{ height: 0 }}
                            transition={settle}
                          >
                            <div>
                              <p className="la-sent">
                                {t.sent(dayText(i.hours, l))}
                              </p>
                              <Answer
                                i={i}
                                next={next}
                                onNext={() => next && open(next)}
                              />
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </motion.li>
                  );
                })}
              </ul>
            </section>
          ) : null;
        })}
      </div>
    </>
  );
}
