'use client';

/* The approved number controls, on their own so that pages outside the lab can use them without its store. */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  plainNumber,
  readAmount,
  wayOf,
} from '../../../../lib/nutrition-lab/text';
import { isTogether, travelNumber } from './together';

/* ---- Digits --------------------------------------------------------------------------------------- */

const STRIP = '0123456789'.split('');
/** What was typed, without its sign. An amount of food is never zero, but a target or a count can be. */
const figure = (text: string) => {
  const bare = text.replace(/^[+-]/, '');
  return /^0+(?:\.0*)?$/.test(plainNumber(bare)) ? 0 : readAmount(bare);
};
/** "−1,819" as a number, with whatever is written round it. */
const figureOf = (text: string) => {
  const [, before, digits, after] =
    /^([^\d]*)([\d,]+(?:\.\d+)?)([^\d]*)$/.exec(text) ?? [];
  return digits === undefined
    ? null
    : {
        before: before!,
        after: after!,
        n: Number(digits.replaceAll(',', '')),
        digits: digits.split('.')[1]?.length ?? 0,
      };
};
/**
 * A figure whose digits turn when it changes in front of someone. Each digit is one strip on its own transition, so a
 * new value halfway simply sends the strip somewhere else. Still on first sight.
 */
export function Roll({ children }: { children: string }) {
  const chars = [...children];
  const node = useRef<HTMLSpanElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const seen = useRef(children);
  /* Changing together with others it counts from one number to the other as a whole. Digits turning each on its own
     would pass through numbers that never were. */
  useLayoutEffect(() => {
    const from = figureOf(seen.current);
    const to = figureOf(children);
    seen.current = children;
    const box = node.current;
    const text = count.current;
    if (!box || !text || !from || !to || from.n === to.n || !isTogether())
      return;
    const digits = Math.max(from.digits, to.digits);
    const say = (n: number) =>
      `${to.before}${Number(n.toFixed(digits)).toLocaleString('en-US')}${to.after}`;
    box.dataset.counting = '';
    text.textContent = say(from.n);
    const stop = travelNumber(from.n, to.n, (now, done) => {
      text.textContent = say(now);
      if (done) delete box.dataset.counting;
    });
    return () => {
      stop();
      delete box.dataset.counting;
    };
  }, [children]);
  return (
    <span ref={node} className="nx-roll" dir="ltr">
      <span className="sr-only">{children}</span>
      <span ref={count} className="nx-roll-count" aria-hidden />
      {chars.map((c, i) => {
        /* Counted from the end, so ones stay ones when a digit is added in front. */
        const place = chars.length - i;
        return /\d/.test(c) ? (
          <span key={`d${place}`} className="nx-digit" aria-hidden>
            <span style={{ transform: `translateY(${Number(c) * -10}%)` }}>
              {STRIP.map((d) => (
                <i key={d}>{d}</i>
              ))}
            </span>
          </span>
        ) : (
          <span key={`c${place}`} aria-hidden>
            {c}
          </span>
        );
      })}
    </span>
  );
}

/* ---- Numbers that can be pulled -------------------------------------------------------------------- */

const tidy = (value: number, digits: number) => Number(value.toFixed(digits));
const minus = (text: string) => text.replace('-', '−');

/**
 * A number field that is also a handle. A press types, a sideways pull changes it, the arrow keys step it, and
 * Escape brings back what was there. The wheel does nothing on purpose: scrolling past must never change a plan.
 * Pulling goes the way the page reads, so in Arabic more is to the left, like every bar beside it.
 */
