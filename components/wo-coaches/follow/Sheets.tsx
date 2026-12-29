'use client';

/** One answer at a time, whole. The next ones stand behind it with their edge; a reviewed one leaves to its own side. */
import { Check, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Answer, Face, useDesk, useSettle } from '../kit';
import { Top, Who } from './parts';
import { useQueue } from './pick';
import './follow.css';

export function Sheets() {
  const q = useQueue();
  const { d, waiting, on, open, next, coach, only } = q;
  const { t } = d;
  const settle = useSettle();
  const front = on ?? waiting[0];
  const behind = waiting.filter((i) => i !== front).slice(0, 3);
  return (
    <>
      <Top q={q} />
      <Coaches coach={coach} only={only} />
      <div className="f2">
        <div className="f2-left">
          <b className="ec-num">{waiting.length}</b>
          <span>
            {t.left(waiting.length).replace(/[\d ]+/g, '') || t.left(0)}
          </span>
        </div>
        <div className="f2-pile">
          {behind
            .map((i, k) => (
              <button
                key={i.id}
                type="button"
                className="f2-edge"
                style={{ '--k': k + 1 } as React.CSSProperties}
                onClick={() => open(i)}
              >
                <bdi>{i.name}</bdi>
                <span className="ec-num">{t.wait(i.hours)}</span>
              </button>
            ))
            .reverse()}
          <AnimatePresence mode="popLayout" initial={false}>
            {front ? (
              <motion.article
                key={front.id}
                className="f2-sheet"
                initial={{ y: -46, scale: 0.955, opacity: 0.6 }}
                animate={{ y: 0, scale: 1, opacity: 1 }}
                exit={{
                  x: d.ar ? -560 : 560,
                  rotate: d.ar ? -4 : 4,
                  opacity: 0,
                  transition: { duration: 0.3, ease: [0.4, 0, 1, 1] },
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
                    data-wide=""
                    onClick={() => open(front)}
                  >
                    {t.read}
                    <ChevronDown size={18} aria-hidden />
                  </button>
                )}
              </motion.article>
            ) : (
              <p className="fo-none">{t.none}</p>
            )}
          </AnimatePresence>
        </div>
        <div className="f2-done">
          {d.done.length ? (
            <>
              <h3>{t.doneT}</h3>
              <ul>
                {[...d.done]
                  .reverse()
                  .slice(0, 6)
                  .map((i) => (
                    <motion.li
                      key={i.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={settle}
                    >
                      <Check size={16} strokeWidth={3} aria-hidden />
                      <bdi>{i.name}</bdi>
                    </motion.li>
                  ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
export function Coaches({
  coach,
  only,
}: {
  coach: string | null;
  only: (c: string | null) => void;
}) {
  const d = useDesk();
  const settle = useSettle();
  const [all] = useState(() => d.world.coaches);
  const n = (c: string | null) =>
    d.open.filter((i) => i.kind === 'checkin' && (!c || i.coach === c)).length;
  return (
    <div className="fo-coaches" role="group">
      {[null, ...all].map((c) => (
        <button
          key={c?.id ?? 'all'}
          type="button"
          aria-pressed={coach === (c?.id ?? null)}
          onClick={() => only(c?.id ?? null)}
        >
          {coach === (c?.id ?? null) ? (
            <motion.i layoutId="fo-on" transition={settle} />
          ) : null}
          {c ? <Face f={c.figure} /> : null}
          <span>{c ? <bdi>{c.name}</bdi> : d.t.allCoaches}</span>
          <b className="ec-num">{n(c?.id ?? null)}</b>
        </button>
      ))}
    </div>
  );
}
