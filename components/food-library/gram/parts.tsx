'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { Tooltip } from 'radix-ui';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import { showGrams, showKcal } from '../../../lib/nutrition-lab/totals';
import { readAmount } from '../../../lib/nutrition-lab/text';
import { weighedOf, type LibraryFood } from '../../../lib/food-library/ask';
import {
  useFl,
  useLocale,
  useT,
  type Locale,
  type State,
  type T,
} from './store';

export const nameOf = (names: { ar: string; en: string }, locale: Locale) =>
  names[locale] || names.ar || names.en;
export const otherName = (
  names: { ar: string; en: string },
  locale: Locale,
) => {
  const other = locale === 'ar' ? names.en : names.ar;
  return other && other !== nameOf(names, locale) ? other : null;
};

/** Digits always read left to right, also inside Arabic. */
export const Num = ({ children }: { children: ReactNode }) => (
  <bdi dir="ltr" className="gm-num">
    {children}
  </bdi>
);
export const plainNumber = (value: string) => String(Number(value));

export function unitWord(
  food: LabFood,
  quantity: NutritionQuantity,
  locale: Locale,
) {
  const { unit } = quantity;
  if (unit.kind === 'basis')
    return locale === 'ar' ? (unit.value === 'g' ? 'جم' : 'مل') : unit.value;
  const serving = food.servings.find((one) => one.unitKey === unit.unitKey);
  // "3 large", not "3 1 large": the catalogue names some portions with their own one.
  return (serving ? nameOf(serving, locale) : unit.unitKey).replace(
    /^1\s+/,
    '',
  );
}
export const basisWord = (food: Pick<LabFood, 'basis'>, locale: Locale) =>
  locale === 'ar' ? (food.basis === 'g' ? 'جم' : 'مل') : food.basis;

const twoWay = (s: State) => s.twoWay;
/** "وزن مطبوخ" beside the amount it belongs to, wherever an amount is said. */
export function useWeighed(food: LabFood) {
  const families = useFl(twoWay);
  const t = useT();
  const words = weighedOf(food, families);
  return words ? t(...words) : null;
}

/** A portion in words, as a coach would write it in a message. */
export function sayPortion(
  food: LabFood,
  portion: { quantity: NutritionQuantity; basis: number },
  weighed: string | null,
  locale: Locale,
) {
  const amount = `${plainNumber(portion.quantity.value)} ${unitWord(food, portion.quantity, locale)}`;
  const weight =
    portion.quantity.unit.kind === 'serving'
      ? ` (${plainNumber(String(portion.basis))} ${basisWord(food, locale)})`
      : '';
  return `${amount}${weight}${weighed ? ` ${weighed}` : ''}`;
}
export const kcal = showKcal;
export const grams = showGrams;

