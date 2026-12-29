'use client';

/** People across, days down, clients' names where they meet. How far down a coach's first name stands is how fresh their work is. */
import {
  ClipboardList,
  MessageCircleReply,
  Repeat2,
  UsersRound,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, type CSSProperties } from 'react';
import { daysOf, type Item, type Kind } from '../data';
import { Head, useSettle } from '../kit';
import { firstOf } from '../words';
import { Peep } from '../../po/people/Peep';
import { useOpen, useSeats } from './pick';
import './team.css';

const ICON = {
  checkin: MessageCircleReply,
  plan: ClipboardList,
  swap: Repeat2,
} satisfies Record<Kind, unknown>;

export function Days() {
  const { d, seats, on, choose } = useSeats();
  const { t } = d;
  const open = useOpen();
  const settle = useSettle();
  const rows = useMemo(
    () => [...new Set(d.world.items.map(daysOf))].sort((a, b) => b - a),
    [d.world.items],
  );
  const worst = d.open[0];
  const cell = (list: Item[], lit: boolean) => {
    const show = lit ? 3 : 1;
    return (
      <>
        {list.slice(0, show).map((i) => {
          const Icon = ICON[i.kind];
          return (
            <motion.button
              layout="position"
              transition={settle}
              key={i.id}
              type="button"
              data-worst={i === worst || undefined}
              onClick={() => open(i)}
              aria-label={`${i.name}، ${t.kind[i.kind]}، ${t.wait(i.hours)}`}
            >
              <Icon size={15} aria-hidden />
              <bdi>{i.name}</bdi>
            </motion.button>
          );
        })}
        {list.length > show ? (
          <small className="ec-num">+{list.length - show}</small>
        ) : null}
      </>
    );
  };
  return (
    <>
      <Head mark={<UsersRound size={28} strokeWidth={2.2} />} title={t.team}>
        <span>{t.coaches(seats.length)}</span>
        <span>{d.open.length ? t.things(d.open.length) : t.calmAll}</span>
      </Head>
      <section
        className="t3"
        style={
          {
            '--cols': seats
              .map((s) => (s === on ? 'minmax(0, 2.1fr)' : 'minmax(0, 1fr)'))
              .join(' '),
          } as CSSProperties
        }
      >
        <div className="t3-heads">
          <span />
          {seats.map((s) => (
            <button
              key={s.c.id}
              type="button"
              aria-pressed={s === on}
              onClick={() => choose(s.c.id)}
              aria-label={`${s.c.name}. ${t.clients(s.c.clients)}. ${t.things(s.items.length)}`}
            >
              {s === on ? (
                <motion.i
                  layoutId="t3-light"
                  className="t3-light"
                  transition={settle}
                />
              ) : null}
              <motion.span
                layout="position"
                transition={settle}
                className="t3-body"
                data-paint="mono"
              >
                <Peep f={s.c.figure} />
              </motion.span>
              <motion.span
                layout="position"
                transition={settle}
                className="t3-name"
              >
                <b>
                  <bdi>
                    {s === on
                      ? s.c.name.replaceAll('-', '\u2011')
                      : firstOf(s.c.name)}
                  </bdi>
                </b>
                <small>{t.clients(s.c.clients)}</small>
                <strong className="ec-num">
                  {s.items.length
                    ? t.things(s.items.length)
                    : t.calm(firstOf(s.c.name))}
                </strong>
              </motion.span>
            </button>
          ))}
        </div>
        <ol>
          {rows.map((day) => (
            <li key={day} data-late={day > 0 || undefined}>
              <span className="ec-num">{day ? t.days(day) : t.today}</span>
              {seats.map((s) => (
                <div key={s.c.id} data-on={s === on || undefined}>
                  {cell(
                    s.items.filter((i) => daysOf(i) === day),
                    s === on,
                  )}
                </div>
              ))}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
