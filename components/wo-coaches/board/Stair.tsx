'use client';

/** Every place is a step of the same height, from the first at the top to the tenth. The explanation stands in the free corner above the stair. */
import { motion } from 'motion/react';
import type { CSSProperties } from 'react';
import { useSettle } from '../kit';
import { Out, RULE_ICON, Standings, Top } from './parts';
import { Person } from './Person';
import { useMonths } from './pick';
import './board.css';
import './others.css';

export function Stair() {
  const s = useMonths();
  const { d, on, rows, at, pick } = s;
  const { t } = d;
  const settle = useSettle();
  const up = rows.slice(0, 10);
  const me = rows[at] ?? rows[0]!;
  const i = rows.indexOf(me);
  const above = rows[i - 1];
  const below = rows[i + 1];
  const Icon = me.how ? RULE_ICON[me.how] : null;
  return (
    <>
      <Top m={on} choose={s.month} />
      <section className="st" style={{ '--n': up.length } as CSSProperties}>
        <div className="st-say" aria-live="polite">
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
              {Icon ? <Icon size={18} aria-hidden /> : null}
              <bdi>{me.name}</bdi>{' '}
              {me.how === 'score' ? t.won.score : `${t.same}، ${t.won[me.how]}`}
            </p>
          ) : null}
        </div>
        <ol>
          {up.map((r, k) => (
            <motion.li
              key={r.key}
              style={{ '--k': k } as CSSProperties}
              data-lit={r === me || undefined}
              initial={{ y: 60 + k * 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ ...settle, delay: (up.length - k) * 0.018 }}
            >
              <button
                type="button"
                aria-pressed={r === me}
                onClick={() => pick(r)}
              >
                <span className="st-body">
                  <Person name={r.name} glad={r === me} cheer={!k} />
                </span>
                <span className="st-block">
                  <strong className="ec-num">{r.n}</strong>
                  <bdi>{r.name ?? t.hiddenRow}</bdi>
                </span>
              </button>
            </motion.li>
          ))}
        </ol>
      </section>
      <div className="ha-rest">
        <Standings
          rows={rows}
          from={up.filter((r) => r.name).length}
          on={me.key}
          pick={pick}
        />
        <Out m={on} />
      </div>
    </>
  );
}
