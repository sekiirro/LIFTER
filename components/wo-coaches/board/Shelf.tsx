'use client';

/** Every published month stands as its own cover. The open one is wide and tells its order; the others keep their first name. */
import { motion } from 'motion/react';
import { useState } from 'react';
import { useDesk, useSettle } from '../kit';
import { monthName } from '../words';
import { Out, Top } from './parts';
import { rowsOf, useMonths, type Row } from './pick';
import './board.css';

export function Shelf() {
  const { d, months, on, choose } = useMonths();
  const settle = useSettle();
  return (
    <>
      <Top m={on} />
      {/* The newest first in the source; the oldest stands on the right in Arabic. */}
      <div className="l2" data-one={months.length === 1 || undefined}>
        {[...months].reverse().map((m) => {
          const lit = m === on;
          const rows = rowsOf(m);
          return (
            <motion.article
              key={m.id}
              layout
              transition={settle}
              data-lit={lit || undefined}
              style={{ borderRadius: 28 }}
            >
              {lit ? (
                <motion.div
                  layout="position"
                  transition={settle}
                  className="l2-open"
                >
                  <h2>
                    {monthName(m.month, d.l)}
                    <small>{d.t.ranked(m.places.length)}</small>
                  </h2>
                  <List rows={rows} />
                </motion.div>
              ) : (
                <button type="button" onClick={() => choose(m.month)}>
                  <motion.span layout="position" transition={settle}>
                    {monthName(m.month, d.l)}
                  </motion.span>
                  <bdi>{rows.find((r) => r.name)?.name}</bdi>
                </button>
              )}
            </motion.article>
          );
        })}
      </div>
      <div className="l2-out">
        <Out m={on} />
      </div>
    </>
  );
}
function List({ rows }: { rows: Row[] }) {
  const { t } = useDesk();
  const settle = useSettle();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol>
      {rows.slice(0, 12).map((r) => (
        <motion.li key={r.key} layout="position" transition={settle}>
          {r.name ? (
            <button
              type="button"
              aria-expanded={open === r.key}
              onClick={() => setOpen(open === r.key ? null : r.key)}
            >
              <b className="ec-num">{r.n}</b>
              <bdi>{r.name}</bdi>
            </button>
          ) : (
            <small>{t.nameless}</small>
          )}
          {open === r.key ? (
            <p>
              {r.how && r.below
                ? `${t.whyAhead(r.name!, r.below)} ${t.rule[r.how]}`
                : t.last}
            </p>
          ) : null}
        </motion.li>
      ))}
    </ol>
  );
}
