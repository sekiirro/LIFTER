'use client';

/**
 * The submitted check-ins as one pile, the longest wait on top. The cover carries the gym's light; opened, it is a page to
 * read. A reviewed one leaves to its own side and the next stands up in the same place. Spread out, the pile is everybody
 * who waits, by coach, and a name put on top is the one that opens.
 */
import { Check, LayoutList, Undo2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { isLate, type Item } from '../data';
import { Answer, Face, useKeys, useSettle } from '../kit';
import { firstOf } from '../words';
import { Top, Who } from './parts';
import { useQueue } from './pick';
import './follow.css';

export function Pile() {
  const q = useQueue();
  const { d, waiting, total, on, open, next, coach, only } = q;
  const { t } = d;
  const settle = useSettle();
  const [spread, setSpread] = useState(false);
  const front = on ?? waiting[0];
  const behind = waiting.filter((i) => i !== front).slice(0, 3);
  const done = [...d.done].reverse().filter((i) => i !== on);
  useKeys(t.spread(waiting.length), {
    KeyL: [t.spread(waiting.length), () => setSpread((x) => !x)],
  });
  const away = d.ar ? -1 : 1;
  /* On a phone the answer starts at the top of the screen, wherever the pile was. */
  const pile = useRef<HTMLDivElement>(null);
  const id = on?.id;
  useEffect(() => {
    if (!id || !matchMedia('(max-width: 767px)').matches) return;
    pile.current?.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  }, [id]);
  return (
    <>
      <Top q={q} />
      <div className="f4" data-open={on ? '' : undefined}>
        <nav
          className="f4-coaches"
          aria-label={t.team}
          style={
            { '--seats': Math.min(5, d.world.coaches.length) } as CSSProperties
          }
        >
          {[null, ...d.world.coaches].map((c) => {
            const list = total.filter((i) => !c || i.coach === c.id);
            const late = list.filter(isLate).length;
            const lit = coach === (c?.id ?? null);
            return (
              <button
                key={c?.id ?? 'all'}
                type="button"
                aria-pressed={lit}
                onClick={() => only(c?.id ?? null)}
              >
                {lit ? <motion.i layoutId="f4-on" transition={settle} /> : null}
                {c ? (
                  <Face f={c.figure} />
                ) : (
                  <em className="ec-num">{list.length}</em>
                )}
                <span>
                  <b>
                    {c ? (
                      <>
                        <bdi className="f4-full">
                          {c.name.replaceAll('-', '\u2011')}
                        </bdi>
                        <bdi className="f4-first">{firstOf(c.name)}</bdi>
                      </>
                    ) : (
                      t.waitingReview(list.length).replace(/^\d+\s/, '')
                    )}
                  </b>
                  <small className="ec-num">
                    {late ? t.over(late) : list.length ? t.onTime : t.free}
                  </small>
                </span>
                {c ? <strong className="ec-num">{list.length}</strong> : null}
              </button>
            );
          })}
        </nav>
        <div className="f4-mid">
          {waiting.length > 1 ? (
            <button
              type="button"
              className="ec-chip f4-spread"
              aria-label={spread ? t.gather : t.spread(waiting.length)}
              aria-expanded={spread}
              onClick={() => setSpread(!spread)}
            >
              {spread ? (
                <Undo2 size={17} aria-hidden />
              ) : (
                <LayoutList size={17} aria-hidden />
              )}
              <span className="f4-full">
                {spread ? t.gather : t.spread(waiting.length)}
              </span>
              <span className="f4-first">
                {spread ? t.close : t.allCoaches}
              </span>
            </button>
          ) : null}
          {spread ? (
            <Everybody
              list={waiting}
              pick={(i) => {
                open(i);
                setSpread(false);
              }}
              q={q}
            />
          ) : (
            <div
              ref={pile}
              className="f4-pile"
              style={{ '--n': behind.length } as CSSProperties}
            >
              {behind.map((i, k) => (
                <motion.button
                  key={i.id}
                  type="button"
                  className="f4-edge"
                  data-far={k > 1 || undefined}
                  aria-label={t.openIt(i.name)}
                  initial={{ y: -(k + 2) * 46, opacity: 0 }}
                  animate={{ y: -(k + 1) * 46, opacity: 1 }}
                  transition={settle}
                  style={{ '--k': k + 1, zIndex: 3 - k } as CSSProperties}
                  onClick={() => open(i)}
                >
                  <bdi>{i.name}</bdi>
                  <span className="ec-num">{t.wait(i.hours)}</span>
                </motion.button>
              ))}
              <AnimatePresence mode="popLayout" initial={false}>
                {front ? (
                  <motion.article
                    key={front.id}
                    className="f4-sheet"
                    data-open={on ? '' : undefined}
                    /* It rises from where its edge was, solid from the first frame, under the one that leaves. */
                    initial={{ y: -46, scaleX: 0.95 }}
                    animate={{ y: 0, scaleX: 1, x: 0, zIndex: 5 }}
                    exit={{
                      x: `${away * 118}%`,
                      zIndex: 7,
                      opacity: [1, 1, 0],
                      transition: {
                        duration: 0.42,
                        ease: [0.5, 0, 0.2, 1],
                        opacity: { times: [0, 0.72, 1], duration: 0.42 },
                      },
                    }}
                    transition={settle}
                  >
                    {on ? (
                      <>
                        <header>
                          <Who i={front} big />
                          <p className="f4-age">
                            {t.since}{' '}
                            <b className="ec-num">{t.wait(front.hours)}</b>
                            <button
                              type="button"
                              className="ec-link"
                              onClick={() => d.go(`clients/${front.id}`)}
                            >
                              {t.file}
                            </button>
                          </p>
                        </header>
                        <Answer
                          i={front}
                          next={next}
                          onNext={() => next && open(next)}
                        />
                      </>
                    ) : (
                      <div className="f4-cover">
                        <i aria-hidden />
                        <p>{t.since}</p>
                        <strong className="ec-num">
                          {t.wait(front.hours)}
                        </strong>
                        <Who i={front} big />
                        <button
                          type="button"
                          className="ec-do"
                          onClick={() => open(front)}
                        >
                          {t.read}
                        </button>
                      </div>
                    )}
                  </motion.article>
                ) : (
                  <motion.p
                    key="none"
                    className="f1-clear"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    {coach && total.length
                      ? t.calm(firstOf(d.coach(coach).name))
                      : t.clear(d.world.unsent)}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
        <aside className="f4-done" aria-live="polite">
          {d.done.length ? (
            <>
              <h2>{t.done(d.done.length)}</h2>
              <ul>
                <AnimatePresence initial={false}>
                  {done.slice(0, 7).map((i) => (
                    <motion.li
                      key={i.id}
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: 1,
                        transition: { delay: 0.3, duration: 0.2 },
                      }}
                      transition={settle}
                    >
                      <Check size={16} strokeWidth={3} aria-hidden />
                      <bdi>{i.name}</bdi>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Everybody({
  list,
  pick,
  q,
}: {
  list: Item[];
  pick: (i: Item) => void;
  q: ReturnType<typeof useQueue>;
}) {
  const { d, on } = q;
  const { t } = d;
  const settle = useSettle();
  const groups = d.world.coaches
    .map((c) => ({ c, mine: list.filter((i) => i.coach === c.id) }))
    .filter((g) => g.mine.length)
    .sort((a, b) => b.mine[0]!.hours - a.mine[0]!.hours);
  return (
    <div className="f4-all">
      {groups.map(({ c, mine }, g) => (
        /* The pile opens as a few blocks, not as forty-nine names: the longest wait leads, the others follow a little. */
        <motion.section
          key={c.id}
          aria-label={c.name}
          initial={{ opacity: 0, y: -28 / (g + 1) }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...settle, delay: g ? 0.03 + g * 0.02 : 0 }}
        >
          {groups.length > 1 || !q.coach ? (
            <h2>
              <bdi>{c.name}</bdi> <span className="ec-num">{mine.length}</span>
            </h2>
          ) : null}
          <ul>
            {mine.map((i) => (
              <li key={i.id} data-late={isLate(i) || undefined}>
                <button
                  type="button"
                  aria-pressed={i === on}
                  onClick={() => pick(i)}
                >
                  <bdi>{t.person(i.name)}</bdi>
                  {i.handle ? <em dir="ltr">{i.handle}</em> : null}
                  <small className="ec-num">{t.wait(i.hours)}</small>
                </button>
              </li>
            ))}
          </ul>
        </motion.section>
      ))}
    </div>
  );
}