export function Tip({
  text,
  keys,
  children,
  side = 'bottom',
}: {
  text: ReactNode;
  keys?: string;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  const locale = useLocale();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          className="gm gm-tip"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          side={side}
          sideOffset={6}
          collisionPadding={12}
        >
          {text}
          {keys && <kbd dir="ltr">{keys}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Btn({
  kind = 'soft',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'main' | 'soft' | 'bare' | 'icon' | 'danger';
}) {
  return (
    <button
      type="button"
      className={`gm-btn ${className}`}
      data-kind={kind}
      {...rest}
    />
  );
}

/** The estimate mark: said in words where there is room for them. */
export const isEstimate = (food: LibraryFood) => food.trust === 'estimated';

/* ---- A number that is typed or pulled ---------------------------------------------------------- */

const canvas =
  typeof document === 'undefined' ? null : document.createElement('canvas');
/**
 * One number in its place: press it and type, use the arrows, or pull it sideways. What is typed is taken as it is
 * typed, and an unfinished number changes nothing.
 */
export function Figure({
  value,
  show,
  onValue,
  onStep,
  onHold,
  onEnter,
  label,
  className = '',
  pullStep,
  ...rest
}: {
  value: number;
  /** How it is written when nobody is typing. */
  show?: string;
  onValue: (value: number, how: 'type' | 'pull') => void;
  onStep: (by: 1 | -1, big: boolean) => void;
  onHold?: (held: boolean) => void;
  onEnter?: () => void;
  label: string;
  className?: string;
  /** What one step of a pull is worth. Eight pixels are one step. */
  pullStep: number;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'className'
>) {
  const [typed, setTyped] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const text = typed ?? show ?? String(value);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const el = input.current;
    const ctx = canvas?.getContext('2d');
    if (!el || !ctx) return;
    const measure = () => {
      const style = getComputedStyle(el);
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const spacing = Number.parseFloat(style.letterSpacing) || 0;
      setWidth(
        Math.ceil(ctx.measureText(text || '0').width + spacing * text.length) +
          6,
      );
    };
    measure();
    let alive = true;
    void document.fonts?.ready.then(() => alive && measure());
    return () => {
      alive = false;
    };
  }, [text]);

  const pull = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  return (
    <input
      ref={input}
      {...rest}
      className={`gm-figure ${className}`}
      style={{ width }}
      dir="ltr"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint="done"
      role="spinbutton"
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={show ?? String(value)}
      value={text}
      data-typing={typed !== null || undefined}
      data-long={text.length > 3 || undefined}
      onFocus={(event) => {
        event.currentTarget.select();
        rest.onFocus?.(event);
      }}
      onChange={(event) => {
        const next = event.target.value;
        setTyped(next);
        const number = readAmount(next);
        if (number !== null) onValue(number, 'type');
      }}
      onBlur={() => setTyped(null)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          setTyped(null);
          onStep(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          setTyped(null);
          onEnter?.();
          event.currentTarget.blur();
        }
        rest.onKeyDown?.(event);
      }}
      onPointerDown={(event) => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        if (document.activeElement === event.currentTarget) return;
        pull.current = { x: event.clientX, from: value, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
        // Focus waits for the release: a pull must not select the text.
        event.preventDefault();
      }}
      onPointerMove={(event) => {
        const at = pull.current;
        if (!at) return;
        const far = event.clientX - at.x;
        if (!at.moved && Math.abs(far) < 4) return;
        if (!at.moved) {
          at.moved = true;
          onHold?.(true);
        }
        const next =
          Math.round((at.from + (far / 8) * pullStep) / pullStep) * pullStep;
        onValue(Number(Math.max(pullStep, next).toFixed(3)), 'pull');
      }}
      onPointerUp={(event) => {
        const at = pull.current;
        pull.current = null;
        if (!at) return;
        if (at.moved) onHold?.(false);
        else event.currentTarget.focus();
      }}
      onPointerCancel={() => {
        if (pull.current?.moved) onHold?.(false);
        pull.current = null;
      }}
    />
  );
}

/* ---- Small helpers ----------------------------------------------------------------------------- */

export function useSize<E extends HTMLElement>() {
  const ref = useRef<E>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const { clientWidth: width, clientHeight: height } = el;
      setSize((old) =>
        old.width === width && old.height === height ? old : { width, height },
      );
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, size] as const;
}

export function useMedia(query: string, start = false) {
  const [on, setOn] = useState(start);
  useEffect(() => {
    const media = matchMedia(query);
    const read = () => setOn(media.matches);
    read();
    media.addEventListener('change', read);
    return () => media.removeEventListener('change', read);
  }, [query]);
  return on;
}
/** Also a desk zoomed to 200%: too short for two scrolling columns. The same words stand in gram.css. */
export const PHONE =
  '(max-width: 859px), (max-width: 1023px) and (max-height: 599px)';

export function Field({
  label,
  hint,
  error,
  children,
  className = '',
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (ids: {
    id: string;
    describe: string | undefined;
    bad: true | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={`gm-field ${className}`} data-bad={error ? '' : undefined}>
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        describe: note ? `${id}-n` : undefined,
        bad: error ? true : undefined,
      })}
      {note && (
        <p id={`${id}-n`} className="gm-note">
          {note}
        </p>
      )}
    </div>
  );
}
export type { T };
