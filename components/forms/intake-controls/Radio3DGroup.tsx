'use client';

/**
 * Genuine source port of 21st.dev 3D Radio Group by @ravikatiyar162
 * https://21st.dev/@ravikatiyar162/components/3d-radio-group (id 5251)
 *
 * Preserved original mechanics & visual DNA:
 *   - Glassmorphic pill track (`glass` + `glass-inner`) with backdrop blur
 *     and layered inset/drop shadows
 *   - Socket rings (`choice-circle`) paired with a 3D shaded sphere (`ball`)
 *   - Signature overshoot slide `cubic-bezier(1, -0.4, 0, 1.4)` into the
 *     active socket
 *
 * LIFTER adaptations:
 *   - Horizontal layout for T03 (1–6) and N07 (2–5) with mobile wrap safety
 *   - Strictly neutral unanswered state (no ball sits in any socket until picked)
 *   - Apple/S91 light & dark mode CSS tokens, RTL-safe numerals, reduced-motion
 */
import { useId, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { Locale } from '../../../lib/design/preferences';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import styles from './IntakeControls.module.css';

export function Radio3DGroup({
  label,
  value,
  choices,
  optionLabels,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string | undefined;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const reduced = useReducedMotion();
  const groupId = useId();
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || choices.length === 0) return;
    const isRtl = locale === 'ar';
    const currentIdx = value ? choices.indexOf(value) : -1;
    let next = -1;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = choices.length - 1;
    else if (event.key === 'ArrowRight') {
      next =
        currentIdx < 0
          ? 0
          : (currentIdx + (isRtl ? -1 : 1) + choices.length) % choices.length;
    } else if (event.key === 'ArrowLeft') {
      next =
        currentIdx < 0
          ? choices.length - 1
          : (currentIdx + (isRtl ? 1 : -1) + choices.length) % choices.length;
    } else if (event.key === 'ArrowDown') {
      next = currentIdx < 0 ? 0 : (currentIdx + 1) % choices.length;
    } else if (event.key === 'ArrowUp') {
      next =
        currentIdx < 0
          ? choices.length - 1
          : (currentIdx - 1 + choices.length) % choices.length;
    }
    if (next < 0) return;
    event.preventDefault();
    const targetChoice = choices[next];
    if (targetChoice === undefined) return;
    onChange(targetChoice);
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('[role="radio"]')
      [next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={styles.r3dWrap}
      data-control="radio-3d"
      data-source="ravikatiyar162/3d-radio-group"
      data-answered={value !== undefined ? 'true' : 'false'}
      onKeyDown={onKeyDown}
    >
      <div className={styles.r3dGlass}>
        <div className={styles.r3dGlassInner}>
          <div className={styles.r3dChoices}>
            {choices.map((choice, index) => {
              const checked = value === choice;
              const isNumeric = /^\d+$/.test(choice);
              const rawLabel = optionLabels?.[index]?.[locale] ?? choice;
              return (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={rawLabel}
                  tabIndex={
                    checked || (value === undefined && index === 0) ? 0 : -1
                  }
                  disabled={disabled}
                  className={styles.r3dChoice}
                  data-checked={checked ? 'true' : 'false'}
                  onClick={() => onChange(choice)}
                >
                  <span className={styles.r3dSocket} aria-hidden="true">
                    {checked ? (
                      <motion.span
                        layoutId={`r3d-ball-${groupId}`}
                        className={styles.r3dBall}
                        transition={
                          reduced
                            ? { duration: 0.01 }
                            : { duration: 0.42, ease: [1, -0.4, 0, 1.4] }
                        }
                      />
                    ) : null}
                  </span>
                  <span className={styles.r3dLabel} dir="ltr">
                    {isNumeric
                      ? formatUiNumber(Number(choice), locale)
                      : rawLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
