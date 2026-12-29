'use client';

/** The names are the drawing: each place a step smaller. Why one is ahead of the next opens in the gap between the two. */
import { ArrowLeftRight, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useState, type CSSProperties } from 'react';
import type { Month } from '../data';
import { useDesk, useSettle } from '../kit';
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
  return (
    <>
      <Top m={on}>
        {older ? (
          <button type="button" className="ec-chip" aria-pressed={two} onClick={() => setTwo(!two)}>
            <ArrowLeftRight size={17} aria-hidden />
            {two ? t.stop : t.compare(monthName(older.month, l))}
          </button>
        ) : null}
      </Top>
      <div className="l1" data-two={(two && older) || undefined}>
        <motion.div layout="position" transition={settle} className="l1-main">
          <Order key={on.id} m={on} />
        </motion.div>
        {two && older ? (
          <motion.div
            key={older.id}
            className="l1-old"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.24, delay: 0.1 }}
          >
            <Order m={older} titled />
          </motion.div>
        ) : (
          <aside className="l1-side">
            {months.length > 1 ? (
              <nav aria-label={t.months}>
                {months.map((m) => (
                  <button key={m.id} type="button" aria-pressed={m === on} onClick={() => choose(m.month)}>
                    {m === on ? <motion.i layoutId="l1-on" transition={settle} /> : null}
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
  const sizes = stepsOf(rows.flatMap((r) => (r.name ? [r.name] : [])));
  /* A phone gives the names all of its width. */
  const near = stepsOf(rows.flatMap((r) => (r.name ? [r.name] : [])), 84, [24, 18.5, 14.5, 12, 10]);
  return (
    <section className="l1-order" aria-label={t.results(monthName(m.month, l))}>
      {titled ? <h2>{monthName(m.month, l)}</h2> : null}
      <ol>
        {rows.map((r) => {
          const size = r.n ? sizes[r.n - 1] : undefined;
          return (
            <Fragment key={r.key}>
              <li
                className={size ? 'l1-step' : r.name ? 'l1-row' : 'l1-none'}
                style={size ? ({ '--s': size.toFixed(2), '--n': near[r.n! - 1]!.toFixed(2) } as CSSProperties) : undefined}
                data-first={r.n === 1 || undefined}
              >
                {r.name ? (
                  <>
                    <span className="ec-num">{r.n}</span>
                    <bdi>{r.name}</bdi>
                  </>
                ) : (
                  <small>{t.nameless}</small>
                )}
              </li>
              {r.how && r.below ? (
                <li className="l1-gap" data-big={size ? '' : undefined} data-open={open === r.key || undefined}>
                  <button
                    type="button"
                    aria-expanded={open === r.key}
                    aria-label={t.whyAhead(r.name!, r.below)}
                    onClick={() => setOpen(open === r.key ? null : r.key)}
                  >
                    <i>
                      <Plus size={15} strokeWidth={2.6} aria-hidden />
                    </i>
                    {r.how !== 'score' ? <span>{t.tie}</span> : <span>{t.why}</span>}
                  </button>
                  <AnimatePresence initial={false}>
                    {open === r.key ? (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={settle}
                      >
                        <p>
                          <b>{t.whyAhead(r.name!, r.below)}</b>
                          <span>{t.rule[r.how]}</span>
                          {r.how === 'score' ? <small>{t.noScore}</small> : null}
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
