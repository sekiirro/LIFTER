'use client';

/**
 * The team on one scale, the longest wait first. Whoever is chosen is lit: the light leaves the last one and runs along the
 * new one's bar to its true end, and the row opens into the work behind it. No value and no row ever moves.
 */
import { ChevronRight, RotateCcw, UsersRound } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { memo, useRef, type CSSProperties } from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import type { Kept } from '../day/memory';
import type { Team as Coaches } from '../day/model';
import { Face, Go, Sign } from './bits';
import { useChoice, useLight, useSeen } from './decide';

export const Team = memo(function Team({
  team,
  ws: gym,
  kept,
  onLeave,
}: {
  team: Coaches;
  ws: string;
  kept: Kept;
  onLeave: (id: string) => void;
}) {
  const { t, to } = useLight();
  const [chosen, onChoose] = useChoice(kept, 'coach');
  /* The longest wait first, then the most work: the order the server answers in. */
  const { list: seats, waiting, unled, rest } = team;
  const on = seats.find((c) => c.id === chosen) ?? seats[0]!;
  const slots = Math.max(7, seats[0]?.oldest ?? 0);
  const [host, seen] = useSeen<HTMLElement>(0.2);
  const list = useRef<HTMLUListElement>(null);
  const ws = `?workspace=${gym}`;
  const back = () => {
    onChoose('');
    list.current?.querySelector<HTMLElement>('button')?.focus();
  };
  const still = !!useReducedMotion();
  return (
    <section
      ref={host}
      className="hm-team"
      data-part="team"
      data-tour="wo-home-coaches"
      data-seen={seen || undefined}
      data-calm={!waiting || undefined}
      aria-label={t.team}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || on === seats[0]) return;
        e.preventDefault();
        back();
      }}
    >
      <header>
        <Sign icon={UsersRound} n={waiting}>
          {t.team}
        </Sign>
        <span>{t.longest}</span>
      </header>
      <ul ref={list}>
        {seats.map((c) => {
          const lit = c === on;
          const d = c.oldest;
          return (
            <li key={c.id}>
              <button
                type="button"
                className="hm-coach"
                aria-pressed={lit}
                onClick={() => onChoose(c.id)}
              >
                {lit ? (
                  /* One highlight for the whole list. It travels, and it is what joins the row to its work. */
                  <motion.i
                    className="hm-join"
                    layoutId={still ? undefined : 'hm-join'}
                    transition={{ ...GYM_SETTLE, visualDuration: 0.26 }}
                    aria-hidden
                  />
                ) : null}
                <Face c={c} />
                <span className="hm-who">
                  <b>
                    <bdi>{c.name.replaceAll('-', '\u2011')}</bdi>
                  </b>
                  <small>{c.waiting ? t.things(c.waiting) : t.clear}</small>
                </span>
                <span
                  className="hm-wait"
                  data-none={d === null || undefined}
                  style={{ '--w': (d ?? 0) / slots } as CSSProperties}
                  aria-hidden
                >
                  <i />
                  <i data-lit={lit || undefined} />
                </span>
                <strong>
                  {d === null ? null : (
                    <>
                      <span className="hm-sr">{t.longest}: </span>
                      {d ? t.days(d) : t.today}
                    </>
                  )}
                </strong>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="hm-work" role="region" aria-label={t.workOf(on.name)}>
        {/* The old detail leaves while the new one comes, in the same place, so the panel is never empty. */}
        <AnimatePresence initial={false}>
          <motion.div
            key={on.id}
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { duration: 0.16, delay: 0.09 },
            }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
          >
            <header>
              <Face c={on} />
              <h3>
                <bdi>{on.name.replaceAll('-', '\u2011')}</bdi>
                <small>
                  {on.waiting
                    ? `${t.things(on.waiting)}${on.oldest === null ? '' : ` · ${t.oldestIs(on.oldest)}`}`
                    : t.clients(on.clients)}
                </small>
              </h3>
            </header>
            {on.waiting ? (
              <>
                <ul>
                  {on.work.map((x, k) => (
                    <li
                      key={`${x.client}${x.kind}`}
                      data-worst={!k || undefined}
                    >
                      <Link
                        href={to(`/clients/${x.client}${ws}`)}
                        prefetch={false}
                        data-stand={`${on.id}:${x.client}`}
                        onClick={() => onLeave(`${on.id}:${x.client}`)}
                      >
                        <span>
                          <bdi>{x.name}</bdi>
                        </span>
                        <small>{t.kind(x.kind)}</small>
                        <b>{x.days ? t.days(x.days) : t.today}</b>
                        <ChevronRight
                          size={16}
                          className="dk-flip"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="hm-clear">
                <b>{t.clear}</b>
                {t.clearBody}
              </p>
            )}
            <p className="hm-more">
              {on.waiting ? (
                <Go href={to(`/clients${ws}&trainer=${on.id}`)}>
                  {t.allOf(on.name.split(' ')[0]!)}
                </Go>
              ) : null}
              {on !== seats[0] ? (
                <button type="button" className="hm-chip" onClick={back}>
                  <RotateCcw size={14} aria-hidden />
                  {t.longest}
                </button>
              ) : null}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>
      {rest > 0 || unled > 0 ? (
        <footer>
          {rest > 0 ? (
            <Go href={to(`/team${ws}`)}>{t.restTeam(rest)}</Go>
          ) : null}
          {unled > 0 ? (
            <span>
              {t.unled(unled)}{' '}
              <Go href={to(`/clients${ws}&coach=none`)}>{t.give(unled)}</Go>
            </span>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
});
