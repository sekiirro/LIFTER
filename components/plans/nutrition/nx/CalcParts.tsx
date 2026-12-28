'use client';

/* The drawings of the calculator: the day's energy as one bar, the week, the goals, and how calories are shared. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { showKcal } from '../../../../lib/nutrition-lab/totals';
import type { Goal, Line } from './calc';
import { MACROS } from './foods-ui';
import { holdFocus } from './motion';
import { wholeShares } from './split';
import { useLabStore, useT } from './store';

/**
 * A sideways pull on a drawing. A finger may only be scrolling: it takes hold once it has clearly gone sideways.
 * `at` is where the hand is along the drawing, from 0 at its start to 1 at its end, the way the page reads.
 */
export function useSlide(
  onAt: (at: number, live: boolean) => void,
  options: { grab?: (at: number) => number } = {},
) {
  const [held, setHeld] = useState(false);
  const act = useRef(onAt);
  const { grab } = options;
  useEffect(() => {
    act.current = onAt;
  });
  const down = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button) return;
    const node = event.currentTarget;
    const touch = event.pointerType !== 'mouse';
    const start = { x: event.clientX, y: event.clientY };
    const rect = node.getBoundingClientRect();
    const rtl = getComputedStyle(node).direction === 'rtl';
    const read = (x: number) =>
      (rtl ? rect.right - x : x - rect.left) / rect.width;
    const off = grab?.(read(event.clientX)) ?? 0;
    let live = false;
    const take = (at: PointerEvent | React.PointerEvent) => {
      live = true;
      node.setPointerCapture(at.pointerId);
      setHeld(true);
    };
    if (!touch) {
      event.preventDefault();
      holdFocus(node);
      take(event);
      act.current(read(event.clientX) - off, true);
    }
    const move = (at: PointerEvent) => {
      if (!live) {
        const dx = Math.abs(at.clientX - start.x);
        const dy = Math.abs(at.clientY - start.y);
        if (dy > 8 && dy > dx) return end(at);
        if (dx < 7) return;
        take(at);
      }
      act.current(read(at.clientX) - off, true);
    };
    const end = (at: PointerEvent) => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', end);
      node.removeEventListener('pointercancel', end);
      if (at.type === 'pointerup' && (live || touch))
        act.current(read(at.clientX) - off, false);
      setHeld(false);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  };
  return [held, down] as const;
}

/* ---- The day's energy ------------------------------------------------------------------------------- */

export type Energy = {
  resting: number;
  life: number;
  training: number;
  need: number;
  target: number;
};

/**
 * What the body spends, to scale, and the target as a handle on it. Pulling the handle back leaves a gap: that is the
 * deficit. Pulling it past the end is the surplus.
 */
