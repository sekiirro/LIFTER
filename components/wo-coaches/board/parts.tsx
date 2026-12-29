'use client';

import { ChevronDown, Trophy } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import type { Month } from '../data';
import { Head, useDesk, useSettle } from '../kit';
import { monthName } from '../words';

export function Top({ m, children }: { m: Month; children?: React.ReactNode }) {
  const { t, l, world } = useDesk();
  return (
    <Head
      mark={<Trophy size={27} strokeWidth={2.2} />}
      title={t.board}
      side={children}
    >
      <span>
        {monthName(m.month, l)} {m.month.slice(0, 4)}
      </span>
      <span>
        {world.months.length === 1
          ? t.alone
          : m === world.months[0]
            ? t.seen
            : t.past}
      </span>
      <span>{t.only}</span>
    </Head>
  );
}
export function Out({ m }: { m: Month }) {
  const { t } = useDesk();
  const settle = useSettle();
  const [open, setOpen] = useState<string | null>(null);
  const n = m.out.reduce((a, x) => a + x.count, 0);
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
                <span>{t.outWhy[x.why]}</span>
                <b className="ec-num">{x.count}</b>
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
