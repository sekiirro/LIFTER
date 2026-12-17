'use client';

/*
 * C06 beUI motion-table checkbox, labelled variant (P09W). Same control as components/clients-table/RowCheckbox.tsx:
 * 20px rounded box with a 2px border, tap scale 0.92 (spring), check mark that draws in (pathLength) and exits scale .5 + blur;
 * upstream EASE_OUT + SPRING_PRESS from the vendored lib/ease. Delta: visible label wired to the control (tap on the text toggles),
 * `aria-describedby`, no table context. Delta table: components/vendor/beui__motion-table/DELTA-P04.md (P09W row).
 */
import { useId, useSyncExternalStore } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  EASE_OUT,
  SPRING_PRESS,
} from '../vendor/beui__motion-table/commit-a/upstream/lib/ease';
import styles from './confirm-checkbox.module.css';

const CHECK_PATH = 'M5 13l4 4L19 7';
const subscribeHydrated = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;

export function ConfirmCheckbox({
  checked,
  onChange,
  label,
  disabled = false,
  describedBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  describedBy?: string;
}) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(
    subscribeHydrated,
    getClientHydrated,
    getServerHydrated,
  );
  const reduce = mounted && Boolean(prefersReduced);
  const labelId = useId();
  return (
    <div
      className={styles.row}
      data-testid="confirm-checkbox"
      onClick={(event) => {
        if (disabled || (event.target as HTMLElement).closest('button')) return;
        onChange(!checked);
      }}
    >
      <motion.button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        disabled={disabled}
        data-state={checked ? 'checked' : 'unchecked'}
        className={styles.box}
        onClick={() => onChange(!checked)}
        whileTap={reduce ? undefined : { scale: 0.92 }}
        transition={SPRING_PRESS}
      >
        <AnimatePresence initial={false}>
          {checked ? (
            <motion.svg
              key="checked"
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
                d={CHECK_PATH}
                initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : { duration: 0.3, ease: EASE_OUT, delay: 0.04 }
                }
              />
            </motion.svg>
          ) : null}
        </AnimatePresence>
      </motion.button>
      <span id={labelId} className="text-subheadline text-label">
        {label}
      </span>
    </div>
  );
}
