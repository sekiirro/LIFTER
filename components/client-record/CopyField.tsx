'use client';

/*
 * C24 motiondotdev motion-copy-button, Commit B. Upstream: components/vendor/motiondotdev__motion-copy-button/commit-a/upstream/components/ui/motion-copy-button.tsx
 * Kept: spring scale on hover/tap, popLayout label swap with blur, check path draw (pathLength), 2s reset.
 * Fixed (S20/S21): reserve minimum width to prevent rail layout shift on Copy <-> Copied swap;
 * announce retryable failure when clipboard write is rejected (never silently swallowed, never fakes Copied).
 * Deltas: components/vendor/motiondotdev__motion-copy-button/DELTA-P05.md.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import styles from './copy-field.module.css';

const swapSpring = { stiffness: 260, damping: 18 };
const buttonSpring = { stiffness: 400, damping: 20 };
const checkSpring = { stiffness: 300, damping: 25 };
const resetDelay = 2000;

const labelVariants = {
  initial: { opacity: 0, filter: 'blur(4px)' },
  animate: { opacity: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, filter: 'blur(4px)' },
};

function CopyIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </svg>
  );
}

function CheckIcon({ still }: { still: boolean }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <motion.path
        d="M4 12l5 5L20 6"
        initial={{ pathLength: still ? 1 : 0 }}
        animate={{ pathLength: 1 }}
        transition={
          still
            ? { duration: 0 }
            : { type: 'spring', ...checkSpring, delay: 0.1 }
        }
      />
    </svg>
  );
}

export function CopyField({
  value,
  field,
  copyLabel,
  copiedLabel,
  failedLabel,
  actionLabel,
  onCopyResult,
}: {
  value: string;
  /** visible field name used in the accessible name, e.g. "Client code". */
  field: string;
  copyLabel: string;
  copiedLabel: string;
  failedLabel?: string;
  /** accessible name template result, e.g. "Copy Client code". */
  actionLabel: string;
  /** P10W delta: lets a host surface a visible copy failure next to the field. */
  onCopyResult?: (ok: boolean) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const reduced = useReducedMotion() ?? false;
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );
  const onClick = async () => {
    if (status === 'copied') return;
    if (timeout.current) clearTimeout(timeout.current);
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(value);
      setStatus('copied');
      onCopyResult?.(true);
      timeout.current = setTimeout(() => setStatus('idle'), resetDelay);
    } catch {
      setStatus('failed');
      onCopyResult?.(false);
      timeout.current = setTimeout(() => setStatus('idle'), 4000);
    }
  };
  const copied = status === 'copied';
  return (
    <>
      <motion.button
        type="button"
        className={styles.copy}
        style={{ borderRadius: 'var(--radius-lg)' }}
        data-copied={copied || undefined}
        data-failed={status === 'failed' || undefined}
        aria-label={copied ? copiedLabel : actionLabel}
        data-field={field}
        whileHover={reduced ? undefined : { scale: 1.05 }}
        whileTap={reduced ? undefined : { scale: 0.95 }}
        transition={
          reduced ? { duration: 0 } : { type: 'spring', ...buttonSpring }
        }
        onClick={onClick}
      >
        <span className={styles.sizer} aria-hidden="true">
          <span className={styles.sizerRow}>
            <CopyIcon />
            <span>{copyLabel}</span>
          </span>
          <span className={styles.sizerRow}>
            <CopyIcon />
            <span>{copiedLabel}</span>
          </span>
        </span>
        <span className={styles.face}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={copied ? 'copied' : 'copy'}
              className={styles.row}
              initial={{ opacity: 0, filter: 'blur(4px)' }}
              animate={{ opacity: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, filter: 'blur(4px)' }}
              transition={
                reduced
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      ...swapSpring,
                      staggerChildren: copied ? 0.2 : 0,
                    }
              }
            >
              <motion.span className={styles.icon} variants={labelVariants}>
                {copied ? <CheckIcon still={reduced} /> : <CopyIcon />}
              </motion.span>
              <motion.span variants={labelVariants}>
                {copied ? copiedLabel : copyLabel}
              </motion.span>
            </motion.span>
          </AnimatePresence>
        </span>
      </motion.button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied
          ? copiedLabel
          : status === 'failed'
            ? (failedLabel ?? 'Could not copy')
            : ''}
      </span>
    </>
  );
}
