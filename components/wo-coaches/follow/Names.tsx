'use client';

/** Everybody who waits, written out. Age sets the size of the letters, so the longest wait is the first thing one reads. */
import { Check, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { daysOf } from '../data';
import { Answer, Face, useSettle } from '../kit';
import { Top, Who } from './parts';
import { useQueue } from './pick';
import './follow.css';

const sizeOf = (d: number) => (d >= 7 ? 4 : d >= 4 ? 3 : d >= 1 ? 2 : 1);
export function Names() {
  const q = useQueue();
  const { d, all, on, open, next } = q;
  const { t } = d;
  const settle = useSettle();
  const lead = on ?? next;
  const coaches = d.world.coaches
    .map((c) => ({
      c,
      list: all.filter(
        (i) => i.coach === c.id && (d.acts[i.id] !== 'done' || i === on),
      ),
    }))
    .sort((a, b) => (b.list[0]?.hours ?? -1) - (a.list[0]?.hours ?? -1));
  return (
    <>
      <Top q={q} />
      <div className="f1">
        <div className="f1-text">
          {coaches.map(({ c, list }) =>
            list.length ? (
              <section key={c.id} aria-label={c.name}>
                <header>
                  <Face f={c.figure} />
                  <h2>
                    <bdi>{c.name}</bdi>
                  </h2>
                  <span className="ec-num">
                    {list.filter((i) => d.acts[i.id] !== 'done').length}
                  </span>
                </header>
                <ul>
                  <AnimatePresence mode="popLayout" initial={false}>
                    {list.map((i) => (
                      <motion.li
                        key={i.id}
                        layout="position"
                        transition={settle}
                        exit={{
                          opacity: 0,
                          scale: 0.9,
                          transition: { duration: 0.16 },
                        }}
                        data-size={sizeOf(daysOf(i))}
                      >
                        <button
                          type="button"
                          aria-pressed={i === on}
                          data-done={d.acts[i.id] === 'done' || undefined}
                          onClick={() => open(i)}
                        >
                          <bdi>{i.name}</bdi>
                          <small className="ec-num">
                            {d.acts[i.id] === 'done' ? (
                              <Check size={16} strokeWidth={3} aria-hidden />
                            ) : (
                              t.wait(i.hours)
                            )}
                          </small>
                        </button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </section>
            ) : null,
          )}
        </div>
        {d.open.some((i) => i.kind === 'checkin') || on ? null : (
          <p className="f1-clear">{t.clear(d.world.unsent)}</p>
        )}
        {lead ? (
          <aside className="f1-side" data-open={on ? '' : undefined}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={on ? on.id : 'next'}
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  transition: { duration: 0.18, delay: 0.05 },
                }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                className={on ? 'f1-open' : 'f1-next'}
              >
                {on ? (
                  <>
                    <button
                      type="button"
                      className="fo-x"
                      aria-label={t.close}
                      onClick={() => open(null)}
                    >
                      <X size={18} aria-hidden />
                    </button>
                    <Who i={on} />
                    <Answer
                      i={on}
                      next={next}
                      onNext={() => next && open(next)}
                    />
                  </>
                ) : (
                  <>
                    <p>{t.next}</p>
                    <strong className="ec-num">{t.wait(lead.hours)}</strong>
                    <Who i={lead} big />
                    <button
                      type="button"
                      className="ec-do f1-go"
                      onClick={() => open(lead)}
                    >
                      {t.read}
                    </button>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </aside>
        ) : null}
      </div>
    </>
  );
}
