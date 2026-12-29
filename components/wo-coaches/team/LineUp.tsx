'use client';

/** The people themselves. One size for everybody; the light stands on one, and what they carry is under them. */
import { UsersRound } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { KINDS } from '../data';
import { Head, useSettle } from '../kit';
import { firstOf } from '../words';
import { Peep } from '../../po/people/Peep';
import { useOpen, useSeats } from './pick';
import './team.css';

export function LineUp() {
  const { d, seats, on, choose } = useSeats();
  const { t } = d;
  const open = useOpen();
  const settle = useSettle();
  return (
    <>
      <Head mark={<UsersRound size={28} strokeWidth={2.2} />} title={t.team}>
        <span>{t.coaches(seats.length)}</span>
        <span>{d.open.length ? `${t.things(d.open.length)} ${t.withCoaches}` : t.calmAll}</span>
      </Head>
      <section className="t1" data-calm={!d.open.length || undefined}>
        <div className="t1-say" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={on.c.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.18, delay: 0.08 } }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
            >
              <h2>
                {on.oldest ? t.has(firstOf(on.c.name), on.items.length) : t.calm(firstOf(on.c.name))}
                {on.oldest ? <span> {t.oldestIs(on.oldest.kind, on.oldest.name, on.oldest.hours)}</span> : null}
              </h2>
              {on.oldest ? (
                <button type="button" className="ec-do" onClick={() => open(on.oldest!)}>
                  {t.open[on.oldest.kind]}
                </button>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="t1-people" role="group" aria-label={t.team}>
          {seats.map((s) => {
            const lit = s === on;
            return (
              <button
                key={s.c.id}
                type="button"
                aria-pressed={lit}
                onClick={() => choose(s.c.id)}
                aria-label={`${s.c.name}. ${t.clients(s.c.clients)}. ${s.oldest ? `${t.things(s.items.length)}. ${t.oldest}: ${t.wait(s.oldest.hours)}` : t.calm(s.c.name)}`}
              >
                <span className="t1-body" data-paint="mono">
                  {lit ? <motion.i layoutId="t1-light" className="t1-light" transition={settle} /> : null}
                  <Peep f={s.c.figure} />
                </span>
                <span className="t1-name">
                  <b>
                    <bdi>{s.c.name.replaceAll('-', '\u2011')}</bdi>
                  </b>
                  <strong className="ec-num">
                    {s.oldest ? t.carry(s.items.length, s.oldest.hours) : t.free}
                  </strong>
                  <small>{t.clients(s.c.clients)}</small>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {on.oldest ? (
        <section className="t1-work" key={on.c.id}>
          {KINDS.map((k) => {
            const list = on.items.filter((i) => i.kind === k);
            return list.length ? (
              <div key={k}>
                <h3>
                  {t.kinds[k]} <span className="ec-num">{list.length}</span>
                </h3>
                <ul>
                  {list.slice(0, 4).map((i) => (
                    <li key={i.id}>
                      <button type="button" onClick={() => open(i)}>
                        <bdi>{i.name}</bdi>
                        <b className="ec-num">{t.wait(i.hours)}</b>
                      </button>
                    </li>
                  ))}
                </ul>
                {list.length > 4 ? <p>{t.more(list.length - 4)}</p> : null}
              </div>
            ) : null;
          })}
        </section>
      ) : null}
    </>
  );
}
