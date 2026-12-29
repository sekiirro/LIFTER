'use client';

/**
 * Under the drawing. In all three cuts it says one thing against another, on the same two lengths: this month and the last one,
 * one package now and then, one day and a usual day. Only what stands on them changes. Beside it: what the difference is made of,
 * or the payments behind the piece.
 */
import {
  CalendarDays,
  ChevronLeft,
  Package,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { recordsKey, useAhead } from '../book';
import { byDay, byPack, sumsOf, type Money, type Month } from '../model';
import { percent, whole, type Words } from '../words';
import { Sign } from './bits';
import { Payments } from './Pays';
import type { Cut } from './pieces';
import '../css';

const ORDER: Record<Cut, number> = { whole: 0, packs: 1, days: 2 };
const signed = (n: number) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${whole(Math.abs(n))}`;

/** What each package did to the total, one after another: it starts at the last month's total and ends at this one's. */
export function changesOf(m: Month) {
  const was = m.before?.packs ?? {};
  let at = 0;
  return m.packs
    .map((p) => {
      const now = sumsOf(m, { pack: p.id }).net;
      return {
        id: p.id,
        name: p.name,
        now,
        was: was[p.id] ?? 0,
        by: now - (was[p.id] ?? 0),
      };
    })
    .filter((p) => p.now || p.was)
    .sort((a, b) => b.by - a.by)
    .map((p) => {
      const from = at;
      at += p.by;
      return { ...p, from, to: at };
    });
}

type Said = {
  icon: typeof Package;
  title: string;
  name?: ReactNode;
  /** The one figure. */
  lead: string;
  tone?: 'plain';
  say: ReactNode;
  /** `days`: how many of how many are in. */
  a: { label: string; n: number; days?: readonly [number, number] };
  b: { label: string; n: number; days?: readonly [number, number] } | null;
};

export function Low({
  w,
  money,
  cut,
  at,
  best,
  over,
  setOver,
  pick,
  pay,
  setPay,
  goPack,
}: {
  w: Words;
  money: Money;
  cut: Cut;
  /** The package or day that is open; in the whole month, the package that was picked in the list, if any. */
  at: string | null;
  /** Nobody chose it: it is the largest. */
  best: boolean;
  over: string | null;
  setOver: (k: string | null) => void;
  pick: (k: string) => void;
  pay: string | null;
  setPay: (id: string | null) => void;
  goPack: (id: string) => void;
}) {
  const { t, monthName, weekday } = w;
  const { month } = money;
  const { before } = month;
  const now = monthName(month.month);
  const was = before ? monthName(before.month) : '';
  const changes = useMemo(() => changesOf(month), [month]);
  const total = useMemo(() => sumsOf(month).net, [month]);
  const usual = useMemo(() => {
    const net = byDay(month)
      .filter((d) => d.in)
      .reduce((a, d) => a + d.sums.net, 0);
    return Math.round(net / Math.max(1, month.upTo));
  }, [month]);
  /* What somebody points at speaks for a moment; what they chose stays. */
  const one =
    cut === 'whole'
      ? (changes.find((p) => p.id === (over ?? at)) ?? null)
      : null;
  const said = ((): Said => {
    if (cut === 'whole') {
      const by = one ? one.by : total - (before?.total ?? 0);
      return {
        icon: by < 0 ? TrendingDown : TrendingUp,
        title: before
          ? t.why(total >= before.total, was)
          : month.cells.length
            ? t.firstMonth
            : t.quiet,
        name: one ? <bdi dir="ltr">{one.name}</bdi> : undefined,
        lead: before ? signed(by) : whole(total),
        tone: by < 0 ? 'plain' : undefined,
        say: !before
          ? t.soFar(month.upTo, now)
          : one
            ? t.packMoved(was, now)
            : `${(by > 0 ? t.moreThan : by < 0 ? t.lessThan : t.sameAs)(was)}${
                month.upTo < month.length
                  ? `${w.rtl ? '، ' : ', '}${t.still(month.length - month.upTo, now)}`
                  : ''
              }`,
        a: {
          label:
            month.upTo < month.length
              ? t.soFar(month.upTo, now)
              : t.whole30(now),
          n: one ? one.now : total,
          days: [month.upTo, month.length],
        },
        b: before
          ? {
              label: t.whole30(was),
              n: one ? one.was : before.total,
              days: [before.days.length, before.days.length],
            }
          : null,
      };
    }
    if (cut === 'packs') {
      const s = sumsOf(month, { pack: at! });
      const p = changes.find((x) => x.id === at);
      return {
        icon: Package,
        title: best ? t.most : t.thisPack,
        name: <bdi dir="ltr">{month.packs.find((x) => x.id === at)?.name}</bdi>,
        lead: whole(s.net),
        say: t.shareOf(percent(s.net, total), now),
        a: { label: now, n: s.net },
        b: before ? { label: was, n: p?.was ?? 0 } : null,
      };
    }
    const net = sumsOf(month, { day: Number(at) }).net;
    const x = usual ? net / usual : 0;
    return {
      icon: CalendarDays,
      title: best ? t.best : t.thisDay,
      name: weekday(`${month.month}-${at!.padStart(2, '0')}`),
      lead: whole(net),
      say:
        x >= 1.15
          ? t.times(String(Math.round(x * 10) / 10))
          : x < 0.85
            ? t.under
            : t.aboutUsual,
      a: { label: t.thisDayIs, n: net },
      b: { label: t.usual, n: usual },
    };
  })();

  /* The payments of the largest piece are asked for when somebody reaches for the other cuts, so opening them doesn't wait. */
  const ahead = useAhead();
  useEffect(() => {
    const reach = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.('.mn-cuts')) return;
      stop();
      const pack = byPack(month)[0]?.id;
      const day = byDay(month).reduce((a, b) =>
        b.sums.net > a.sums.net ? b : a,
      ).day;
      for (const k of [{ pack }, { day }])
        if (k.pack || k.day)
          ahead(recordsKey(month.month, k), (p) => p.records(month.month, k));
    };
    const how = ['pointerover', 'focusin'] as const;
    const stop = () =>
      how.forEach((x) => document.removeEventListener(x, reach));
    how.forEach((x) => document.addEventListener(x, reach));
    return stop;
  }, [month, ahead]);

  const still = !!useReducedMotion();
  /* The card turns the way the choice above moved: on is towards the end of the page, back towards its start. */
  const [turn, setTurn] = useState<{ cut: Cut; by: number }>({ cut, by: 0 });
  if (turn.cut !== cut)
    setTurn({
      cut,
      by: (ORDER[cut] > ORDER[turn.cut] ? 1 : -1) * (w.rtl ? -1 : 1),
    });
  const by = still ? 0 : turn.by;
  const key = `${cut}|${cut === 'whole' ? '' : at}|${month.month}`;
  return (
    <section className="lo" data-cut={cut} data-tour="wo-reports-table">
      <Statement said={said} soft={cut === 'whole' && !!one} id={key} by={by} />
      <div className="lo-stack">
        <AnimatePresence initial={false}>
          <motion.div
            className="lo-more"
            data-come={by ? '' : undefined}
            style={{ '--by': by } as CSSProperties}
            key={`${cut}|${month.month}`}
            variants={SIDE}
            initial="out"
            animate="in"
            exit="gone"
          >
            {cut !== 'whole' || !before ? (
              <Payments
                w={w}
                money={money}
                cut={cut}
                at={at ?? ''}
                open={pay}
                setOpen={setPay}
              />
            ) : (
              <Steps
                w={w}
                list={changes}
                was={was}
                now={now}
                on={over ?? at}
                picked={at}
                setOver={setOver}
                pick={pick}
                go={goPack}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

/* What leaves folds up first: the steps run back into their starts. Then what comes arrives piece by piece, in the same wave and
   from the same side as the pieces above; that part is in the styles. Nothing of the two is ever seen at once. */
const COME = { type: 'spring', visualDuration: 0.36, bounce: 0 } as const;
const SIDE = {
  out: { opacity: 1, '--go': 1 },
  in: { opacity: 1, '--go': 1 },
  gone: {
    opacity: 0,
    '--go': 0,
    transition: {
      '--go': { duration: 0.15, ease: 'easeIn' as const },
      opacity: { duration: 0.09, delay: 0.06 },
    },
  },
};
const WORD = {
  out: (by: number) => ({ x: by * 34, opacity: 0 }),
  in: {
    x: 0,
    opacity: 1,
    transition: {
      x: { ...COME, delay: 0.09 },
      opacity: { duration: 0.16, delay: 0.1 },
    },
  },
  gone: (by: number) => ({
    x: by * -18,
    opacity: 0,
    transition: { duration: 0.1, ease: 'easeOut' as const },
  }),
};

/** The days of a month, those still to come left open: two months are only compared fairly with this in sight. */
const Ruler = ({ days }: { days?: readonly [number, number] }) =>
  days ? (
    <span
      className="lo-ruler"
      aria-hidden
      style={{ '--in': days[0], '--all': days[1] } as CSSProperties}
    />
  ) : null;

/** Two lengths from one edge, on a scale of their own. What one has more than the other is the lit end. */
function Statement({
  said,
  soft,
  id,
  by,
}: {
  said: Said;
  /** Somebody only points at it: the words change at once. */
  soft: boolean;
  /** What is chosen. Another one comes in; the lengths under it stay and change. */
  id: string;
  by: number;
}) {
  const { icon: Icon, a, b } = said;
  const most = Math.max(a.n, b?.n ?? 0, 1);
  /* While somebody points along the list, a package is drawn on the month's own scale. */
  const [scale, setScale] = useState(most);
  if (!soft && scale !== most) setScale(most);
  const part = (n: number) => Math.max(0, n) / scale;
  const both = Math.min(a.n, b?.n ?? a.n);
  return (
    <div className="lo-said" aria-live="polite">
      <div className="lo-turn">
        <AnimatePresence initial={false} custom={by}>
          <motion.div
            key={id}
            className="lo-words"
            custom={by}
            variants={WORD}
            initial="out"
            animate="in"
            exit="gone"
          >
            <Sign icon={Icon}>
              {said.name ? (
                <>
                  <em>{said.title}</em>
                  {said.name}
                </>
              ) : (
                said.title
              )}
            </Sign>
            <p className="lo-lead" data-tone={said.tone}>
              <b dir="ltr">
                {said.lead}
                <small> EGP</small>
              </b>
            </p>
            <p className="lo-say">{said.say}</p>
          </motion.div>
        </AnimatePresence>
      </div>
      <dl
        className="lo-two"
        style={
          {
            '--a': part(a.n),
            '--b': part(b?.n ?? 0),
            '--both': part(both),
          } as CSSProperties
        }
      >
        <div data-k="a">
          <dt>
            {a.label}
            <Ruler days={a.days} />
          </dt>
          <dd dir="ltr">{whole(a.n)}</dd>
          <i aria-hidden>
            <u />
          </i>
        </div>
        {b ? (
          <div data-k="b">
            <dt>
              {b.label}
              <Ruler days={b.days} />
            </dt>
            <dd dir="ltr">{whole(b.n)}</dd>
            <i aria-hidden />
          </div>
        ) : null}
      </dl>
    </div>
  );
}

function Steps({
  w,
  list,
  was,
  now,
  on,
  picked,
  setOver,
  pick,
  go,
}: {
  w: Words;
  list: ReturnType<typeof changesOf>;
  was: string;
  now: string;
  on: string | null;
  picked: string | null;
  setOver: (k: string | null) => void;
  pick: (k: string) => void;
  go: (id: string) => void;
}) {
  const { t, rtl } = w;
  const still = !!useReducedMotion();
  const low = Math.min(0, ...list.map((p) => p.to));
  const high = Math.max(1, ...list.map((p) => p.to));
  const span = high - low;
  const x = (n: number) => (n - low) / span;
  const end = list.at(-1)?.to ?? 0;
  return (
    <div
      className="lo-steps"
      data-any={on ? '' : undefined}
      data-still={still || undefined}
      style={{ '--zero': x(0), '--end': x(end) } as CSSProperties}
    >
      <p aria-hidden className="lo-ends">
        <span data-k="was">{t.whole30(was)}</span>
        <span data-k="now">{now}</span>
      </p>
      <ul
        onKeyDown={(e) => {
          const all = [
            ...e.currentTarget.querySelectorAll<HTMLElement>('[data-row]'),
          ];
          const i = all.indexOf(e.target as HTMLElement);
          const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (i < 0 || !by) return;
          e.preventDefault();
          all[Math.max(0, Math.min(all.length - 1, i + by))]!.focus();
        }}
      >
        {list.map((p, i) => (
          <li
            key={p.id}
            data-on={on === p.id || undefined}
            data-less={p.by < 0 || undefined}
            style={
              {
                '--from': x(Math.min(p.from, p.to)),
                '--v': Math.abs(p.by) / span,
                '--next': x(p.to),
                '--i': i,
              } as CSSProperties
            }
          >
            <button
              type="button"
              data-row
              tabIndex={(picked ?? list[0]!.id) === p.id ? 0 : -1}
              aria-pressed={picked === p.id}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(p.id)}
              onPointerLeave={() => setOver(null)}
              onFocus={(e) =>
                e.target.matches(':focus-visible') && setOver(p.id)
              }
              onBlur={() => setOver(null)}
              onClick={() => pick(p.id)}
            >
              <bdi dir="ltr">{p.name}</bdi>
              <span className="lo-track" aria-hidden>
                <i />
                <em dir={rtl ? 'rtl' : 'ltr'}>
                  <span dir="ltr">{whole(p.was)}</span>
                  <span>{rtl ? '←' : '→'}</span>
                  <b dir="ltr">{whole(p.now)}</b>
                </em>
              </span>
              <b dir="ltr">{signed(p.by)}</b>
              <ChevronLeft
                size={15}
                strokeWidth={2.4}
                className="mn-back"
                aria-hidden
              />
              <span className="mn-sr">
                {t.packMoved(
                  `${was} ${whole(p.was)}`,
                  `${now} ${whole(p.now)}`,
                )}
              </span>
            </button>
            {picked === p.id ? (
              <button
                type="button"
                className="mn-link lo-go"
                onClick={() => go(p.id)}
              >
                {t.openIts}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
