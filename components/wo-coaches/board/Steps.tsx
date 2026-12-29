'use client';

/**
 * The names are the drawing. The first five step down with their place, as far as the public ones go; from the sixth on they
 * share one size. Why one is ahead of the next opens exactly between the two of them.
 */
import { ArrowLeftRight, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useState, type CSSProperties } from 'react';
import type { Month } from '../data';
import { useDesk, useKeys, useSettle } from '../kit';
import { monthName } from '../words';
import { Out, Top } from './parts';
import { rowsOf, stepsOf, useMonths } from './pick';
import './board.css';

export function Steps() {
  const { d, months, on, choose } = useMonths();
  const { t, l } = d;
  const older = months[months.indexOf(on) + 1];
  const [two, setTwo] = useState(false);
  const settle = useSettle();
  const step = (by: number) => {
    const m = months[months.indexOf(on) + by];
    if (m) choose(m.month);
  };
  useKeys(t.board, {
    KeyJ: [d.ar ? 'شهر أقدم' : 'Earlier month', () => step(1)],
    KeyK: [d.ar ? 'شهر أحدث' : 'Later month', () => step(-1)],
    KeyC: [d.ar ? 'قارن' : 'Compare', () => older && setTwo((x) => !x)],
  });
  const both = two && older;
  return (
    <>
      <Top m={on}>
        {older ? (
          <button
            type="button"
            className="ec-chip"
            aria-pressed={!!both}
            onClick={() => setTwo(!two)}
          >
            <ArrowLeftRight size={17} aria-hidden />
            {both ? t.stop : t.compare(monthName(older.month, l))}
          </button>
        ) : null}
      </Top>
      <div className="l1" data-two={both || undefined}>
        <AnimatePresence mode="popLayout" initial={false}>
          {both ? (
            <motion.div
              key={`old-${older.id}`}
              className="l1-old"
              initial={{ opacity: 0, x: d.ar ? 36 : -36 }}
              /* It comes once the newer month has made room. */
              animate={{
                opacity: 1,
                x: 0,
                transition: { ...settle, delay: 0.2 },
              }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={settle}
            >
              <Order m={older} titled />
            </motion.div>
          ) : null}
          <motion.div
            key="now"
            layout="position"
            transition={settle}
            className="l1-main"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {/* A month changes as a whole. Nobody travels from one place to another: we do not know who is who. */}
              <motion.div
                key={on.id}
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  transition: { duration: 0.2, delay: 0.06 },
                }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
              >
                <Order m={on} titled={!!both} />
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </AnimatePresence>
        {both ? null : (
          <aside className="l1-side">
            {months.length > 1 ? (
              <nav aria-label={t.months}>
                {months.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m === on}
                    onClick={() => choose(m.month)}
                  >
                    {m === on ? (
                      <motion.i layoutId="l1-on" transition={settle} />
                    ) : null}
                    <span>{monthName(m.month, l)}</span>
                    <bdi>{m.places.find((p) => p.name)?.name}</bdi>
                  </button>
                ))}
              </nav>
            ) : null}
            <Out m={on} />
          </aside>
        )}
      </div>
    </>
  );
}
function Order({ m, titled }: { m: Month; titled?: boolean }) {
  const { t, l } = useDesk();
  const settle = useSettle();
  const rows = rowsOf(m);
  const [open, setOpen] = useState<string | null>(null);
  const sizes = stepsOf(rows);
  /* A phone gives the names all of its width. */
  const near = stepsOf(rows, 19.5, 2.4);
  return (
    <section className="l1-order" aria-label={t.results(monthName(m.month, l))}>
      {titled ? (
        <h2>
          {monthName(m.month, l)}{' '}
          <small className="ec-num">{t.ranked(m.places.length)}</small>
        </h2>
      ) : null}
      <ol>
        {rows.map((r) => {
          const size = r.n ? sizes[r.n - 1] : undefined;
          const shown = open === r.key;
          const toggle = () => setOpen(shown ? null : r.key);
          const why = r.how && r.below ? t.whyAhead(r.name!, r.below) : null;
          return (
            <Fragment key={r.key}>
              {size ? (
                <li
                  className="l1-step"
                  style={
                    {
                      '--s': size.toFixed(2),
                      '--n': near[r.n! - 1]!.toFixed(2),
                    } as CSSProperties
                  }
                >
                  <span className="ec-num">{r.n}</span>
                  <bdi>{r.name}</bdi>
                </li>
              ) : (
                <li className="l1-row" data-none={r.name ? undefined : ''}>
                  <span className="ec-num">{r.n}</span>
                  {r.name ? <bdi>{r.name}</bdi> : <em>{t.hiddenRow}</em>}
                  {why || !r.name ? (
                    <button
                      type="button"
                      aria-expanded={shown}
                      aria-label={why ?? t.hiddenRow}
                      onClick={toggle}
                    >
                      {!r.name || r.how === 'score' ? null : (
                        <span>{t.tie}</span>
                      )}
                      <i>
                        <Plus size={16} strokeWidth={2.4} aria-hidden />
                      </i>
                    </button>
                  ) : null}
                </li>
              )}
              {why || !r.name ? (
                <li className="l1-gap" data-big={size ? '' : undefined}>
                  {size ? (
                    <button
                      type="button"
                      aria-expanded={shown}
                      aria-label={why ?? undefined}
                      onClick={toggle}
                    >
                      <i>
                        <Plus size={16} strokeWidth={2.4} aria-hidden />
                      </i>
                      <span>{r.how === 'score' ? t.why : t.tie}</span>
                    </button>
                  ) : null}
                  <AnimatePresence initial={false}>
                    {shown ? (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: 'auto' }}
                        exit={{ height: 0 }}
                        transition={settle}
                      >
                        <p>
                          {why ? (
                            <>
                              <b>{why}</b>
                              <span>{t.rule[r.how!]}</span>
                            </>
                          ) : (
                            <span>{t.hiddenWhy}</span>
                          )}
                          {r.how === 'score' ? (
                            <small>{t.noScore}</small>
                          ) : null}
                        </p>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </li>
              ) : null}
            </Fragment>
          );
        })}
      </ol>
    </section>
  );
}
