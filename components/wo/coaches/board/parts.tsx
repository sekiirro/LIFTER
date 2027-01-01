'use client';

import {
  CalendarCheck,
  ChevronDown,
  ChevronsUp,
  CircleAlert,
  Eye,
  EyeOff,
  MessageCircleReply,
  RotateCw,
  UserRoundPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { Row, Rule } from '../../../../lib/leaderboard/month';
import { Again, Head, useSettle, useWords } from '../kit';
import { BOARD_MARK } from '../marks';
import { monthName, num } from '../words';
import { Handle, Person } from './Person';
import type { Month } from './pick';

export const RULE_ICON = {
  score: ChevronsUp,
  adherence: MessageCircleReply,
  date: CalendarCheck,
  registration: UserRoundPlus,
  kept: Eye,
} satisfies Record<Rule, unknown>;

/** The year is said where it is not the newest one's. */
const nameOf = (m: string, l: string, newest: string) =>
  m.slice(0, 4) === newest.slice(0, 4)
    ? monthName(m, l)
    : `${monthName(m, l)} ${m.slice(0, 4)}`;

export function Top({
  m,
  next,
  choose,
}: {
  m: Month;
  /** The one that was pressed and is on its way, or did not come. */
  next: { month: string; lost?: boolean } | null;
  choose: (m: string) => void;
}) {
  const { t, l } = useWords();
  const settle = useSettle();
  const { months } = m;
  const lit = next?.month ?? m.month;
  const box = useRef<HTMLSpanElement>(null);
  /* A long history is a line one can push: the month one reads is always in sight. */
  useLayoutEffect(() => {
    const el = box.current;
    const me = el?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (!el || !me || el.scrollWidth <= el.clientWidth + 4) return;
    const a = me.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right)
      el.scrollBy({ left: a.left + a.width / 2 - b.left - b.width / 2 });
  }, [lit]);
  return (
    <>
      <Head mark={BOARD_MARK} title={t.board}>
        {months.length > 1 ? (
          /* Oldest first, so it stands on the right in Arabic. */
          <span
            ref={box}
            className="glb-months"
            role="group"
            aria-label={t.months}
            aria-busy={(!!next && !next.lost) || undefined}
          >
            {[...months].reverse().map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={x === lit}
                aria-label={nameOf(x, l, months[0]!)}
                data-wait={(x === next?.month && !next.lost) || undefined}
                onClick={() => choose(x)}
              >
                {x === lit ? (
                  <motion.i layoutId="glb-month" transition={settle} />
                ) : null}
                <span>
                  {/* A phone has no room for four long English months. */}
                  <span className="glb-long">{nameOf(x, l, months[0]!)}</span>
                  <span className="glb-short" aria-hidden>
                    {l === 'ar'
                      ? nameOf(x, l, months[0]!)
                      : nameOf(x, l, months[0]!).replace(/^(\w{3})\w*/, '$1')}
                  </span>
                </span>
              </button>
            ))}
          </span>
        ) : (
          <span>
            {monthName(m.month, l)}
            {t.comma}
            {t.alone}
          </span>
        )}
      </Head>
      {next?.lost ? (
        <p className="glb-lost" role="alert">
          <CircleAlert size={18} aria-hidden />
          <span>{t.monthFailed(monthName(next.month, l))}</span>
          <Again quiet busy={false} onAgain={() => choose(next.month)} />
        </p>
      ) : null}
    </>
  );
}
/** Every line after the ones that stand on the stage, to the last one. */
export function Standings({
  rows,
  from = 3,
  on,
  pick,
  hover,
  quick,
  plain,
}: {
  rows: Row[];
  from?: number;
  /** The order alone: nothing offers a reason. */
  plain?: boolean;
  on?: string;
  /** By letter the mark is simply there. */
  quick?: boolean;
  pick: (r: Row, el?: HTMLElement) => void;
  hover?: (key: string | null) => void;
}) {
  const { t } = useWords();
  const settle = useSettle();
  const list = rows.slice(from);
  if (!list.length) return null;
  return (
    <ol className="glb-rows">
      {list.map((r) => {
        const tied = r.how && r.how !== 'score';
        return (
          <li key={r.key} data-tied={tied || undefined}>
            <button
              type="button"
              data-row={r.key}
              aria-pressed={r.key === on}
              onClick={(e) => pick(r, e.currentTarget)}
              onPointerEnter={() => hover?.(r.key)}
              onPointerLeave={() => hover?.(null)}
              onFocus={() => hover?.(r.key)}
              onBlur={() => hover?.(null)}
            >
              {r.key === on ? (
                <motion.i
                  layoutId="glb-on"
                  transition={quick ? { duration: 0 } : settle}
                />
              ) : null}
              <b className="gec-num">
                {r.n ? <span className="gec-sr">{t.placeWord} </span> : null}
                {r.n}
              </b>
              <span className="glb-face">
                <Person row={r} glad={r.key === on} />
              </span>
              {r.name ? <Handle name={r.name} /> : <em>{t.hiddenRow}</em>}
              {r.name && !plain ? (
                <span className="glb-ask">{t.ask}</span>
              ) : null}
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
  quick,
  pick,
  hover,
  month,
  way,
  named,
  total,
  rest,
  load,
  plain,
}: {
  rows: Row[];
  plain?: boolean;
  named: number;
  total: number;
  rest: 'idle' | 'busy' | 'lost';
  load: () => void;
  on?: string;
  quick: boolean;
  pick: (r: Row, el?: HTMLElement) => void;
  hover: (key: string | null) => void;
  month: string;
  way: number;
}) {
  const { t } = useWords();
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
  /* A long order comes a page at a time, before one reaches its end. */
  const end = useRef<HTMLDivElement>(null);
  const partial = rows.length < total;
  const now = useRef(load);
  useEffect(() => {
    now.current = load;
  });
  useEffect(() => {
    const el = end.current;
    if (!el || !partial || rest !== 'idle') return;
    const o = new IntersectionObserver(
      (x) => x.some((e) => e.isIntersecting) && now.current(),
      { rootMargin: '600px 0px' },
    );
    o.observe(el);
    return () => o.disconnect();
  }, [partial, rest, rows.length]);
  const list = rows.slice(3).filter((r) => r.n);
  return (
    <section className="glb" aria-label={t.orderT}>
      <header>
        <h2>{t.orderT}</h2>
        {list.length ? (
          <span className="gec-num">
            {t.range(list[0]!.n!, partial ? named : list.at(-1)!.n!)}
          </span>
        ) : null}
      </header>
      <div
        ref={box}
        className="glb-scroll"
        style={{ '--way': `${way * 22}px` } as CSSProperties}
        data-up={more[0] || undefined}
        data-down={more[1] || undefined}
        onScroll={read}
      >
        <Standings
          key={month}
          rows={rows}
          on={on}
          quick={quick}
          pick={pick}
          hover={hover}
          plain={plain}
        />
        {partial ? (
          <div ref={end} className="glb-end">
            {rest === 'lost' ? (
              <p role="alert">
                {t.moreFailed} <Again quiet busy={false} onAgain={load} />
              </p>
            ) : (
              <RotateCw size={20} data-spin="" aria-label={t.trying} />
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
/** Who is not in the order, and why. The parts add up to the number in the heading; the hidden ones are only a number. */
export function Out({ m }: { m: Month }) {
  const { t } = useWords();
  const settle = useSettle();
  const [open, setOpen] = useState<string | null>(null);
  const foot = useRef<HTMLElement>(null);
  const out = m.out ?? [];
  const n = out.reduce((a, x) => a + x.count, 0);
  if (!n && !m.hidden) return null;
  return (
    <section ref={foot} className="glo">
      {n ? (
        <h2>
          {t.outT}
          <b className="gec-num">{num(n)}</b>
        </h2>
      ) : null}
      {n ? (
        <ul>
          {out.map((x) => {
            const shown = open === x.why;
            const rest = x.count - x.named;
            const cut = x.named - x.names.length;
            return (
              <li
                key={x.why}
                data-open={shown || undefined}
                data-long={x.names.length > 9 || undefined}
              >
                <button
                  type="button"
                  aria-expanded={shown}
                  onClick={() => setOpen(shown ? null : x.why)}
                >
                  <b className="gec-num">{num(x.count)}</b>
                  <span>
                    {t.outWhy[x.why]}
                    <ChevronDown size={18} aria-hidden />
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
                        {x.names.map((name) => (
                          <bdi key={name}>{name}</bdi>
                        ))}
                        {cut > 0 ? <small>{t.moreNames(cut)}</small> : null}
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
        <p className="glo-hidden">
          <EyeOff size={18} aria-hidden />
          {t.hiddenN(m.hidden)}
        </p>
      ) : null}
    </section>
  );
}
