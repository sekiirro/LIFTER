'use client';

/**
 * Source port: 21st.dev @uniquesonu/components/cuisine-selector-chips (id 6940)
 * Archived verbatim: components/vendor/uniquesonu__cuisine-selector-chips/upstream/mcp-payload.md
 * LIFTER adaptations: Apple/S91 semantic tokens, logical inline-end padding for RTL Arabic,
 * single-select radio mode + deselectable option + split description note panel (T08),
 * and prefers-reduced-motion support.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './IntakeControls.module.css';

const CHIP_SPRING = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 30,
  mass: 0.5,
};

export function ChoiceChips({
  label,
  choices,
  optionLabels,
  optionDescriptions,
  value,
  multiple = false,
  deselectable = false,
  helperText,
  locale,
  disabled = false,
  formatLabel,
  onChange,
}: {
  label: string;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  optionDescriptions?: readonly { en: string; ar: string }[];
  value: string | readonly string[] | undefined;
  multiple?: boolean;
  deselectable?: boolean;
  helperText?: string;
  locale: Locale;
  disabled?: boolean;
  formatLabel?: (choice: string, index: number) => ReactNode;
  onChange: (next: string | string[] | undefined) => void;
}) {
  const reduced = useReducedMotion();
  const isRtl = locale === 'ar';
  const selectedList = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? [value]
      : [];
  const activeIndex =
    !multiple && typeof value === 'string' ? choices.indexOf(value) : -1;
  const activeDescription =
    activeIndex >= 0 ? (optionDescriptions?.[activeIndex]?.[locale] ?? '') : '';

  const motionSpring = reduced ? { duration: 0.01 } : CHIP_SPRING;

  return (
    <div className={styles.stack} data-control="choice-chips">
      {helperText ? <p className={styles.helper}>{helperText}</p> : null}
      <motion.div
        layout={!reduced}
        transition={motionSpring}
        className={styles.chipGrid}
        role={multiple ? 'group' : 'radiogroup'}
        aria-label={label}
      >
        {choices.map((choice, index) => {
          const selected = selectedList.includes(choice);
          const text = formatLabel
            ? formatLabel(choice, index)
            : (optionLabels?.[index]?.[locale] ?? choice);
          return (
            <motion.button
              key={choice}
              type="button"
              layout={!reduced}
              initial={false}
              transition={motionSpring}
              whileTap={reduced || disabled ? undefined : { scale: 0.97 }}
              role={multiple ? undefined : 'radio'}
              aria-checked={multiple ? undefined : selected}
              aria-pressed={multiple ? selected : undefined}
              disabled={disabled}
              className={styles.chip}
              data-selected={selected ? 'true' : undefined}
              onClick={() => {
                if (multiple) {
                  onChange(
                    selected
                      ? selectedList.filter((item) => item !== choice)
                      : [...selectedList, choice],
                  );
                  return;
                }
                if (selected && deselectable) {
                  onChange(undefined);
                } else {
                  onChange(choice);
                }
              }}
            >
              <motion.span
                className={styles.chipInner}
                animate={{
                  paddingInlineEnd: selected ? '1.5rem' : '0rem',
                }}
                transition={
                  reduced
                    ? { duration: 0.01 }
                    : { ease: [0.175, 0.885, 0.32, 1.275], duration: 0.3 }
                }
              >
                <bdi>{text}</bdi>
                <AnimatePresence initial={false}>
                  {selected ? (
                    <motion.span
                      key="chip-check"
                      initial={
                        reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }
                      }
                      animate={{ scale: 1, opacity: 1 }}
                      exit={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                      transition={motionSpring}
                      className={styles.chipCheckBadge}
                      style={isRtl ? { left: 0 } : { right: 0 }}
                      aria-hidden
                    >
                      <Check size={11} strokeWidth={2.5} />
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </motion.span>
            </motion.button>
          );
        })}
      </motion.div>

      <AnimatePresence initial={false} mode="wait">
        {activeDescription ? (
          <motion.div
            key={String(value)}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0.01 : 0.18 }}
            className={styles.chipDetail}
            role="note"
          >
            {activeDescription}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
