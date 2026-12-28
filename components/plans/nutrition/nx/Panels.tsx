'use client';

/*
 * The three columns: the day at the start, the meals being written in the middle, the client and the calculator at the end.
 * The two sides have a width of their own; the editor takes what is left. A divider follows the hand exactly, resists once
 * a column is as small as it can usefully be, and lets it fold into its rail in the same gesture. Pulling back opens it at
 * the width it had, in the same gesture or in a new one.
 */
import {
  GripVertical,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  SquareSplitHorizontal,
} from 'lucide-react';
import { animate, motionValue, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BACK,
  EDITOR_TIGHT,
  HIGH,
  LOW,
  PULL,
  RAIL,
  resist,
  share,
  startWidth,
  type ColId,
  type Shape,
  type Sizes,
} from './share';
import { rememberCards } from './cards';
import { holdFocus } from './motion';
import { follow, snap, travel, unfold } from './move';
import { useLab, useLabStore, useT } from './store';
import { cx, IconButton } from './ui';

type Side = 'plan' | 'meals';
const across = { plan: 'meals', meals: 'plan' } as const;

export function Columns({
  width,
  plan,
  meals,
  editor,
  rails,
}: {
  width: number;
  plan: ReactNode;
  meals: ReactNode;
  editor: ReactNode;
  rails: Record<ColId, ReactNode>;
}) {
  const lab = useLabStore();
  const t = useT();
  const calm = useReducedMotion();
  const { locale } = lab.get().init;
  const folded = useLab((s) => s.folded);
  const recent = useLab((s) => s.recent);
  const tool = useLab((s) => s.open !== null);
  const focus = useLab((s) => s.focus);
  /* What the server draws, before anything is measured. React never writes it again. */
  const [first] = useState(
    () =>
      share({
        width,
        folded,
        sizes: { plan: null, meals: null },
        recent,
        tool: false,
        focus: false,
      }).widths,
  );
  const [born] = useState(() => Date.now());
  const sizes = useLab((s) => s.sizes);
  const [drag, setDrag] = useState<Side | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cols = useRef<Partial<Record<ColId, HTMLElement | null>>>({});

  const keep = useCallback(
    (next: Sizes) => lab.remember({ sizes: next }),
    [lab],
  );

  const shape: Shape = useMemo(
    () => share({ width, folded, sizes, recent, tool, focus }),
    [width, folded, sizes, recent, tool, focus],
  );
  /* The rest of the lab asks what is really on screen, for example where a tool should open. */
  useLayoutEffect(() => {
    const { shape: now, lent, tight } = lab.get();
    if (
      now.plan !== shape.rail.plan ||
      now.meals !== shape.rail.meals ||
      now.editor !== shape.rail.editor ||
      lent !== shape.lent ||
      tight !== shape.tight
    )
      lab.set({ shape: shape.rail, lent: shape.lent, tight: shape.tight });
  }, [lab, shape]);

  /* Two numbers move; the editor is always the rest. They are written straight to the page, never through React. */
  const [wide] = useState(() => ({
    plan: motionValue(shape.widths.plan),
    meals: motionValue(shape.widths.meals),
  }));
  const room = useRef(width);
  useLayoutEffect(() => {
    /* On the column itself: a variable on the frame would make every food row work out its style again, each frame. */
    const write = (id: Side) => () => {
      const node = cols.current[id];
      if (node) node.style.inlineSize = `${wide[id].get()}px`;
    };
    write('plan')();
    write('meals')();
    const stops = [
      wide.plan.on('change', write('plan')),
      wide.meals.on('change', write('meals')),
    ];
    return () => stops.forEach((stop) => stop());
  }, [wide]);

  /*
   * A column that opens, closes or takes a lot more room is arranged once, for where it is going, and is then uncovered
   * or covered by its own edge. Arranging it again for every width on the way is what makes a large move stutter.
   */
  const holds = useRef<Record<ColId, number>>({ plan: 0, meals: 0, editor: 0 });
  const hold = useCallback((id: ColId, size: number | null) => {
    const inside = cols.current[id]?.firstElementChild as HTMLElement | null;
    const turn = ++holds.current[id];
    inside?.style.setProperty('inline-size', size === null ? '' : `${size}px`);
    return () => {
      if (holds.current[id] === turn)
        inside?.style.removeProperty('inline-size');
    };
  }, []);

  const held = useRef<Side | null>(null);
  const mounted = useRef(false);
  const last = useRef(shape);
  useLayoutEffect(() => {
    // The window itself changed: follow it at once. Anything else travels.
    // So does what was remembered from last time: a page does not open by folding itself.
    const early = Date.now() - born < 700;
    const jump = !mounted.current || (room.current !== width && !held.current);
    const before = last.current;
    last.current = shape;
    const same = (['plan', 'meals', 'editor'] as const).every(
      (id) => before.rail[id] === shape.rail[id],
    );
    const still = calm || early || (jump && same) || !mounted.current;
    const done: (() => void)[] = [];
    if (!still && !same) {
      rememberCards(cols.current.plan);
      for (const id of ['plan', 'meals', 'editor'] as const) {
        const node = cols.current[id];
        if (!node || held.current === id) continue;
        const now = node.offsetWidth;
        const to = shape.widths[id];
        if (Math.abs(now - to) < 90) continue;
        /* Closing, it keeps the arrangement it has; opening, it already has the one it will need. */
        done.push(hold(id, shape.rail[id] ? now : to));
      }
    }
    for (const id of ['plan', 'meals'] as const) {
      if (held.current === id && !shape.rail[id]) continue;
      if (still) wide[id].jump(shape.widths[id]);
      else if (Math.abs(wide[id].get() - shape.widths[id]) > 0.5)
        animate(wide[id], shape.widths[id], held.current ? snap : unfold);
    }
    room.current = width;
    mounted.current = true;
    if (!done.length) return;
    const timer = window.setTimeout(() => done.forEach((run) => run()), 640);
    return () => {
      window.clearTimeout(timer);
      done.forEach((run) => run());
    };
  }, [shape, width, wide, calm, born, hold]);

  /**
   * One gesture, both ways. The hand moves the edge between a side and the editor. Either one resists once it is as small
   * as it can usefully be, folds when it is pulled further, and comes back when the hand does, now or on another day: a
   * divider beside a folded column opens it with the same pull that a hand would try. With the editor folded its rail is
   * between the hand and the other side: pushed, it takes the room from there; pulled away from, it opens.
   */
  const start = (id: Side) => (event: React.PointerEvent<HTMLElement>) => {
    if (event.button) return;
    event.preventDefault();
    const line = event.currentTarget;
    line.setPointerCapture(event.pointerId);
    holdFocus(line);
    const from = event.clientX;
    const way = (locale === 'ar' ? -1 : 1) * (id === 'plan' ? -1 : 1);
    const far = across[id];
    /* Where everything stands, or would stand, worked out from what the store says at this moment. */
    const now = () => {
      const s = lab.get();
      return share({
        width,
        folded: s.folded,
        sizes: s.sizes,
        recent: s.recent,
        tool: s.open !== null,
        focus: s.focus,
      });
    };
    const inner = shape.widths.plan + shape.widths.meals + shape.widths.editor;
    const base = wide[id].get();
    const kept = sizes[id] ?? startWidth(id, width);
    /* The most this column may take while the editor is still open. */
    const most = () => {
      const { rail, widths, lent } = now();
      const rest =
        (rail[far] ? RAIL : widths[far]) + (lent ? EDITOR_TIGHT : LOW.editor);
      return Math.max(LOW[id], Math.min(HIGH[id], inner - rest));
    };
    type Phase = 'free' | 'near' | 'far' | 'both' | 'catch' | 'over';
    const first = now().rail;
    let phase: Phase = first[id]
      ? first.editor
        ? 'both'
        : 'near'
      : first.editor
        ? 'far'
        : 'free';
    let size = first[id] || phase === 'far' ? kept : base;
    /* Where the hand has to be to open or close. The two never touch, so an edge cannot flicker. */
    let openNear = RAIL + 48;
    let shutNear = RAIL + 14;
    let openFar = base - BACK;
    let shutFar = base - 10;
    let openOver = 0;
    /* Opened by this hand, a column stands at its old width until the hand has come to it. */
    let below = true;
    held.current = id;
    setDrag(id);
    const spring = calm ? { duration: 0 } : snap;
    const pull = (value: number, which: ColId = id) => {
      const inside = cols.current[which]
        ?.firstElementChild as HTMLElement | null;
      if (inside) inside.style.opacity = value ? String(1 - value * 0.5) : '';
      line.toggleAttribute('data-ready', value > 0.45);
    };
    const still = () => {
      for (const which of ['plan', 'meals', 'editor'] as const) pull(0, which);
    };
    const open = (which: ColId) => {
      still();
      lab.fold(which, false);
      const { rail, widths } = now();
      size = rail.editor
        ? widths[id]
        : Math.min(Math.max(kept, LOW[id]), most());
      below = which === id;
      animate(wide[id], size, spring);
      phase = 'catch';
    };
    const shut = (which: ColId) => {
      still();
      const top = most();
      if (which === 'editor') {
        /* The one that is being pulled takes the room; the other side keeps the width it has. */
        const other = now().widths[far];
        keep({
          ...lab.get().sizes,
          wide: id === 'plan' ? inner - RAIL - other : other,
        });
      }
      lab.fold(which, true);
      if (which === id) {
        openNear = LOW[id] - PULL + BACK;
        shutNear = LOW[id] - PULL;
        phase = 'near';
      } else {
        shutFar = top + PULL + 20;
        openFar = shutFar - BACK;
        phase = 'far';
        animate(wide[id], now().widths[id], spring);
      }
    };
    /* The two sides with the editor's rail between them. */
    const both = (value: number) => {
      wide[id].stop();
      wide[far].stop();
      wide[id].set(value);
      wide[far].set(inner - RAIL - value);
      size = value;
    };

    const move = (at: PointerEvent) => {
      const raw = base + (at.clientX - from) * way;
      if (phase === 'near') {
        if (raw >= openNear) open(id);
        return;
      }
      if (phase === 'both') {
        if (raw >= openNear) open(id);
        else if (raw <= base - 30) open('editor');
        return;
      }
      if (phase === 'over') {
        if (raw > openOver) return;
        lab.fold(far, false);
        phase = 'far';
      }
      if (phase === 'far') {
        if (raw <= openFar) return open('editor');
        const { rail, widths } = now();
        if (raw > widths[id] && !rail[far]) {
          /* Pushing: the rail goes with the hand, and the other side gives until it can only fold. */
          const top = inner - RAIL - LOW[far];
          const past = raw - top;
          line.toggleAttribute('data-ready', false);
          if (past <= 0) return both(raw);
          if (past < PULL) {
            both(top + resist(past) * 0.6);
            return pull(past / PULL, far);
          }
          still();
          openOver = raw - BACK;
          lab.fold(far, true);
          animate(wide[id], now().widths[id], spring);
          phase = 'over';
          return;
        }
        /* It answers from the first pixel: the folded column leans out a little before it opens. */
        const past = Math.max(0, openFar + BACK - raw);
        if (!wide[id].isAnimating()) wide[id].set(widths[id] - resist(past));
        line.toggleAttribute('data-ready', past > BACK * 0.45);
        return;
      }
      if (phase === 'catch') {
        if (below) {
          if (raw < shutNear) return shut(id);
          if (raw < size - 12) return;
        } else {
          if (raw >= shutFar) return shut('editor');
          if (raw > size + 12) return;
        }
        for (const each of ['plan', 'meals', 'editor'] as const)
          hold(each, null);
        /* From here the divider is under the hand again. */
        phase = 'free';
        if (now().rail.editor) {
          openFar = raw - BACK;
          phase = 'far';
          return;
        }
      }
      const top = most();
      if (raw < LOW[id]) {
        const past = LOW[id] - raw;
        if (past >= PULL) return shut(id);
        wide[id].set(LOW[id] - resist(past));
        pull(past / PULL);
        return;
      }
      if (raw > top) {
        /* The other way: the editor gives until it is as small as it can be, then it folds too. */
        const past = raw - top;
        if (past >= PULL + 20) return shut('editor');
        wide[id].set(top + resist(past) * 0.6);
        pull(0);
        pull(past / (PULL + 20), 'editor');
        return;
      }
      still();
      size = raw;
      if (wide[id].isAnimating()) animate(wide[id], raw, follow);
      else wide[id].set(raw);
    };
    const finish = () => {
      line.removeEventListener('pointermove', move);
      line.removeEventListener('pointerup', finish);
      line.removeEventListener('pointercancel', finish);
      held.current = null;
      setDrag(null);
      still();
      const { rail } = now();
      /* A width is remembered only when it was chosen: a column that filled the room of a folded one keeps its own. */
      if (!rail[id] && !rail.editor) {
        const chosen = Math.round(Math.min(Math.max(size, LOW[id]), HIGH[id]));
        keep({ ...lab.get().sizes, [id]: chosen });
      } else if (rail.editor && !rail.plan && !rail.meals) {
        const plan = Math.round(
          Math.min(
            Math.max(wide.plan.get(), LOW.plan),
            inner - RAIL - LOW.meals,
          ),
        );
        if (phase === 'far' && !wide[id].isAnimating())
          keep({ ...lab.get().sizes, wide: plan });
      }
      const end = now().widths;
      for (const each of ['plan', 'meals'] as const)
        if (Math.abs(wide[each].get() - end[each]) > 0.5)
          animate(wide[each], end[each], calm ? { duration: 0 } : travel);
    };
    line.addEventListener('pointermove', move);
    line.addEventListener('pointerup', finish);
    line.addEventListener('pointercancel', finish);
  };

  const names: Record<ColId, string> = {
    plan: t('العميل والحاسبة', 'Client and calculator'),
    meals: t('اليوم', 'The day'),
    editor: t('المحرر', 'Editor'),
  };
  const divider = (id: Side) => {
    const off = shape.rail[id];
    return (
      <div
        className="nx-divide"
        role="separator"
        aria-orientation="vertical"
        aria-label={t(`عرض عمود ${names[id]}`, `Width of ${names[id]}`)}
        aria-valuenow={shape.widths[id]}
        aria-valuemin={RAIL}
        aria-valuemax={HIGH[id]}
        aria-valuetext={off ? t('مطوي', 'Folded') : undefined}
        tabIndex={0}
        data-held={drag === id || undefined}
        /* Which way there is something to open. */
        data-opens={off ? 'out' : shape.rail.editor ? 'in' : undefined}
        onPointerDown={start(id)}
        onDoubleClick={() => {
          if (off) lab.fold(id, false);
          else keep({ ...sizes, [shape.rail.editor ? 'wide' : id]: null });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            lab.fold(id, !off);
            return;
          }
          const by =
            event.key === 'ArrowRight'
              ? 16
              : event.key === 'ArrowLeft'
                ? -16
                : 0;
          if (!by) return;
          event.preventDefault();
          event.stopPropagation();
          const more = (locale === 'ar' ? -by : by) * (id === 'plan' ? -1 : 1);
          /* An arrow towards a folded column opens it, like the pull does. */
          if (more > 0 && off) return lab.fold(id, false);
          if (more < 0 && shape.rail.editor) return lab.fold('editor', false);
          if (off) return;
          if (shape.rail.editor)
            return keep({
              ...sizes,
              wide: shape.widths.plan + (id === 'plan' ? more : -more),
            });
          keep({
            ...sizes,
            [id]: Math.min(
              HIGH[id],
              Math.max(LOW[id], shape.widths[id] + more),
            ),
          });
        }}
      >
        <i aria-hidden>
          <GripVertical size={14} strokeWidth={2.4} />
        </i>
      </div>
    );
  };
  const column = (id: ColId, body: ReactNode) => (
    <section
      ref={(node) => {
        cols.current[id] = node;
      }}
      className="nx-col"
      style={id === 'editor' ? undefined : { inlineSize: first[id] }}
      data-col={id}
      data-rail={shape.rail[id] || undefined}
      aria-label={names[id]}
    >
      <div className="nx-col-in" inert={shape.rail[id]}>
        {body}
      </div>
      <div className="nx-col-rail" inert={!shape.rail[id]}>
        {rails[id]}
      </div>
    </section>
  );

  return (
    <div
      ref={box}
      className="nx-frame"
      data-drag={drag ?? undefined}
      data-lent={shape.lent || undefined}
      data-join={!shape.rail.editor || undefined}
    >
      {column('meals', meals)}
      {divider('meals')}
      {column('editor', editor)}
      {divider('plan')}
      {column('plan', plan)}
    </div>
  );
}

