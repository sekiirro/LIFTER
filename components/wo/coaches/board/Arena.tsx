'use client';

/**
 * A stage and its list. The first three stand on one floor, everybody else beside it. Press anybody and they walk to the
 * middle: whoever is one place ahead stands one step above, whoever is one place behind one step below, and what decided it
 * is written where they meet. One place is always one step, never a distance: how far apart they are is not known here.
 */
import { ArrowRight, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Row } from '../../../../lib/leaderboard/month';
import { useParts } from '../../../po/people/Peep';
import { smooth, useKeys, useSettle, useWords } from '../kit';
import { useFlight } from './flight';
import { Out, Rail, RULE_ICON, Top } from './parts';
import { Handle, Person } from './Person';
import { useMonths, type Month, type MonthPort, type PlainWords } from './pick';
import { Vacant } from './Vacant';
import './board.css';

type Spot = {
  row: Row;
  /** Middle, as a part of the stage's width counted from the side one starts reading. */
  x: number;
  step: number;
  part: 'podium' | 'me' | 'ahead' | 'behind';
};
/** Months whose entrance was already seen: it plays once, coming back finds everybody standing. */
const seen = new Set<string>();

export function Arena(p: {
  first: Month;
  port: MonthPort;
  place: number | null;
  note: (month: string, place: number | null) => void;
  plain?: PlainWords;
}) {
  const s = useMonths(p);
  const { plain } = p;
  const { t, on, rows, at, pick } = s;
  const me = at < 0 ? null : rows[at]!;
  const [glad, setGlad] = useState<string | null>(null);
  /** How often the person in the middle was pressed again: a tie is then shown once more. */
  const [turn, setTurn] = useState(0);
  const above = at > 0 ? rows[at - 1] : undefined;
  const below = at >= 0 ? rows[at + 1] : undefined;
  /* Letters are pressed many times in a row: what they ask for is simply there. */
  const [quick, setQuick] = useState(false);
  const step = (by: number, letter?: boolean) => {
    setQuick(!!letter);
    const next = at < 0 ? 0 : Math.max(0, at + by);
    const to = rows[next] ?? rows.at(-1);
    if (to) pick(to);
    /* The one after the last that is here may be on the next page. */
    if (next >= rows.length - 2) void s.more();
  };
  useKeys(t.board, {
    KeyJ: [t.upNext, () => step(1, true)],
    KeyK: [t.before, () => step(-1, true)],
  });
  const back = useRef<string | null>(null);
  const left = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  /** Where the page stood when somebody lower down was pressed. */
  const from = useRef<number | null>(null);
  const { fly, stop } = useFlight();
  /** A figure that was pressed in its row, or leaves the stage, and where it was at that moment. */
  const trip = useRef<{ key: string; a: DOMRect; copy?: HTMLElement } | null>(
    null,
  );
  const calm = useSettle().duration === 0;
  /** Both ends have to be in sight, so never on a phone, and never while stepping with the arrows. */
  const canFly = () =>
    !calm &&
    matchMedia('(min-width: 768px)').matches &&
    left.current!.getBoundingClientRect().top > -60;
  const choose = (row: Row, el?: HTMLElement) => {
    stop();
    setQuick(false);
    const face = el?.querySelector('.gbp, .gbn') ?? el?.querySelector('b');
    if (face && canFly() && !rows.slice(0, 3).includes(row))
      trip.current = { key: row.key, a: face.getBoundingClientRect() };
    pick(row);
  };
  const home = () => {
    stop();
    setQuick(false);
    back.current = me?.key ?? null;
    const body = me && at > 2 ? stageBody(room.current!, me.key) : null;
    if (body && canFly()) {
      trip.current = {
        key: me!.key,
        a: body.getBoundingClientRect(),
        copy: body.cloneNode(true) as HTMLElement,
      };
      body.style.visibility = 'hidden';
    }
    pick(null);
  };
  const key = me?.key;
  useLayoutEffect(() => {
    const go = trip.current;
    trip.current = null;
    if (!go) return;
    const all = room.current!;
    if (!go.copy) {
      const body = stageBody(all, go.key);
      if (body) fly(body.cloneNode(true) as HTMLElement, all, go.a, body, true);
      return;
    }
    const row = all.querySelector<HTMLElement>(`[data-row='${go.key}']`);
    const face =
      row?.querySelector<HTMLElement>('.gbp, .gbn') ??
      row?.querySelector<HTMLElement>('b');
    const list = row?.closest('.glb-scroll')?.getBoundingClientRect();
    if (!face || !list) return;
    const b = face.getBoundingClientRect();
    if (b.top < list.top - 8 || b.bottom > list.bottom + 8) return;
    fly(go.copy, all, go.a, face);
  }, [key, fly]);
  useEffect(() => {
    const el = left.current!;
    if (key) {
      /* On a phone the stage can be far above the row that was pressed: go and see it, and remember the place. */
      if (
        el.getBoundingClientRect().top >=
        parseFloat(getComputedStyle(el).scrollMarginBlockStart)
      )
        return;
      from.current ??= scrollY;
      el.scrollIntoView({ block: 'start', behavior: smooth() });
      return;
    }
    /* Back to the podium puts the finger where it came from: that person, wherever they stand. */
    if (!back.current) return;
    /* Their row first: on the stage the same person may only be on the way out. */
    const find = (as: string) =>
      document.querySelector<HTMLElement>(`[data-${as}='${back.current}']`);
    const row = find('row') ?? find('who');
    row?.focus({ preventScroll: true });
    if (from.current !== null)
      scrollTo({ top: from.current, behavior: smooth() });
    else if (row?.dataset.row)
      row.scrollIntoView({ block: 'nearest', behavior: smooth() });
    back.current = from.current = null;
  }, [key, calm]);
  useEffect(() => {
    if (!me) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      home();
    };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  });
  const top = <Top m={on} next={s.next} choose={(m) => void s.month(m)} />;
  if (plain && !rows.length)
    return (
      <>
        {top}
        <Vacant title={plain.noNames} />
      </>
    );
  return (
    <>
      {top}
      <div
        className="gar"
        ref={room}
        data-alone={rows.length < 4 || undefined}
        aria-busy={(!!s.next && !s.next.lost) || undefined}
      >
        <div ref={left} className="gar-left">
          <Floor
            id={on.month}
            rows={rows}
            at={at}
            glad={glad}
            turn={turn}
            quick={quick}
            again={() => setTurn((x) => x + 1)}
            setGlad={setGlad}
            pick={choose}
            plain={plain}
          >
            {me ? (
              <div className="gar-bar">
                <button type="button" className="gar-back" onClick={home}>
                  <ArrowRight
                    size={18}
                    className="gfo-arrow dk-flip"
                    aria-hidden
                  />
                  {t.stage}
                </button>
                {me.n ? (
                  <b className="gar-q" aria-hidden>
                    {(plain ? t.place : t.whyPlace)(me.n)}
                  </b>
                ) : null}
                <span className="gar-step">
                  <button
                    type="button"
                    aria-label={t.before}
                    aria-disabled={at === 0}
                    onClick={() => step(-1)}
                  >
                    <ChevronRight
                      size={20}
                      className="gfo-arrow dk-flip"
                      aria-hidden
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={t.upNext}
                    aria-disabled={at === on.total - 1}
                    onClick={() => step(1)}
                  >
                    <ChevronRight size={20} className="dk-flip" aria-hidden />
                  </button>
                </span>
              </div>
            ) : null}
          </Floor>
          {me ? (
            <div className="gar-say" data-named={!!me.n || undefined}>
              <h2>
                {me.n ? (plain ? t.place : t.whyPlace)(me.n) : t.hiddenRow}
              </h2>
              {plain ? null : me.name && (above?.how || (me.how && below)) ? (
                <ul className="gar-because">
                  {above?.how ? (
                    <li>{t.because(above.name!, me.name, above.how)}</li>
                  ) : null}
                  {me.how && below ? (
                    <li>{t.because(me.name, below.name!, me.how)}</li>
                  ) : null}
                </ul>
              ) : null}
              {plain ? null : !me.name ? (
                <p>{t.hiddenWhy}</p>
              ) : at === on.total - 1 ? (
                <p>{at ? t.last : t.onlyOne}</p>
              ) : !me.how && !rows[at - 1]?.how ? (
                <p>{t.notSaid}</p>
              ) : null}
            </div>
          ) : null}
        </div>
        {rows.length > 3 ? (
          <Rail
            rows={rows}
            on={me?.key}
            quick={quick}
            pick={choose}
            hover={setGlad}
            month={on.month}
            named={on.named}
            total={on.total}
            rest={s.rest}
            load={() => void s.more()}
            way={s.way * (s.ar ? -1 : 1)}
            plain={!!plain}
          />
        ) : null}
      </div>
      {plain ? null : <Out m={on} />}
      <p className="gec-sr" aria-live="polite">
        {me?.n ? `${t.place(me.n)}${t.comma}${me.name}` : ''}
      </p>
    </>
  );
}