export function EnergyBar({
  energy,
  merged,
  line,
  planned,
  onTarget,
  onBack,
  onLine,
}: {
  energy: Energy;
  /** Where the goal by itself would stand, while the target was set by hand. */
  planned: number | null;
  /** One multiplier covers movement and training together. */
  merged: boolean;
  line: Line | null;
  onTarget: (kcal: number) => void;
  onBack: () => void;
  onLine: (line: Line) => void;
}) {
  const t = useT();
  const { resting, life, training, need, target } = energy;
  const wanted = Math.max(need * 1.22, target * 1.06);
  /* The scale holds still under the hand, or the bar would run away from it. */
  const frozen = useRef(wanted);
  const [held, down] = useSlide(
    (at, live) => {
      if (!live) return;
      const raw = at * frozen.current;
      /* It catches on the need, and on what was worked out for the goal. */
      const near = (at: number) => Math.abs(raw - at) < frozen.current * 0.014;
      const kcal =
        planned !== null && near(planned)
          ? planned
          : near(need)
            ? need
            : Math.round(raw / 10) * 10;
      onTarget(Math.max(400, Math.min(9000, kcal)));
    },
    /* Taken by its handle it does not jump to the finger; anywhere else it comes to where it was pressed. */
    {
      grab: (at) => {
        const own = target / frozen.current;
        return Math.abs(at - own) < 0.09 ? at - own : 0;
      },
    },
  );
  const [scale, setScale] = useState(wanted);
  if (!held && scale !== wanted) setScale(wanted);
  useEffect(() => {
    frozen.current = scale;
  }, [scale]);
  const pct = (kcal: number) => `${((kcal / scale) * 100).toFixed(3)}%`;
  const parts: { id: Line; kcal: number; ar: string; en: string }[] = [
    { id: 'body', kcal: resting, ar: 'راحة', en: 'Rest' },
    ...(merged
      ? [{ id: 'life' as const, kcal: life, ar: 'نشاط', en: 'Activity' }]
      : [
          { id: 'life' as const, kcal: life, ar: 'حركة', en: 'Move' },
          {
            id: 'training' as const,
            kcal: training,
            ar: 'تمرين',
            en: 'Training',
          },
        ]),
  ];
  const low = Math.min(need, target);
  const high = Math.max(need, target);
  return (
    <div className="nx-energy" data-held={held || undefined}>
      <div
        className="nx-energy-bar"
        role="slider"
        tabIndex={0}
        aria-label={t('هدف السعرات', 'Calorie target')}
        aria-valuemin={400}
        aria-valuemax={Math.round(scale)}
        aria-valuenow={target}
        aria-valuetext={t(
          `${showKcal(target)} سعرة، والاحتياج ${showKcal(need)}`,
          `${showKcal(target)} kcal, need is ${showKcal(need)}`,
        )}
        onPointerDown={down}
        onDoubleClick={(event) => {
          /* The bar holds the pointer, so it is asked where the handle is rather than what was pressed. */
          const grip = event.currentTarget
            .querySelector('.nx-energy-grip')!
            .getBoundingClientRect();
          if (event.clientX > grip.left - 6 && event.clientX < grip.right + 6)
            onBack();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Backspace' || event.key === 'Delete') {
            event.preventDefault();
            event.stopPropagation();
            return onBack();
          }
          const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
          const by =
            event.key === 'ArrowUp'
              ? 1
              : event.key === 'ArrowDown'
                ? -1
                : event.key === 'ArrowRight'
                  ? rtl
                    ? -1
                    : 1
                  : event.key === 'ArrowLeft'
                    ? rtl
                      ? 1
                      : -1
                    : 0;
          if (!by) return;
          event.preventDefault();
          event.stopPropagation();
          onTarget(target + by * (event.shiftKey ? 100 : 10));
        }}
      >
        <span className="nx-energy-parts" style={{ inlineSize: pct(need) }}>
          {parts.map((part) => (
            <i
              key={part.id}
              data-part={part.id}
              data-lit={line === part.id || undefined}
              data-off={
                (line !== null &&
                  line !== part.id &&
                  parts.some((other) => other.id === line)) ||
                undefined
              }
              style={{ flexGrow: Math.max(part.kcal, 0.001) }}
            />
          ))}
        </span>
        <span
          className="nx-energy-gap"
          data-way={target < need ? 'less' : 'more'}
          style={{
            insetInlineStart: pct(low),
            inlineSize: pct(high - low),
          }}
        />
        <span
          className="nx-energy-plan"
          data-on={planned !== null || undefined}
          style={{ insetInlineStart: pct(planned ?? target) }}
        />
        <span
          className="nx-energy-grip"
          style={{ insetInlineStart: pct(target) }}
        >
          <i />
        </span>
      </div>
      <p>
        {parts.map((part) => (
          <button
            key={part.id}
            type="button"
            data-part={part.id}
            aria-pressed={line === part.id}
            onClick={() => onLine(part.id)}
          >
            <i aria-hidden />
            {t(part.ar, part.en)} <bdi dir="ltr">{showKcal(part.kcal)}</bdi>
          </button>
        ))}
      </p>
    </div>
  );
}

/* ---- The week --------------------------------------------------------------------------------------- */

/** How long a session is, as a height. Two hours fill the day; ten minutes still look like a session. */
export const tallOf = (minutes: number) =>
  Math.round(Math.min(1, Math.max(0.2, minutes / 120)) * 100);

/**
 * Seven days standing in a row. How many are full is how often, how high they are filled is how long. Pressing the
 * fourth day means four times a week; pressing the last full one takes it away again. Pulling across paints them.
 */
