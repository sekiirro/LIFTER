'use client';

/**
 * The coaches stand side by side, all the same size, on the work that waits for them. The ground under the chosen one rises
 * out of that work, so it is clear whose it is; the sentence says which client waits, never who is at fault.
 */
import {
  ChevronRight,
  ClipboardList,
  MessageCircleReply,
  Repeat2,
  UsersRound,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { CSSProperties } from 'react';
import { KINDS, type Kind } from '../data';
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
const PER = 4;

export function LineUp() {
  const { d, seats, on, choose } = useSeats();
  const { t } = d;
  const open = useOpen();
  const settle = useSettle();
  const top = on.oldest;
  const line = top
    ? t.waitsFor(top.kind, top.name, firstOf(on.c.name), top.hours)
    : null;
  return (
    <>
      <Head mark={<UsersRound size={28} strokeWidth={2.2} />} title={t.team}>
        <span>{t.coaches(seats.length)}</span>
        <span>
          {d.open.length
            ? `${t.things(d.open.length)} ${t.withCoaches}`
            : t.calmAll}
        </span>
      </Head>
      <section
        className="t1"
        style={{ '--seats': seats.length } as CSSProperties}
      >
        <div className="t1-say" aria-live="polite">
          {/* The new sentence is there before the old one is gone: at no moment does nobody speak. */}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={on.c.id + (top?.id ?? '')}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.16 } }}
              exit={{ opacity: 0, transition: { duration: 0.06 } }}
            >
              <h2>
                {line ? (
                  <>
                    {line[0]} <span>{line[1]}</span>
                  </>
                ) : (
                  t.calm(firstOf(on.c.name))
                )}
              </h2>
              {top ? (
                <button
                  type="button"
                  className="ec-do"
                  onClick={() => open(top)}
                >
                  {t.open[top.kind]}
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
                aria-label={`${s.c.name}. ${t.clients(s.c.clients)}. ${s.oldest ? t.carry(s.items.length, s.oldest.hours) : t.free}`}
              >
                <span className="t1-body" data-paint="mono">
                  <i className="t1-light" />
                  <Peep f={s.c.figure} />
                </span>
                {lit ? (
                  <motion.i
                    layoutId="t1-ground"
                    className="t1-ground"
                    transition={settle}
                  />
                ) : null}
                <span className="t1-name">
                  <b>
                    <bdi className="t1-full">
                      {s.c.name.replaceAll('-', '\u2011')}
                    </bdi>
                    <bdi className="t1-first">{firstOf(s.c.name)}</bdi>
                  </b>
                  <strong className="ec-num">
                    <span>
                      {s.oldest
                        ? t.carry(s.items.length, s.oldest.hours)
                        : t.free}
                    </span>
                    <span>{s.oldest ? t.wait(s.oldest.hours) : '✓'}</span>
                  </strong>
                  <small className="ec-num">{t.clients(s.c.clients)}</small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="t1-work" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={on.c.id}
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                transition: { duration: 0.18, delay: 0.04 },
              }}
              exit={{ opacity: 0, transition: { duration: 0.06 } }}
            >
              {on.items.length ? (
                KINDS.map((k) => {
                  const list = on.items.filter((i) => i.kind === k);
                  /* The one in the sentence leads its list as well: a count and its rows must agree. */
                  const rows = list.slice(0, PER);
                  const Icon = ICON[k];
                  return list.length ? (
                    <section key={k}>
                      <h3>
                        <i>
                          <Icon size={18} strokeWidth={2.2} aria-hidden />
                        </i>
                        {t.kinds[k]}{' '}
                        <span className="ec-num">{list.length}</span>
                        {k === 'checkin' ? (
                          <button
                            type="button"
                            className="ec-link"
                            onClick={() =>
                              d.go('trainer-check-ins', {
                                coach: on.c.id,
                                from: 'team',
                              })
                            }
                          >
                            {t.every(list.length)}
                          </button>
                        ) : null}
                      </h3>
                      <ul>
                        {rows.map((i) => (
                          <li key={i.id} data-top={i === top || undefined}>
                            <button type="button" onClick={() => open(i)}>
                              <span>
                                <bdi>{i.name}</bdi>
                                {i.handle ? (
                                  <small dir="ltr">{i.handle}</small>
                                ) : null}
                              </span>
                              <b className="ec-num">{t.wait(i.hours)}</b>
                              <ChevronRight
                                size={16}
                                className="dk-flip"
                                aria-hidden
                              />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null;
                })
              ) : (
                <p className="t1-calm">{d.open.length ? t.free : t.calmAll}</p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>
    </>
  );
}