const stageBody = (room: HTMLElement, key: string) =>
  room.querySelector<HTMLElement>(
    `[data-one='${key}'][data-part='me'] .gar-body`,
  );
function spotsOf(rows: Row[], at: number): Spot[] {
  if (at >= 0) {
    const [a, me, b] = [rows[at - 1], rows[at]!, rows[at + 1]];
    const side = a && b ? 0.305 : 0;
    return [
      ...(a
        ? [
            {
              row: a,
              x: b ? 0.5 - side : 0.33,
              step: 2,
              part: 'ahead' as const,
            },
          ]
        : []),
      {
        row: me,
        x: a && b ? 0.5 : a ? 0.67 : b ? 0.33 : 0.5,
        step: 1,
        part: 'me',
      },
      ...(b
        ? [
            {
              row: b,
              x: a ? 0.5 + side : 0.67,
              step: 0,
              part: 'behind' as const,
            },
          ]
        : []),
    ];
  }
  /* The first three lines of the order, so a place without a name keeps standing where it was won. */
  const top = rows.slice(0, 3);
  if (top.length === 1)
    return [{ row: top[0]!, x: 0.5, step: 2, part: 'podium' }];
  if (top.length === 2)
    return top.map((row, i) => ({
      row,
      x: i ? 0.33 : 0.62,
      step: 2 - i,
      part: 'podium' as const,
    }));
  return top.map((row, i) => ({
    row,
    x: [0.5, 0.195, 0.805][i]!,
    step: 2 - i,
    part: 'podium' as const,
  }));
}
function Floor({
  id,
  rows,
  at,
  glad,
  turn,
  quick,
  again,
  setGlad,
  pick,
  plain,
  children,
}: {
  id: string;
  rows: Row[];
  at: number;
  glad: string | null;
  turn: number;
  quick: boolean;
  again: () => void;
  setGlad: (k: string | null) => void;
  pick: (r: Row) => void;
  plain?: PlainWords;
  children: React.ReactNode;
}) {
  const { t, ar } = useWords();
  const calm = useSettle();
  const settle = quick ? { duration: 0 } : calm;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize([el.clientWidth, el.clientHeight]);
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  /* The blocks wait for the people who come up behind them, but not for long. */
  const people = !!useParts();
  const [late, setLate] = useState(false);
  const here = people || late;
  useEffect(() => {
    const x = setTimeout(() => setLate(true), 900);
    return () => clearTimeout(x);
  }, []);
  const [fresh, setFresh] = useState(() => !seen.has(id) && at < 0);
  const [month, setMonth] = useState(id);
  const [won, setWon] = useState(!fresh);
  if (id !== month) {
    /* The ceremony belongs to coming in. Another month simply changes places with this one. */
    setMonth(id);
    setFresh(false);
    setWon(true);
  }
  /* The entrance is over the moment somebody is pressed. */
  if (fresh && at >= 0) {
    setFresh(false);
    setWon(true);
  }
  /** The other two are pleased for whoever came first, for a moment. */
  const [joy, setJoy] = useState(false);
  useEffect(() => {
    if (!here) return;
    const first = !seen.has(id);
    seen.add(id);
    /* The first place has its own moment, once: they land last, and only then does the arm go up and the light open. */
    const land = setTimeout(() => {
      setWon(true);
      if (first) setJoy(true);
    }, 860);
    const rest = setTimeout(() => setJoy(false), 2300);
    return () => {
      clearTimeout(land);
      clearTimeout(rest);
      setJoy(false);
    };
  }, [here, id]);
  /* Equal results stand level for a moment, then what decided lifts one of them a step. Pressing again shows it again. */
  const tieBelow = at >= 0 && rows[at]!.how && rows[at]!.how !== 'score';
  const tieAbove = at > 0 && rows[at - 1]!.how && rows[at - 1]!.how !== 'score';
  const scene = `${at}:${turn}`;
  const still = settle.duration === 0;
  const tied = !still && !!(tieBelow || tieAbove);
  const [level, setLevel] = useState<string | null>(null);
  const [last, setLast] = useState(scene);
  if (scene !== last) {
    /* Known from the first frame, so whoever arrives lands where the block really stands. */
    setLast(scene);
    setLevel(tied ? scene : null);
  }
  useEffect(() => {
    if (level === null) return;
    const x = setTimeout(() => setLevel(null), 950);
    return () => clearTimeout(x);
  }, [level]);
  const even = level === scene;
  const [w, h] = size ?? [0, 0];
  const phone = w < 560;
  const bw = Math.min(phone ? 128 : 260, w * (phone ? 0.31 : 0.225));
  const one = Math.round(h * (phone ? 0.115 : 0.125));
  const base = Math.round(h * 0.34);
  const spots = spotsOf(rows, at);
  return (
    <section
      ref={box}
      className="gar-stage"
      data-scene={at < 0 ? 'podium' : 'why'}
      data-won={won || undefined}
      data-phone={phone || undefined}
      data-low={(!phone && h < 640) || undefined}
      aria-label={t.stage}
    >
      <i className="gar-light" aria-hidden />
      {at < 0 && rows.length > 1 ? (
        <p className="gar-hint">{plain?.hint ?? t.askHint}</p>
      ) : null}
      {children}
      {size && here ? (
        <AnimatePresence initial={fresh}>
          {spots.map((s) => {
            const { row, part } = s;
            const lit = part === 'me' || (part === 'podium' && row === rows[0]);
            const drop =
              even &&
              ((tieBelow && part === 'me') ||
                (tieAbove && !tieBelow && part === 'ahead'));
            const up = base + one * (s.step - (drop ? 1 : 0));
            const x = (ar ? 1 - s.x : s.x) * w - bw / 2;
            const order =
              part === 'podium' ? [0.34, 0.17, 0][rows.indexOf(row)]! : 0;
            const Icon = row.how ? RULE_ICON[row.how] : null;
            const decides =
              part === 'me' && row.how
                ? 'me'
                : part === 'ahead' && row.how
                  ? 'ahead'
                  : null;
            return (
              <motion.div
                key={row.key}
                className="gar-one"
                data-one={row.key}
                data-x={x}
                data-y={h - up}
                data-part={part}
                data-lit={lit || undefined}
                style={{ width: bw }}
                initial={{ x, y: h + bw * 1.2 }}
                animate={{
                  x,
                  y: h - up,
                  /* Whoever leaves goes first, so nobody walks through anybody. */
                  transition: {
                    ...settle,
                    delay: still
                      ? 0
                      : fresh && at < 0
                        ? order
                        : /* The first place comes back once the third has crossed the middle. */
                          part === 'podium' && row === rows[0]
                          ? 0.12
                          : part === 'me'
                            ? 0
                            : 0.05,
                  },
                }}
                exit={{
                  y: h + bw * 1.3,
                  transition: {
                    duration: still ? 0 : 0.23,
                    ease: [0.32, 0.72, 0, 1],
                  },
                }}
              >
                <button
                  type="button"
                  data-who={row.key}
                  aria-pressed={part === 'me'}
                  onClick={() => (part === 'me' ? again() : pick(row))}
                  onPointerEnter={() => setGlad(row.key)}
                  onPointerLeave={() => setGlad(null)}
                  onFocus={() => setGlad(row.key)}
                  onBlur={() => setGlad(null)}
                >
                  <motion.span
                    className="gar-body"
                    /* They come up from behind their own block once it is nearly there. */
                    initial={fresh ? { y: '104%' } : false}
                    animate={{
                      y: '0%',
                      transition: {
                        ...settle,
                        delay: fresh ? order + 0.26 : 0,
                      },
                    }}
                  >
                    <Person
                      row={row}
                      glad={
                        glad === row.key ||
                        part === 'me' ||
                        (part === 'podium' && (joy || (row === rows[0] && won)))
                      }
                      cheer={
                        won &&
                        row === rows[0] &&
                        (part === 'podium' || part === 'me')
                      }
                    />
                  </motion.span>
                  <span className="gar-block">
                    <strong className="gec-num">
                      {row.n ? (
                        <span className="gec-sr">{t.placeWord} </span>
                      ) : null}
                      {row.n}
                    </strong>
                    {row.name ? (
                      <Handle name={row.name} />
                    ) : (
                      <em>{t.hiddenRow}</em>
                    )}
                    {part === 'behind' && tieBelow ? (
                      <span className="gar-same">{t.same}</span>
                    ) : null}
                    {part === 'podium' && !plain ? (
                      <span className="gar-ask">{t.ask}</span>
                    ) : null}
                  </span>
                </button>
                {at >= 0 && part !== 'behind' && decides ? (
                  <p
                    className="gar-why"
                    data-tie={row.how !== 'score' || undefined}
                  >
                    {Icon ? (
                      <i>
                        <Icon
                          size={phone ? 15 : 18}
                          strokeWidth={2.3}
                          aria-hidden
                        />
                      </i>
                    ) : null}
                    <span>
                      {row.how === 'score' ? null : <b>{t.same}</b>}
                      <span
                        data-wait={(even && row.how !== 'score') || undefined}
                      >
                        {t.won[row.how!]}
                      </span>
                    </span>
                  </p>
                ) : null}
              </motion.div>
            );
          })}
        </AnimatePresence>
      ) : null}
    </section>
  );
}
