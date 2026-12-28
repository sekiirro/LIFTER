'use client';

/**
 * Source port: 21st.dev @ddoemonn/components/segmented-control (id 23552)
 * Used specifically for the four duration presets beneath TimeRuler (T04).
 *
 * Preserved original mechanics:
 *   - Spring-animated sliding thumb (`useMotionValue` + `useTransform`)
 *   - Inverted masked label layer riding inside the sliding thumb
 *   - Roving keyboard arrow navigation
 *
 * LIFTER adaptations:
 *   - When `value` does not match any preset (custom ruler duration), NO preset
 *     is falsely selected and the sliding thumb stays hidden (`opacity: 0`).
 *   - LIFTER accent tokens + reduced-motion support.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import styles from './ExactSources.module.css';

const CELL = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.45,
} as const;

export type PresetSegmentedOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export function PresetSegmentedControl({
  options,
  label,
  value,
  disabled = false,
  onValueChange,
}: {
  options: readonly PresetSegmentedOption[];
  label: string;
  value?: string;
  disabled?: boolean;
  onValueChange?: (value: string) => void;
}) {
  const count = Math.max(1, options.length);
  const template = `repeat(${count}, minmax(0, 1fr))`;

  const [hovered, setHovered] = useState(-1);
  const found = value ? options.findIndex((o) => o.value === value) : -1;
  const hasMatch = found >= 0;
  const index = hasMatch ? found : 0;

  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const emit = useRef(onValueChange);
  useEffect(() => {
    emit.current = onValueChange;
  }, [onValueChange]);

  const reduced = useReducedMotion();
  const pos = useMotionValue(index);
  const thumbX = useTransform(pos, (v) => `${v * 100}%`);
  const maskX = useTransform(pos, (v) => `${v * -100}%`);

  useEffect(() => {
    if (!hasMatch) return;
    if (reduced) {
      pos.set(index);
      return;
    }
    const controls = animate(pos, index, CELL);
    return () => controls.stop();
  }, [index, hasMatch, reduced, pos]);

  const select = useCallback(
    (next: string) => {
      if (disabled) return;
      if (next !== value) emit.current?.(next);
    },
    [disabled, value],
  );

  const seek = useCallback(
    (from: number, dir: number) => {
      let i = from;
      for (let k = 0; k < count; k++) {
        i = (i + dir + count) % count;
        if (!options[i]?.disabled) return i;
      }
      return from;
    },
    [count, options],
  );

  const go = useCallback(
    (i: number) => {
      const option = options[i];
      if (!option || option.disabled || disabled) return;
      buttons.current[i]?.focus();
      select(option.value);
    },
    [options, disabled, select],
  );

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      go(seek(i, 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      go(seek(i, -1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      go(seek(count - 1, 1));
    } else if (e.key === 'End') {
      e.preventDefault();
      go(seek(0, -1));
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      dir="ltr"
      className={styles.ddoRoot}
      data-control="ddoemonn-segmented-control"
      data-source="ddoemonn/segmented-control"
      data-matched={hasMatch ? 'true' : 'false'}
    >
      <div className={styles.ddoGrid} style={{ gridTemplateColumns: template }}>
        {options.map((option, i) => (
          <span
            key={option.value}
            aria-hidden
            className={styles.ddoLabel}
            data-hover={
              hovered === i && !(hasMatch && i === index) ? 'true' : undefined
            }
          >
            <bdi dir="auto">{option.label}</bdi>
          </span>
        ))}

        <motion.div
          aria-hidden
          className={styles.ddoThumb}
          style={{
            width: `${100 / count}%`,
            x: thumbX,
            opacity: hasMatch ? 1 : 0,
          }}
          initial={false}
        >
          <motion.div
            className={styles.ddoMask}
            style={{ x: maskX }}
            initial={false}
          >
            <div
              className={styles.ddoMaskGrid}
              style={{
                width: `${count * 100}%`,
                gridTemplateColumns: template,
              }}
            >
              {options.map((option) => (
                <span
                  key={option.value}
                  className={`${styles.ddoLabel} ${styles.ddoThumbLabel}`}
                >
                  <bdi dir="auto">{option.label}</bdi>
                </span>
              ))}
            </div>
          </motion.div>
        </motion.div>

        <div
          className={styles.ddoHitGrid}
          style={{ gridTemplateColumns: template }}
          onPointerLeave={() => setHovered(-1)}
        >
          {options.map((option, i) => {
            const isChecked = hasMatch && i === index;
            const tabStop = isChecked || (!hasMatch && i === 0);
            return (
              <button
                key={option.value}
                ref={(node) => {
                  buttons.current[i] = node;
                }}
                type="button"
                role="radio"
                aria-checked={isChecked}
                aria-disabled={disabled || option.disabled || undefined}
                disabled={disabled || option.disabled}
                tabIndex={tabStop ? 0 : -1}
                onClick={() => !option.disabled && select(option.value)}
                onKeyDown={(e) => onKeyDown(e, i)}
                onPointerEnter={() => !option.disabled && setHovered(i)}
                className={styles.ddoHitBtn}
              >
                <span className="sr-only">{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
