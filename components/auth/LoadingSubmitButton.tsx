'use client';

/*
 * C41 ddoemonn loading-button, Commit B adaptation.
 * Upstream: vendor/ddoemonn__loading-button/commit-a/upstream/src/components/ui/loading-button.tsx
 * Kept: spring cell + tap, four stacked faces cross-fading (opacity, y, blur), spinner / check / alert marks,
 * sr-only status region. The status is driven by a form action instead of an onAction promise.
 * Deltas in evidence/P02/delta-tables.md (C41).
 */
import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import styles from './loading-submit-button.module.css';

const CELL = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.45,
} as const;
const CROSSFADE = {
  type: 'spring',
  stiffness: 260,
  damping: 34,
  mass: 0.8,
} as const;
const INSTANT = { duration: 0 } as const;

export type SubmitStatus = 'idle' | 'pending' | 'success' | 'error';

function Spinner({ still }: { still: boolean }) {
  return (
    <motion.svg
      width="14"
      height="14"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className={styles.mark}
      animate={still ? undefined : { rotate: 360 }}
      transition={
        still ? undefined : { duration: 0.85, repeat: Infinity, ease: 'linear' }
      }
    >
      <circle
        cx="6"
        cy="6"
        r="4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeOpacity="0.22"
      />
      <path
        d="M10.5 6A4.5 4.5 0 0 0 6 1.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </motion.svg>
  );
}

function CheckMark() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className={styles.mark}
    >
      <path
        d="M2.6 6.3 4.9 8.6 9.4 3.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AlertMark() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className={styles.mark}
    >
      <path
        d="M6 2.9v3.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M6 9.05h.01"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LoadingSubmitButton({
  status,
  children,
  pendingLabel = children,
  successLabel = 'Done',
  errorLabel = 'Try again',
  disabled = false,
  trailing,
  announce = true,
}: {
  status: SubmitStatus;
  children: string;
  pendingLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  disabled?: boolean;
  /** decorative trailing glyph on the idle face only (direction-aware by the caller). */
  trailing?: ReactNode;
  /** Set false when the caller owns the live status message, so it is announced once. */
  announce?: boolean;
}) {
  const reduced = useReducedMotion();
  const pending = status === 'pending';
  const fade = reduced ? INSTANT : CROSSFADE;

  const label =
    status === 'pending'
      ? pendingLabel
      : status === 'success'
        ? successLabel
        : status === 'error'
          ? errorLabel
          : children;

  const faces = [
    { key: 'idle', text: children, icon: trailing ?? null, lead: false },
    {
      key: 'pending',
      text: pendingLabel,
      icon: <Spinner still={reduced === true || status !== 'pending'} />,
      lead: true,
    },
    { key: 'success', text: successLabel, icon: <CheckMark />, lead: true },
    { key: 'error', text: errorLabel, icon: <AlertMark />, lead: true },
  ];

  return (
    <>
      <motion.button
        type="submit"
        disabled={disabled}
        aria-label={label}
        aria-busy={pending || undefined}
        aria-disabled={pending || undefined}
        whileTap={disabled || pending || reduced ? undefined : { y: 1 }}
        transition={CELL}
        onClick={(event) => {
          if (pending) event.preventDefault();
        }}
        className={styles.button}
        data-status={status}
      >
        <span aria-hidden className={styles.faces}>
          {faces.map((face) => (
            <motion.span
              key={face.key}
              initial={false}
              animate={
                face.key === status
                  ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                  : { opacity: 0, y: 3, filter: 'blur(3px)' }
              }
              transition={fade}
              className={styles.face}
            >
              {face.lead && face.icon}
              {face.key === status ? (
                face.text
              ) : (
                <span data-t={face.text} className={styles.ghost} />
              )}
              {!face.lead && face.icon}
            </motion.span>
          ))}
        </span>
      </motion.button>

      {announce && (
        <span role="status" aria-live="polite" className={styles.sr}>
          {status === 'success'
            ? successLabel
            : status === 'error'
              ? errorLabel
              : pending
                ? pendingLabel
                : ''}
        </span>
      )}
    </>
  );
}