export function Week({
  sessions,
  minutes,
  effort,
  onSessions,
  still,
}: {
  sessions: number;
  minutes: number;
  /** 0 usual, 1 heavy, 2 vigorous. */
  effort: 0 | 1 | 2;
  onSessions?: (n: number) => void;
  still?: boolean;
}) {
  const t = useT();
  const [held, setHeld] = useState(false);
  /* Days answer one after the other, away from where the change began, and go back the same way. */
  const [step, setStep] = useState({ from: sessions, to: sessions });
  if (step.to !== sessions) setStep({ from: step.to, to: sessions });
  const wait = (i: number) => {
    const turn = step.to > step.from ? i - step.from : step.from - 1 - i;
    return turn < 0 || turn > 7 ? 0 : turn * 34;
  };
  const press = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button || !onSessions) return;
    const node = event.currentTarget;
    const rect = node.getBoundingClientRect();
    const rtl = getComputedStyle(node).direction === 'rtl';
    const touch = event.pointerType !== 'mouse';
    const start = { x: event.clientX, y: event.clientY };
    const dayAt = (x: number) =>
      Math.floor(((rtl ? rect.right - x : x - rect.left) / rect.width) * 7);
    const first = Math.min(6, Math.max(0, dayAt(event.clientX)));
    let on = first;
    let live = !touch;
    const act = () => onSessions(first + 1 === sessions ? first : first + 1);
    if (!touch) {
      event.preventDefault();
      holdFocus(node);
      node.setPointerCapture(event.pointerId);
      setHeld(true);
      act();
    }
    const move = (at: PointerEvent) => {
      if (!live) {
        const dx = Math.abs(at.clientX - start.x);
        const dy = Math.abs(at.clientY - start.y);
        if (dy > 8 && dy > dx) return end();
        if (dx < 7) return;
        live = true;
        node.setPointerCapture(at.pointerId);
        setHeld(true);
      }
      /* Just before the first day means none at all. */
      const now = Math.min(6, Math.max(-1, dayAt(at.clientX)));
      if (now === on) return;
      on = now;
      onSessions(now + 1);
    };
    const up = () => {
      if (!live) act();
      end();
    };
    const end = () => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', end);
      setHeld(false);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', end);
  };
  return (
    <div
      className="nx-week"
      data-held={held || undefined}
      data-effort={effort}
      data-still={still || undefined}
      style={{ '--tall': `${tallOf(minutes)}%` } as CSSProperties}
      {...(still
        ? { 'aria-hidden': true }
        : {
            role: 'slider',
            tabIndex: 0,
            'aria-label': t('مرات التمرين في الأسبوع', 'Sessions a week'),
            'aria-valuemin': 0,
            'aria-valuemax': 14,
            'aria-valuenow': sessions,
            onPointerDown: press,
            onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
              const rtl =
                getComputedStyle(event.currentTarget).direction === 'rtl';
              const by =
                event.key === 'ArrowUp'
                  ? 1
                  : event.key === 'ArrowDown'
                    ? -1
                    : event.key === 'ArrowRight'
                      ? rtl
                        ? -1
                        : 1
                      : event.key === 'ArrowLeft'
                        ? rtl
                          ? 1
                          : -1
                        : 0;
              if (!by) return;
              event.preventDefault();
              event.stopPropagation();
              onSessions?.(Math.min(14, Math.max(0, sessions + by)));
            },
          })}
    >
      {Array.from({ length: 7 }, (_, i) => (
        <span
          key={i}
          data-on={i < sessions || undefined}
          data-last={i === Math.min(7, sessions) - 1 || undefined}
          /* More than one a day: the second session stands on top of the first. */
          data-twice={i < sessions - 7 || undefined}
          style={{ '--d': `${wait(i)}ms` } as CSSProperties}
        >
          <i />
        </span>
      ))}
    </div>
  );
}

/**
 * How a session goes, set by set: how tall is how heavy, how close is how little rest there is between them. Those two
 * are what makes one hour burn more than another.
 */
const SETS = [
  { n: 4, tall: 10, gap: 11 },
  { n: 4, tall: 20, gap: 11 },
  { n: 7, tall: 15, gap: 3.6 },
] as const;
export function Pace({ effort }: { effort: 0 | 1 | 2 }) {
  const { n, tall, gap } = SETS[effort];
  const wide = n * 4 + (n - 1) * gap;
  return (
    <svg viewBox="0 0 56 22" width="56" height="22" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <rect
          key={i}
          x={28 - wide / 2 + i * (4 + gap)}
          y={21 - tall}
          width="4"
          height={tall}
          rx="2"
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

/** The same energy twice: standing on the days it is spent, then laid evenly over the seven. */
export function Levelled({ sessions }: { sessions: number }) {
  const each = Math.min(2, sessions / 7);
  const top = Math.max(1, Math.ceil(sessions / 7));
  const bar = (part: number) =>
    ({ transform: `scaleY(${Math.min(1, part / top)})` }) as CSSProperties;
  return (
    <span className="nx-levelled" aria-hidden>
      <span>
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i}>
            <i
              style={bar((i < sessions ? 1 : 0) + (i < sessions - 7 ? 1 : 0))}
            />
          </i>
        ))}
      </span>
      <svg viewBox="0 0 16 10" width="16" height="10" className="nx-mirror">
        <path
          d="M1 5h13M10 1l4 4-4 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span data-even="">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i}>
            <i style={bar(each)} />
          </i>
        ))}
      </span>
    </span>
  );
}