/* The same signs as the Exercise Lab: a panel on its own side of the desk. The editor stands between two. */
const SIGN = {
  meals: {
    en: { fold: PanelLeftClose, open: PanelLeftOpen },
    ar: { fold: PanelRightClose, open: PanelRightOpen },
  },
  plan: {
    en: { fold: PanelRightClose, open: PanelRightOpen },
    ar: { fold: PanelLeftClose, open: PanelLeftOpen },
  },
  editor: {
    en: { fold: SquareSplitHorizontal, open: SquareSplitHorizontal },
    ar: { fold: SquareSplitHorizontal, open: SquareSplitHorizontal },
  },
} as const;

/**
 * A folded column. All of it opens the column; the marks inside do their own work without opening it first.
 */
export function RailShell({
  id,
  label,
  children,
}: {
  id: ColId;
  label: string;
  children?: ReactNode;
}) {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const Way = SIGN[id][locale === 'ar' ? 'ar' : 'en'].open;
  return (
    <div
      className="nx-rail"
      data-of={id}
      onClick={(event) => {
        if (
          !(event.target as Element).closest('button, input, a, [role="menu"]')
        )
          lab.fold(id, false);
      }}
    >
      <IconButton
        className="nx-rail-open"
        label={t(`افتح ${label}`, `Open ${label}`)}
        side={(id === 'plan') === (locale === 'ar') ? 'right' : 'left'}
        aria-expanded={false}
        onClick={() => lab.fold(id, false)}
      >
        <Way size={17} aria-hidden />
      </IconButton>
      {children && <div className="nx-rail-tools">{children}</div>}
    </div>
  );
}

/** The small button that folds a column on purpose, for hands that do not drag. */
export function FoldButton({
  id,
  className,
}: {
  id: ColId;
  className?: string;
}) {
  const lab = useLabStore();
  const t = useT();
  const last = useLab((s) => {
    const others = (['plan', 'meals', 'editor'] as const).filter(
      (other) => other !== id,
    );
    return others.every((other) => s.shape[other]);
  });
  if (last) return null;
  const Way = SIGN[id][lab.get().init.locale === 'ar' ? 'ar' : 'en'].fold;
  const name = {
    plan: t('العميل والحاسبة', 'the client and calculator'),
    meals: t('اليوم', 'the day'),
    editor: t('المحرر', 'the editor'),
  }[id];
  return (
    <IconButton
      label={t(`اطوي ${name}`, `Fold ${name}`)}
      className={cx('nx-foldbtn', className)}
      onClick={() => lab.fold(id, true)}
    >
      <Way size={16} />
    </IconButton>
  );
}
