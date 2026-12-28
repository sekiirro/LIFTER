'use client';

/** A number that is its own control: drag it sideways, step it with the arrows, or press it and type. */
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { still } from './ui';

export function Num({
  value,
  none = '',
  label,
  min = 0,
  max,
  step = 1,
  decimals = 0,
  per = 2,
  bad,
  before,
  after,
  onChange: tell,
  auto,
  live,
}: {
  /** null: there is no number yet, and `none` says why. */ value:
    number | null;
  none?: string;
  label: string;
  min?: number;
  max: number;
  step?: number;
  decimals?: number;
  /** Pixels for one step of the hand. */ per?: number;
  bad?: boolean;
  before?: string;
  after?: string;
  onChange: (v: number) => void;
  auto?: boolean;
  /** Something else is being pulled to set it, so it follows at once. */ live?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const own = useRef<number | null>(value);
  const onChange = (v: number) => {
    own.current = v;
    tell(v);
  };
  const [typed, setTyped] = useState<string | null>(null);
  const drag = useRef<{ x: number; v: number; on: boolean } | null>(null);
  const from0 = value ?? min;
  const [scrub, setScrub] = useState(false);
  const fit = (v: number) => Math.min(max, Math.max(min, +v.toFixed(decimals)));
  const say = (v: number) =>
    v.toLocaleString('en-US', { maximumFractionDigits: decimals });
  const shown = typed ?? (value === null ? '' : say(value));
  /* When it is set from somewhere else it counts its way there, so it is seen to be the same number. */
  const last = useRef(value);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = value;
    const el = input.current;
    if (
      !el ||
      live ||
      from === null ||
      value === null ||
      own.current === value ||
      Math.abs(from - value) < step * 3 ||
      document.activeElement === el ||
      still()
    ) {
      own.current = value;
      return;
    }
    own.current = value;
    const put = (v: number) => {
      el.value = say(v);
      el.parentElement!.dataset.v = el.value;
    };
    let start = 0;
    let id = 0;
    const tick = (t: number) => {
      start ||= t;
      const k = Math.min(1, Math.max(0, (t - start) / 380));
      put(
        k === 1
          ? value
          : Math.round((from + (value - from) * (1 - (1 - k) ** 3)) / step) *
              step,
      );
      if (k < 1) id = requestAnimationFrame(tick);
    };
    put(from);
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      put(value);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the number itself becomes another one
  }, [value]);
  const down = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.button || document.activeElement === input.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, v: from0, on: false };
  };
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d) return;
    /* Further along the light is more, in both languages. */
    const dx =
      (e.clientX - d.x) *
      (getComputedStyle(e.currentTarget.parentElement!).direction === 'rtl'
        ? -1
        : 1);
    if (!d.on && Math.abs(dx) < 4) return;
    d.on = true;
    setScrub(true);
    onChange(fit(d.v + Math.round(dx / per) * step * (e.shiftKey ? 10 : 1)));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    setScrub(false);
    if (d && !d.on) {
      input.current?.focus();
      input.current?.select();
    }
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const by = {
      ArrowUp: step,
      ArrowDown: -step,
      PageUp: step * 10,
      PageDown: -step * 10,
    }[e.key];
    if (by) {
      e.preventDefault();
      e.stopPropagation();
      setTyped(null);
      onChange(
        fit(from0 + by * (e.shiftKey && !e.key.startsWith('Page') ? 10 : 1)),
      );
    }
    /* Escape leaves the number, not the page it is on. */
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };
  return (
    <span
      className="dl-num"
      dir="ltr"
      data-scrub={scrub || undefined}
      data-bad={bad || undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {before ? <i>{before}</i> : null}
      <span data-v={shown || none || '0'}>
        <input
          ref={input}
          autoFocus={auto}
          inputMode={decimals ? 'decimal' : 'numeric'}
          role="spinbutton"
          aria-label={label}
          placeholder={none}
          aria-valuenow={value ?? undefined}
          aria-valuetext={value === null ? none : undefined}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-invalid={bad || undefined}
          value={shown}
          onChange={(e) => {
            const t = e.target.value
              .replace(decimals ? /[^\d.]/g : /\D/g, '')
              .slice(0, String(max).length + (decimals ? decimals + 1 : 0));
            setTyped(t);
            const v = Number(t);
            /* The number is kept as it is typed. What is too low is shown as too low, never changed behind the hand. */
            if (t && Number.isFinite(v))
              onChange(Math.min(max, +v.toFixed(decimals)));
          }}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setTyped(null)}
          onKeyDown={keys}
        />
      </span>
      {after ? <i>{after}</i> : null}
    </span>
  );
}