/* ---- Goals ------------------------------------------------------------------------------------------ */

const SLOPES: Record<Goal, string> = {
  'cut-hard': 'M4 4 C 10 5, 14 18, 28 20',
  cut: 'M4 6 C 12 7, 18 15, 28 17',
  recomp: 'M4 7 C 12 7, 20 12, 28 12 M4 17 C 12 17, 20 12, 28 12',
  maintain: 'M4 12 H28',
  bulk: 'M4 18 C 12 17, 18 9, 28 7',
};
/** Where the weight is meant to go. Two lines meeting is fat going down while muscle goes up. */
export const Slope = ({ goal }: { goal: Goal }) => (
  <svg viewBox="0 0 32 24" width="32" height="24" aria-hidden>
    <path
      d={SLOPES[goal]}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      pathLength={1}
    />
  </svg>
);

/* ---- How calories are shared ------------------------------------------------------------------------- */

/**
 * Protein and fat are chosen; carbs are what is left, so they stand between the two. Moving an edge gives to one and
 * takes from the carbs, and the third never moves.
 */
export function ShareBar({
  kcal,
  grams,
  onProtein,
  onFat,
}: {
  kcal: number;
  grams: { protein: number; carbs: number; fat: number };
  /** Grams asked for. */
  onProtein: (grams: number) => void;
  onFat: (grams: number) => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<'protein' | 'fat' | null>(null);
  const p = (grams.protein * 4) / kcal;
  const f = (grams.fat * 9) / kcal;
  const c = Math.max(0, 1 - p - f);
  const sum = Math.max(1, p + f);
  const shares = { protein: p / sum, carbs: c, fat: f / sum };
  const whole = wholeShares([
    grams.protein * 4,
    grams.carbs * 4,
    grams.fat * 9,
  ]);
  const pull =
    (id: 'protein' | 'fat') => (event: React.PointerEvent<HTMLElement>) => {
      if (event.button || !box.current) return;
      event.preventDefault();
      const node = event.currentTarget;
      holdFocus(node);
      node.setPointerCapture(event.pointerId);
      const rect = box.current.getBoundingClientRect();
      const rtl = getComputedStyle(box.current).direction === 'rtl';
      const from = event.clientX;
      const base = id === 'protein' ? p : f;
      setHeld(id);
      const move = (at: PointerEvent) => {
        const by = ((at.clientX - from) / rect.width) * (rtl ? -1 : 1);
        const share = base + (id === 'protein' ? by : -by);
        const free = 1 - (id === 'protein' ? f : p);
        const clean = Math.max(0.05, Math.min(free, share));
        if (id === 'protein') onProtein(Math.round((clean * kcal) / 4));
        else onFat(Math.round((clean * kcal) / 9));
      };
      const end = () => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', end);
        node.removeEventListener('pointercancel', end);
        setHeld(null);
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', end);
      node.addEventListener('pointercancel', end);
    };
  const edge = (id: 'protein' | 'fat') => (
    <span
      className="nx-share-edge"
      role="slider"
      tabIndex={0}
      aria-label={
        id === 'protein'
          ? t('البروتين قصاد الكارب', 'Protein against carbs')
          : t('الدهون قصاد الكارب', 'Fat against carbs')
      }
      aria-valuemin={0}
      aria-valuemax={Math.round(kcal / (id === 'protein' ? 4 : 9))}
      aria-valuenow={grams[id]}
      data-held={held === id || undefined}
      style={{
        insetInlineStart: `${(id === 'protein' ? shares.protein : 1 - shares.fat) * 100}%`,
      }}
      onPointerDown={pull(id)}
      onKeyDown={(event) => {
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const right = event.key === 'ArrowRight' ? 1 : -1;
        const by =
          event.key === 'ArrowUp'
            ? 1
            : event.key === 'ArrowDown'
              ? -1
              : event.key === 'ArrowRight' || event.key === 'ArrowLeft'
                ? right * (rtl ? -1 : 1) * (id === 'protein' ? 1 : -1)
                : 0;
        if (!by) return;
        event.preventDefault();
        event.stopPropagation();
        (id === 'protein' ? onProtein : onFat)(
          Math.max(10, grams[id] + by * (event.shiftKey ? 1 : 5)),
        );
      }}
    >
      <i />
    </span>
  );
  return (
    <div
      className="nx-share"
      ref={box}
      data-held={held ?? undefined}
      data-over={p + f > 1 || undefined}
    >
      {MACROS.map((macro, i) => (
        <span
          key={macro.key}
          className="nx-share-part"
          data-macro={macro.key}
          style={{ flexGrow: Math.max(0.0001, shares[macro.key]) }}
        >
          <b>
            <bdi dir="ltr">{whole[i]}%</bdi>
          </b>
        </span>
      ))}
      {edge('protein')}
      {edge('fat')}
    </div>
  );
}

/** The same bar without its handles, for a closed line. */
export const ShareGlyph = ({
  grams,
}: {
  grams: { protein: number; carbs: number; fat: number };
}) => (
  <span className="nx-shareglyph" aria-hidden>
    {(
      [
        ['protein', 4],
        ['carbs', 4],
        ['fat', 9],
      ] as const
    ).map(([key, per]) => (
      <i
        key={key}
        data-macro={key}
        style={{ flexGrow: Math.max(0.0001, grams[key] * per) }}
      />
    ))}
  </span>
);

/* ---- Body fat --------------------------------------------------------------------------------------- */

const FAT = [4, 50] as const;
/** An estimate is a soft stretch, because that is how much it knows. A measurement is one line. */
export function FatScale({
  value,
  kind,
  onValue,
}: {
  value: number | null;
  kind: 'measured' | 'estimate' | null;
  onValue: (value: number) => void;
}) {
  const t = useT();
  const locale = useLabStore().get().init.locale;
  const [low, high] = FAT;
  const [held, down] = useSlide((at) =>
    onValue(Math.round(Math.max(low, Math.min(high, low + at * (high - low))))),
  );
  const pct = (n: number) =>
    `${((Math.max(low, Math.min(high, n)) - low) / (high - low)) * 100}%`;
  const soft = kind !== 'measured';
  return (
    <div
      className="nx-fatscale"
      role="slider"
      tabIndex={0}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-held={held || undefined}
      data-kind={kind ?? 'none'}
      aria-label={t('نسبة الدهون', 'Body fat')}
      aria-valuemin={low}
      aria-valuemax={high}
      aria-valuenow={value ?? undefined}
      aria-valuetext={
        value === null
          ? t('مش معروفة', 'Unknown')
          : `${value}% ${soft ? t('تقدير', 'estimate') : t('قياس', 'measured')}`
      }
      onPointerDown={down}
      onKeyDown={(event) => {
        const rtl = locale === 'ar';
        const by =
          event.key === 'ArrowUp'
            ? 1
            : event.key === 'ArrowDown'
              ? -1
              : event.key === 'ArrowRight'
                ? rtl
                  ? -1
                  : 1
                : event.key === 'ArrowLeft'
                  ? rtl
                    ? 1
                    : -1
                  : 0;
        if (!by) return;
        event.preventDefault();
        event.stopPropagation();
        onValue(Math.max(low, Math.min(high, (value ?? 20) + by)));
      }}
    >
      {[10, 20, 30, 40].map((n) => (
        <span
          key={n}
          className="nx-fatscale-n"
          style={{ insetInlineStart: pct(n) }}
        >
          <bdi dir="ltr">{n}</bdi>
        </span>
      ))}
      {value !== null && (
        <>
          <span
            className="nx-fatscale-band"
            data-on={soft || undefined}
            style={{
              insetInlineStart: pct(value - 5),
              insetInlineEnd: `${100 - parseFloat(pct(value + 5))}%`,
            }}
          />
          <span
            className="nx-fatscale-mark"
            style={{ insetInlineStart: pct(value) }}
          />
        </>
      )}
    </div>
  );
}
