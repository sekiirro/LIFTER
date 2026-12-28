'use client';

/** A number that is its own control, as in the approved Labs: pull it sideways, step it with the arrows, or press it and type. */
import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useSay } from './ui';

const SLOP = 5;
/** Further along the reading direction is more, in both languages. It never saves anything: it only fills in the number. */
export function usePull({
  now,
  start,
  step,
  min,
  max,
  per,
  onChange,
  onHold,
}: {
  now: number | null;
  start: number;
  step: number;
  min: number;
  max: number;
  /** Pixels of the hand for one step. */ per: number;
  onChange: (n: number) => void;
  onHold?: (on: boolean) => void;
}) {
  const at = useRef<{ x: number; y: number; v: number; on: boolean } | null>(
    null,
  );
  const [pulling, setPulling] = useState(false);
  const fit = (v: number) =>
    Math.min(max, Math.max(min, Math.round(v / step) * step));
  const by = (n: number) => onChange(fit((now ?? start) + n * step));
  return {
    pulling,
    by,
    hand: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button) return;
        const field = e.currentTarget.querySelector('input');
        /* While it is being typed in, the pointer belongs to the text until it clearly moves sideways. */
        if (document.activeElement !== field) e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        at.current = { x: e.clientX, y: e.clientY, v: now ?? start, on: false };
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const d = at.current;
        if (!d) return;
        const dx =
          (e.clientX - d.x) *
          (getComputedStyle(e.currentTarget.parentElement!).direction === 'rtl'
            ? -1
            : 1);
        if (!d.on) {
          if (Math.abs(dx) < SLOP) return;
          d.on = true;
          (document.activeElement as HTMLElement | null)?.blur?.();
          setPulling(true);
          onHold?.(true);
        }
        onChange(
          fit(d.v + Math.round(dx / per) * step * (e.shiftKey ? 10 : 1)),
        );
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const d = at.current;
        at.current = null;
        setPulling(false);
        if (d?.on) return onHold?.(false);
        const field = e.currentTarget.querySelector('input');
        if (d && field && document.activeElement !== field) {
          field.focus();
          field.select();
        }
      },
      onPointerCancel: () => {
        if (at.current?.on) onHold?.(false);
        at.current = null;
        setPulling(false);
      },
    },
    onKeyDown: (e: KeyboardEvent) => {
      const n = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (!n || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      by(n * (e.shiftKey && !e.key.startsWith('Page') ? 10 : 1));
    },
  };
}

/** The number itself. What is typed stays exactly as typed; what is pulled lands on whole steps. */
export function Scrub({
  name,
  label,
  value,
  onText,
  now,
  start,
  step,
  min = 0,
  max,
  per = 4,
  onNumber,
  onHold,
  wrong,
  note,
  after,
  empty,
}: {
  name: string;
  label: string;
  value: string;
  onText: (v: string) => void;
  now: number | null;
  /** Where the hand starts when there is no number yet. */
  start: number;
  step: number;
  min?: number;
  max: number;
  per?: number;
  onNumber: (n: number) => void;
  onHold?: (on: boolean) => void;
  wrong?: boolean;
  /** The id of the line that says what is wrong. */
  note?: string;
  after?: ReactNode;
  empty?: string;
}) {
  const { t } = useSay();
  const pull = usePull({
    now,
    start,
    step,
    min,
    max,
    per,
    onChange: onNumber,
    onHold,
  });
  return (
    <span
      className="pk-scrub"
      dir="ltr"
      data-pulling={pull.pulling || undefined}
      data-wrong={wrong || undefined}
      data-empty={value ? undefined : ''}
      title={pull.pulling ? undefined : t.pullHint}
      {...pull.hand}
    >
      <input
        data-field={name}
        aria-label={label}
        aria-invalid={wrong || undefined}
        aria-describedby={note}
        inputMode="decimal"
        autoComplete="off"
        placeholder={empty}
        value={value}
        style={{
          ['--len' as string]: Math.max(value.length, empty?.length ?? 0, 1),
        }}
        onChange={(e) => onText(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          pull.onKeyDown(e);
          /* After a step the whole number is chosen again, so typing replaces it. */
          const field = e.currentTarget;
          if (e.defaultPrevented)
            requestAnimationFrame(
              () => document.activeElement === field && field.select(),
            );
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      {after}
      <i aria-hidden>
        <b />
        <b />
      </i>
    </span>
  );
}
