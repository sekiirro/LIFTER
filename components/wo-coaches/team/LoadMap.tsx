'use client';

/** Load against delay: how many clients a coach carries, and how long the oldest work has waited. Both axes are named. */
import { UsersRound } from 'lucide-react';
import { motion } from 'motion/react';
import type { CSSProperties } from 'react';
import { daysOf } from '../data';
import { Face, Head, useSettle } from '../kit';
import { useOpen, useSeats } from './pick';
import './team.css';

export function LoadMap() {
  const { d, seats, on, choose } = useSeats();
  const { t } = d;
  const open = useOpen();
  const settle = useSettle();
  const maxX = Math.max(...seats.map((s) => s.c.clients)) * 1.12;
  const top = Math.max(
    4,
    ...seats.map((s) => (s.oldest ? daysOf(s.oldest) : 0)),
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => Math.round(top * k));
  const y = (h: number) => h / 24 / (top * 1.14);
  return (
    <>
      <Head mark={<UsersRound size={28} strokeWidth={2.2} />} title={t.team}>
        <span>{t.coaches(seats.length)}</span>
        <span>{t.things(d.open.length)}</span>
      </Head>
      <section className="t2">
        <p className="t2-y">{t.axisWait}</p>
        <div className="t2-field">
          {[...new Set(ticks)].map((k) => (
            <span
              key={k}
              className="t2-tick"
              style={{ '--y': k / (top * 1.14) } as CSSProperties}
            >
              {k ? t.days(k) : t.today}
            </span>
          ))}
          {seats.map((s, k) => {
            const lit = s === on;
            const x = {
              '--x': s.c.clients / maxX,
              '--y': s.oldest ? y(s.oldest.hours) : 0,
            } as CSSProperties;
            return (
              <div
                key={s.c.id}
                className="t2-at"
                style={x}
                data-lit={lit || undefined}
                data-other={k % 2 === 0 || undefined}
              >
                {lit ? (
                  <ul style={{ '--n': s.items.length } as CSSProperties}>
                    {s.items.slice(1).map((i, k) => (
                      <motion.li
                        key={i.id}
                        style={{ '--y': y(i.hours) } as CSSProperties}
                        initial={{
                          y: -(y(s.oldest!.hours) - y(i.hours)) * 420,
                          opacity: 0,
                        }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{
                          ...settle,
                          delay: Math.min(k, 14) * 0.012,
                        }}
                      />
                    ))}
                  </ul>
                ) : null}
                <button
                  type="button"
                  aria-pressed={lit}
                  onClick={() => choose(s.c.id)}
                >
                  <Face f={s.c.figure} />
                  <span>
                    <b>
                      <bdi>{s.c.name}</bdi>
                    </b>
                    <small>{t.things(s.items.length)}</small>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
        <p className="t2-x">{t.axisLoad}</p>
      </section>
      {on.oldest ? (
        <section className="t2-list">
          <h2>{t.has(on.c.name, on.items.length)}</h2>
          <ul>
            {on.items.slice(0, 6).map((i, k) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => open(i)}
                  data-first={!k || undefined}
                >
                  <bdi>{i.name}</bdi>
                  <small>{t.kind[i.kind]}</small>
                  <b className="ec-num">{t.wait(i.hours)}</b>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
