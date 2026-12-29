'use client';

import {
  CalendarCheck,
  ChevronDown,
  ChevronsUp,
  Eye,
  MessageCircleReply,
  Trophy,
  UserRoundPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import type { Month, Rule } from '../data';
import { Head, useDesk, useSettle } from '../kit';
import { monthName } from '../words';
import { Handle, Person } from './Person';
import type { Row } from './pick';

export const RULE_ICON = {
  score: ChevronsUp,
  adherence: MessageCircleReply,
  date: CalendarCheck,
  registration: UserRoundPlus,
  kept: Eye,
} satisfies Record<Rule, unknown>;

export function Top({
  m,
  choose,
  children,
}: {
  m: Month;
  choose: (m: string) => void;
  children?: ReactNode;
}) {
  const { t, l, world } = useDesk();
  const settle = useSettle();
  const { months } = world;
  return (
    <Head
      mark={<Trophy size={27} strokeWidth={2.2} />}
      title={t.board}
      side={children}
    >
      {months.length > 1 ? (
        /* Oldest first, so it stands on the right in Arabic. */
        <span className="lb-months" role="group" aria-label={t.months}>
          {[...months].reverse().map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={x === m}
              onClick={() => choose(x.month)}
            >
              {x === m ? (
                <motion.i layoutId="lb-month" transition={settle} />
              ) : null}
              <span>{monthName(x.month, l)}</span>
            </button>
          ))}
        </span>
      ) : (
        <span>
          {monthName(m.month, l)}، {t.alone}
        </span>
      )}
    </Head>
  );
}
/** From the fourth place to the last one. */
export function Standings({
  rows,
  from = 3,
  on,
  pick,
  hover,
}: {
  rows: Row[];
  from?: number;
  on?: string;
  pick: (r: Row) => void;
  hover?: (key: string | null) => void;
}) {
  const { t } = useDesk();
  const settle = useSettle();
  /* The third named place can stand behind a nameless one, so count names and not lines. */
  const start = rows.findIndex((r) => r.n === from + 1);
  const cut =
    start < 0
      ? rows.length
      : rows.slice(0, start).findLastIndex((r) => r.n === from) + 1;
  const list = rows.slice(cut);
  if (!list.length) return null;
  return (
    <ol className="lb-rows" start={from + 1}>
      {list.map((r) => {
        const tied = r.how && r.how !== 'score';
        return (
          <li key={r.key} data-tied={tied || undefined}>
            <button
              type="button"
              data-row={r.key}
              aria-pressed={r.key === on}
              aria-label={r.name ? `${t.place(r.n!)}، ${r.name}` : t.hiddenRow}
              onClick={() => pick(r)}
              onPointerEnter={() => hover?.(r.key)}
              onPointerLeave={() => hover?.(null)}
            >
              {r.key === on ? (
                <motion.i layoutId="lb-on" transition={settle} />
              ) : null}
              <b className="ec-num">{r.n}</b>
              <Person name={r.name} glad={r.key === on} />
              {r.name ? <Handle name={r.name} /> : <em>{t.hiddenRow}</em>}
            </button>
            {tied ? <small>{t.same}</small> : null}
          </li>
        );
      })}
    </ol>
  );
}
export function Out({ m }: { m: Month }) {
  const { t } = useDesk();
  const settle = useSettle();
  const [open, setOpen] = useState<string | null>(null);
  const n = m.out.reduce((a, x) => a + x.count, 0);
  if (!n && !m.hidden) return null;
  return (
    <section className="lo-out">
      <h2>
        {t.outT} <span className="ec-num">{n}</span>
      </h2>
      <ul>
        {m.out.map((x) => {
          const shown = open === x.why;
          const rest = x.count - (x.names?.length ?? 0);
          return (
            <li key={x.why}>
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => setOpen(shown ? null : x.why)}
              >
                <b className="ec-num">{x.count}</b>
                <span>{t.outWhy[x.why]}</span>
                <ChevronDown size={16} aria-hidden />
              </button>
              <AnimatePresence initial={false}>
                {shown ? (
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: 'auto' }}
                    exit={{ height: 0 }}
                    transition={settle}
                  >
                    <p>
                      {x.names?.map((name) => (
                        <bdi key={name}>{name}</bdi>
                      ))}
                      {rest > 0 ? <small>{t.andHidden(rest)}</small> : null}
                    </p>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
      {m.hidden ? <p>{t.hidden(m.hidden)}</p> : null}
    </section>
  );
}
