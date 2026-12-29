'use client';

import {
  CalendarCheck,
  ChevronDown,
  ChevronsUp,
  Eye,
  EyeOff,
  MessageCircleReply,
  Trophy,
  UserRoundPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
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
              aria-label={monthName(x.month, l)}
              onClick={() => choose(x.month)}
            >
              {x === m ? (
                <motion.i layoutId="lb-month" transition={settle} />
              ) : null}
              <span>
                {/* A phone has no room for four long English months. */}
                <span className="lb-long">{monthName(x.month, l)}</span>
                <span className="lb-short" aria-hidden>
                  {l === 'ar'
                    ? monthName(x.month, l)
                    : monthName(x.month, l).slice(0, 3)}
                </span>
              </span>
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
/** Every line after the ones that stand on the stage, to the last one. */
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
  pick: (r: Row, el?: HTMLElement) => void;
  hover?: (key: string | null) => void;
}) {
  const { t, drawn } = useDesk();
  const settle = useSettle();
  const list = rows.slice(from);
  if (!list.length) return null;
  return (
    <ol className="lb-rows" data-plain={!drawn || undefined}>
      {list.map((r) => {
        const tied = r.how && r.how !== 'score';
        return (
          <li key={r.key} data-tied={tied || undefined}>
            <button
              type="button"
              data-row={r.key}
              aria-pressed={r.key === on}
              aria-label={r.name ? `${t.place(r.n!)}، ${r.name}` : t.hiddenRow}
              onClick={(e) => pick(r, e.currentTarget)}
              onPointerEnter={() => hover?.(r.key)}
              onPointerLeave={() => hover?.(null)}
              onFocus={() => hover?.(r.key)}
              onBlur={() => hover?.(null)}
            >
              {r.key === on ? (
                <motion.i layoutId="lb-on" transition={settle} />
              ) : null}
              <b className="ec-num">{r.n}</b>
              {drawn ? (
                <span className="lb-face">
                  <Person name={r.name} glad={r.key === on} />
                </span>
              ) : null}
              {r.name ? <Handle name={r.name} /> : <em>{t.hiddenRow}</em>}
              <span className="lb-ask" aria-hidden>
                {t.ask}
              </span>
            </button>
            {tied ? <small>{t.same}</small> : null}
          </li>
        );
      })}
    </ol>
  );
}
/** The order beside the stage: its heading stays, its lines move under it, and the chosen one is always in sight. */
export function Rail({
  rows,
  on,
  pick,
  hover,
  month,
  way,
}: {
  rows: Row[];
  on?: string;
  pick: (r: Row, el?: HTMLElement) => void;
  hover: (key: string | null) => void;
  month: string;
  way: number;
}) {
  const { t } = useDesk();
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState<[up: boolean, down: boolean]>([
    false,
    false,
  ]);
  const read = () => {
    const el = box.current!;
    const up = el.scrollTop > 4;
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setMore((m) => (m[0] === up && m[1] === down ? m : [up, down]));
  };
  useLayoutEffect(() => {
    const el = box.current!;
    el.scrollTop = 0;
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [month]);
  useEffect(() => {
    const el = box.current!;
    const row =
      on && el.scrollHeight > el.clientHeight + 4
        ? el.querySelector<HTMLElement>(`[data-row='${on}']`)
        : null;
    if (!row) return;
    const a = row.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const by =
      a.top < b.top + 8
        ? a.top - b.top - 60
        : a.bottom > b.bottom - 40
          ? a.bottom - b.bottom + 60
          : 0;
    if (by)
      el.scrollBy({
        top: by,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  }, [on]);
  const list = rows.slice(3).filter((r) => r.n);
  return (
    <section className="lb" aria-label={t.orderT}>
      <header>
        <h2>{t.orderT}</h2>
        {list.length ? (
          <span className="ec-num">
            {t.range(list[0]!.n!, list.at(-1)!.n!)}
          </span>
        ) : null}
      </header>
      <div
        ref={box}
        className="lb-scroll"
        style={{ '--way': `${way * 22}px` } as CSSProperties}
        data-up={more[0] || undefined}
        data-down={more[1] || undefined}
        onScroll={read}
      >
        <Standings key={month} rows={rows} on={on} pick={pick} hover={hover} />
      </div>
    </section>
  );
}
/** Who is not in the order, and why. The parts add up to the number in the heading; the hidden ones are only a number. */
export function Out({ m }: { m: Month }) {
  const { t } = useDesk();
  const settle = useSettle();
  const [open, setOpen] = useState<string | null>(null);
  const foot = useRef<HTMLElement>(null);
  const n = m.out.reduce((a, x) => a + x.count, 0);
  if (!n && !m.hidden) return null;
  return (
    <section ref={foot} className="lo">
      {n ? (
        <h2>
          {t.outT}
          <b className="ec-num">{n}</b>
        </h2>
      ) : null}
      {n ? (
        <ul>
          {m.out.map((x) => {
            const shown = open === x.why;
            const rest = x.count - (x.names?.length ?? 0);
            return (
              <li key={x.why} data-open={shown || undefined}>
                <button
                  type="button"
                  aria-expanded={shown}
                  onClick={() => setOpen(shown ? null : x.why)}
                >
                  <b className="ec-num">{x.count}</b>
                  <span>
                    {t.outWhy[x.why]}
                    <ChevronDown size={17} aria-hidden />
                  </span>
                </button>
                <AnimatePresence initial={false}>
                  {shown ? (
                    <motion.div
                      initial={{ gridTemplateRows: '0fr', opacity: 0 }}
                      animate={{ gridTemplateRows: '1fr', opacity: 1 }}
                      exit={{ gridTemplateRows: '0fr', opacity: 0 }}
                      transition={settle}
                      /* Opened at the foot of the page, it is brought into sight. */
                      onAnimationComplete={() => {
                        const el = foot.current;
                        if (
                          el &&
                          el.getBoundingClientRect().bottom > innerHeight - 84
                        )
                          el.scrollIntoView({
                            block: 'end',
                            behavior: settle.duration === 0 ? 'auto' : 'smooth',
                          });
                      }}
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
      ) : null}
      {m.hidden ? (
        <p className="lo-hidden">
          <EyeOff size={18} aria-hidden />
          {t.hiddenN(m.hidden)}
        </p>
      ) : null}
    </section>
  );
}
