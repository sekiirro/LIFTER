'use client';

/**
 * A stage and its list. The first three stand on one floor, everybody else beside it. Press anybody and they walk to the
 * middle: whoever is one place ahead stands one step above, whoever is one place behind one step below, and what decided it
 * is written where they meet. One place is always one step, never a distance: how far apart they are is not known here.
 */
import { ArrowRight, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDesk, useKeys, useSettle } from '../kit';
import { useFlight } from './flight';
import { Out, Rail, RULE_ICON, Top } from './parts';
import { Handle, Person } from './Person';
import { useMonths, type Row } from './pick';
import { Weight } from './Weight';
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

export function Arena() {
  const s = useMonths();
  const { d, on, rows, at, pick, concept } = s;
  const { t } = d;
  const me = at < 0 ? null : rows[at]!;
  const [chapter, setChapter] = useState<'why' | 'weight'>('why');
  const [glad, setGlad] = useState<string | null>(null);
  /** How often the person in the middle was pressed again: a tie is then shown once more. */
  const [turn, setTurn] = useState(0);
  const above = at > 0 ? rows[at - 1] : undefined;
  const below = at >= 0 ? rows[at + 1] : undefined;
  const weight = concept && chapter === 'weight' && !!me?.name;
  /* Letters are pressed many times in a row: what they ask for is simply there. */
  const [quick, setQuick] = useState(false);
  const step = (by: number, letter?: boolean) => {
    setQuick(!!letter);
    const to =
      rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + by))];
    if (to) pick(to);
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
    const face = el?.querySelector('.bp, .pl') ?? el?.querySelector('b');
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
      row?.querySelector<HTMLElement>('.bp, .pl') ??
      row?.querySelector<HTMLElement>('b');
    const list = row?.closest('.lb-scroll')?.getBoundingClientRect();
    if (!face || !list) return;
    const b = face.getBoundingClientRect();
    if (b.top < list.top - 8 || b.bottom > list.bottom + 8) return;
    fly(go.copy, all, go.a, face);
  }, [key, fly]);
  useEffect(() => {
    const el = left.current!;
    const smooth = calm ? 'auto' : 'smooth';
    if (key) {
      /* On a phone the stage can be far above the row that was pressed: go and see it, and remember the place. */
      if (el.getBoundingClientRect().top >= 0) return;
      from.current ??= scrollY;
      el.scrollIntoView({ block: 'start', behavior: smooth });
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
      scrollTo({ top: from.current, behavior: smooth });
    else if (row?.dataset.row)
      row.scrollIntoView({ block: 'nearest', behavior: smooth });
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
  return (
    <>
      <Top m={on} choose={s.month} />
      <div className="ar" ref={room} data-alone={rows.length < 4 || undefined}>
        <div ref={left} className="ar-left">
          <Floor
            id={on.id}
            rows={rows}
            at={at}
            weight={weight}
            glad={glad}
            turn={turn}
            quick={quick}
            again={() => setTurn((x) => x + 1)}
            setGlad={setGlad}
            pick={choose}
          >
            {me ? (
              <div className="ar-bar">
                <button type="button" className="ar-back" onClick={home}>
                  <ArrowRight
                    size={18}
                    className="fo-arrow dk-flip"
                    aria-hidden
                  />
                  {t.stage}
                </button>
                {concept && me.name ? (
                  <span className="ar-tabs" role="group">
                    {(['why', 'weight'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={chapter === c}
                        onClick={() => setChapter(c)}
                      >
                        {c === 'why' ? t.why.replace(/[؟?]/, '') : t.weight}
                      </button>
                    ))}
                  </span>
                ) : null}
                {me.n && !(concept && me.name) ? (
                  <b className="ar-q" aria-hidden>
                    {t.whyPlace(me.n)}
                  </b>
                ) : null}
                <span className="ar-step">
                  <button
                    type="button"
                    aria-label={t.before}
                    aria-disabled={at === 0}
                    onClick={() => step(-1)}
                  >
                    <ChevronRight
                      size={20}
                      className="fo-arrow dk-flip"
                      aria-hidden
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={t.upNext}
                    aria-disabled={at === rows.length - 1}
                    onClick={() => step(1)}
                  >
                    <ChevronRight size={20} className="dk-flip" aria-hidden />
                  </button>
                </span>
              </div>
            ) : null}
            <AnimatePresence initial={false}>
              {weight ? (
                <motion.section
                  key={me!.key}
                  className="ar-weight"
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: 1,
                    transition: { delay: 0.14, duration: 0.2 },
                  }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                >
                  <p className="ar-trial">{t.notReason}</p>
                  <Weight key={me!.key} name={me!.name!} month={on.month} />
                </motion.section>
              ) : null}
            </AnimatePresence>
          </Floor>
          {me && !weight ? (
            <div className="ar-say" data-named={!!me.n || undefined}>
              <h2>{me.n ? t.whyPlace(me.n) : t.hiddenRow}</h2>
              {me.name && (above?.how || (me.how && below)) ? (
                <ul className="ar-because">
                  {above?.how ? (
                    <li>{t.because(above.name!, me.name, above.how)}</li>
                  ) : null}
                  {me.how && below ? (
                    <li>{t.because(me.name, below.name!, me.how)}</li>
                  ) : null}
                </ul>
              ) : null}
              {!me.name ? (
                <p>{t.hiddenWhy}</p>
              ) : at === rows.length - 1 ? (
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
            pick={choose}
            hover={setGlad}
            month={on.id}
            way={s.way * (d.ar ? -1 : 1)}
          />
        ) : null}
      </div>
      <Out m={on} />
      <p className="ec-sr" aria-live="polite">
        {me?.n ? `${t.place(me.n)}، ${me.name}` : ''}
      </p>
    </>
  );
}

const stageBody = (room: HTMLElement, key: string) =>
  room.querySelector<HTMLElement>(
    `[data-one='${key}'][data-part='me'] .ar-body`,
  );
function spotsOf(rows: Row[], at: number, weight: boolean): Spot[] {
  if (at >= 0) {
    const [a, me, b] = [rows[at - 1], rows[at]!, rows[at + 1]];
    if (weight) return [{ row: me, x: 0.17, step: 1, part: 'me' }];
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
  weight,
  glad,
  turn,
  quick,
  again,
  setGlad,
  pick,
  children,
}: {
  id: string;
  rows: Row[];
  at: number;
  weight: boolean;
  glad: string | null;
  turn: number;
  quick: boolean;
  again: () => void;
  setGlad: (k: string | null) => void;
  pick: (r: Row) => void;
  children: React.ReactNode;
}) {
  const { t, ar, drawn } = useDesk();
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
  useEffect(() => {
    seen.add(id);
    /* The first place has its own moment, once: they land last, and only then does the arm go up and the light open. */
    const x = setTimeout(() => setWon(true), 860);
    return () => clearTimeout(x);
  }, [id]);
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
  const small = phone && weight;
  const bw = small
    ? 92
    : Math.min(phone ? 128 : 260, w * (phone ? 0.31 : 0.225));
  const one = Math.round(h * (phone ? 0.115 : 0.125));
  const base = Math.round(h * 0.34);
  const spots = spotsOf(rows, at, weight);
  return (
    <section
      ref={box}
      className="ar-stage"
      data-scene={at < 0 ? 'podium' : weight ? 'weight' : 'why'}
      data-plates={!drawn || undefined}
      data-won={won || undefined}
      data-phone={phone || undefined}
      data-low={(!phone && h < 640) || undefined}
      aria-label={t.stage}
    >
      <i className="ar-light" aria-hidden />
      {at < 0 && rows.length > 1 ? (
        <p className="ar-hint">{t.askHint}</p>
      ) : null}
      {children}
      {size ? (
        <AnimatePresence initial={fresh}>
          {spots.map((s) => {
            const { row, part } = s;
            const lit = part === 'me' || (part === 'podium' && row === rows[0]);
            const drop =
              even &&
              ((tieBelow && part === 'me') ||
                (tieAbove && !tieBelow && part === 'ahead'));
            const up = small ? h - 172 : base + one * (s.step - (drop ? 1 : 0));
            const at0 = small ? 0.84 : s.x;
            const x = (ar ? 1 - at0 : at0) * w - bw / 2;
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
                className="ar-one"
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
                  aria-label={
                    row.name ? `${t.place(row.n!)}، ${row.name}` : t.hiddenRow
                  }
                  aria-pressed={part === 'me'}
                  onClick={() => (part === 'me' ? again() : pick(row))}
                  onPointerEnter={() => setGlad(row.key)}
                  onPointerLeave={() => setGlad(null)}
                  onFocus={() => setGlad(row.key)}
                  onBlur={() => setGlad(null)}
                >
                  <motion.span
                    className="ar-body"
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
                      name={row.name}
                      n={row.n}
                      glad={
                        glad === row.key ||
                        part === 'me' ||
                        (part === 'podium' && row === rows[0] && won)
                      }
                      cheer={
                        won &&
                        row === rows[0] &&
                        (part === 'podium' || part === 'me')
                      }
                    />
                  </motion.span>
                  <span className="ar-block">
                    <strong className="ec-num">{row.n}</strong>
                    {row.name ? (
                      <Handle name={row.name} />
                    ) : (
                      <em>{t.hiddenRow}</em>
                    )}
                    {part === 'behind' && tieBelow && !weight ? (
                      <span className="ar-same">{t.same}</span>
                    ) : null}
                    {part === 'podium' ? (
                      <span className="ar-ask" aria-hidden>
                        {t.ask}
                      </span>
                    ) : null}
                  </span>
                </button>
                {at >= 0 && !weight && part !== 'behind' && decides ? (
                  <p
                    className="ar-why"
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