export function Scrub({
  value,
  onValue,
  label,
  step,
  fine,
  min = 0,
  max = 99999,
  digits = 0,
  pace = 4,
  unit,
  size,
  signed,
  leans = 1,
  grouped,
  allowEmpty,
  placeholder = '—',
  readOnly,
  onNext,
  onOdd,
  hint,
  onPull,
  className,
  order = 0,
  children,
}: {
  value: number | null;
  onValue: (value: number | null) => void;
  label: string;
  /** What one notch of pulling, or one arrow press, is worth. */
  step: number;
  /** With Shift held. */
  fine?: number;
  min?: number;
  max?: number;
  digits?: number;
  /** Pixels a finger travels for one notch. */
  pace?: number;
  unit?: ReactNode;
  size?: 'row' | 'cell' | 'tile' | 'hero';
  /** Shows + and −. A number typed without either keeps the way it had. */
  signed?: boolean;
  /** The way such a number goes when there was none. */
  leans?: -1 | 1;
  grouped?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
  readOnly?: boolean;
  onNext?: (back: boolean) => void;
  /** Given: a number that does not fit is not taken at all, not even rounded, and this hears what it was. Null: it fits again. */
  onOdd?: (typed: string | null) => void;
  /** The id of what says why it does not fit. */
  hint?: string;
  /** The hand has it, and has let go. */
  onPull?: (on: boolean) => void;
  className?: string;
  /** Its place among numbers that change together. */
  order?: number;
  children?: ReactNode;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pulling, setPulling] = useState(false);
  /* What stood here when the hand came. */
  const [stood, setStood] = useState(value);
  const first = useRef(value);
  const now = useRef(value);
  const touched = useRef(false);
  useEffect(() => {
    now.current = value;
  }, [value]);
  /* Chosen before the key that opened the field is written, so a digit typed on a food replaces its amount.
     The text is redrawn without its commas on the way in, and that would drop the choice made on focus. */
  useLayoutEffect(() => {
    if (editing && !touched.current) field.current?.select();
  }, [editing]);

  const text = (n: number | null) => {
    if (n === null) return '';
    const whole = grouped
      ? Math.abs(n).toLocaleString('en-US', {
          minimumFractionDigits: 0,
          maximumFractionDigits: digits,
        })
      : String(tidy(Math.abs(n), digits));
    return `${n < 0 ? '−' : signed && n > 0 ? '+' : ''}${whole}`;
  };
  /* Set by something else, a way back or a suggestion, it travels there. Under the hand it is simply there. */
  const drawn = useRef(value);
  const say = useRef(text);
  const turn = useRef(order);
  useLayoutEffect(() => {
    say.current = text;
    turn.current = order;
  });
  useLayoutEffect(() => {
    const from = drawn.current;
    const node = field.current;
    if (from === value) return;
    /* A field in use belongs to the hand: nothing travels in it. */
    const inUse = document.activeElement === node;
    if (!node || inUse || from === null || value === null || !isTogether()) {
      drawn.current = value;
      if (node && !inUse) node.value = say.current(value);
      return;
    }
    /* Between two whole numbers it passes through whole numbers. */
    const fine = from % 1 || value % 1 ? Math.min(1, digits) : 0;
    const round = (n: number) => Number(n.toFixed(fine));
    node.value = say.current(from);
    return travelNumber(
      from,
      value,
      (at, done) => {
        drawn.current = done ? value : at;
        if (document.activeElement !== node)
          node.value = say.current(done ? value : round(at));
      },
      { wait: 40 + Math.min(turn.current, 9) * 22 },
    );
  }, [value, digits]);

  const put = (next: number) => {
    const clean = tidy(Math.min(max, Math.max(min, next)), digits);
    onOdd?.(null);
    if (clean === now.current) return false;
    now.current = clean;
    onValue(clean);
    return true;
  };
  /* The first notch lands on a round number, then it goes evenly from there. */
  const notch = (from: number, by: number, unitStep: number) => {
    if (!by) return from;
    const at = from / unitStep;
    const base = by > 0 ? Math.floor(at + 1e-6) : Math.ceil(at - 1e-6);
    return (base + by) * unitStep;
  };

  const shown =
    typed ??
    (editing && value !== null
      ? minus(String(tidy(value, digits)))
      : text(value));

  const down = (event: React.PointerEvent<HTMLElement>) => {
    /* Reached by Enter and nothing typed yet: the hand may still take it. */
    if (event.button || readOnly || (editing && !(onOdd && !touched.current)))
      return;
    const node = box.current;
    if (!node) return;
    const touch = event.pointerType !== 'mouse';
    /* A mouse press would put the caret in at once; it goes in on release, if nothing was pulled. */
    if (!touch) event.preventDefault();
    const { pointerId } = event;
    const start = { x: event.clientX, y: event.clientY };
    const way = getComputedStyle(node).direction === 'rtl' ? -1 : 1;
    const from = value ?? 0;
    let live = false;
    let zero = start.x;
    let notches = 0;
    let slow = false;
    let base = from;

    const move = (at: PointerEvent) => {
      if (at.pointerId !== pointerId) return;
      const dx = at.clientX - start.x;
      const dy = at.clientY - start.y;
      if (!live) {
        if (touch && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx))
          return stop();
        if (Math.abs(dx) < (touch ? 9 : 4)) return;
        live = true;
        zero = at.clientX;
        slow = at.shiftKey;
        node.setPointerCapture(pointerId);
        /* The pointer belongs to this number now, so its own cursor holds wherever the hand goes. A mark on the whole
           page would make every row work out its style again. */
        first.current = value;
        setPulling(true);
        onPull?.(true);
      }
      at.preventDefault();
      if (at.shiftKey !== slow) {
        slow = at.shiftKey;
        zero = at.clientX;
        base = now.current ?? 0;
        notches = 0;
      }
      const far = (at.clientX - zero) * way;
      const by = Math.trunc(far / pace);
      node.style.setProperty('--pull', `${at.clientX - start.x}px`);
      if (by === notches) return;
      notches = by;
      const goal = notch(base, by, slow ? (fine ?? step / 5) : step);
      /* At an end the hand may go on; coming back answers at once. */
      if (goal > max || goal < min) {
        zero = at.clientX;
        base = goal > max ? max : min;
        notches = 0;
      }
      put(goal);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape, true);
      if (!live) return;
      node.style.removeProperty('--pull');
      setPulling(false);
      onPull?.(false);
      // The press that ends a pull is not a press on the field.
      const swallow = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      node.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(
        () => node.removeEventListener('click', swallow, true),
        0,
      );
    };
    const up = (at: PointerEvent) => {
      if (at.pointerId !== pointerId) return;
      const pulled = live;
      stop();
      /* What Escape goes back to from here on, in a field that was in use all along. */
      if (pulled) first.current = now.current;
      if (!pulled && !touch) field.current?.focus();
    };
    const cancel = () => {
      stop();
    };
    const escape = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !live) return;
      key.preventDefault();
      key.stopPropagation();
      if (first.current !== null || allowEmpty) onValue(first.current);
      now.current = first.current;
      stop();
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
  };

  const way = (text: string) =>
    signed
      ? wayOf(text, onOdd ? null : stood, leans)
      : text.startsWith('-')
        ? -1
        : 1;
  const outside = (plain: string) => {
    const amount = figure(plain);
    if (amount === null) return true;
    const n = way(plain) * amount;
    const parts = plainNumber(plain.replace(/^[+-]/, '')).split('.')[1];
    return n < min || n > max || (parts?.length ?? 0) > digits;
  };
  const type = (raw: string) => {
    touched.current = true;
    setTyped(raw);
    const plain = raw.replace('−', '-').trim();
    if (!plain) {
      onOdd?.(null);
      if (allowEmpty && value !== null) onValue(null);
      return;
    }
    /* A sign or a point alone is a number on its way. */
    if (onOdd && !/^[+-]?\.?$/.test(plain)) {
      const odd = outside(plain);
      onOdd(odd ? raw.trim() : null);
      if (odd) {
        now.current = first.current;
        if (first.current !== value && (first.current !== null || allowEmpty))
          onValue(first.current);
        return;
      }
    }
    const amount = figure(plain);
    if (amount === null) return;
    const n = amount && way(plain) * amount;
    if (n < min || n > max) return;
    now.current = n;
    if (n !== value) onValue(n);
  };
  const said = typed?.replace('−', '-').trim();
  const read = said ? figure(said) : 0;
  const bad =
    Boolean(said) &&
    ((onOdd && !/^[+-]?\.?$/.test(said!) && outside(said!)) ||
      read === null ||
      way(said!) * read < min ||
      way(said!) * read > max);

  return (
    <span
      ref={box}
      className={className ? `nx-scrub ${className}` : 'nx-scrub'}
      data-size={size}
      data-pulling={pulling || undefined}
      data-editing={editing || undefined}
      data-empty={value === null || undefined}
      data-still={readOnly || undefined}
      onPointerDown={down}
    >
      <span className="nx-scrub-in">
        <input
          ref={field}
          className="nx-num"
          type="text"
          dir="ltr"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint={onNext ? 'next' : 'done'}
          role="spinbutton"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value ?? undefined}
          aria-invalid={bad || undefined}
          aria-describedby={hint}
          placeholder={placeholder}
          readOnly={readOnly}
          size={Math.max(1, (shown || placeholder).length)}
          style={{ '--ch': (shown || placeholder).length } as object}
          value={shown}
          onFocus={(event) => {
            first.current = value;
            touched.current = false;
            setStood(value);
            setEditing(true);
            const node = event.currentTarget;
            node.select();
            // The end of a press puts the caret back, so it is chosen once more, unless typing has begun.
            requestAnimationFrame(() => {
              if (!touched.current && document.activeElement === node)
                node.select();
            });
          }}
          onBlur={() => {
            setTyped(null);
            setEditing(false);
          }}
          /* While typing, the right button belongs to the text: cut, copy, paste. */
          onContextMenu={(event) => editing && event.stopPropagation()}
          onChange={(event) => type(event.currentTarget.value)}
          onKeyDown={(event) => {
            touched.current = true;
            const by =
              event.key === 'ArrowUp'
                ? 1
                : event.key === 'ArrowDown'
                  ? -1
                  : event.key === 'PageUp'
                    ? 10
                    : event.key === 'PageDown'
                      ? -10
                      : 0;
            if (by && !event.altKey && !event.ctrlKey && !event.metaKey) {
              event.preventDefault();
              setTyped(null);
              put(
                notch(
                  now.current ?? 0,
                  by,
                  event.shiftKey ? (fine ?? step / 5) : step,
                ),
              );
            } else if (event.key === 'Enter') {
              event.preventDefault();
              if (onNext) onNext(event.shiftKey);
              else event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              event.stopPropagation();
              if (first.current !== value) onValue(first.current);
              setTyped(null);
              event.currentTarget.blur();
              event.currentTarget.closest<HTMLElement>('[data-row]')?.focus();
            }
          }}
        />
        {unit && <small>{unit}</small>}
        <i className="nx-scrub-rule" aria-hidden />
      </span>
      {children}
    </span>
  );
}
