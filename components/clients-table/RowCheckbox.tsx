'use client';

/*
 * C06 (beUI motion-table checkbox): same control. 20px rounded box with a 2px border, tap scale 0.92 (spring), check or dash
 * mark that draws in (pathLength, 0.3s / 0.2s, upstream EASE_OUT + SPRING_PRESS imported from the vendored lib/ease) and exits scale .5 + blur. Reduced motion: instant. P04b changes:
 * Apple tokens (--tint, --label-3), logical focus ring, 44pt hit area on coarse pointers, no label (aria-label only),
 * no `<title>` inside the mark (the box already carries aria-checked), no beUI i18n provider.
 * Delta table: components/vendor/beui__motion-table/DELTA-P04.md
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  EASE_OUT,
  SPRING_PRESS,
} from '../vendor/beui__motion-table/commit-a/upstream/lib/ease';

const CHECK_PATH = 'M5 13l4 4L19 7';
const INDETERMINATE_PATH = 'M6 12h12';

export function RowCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  const reduce = Boolean(useReducedMotion());
  const showMark = checked || indeterminate;
  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      disabled={disabled}
      data-state={
        checked ? 'checked' : indeterminate ? 'indeterminate' : 'unchecked'
      }
      className="ct-check"
      onClick={(event) => {
        event.stopPropagation();
        if (disabled) return;
        onChange(!checked);
      }}
      whileTap={reduce || disabled ? undefined : { scale: 0.92 }}
      transition={SPRING_PRESS}
    >
      <AnimatePresence initial={false}>
        {showMark ? (
          <motion.svg
            key={indeterminate ? 'indeterminate' : 'checked'}
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.5 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={
              reduce
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.5, filter: 'blur(4px)' }
            }
            transition={
              reduce ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT }
            }
            aria-hidden="true"
          >
            <motion.path
              d={indeterminate ? INDETERMINATE_PATH : CHECK_PATH}
              initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={
                reduce
                  ? { duration: 0 }
                  : {
                      duration: indeterminate ? 0.2 : 0.3,
                      ease: EASE_OUT,
                      delay: 0.04,
                    }
              }
            />
          </motion.svg>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}
