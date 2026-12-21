'use client';

/**
 * Genuine source port of 21st.dev Segmented Control by @sarmaasis (Caliper UI)
 * https://21st.dev/@sarmaasis/components/segmented-control (id 48278)
 *
 * Preserved original mechanics:
 *   - ResizeObserver measuring active `[aria-checked="true"]` button rect
 *   - Sliding plate indicator (`transform: translate(left, top)`) with
 *     `caliper-plate-stretch` keyframe animation when switching values
 *   - Keyboard roving focus (ArrowLeft/Right/Up/Down, Home, End)
 *
 * LIFTER adaptations:
 *   - Uses Apple/S91 semantic tokens and RTL-aware arrow direction
 *   - Strictly neutral unanswered state (indicator hidden until `value` matches)
 *   - Replaces earlier @ddoemonn substitution
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './IntakeControls.module.css';

export function SegmentedChoice({
  label,
  choices,
  optionLabels,
  value,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  value: string | undefined;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [initialValue] = useState(value);
  const [hasMoved, setHasMoved] = useState(false);
  const [indicator, setIndicator] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useLayoutEffect(() => {
    const element = group.current;
    if (!element) return;
    const measure = () => {
      const active = element.querySelector<HTMLElement>(
        '[aria-checked="true"]',
      );
      setIndicator(
        active
          ? {
              left: active.offsetLeft,
              top: active.offsetTop,
              width: active.offsetWidth,
              height: active.offsetHeight,
            }
          : null,
      );
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    element
      .querySelectorAll('[role="radio"]')
      .forEach((item) => resize.observe(item));
    return () => resize.disconnect();
  }, [value, choices, locale]);

  function selectValue(next: string) {
    if (disabled) return;
    if (value !== undefined && value !== next) setHasMoved(true);
    else if (value !== initialValue) setHasMoved(true);
    onChange(next);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || choices.length === 0) return;
    const isRtl = locale === 'ar';
    const currentIndex = value ? choices.indexOf(value) : -1;
    let next = -1;
    if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = choices.length - 1;
    } else if (event.key === 'ArrowDown') {
      next = currentIndex < 0 ? 0 : (currentIndex + 1) % choices.length;
    } else if (event.key === 'ArrowUp') {
      next =
        currentIndex < 0
          ? choices.length - 1
          : (currentIndex - 1 + choices.length) % choices.length;
    } else if (event.key === 'ArrowRight') {
      const step = isRtl ? -1 : 1;
      next =
        currentIndex < 0
          ? 0
          : (currentIndex + step + choices.length) % choices.length;
    } else if (event.key === 'ArrowLeft') {
      const step = isRtl ? 1 : -1;
      next =
        currentIndex < 0
          ? choices.length - 1
          : (currentIndex + step + choices.length) % choices.length;
    }
    if (next < 0) return;
    event.preventDefault();
    const nextChoice = choices[next];
    if (nextChoice === undefined) return;
    selectValue(nextChoice);
    group.current
      ?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
      [next]?.focus();
  }

  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      data-slot="segmented"
      data-control="segmented-choice"
      data-source="sarmaasis/segmented-control"
      data-answered={value !== undefined ? 'true' : 'false'}
      onKeyDown={move}
      className={styles.sarmaSegRoot}
    >
      {indicator ? (
        <span
          aria-hidden="true"
          data-slot="segmented-indicator"
          className={styles.sarmaSegIndicator}
          style={{
            width: indicator.width,
            height: indicator.height,
            transform: `translate(${indicator.left}px, ${indicator.top}px)`,
          }}
        >
          <span
            key={value}
            data-slot="segmented-plate"
            data-moved={hasMoved ? 'true' : 'false'}
            className={styles.sarmaSegPlate}
          />
        </span>
      ) : null}
      {choices.map((choice, index) => {
        const selected = choice === value;
        const text = optionLabels?.[index]?.[locale] ?? choice;
        return (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (value === undefined && index === 0) ? 0 : -1}
            disabled={disabled}
            className={styles.sarmaSegBtn}
            onClick={() => selectValue(choice)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
