'use client';

/** Editing one payment: its amount and its day. */
import { play, stop } from './motion';
import { Minus, Plus } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type PointerEvent } from 'react';
import {
  Money,
  moneyIn,
  parseAmount,
  useAmount,
  useDays,
  useWords,
  type Draft,
} from './logic';
import { css } from './parts';

/** Type it, step it with the arrows, or drag across the number. */
export function Amount({
  n,
  value,
  currency,
  step,
  max,
  fixed,
  draft,
}: {
  n: number;
  value: bigint;
  currency: string;
  step: bigint;
  max: bigint;
  fixed: boolean;
  draft: Draft;
}) {
  const { t } = useWords();
  const input = useRef<HTMLInputElement>(null);
  const onChange = (to: bigint) => draft.amount(n - 1, to);
  const { props, bad } = useAmount({
    value,
    currency,
    max,
    step,
    onChange,
    onHold: draft.hold,
    onLetGo: draft.letGo,
    onUndo: draft.undo,
  });
  const why = useId();
  const drag = useRef<{ x: number; from: bigint; on: boolean } | null>(null);
  const mine = useRef(false);

  /* An amount that moved because another one did says so with a brief change of ink. */
  const seen = useRef(value);
  useLayoutEffect(() => {
    if (seen.current === value) return;
    seen.current = value;
    const el = input.current;
    if (mine.current || !el || document.activeElement === el) return;
    stop(el);
    play(el, [{ color: 'var(--tint-text)' }, { color: 'var(--label)' }], {
      duration: 500,
      easing: 'ease-out',
    });
  }, [value]);

  if (fixed)
    return (
      <span className="lrs-amount">
        <Money minor={value} currency={currency} />
      </span>
    );
  const end = () => {
    const d = drag.current;
    drag.current = null;
    mine.current = false;
    if (d?.on) draft.letGo();
    if (d && !d.on) {
      input.current?.focus();
      input.current?.select();
    }
  };
  return (
    <label
      className="lrs-amount"
      onPointerDown={(e: PointerEvent<HTMLLabelElement>) => {
        if (document.activeElement === input.current || e.button) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, from: value, on: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        if (!d.on && Math.abs(dx) < 5) return;
        if (!d.on) draft.hold();
        d.on = true;
        mine.current = true;
        const to = d.from + BigInt(Math.round(dx / 5)) * step;
        onChange(to < 1n ? 1n : to > max ? max : to);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="sr-only">{t.amountOf(n)}</span>
      <input
        ref={input}
        {...props}
        aria-describedby={bad ? why : undefined}
        style={css({ '--ch': props.value.length })}
      />
      <small>{currency}</small>
      {bad && props.value ? (
        <em id={why} role="alert">
          {parseAmount(props.value, currency) === null
            ? t.notAmount
            : t.atMost(moneyIn(max, currency))}
        </em>
      ) : null}
    </label>
  );
}

export function Due({
  n,
  value,
  onChange,
}: {
  n: number;
  value: number;
  onChange: (to: number) => void;
}) {
  const { t } = useWords();
  const props = useDays({ value, onChange });
  return (
    <span className="lrs-due lrs-days">
      <button
        type="button"
        aria-label={t.fewerDays}
        onClick={() => onChange(value - 5)}
      >
        <Minus size={16} aria-hidden />
      </button>
      <input
        {...props}
        aria-label={t.daysOf(n)}
        style={css({ '--ch': props.value.length })}
      />
      <button
        type="button"
        aria-label={t.moreDays}
        onClick={() => onChange(value + 5)}
      >
        <Plus size={16} aria-hidden />
      </button>
      <span>{t.afterUnit(value)}</span>
    </span>
  );
}
