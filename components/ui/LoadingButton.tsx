'use client';

/*
 * C41 ddoemonn loading-button (interior.dev), Commit B.
 * Upstream: components/vendor/ddoemonn__loading-button/commit-a/upstream/src/components/ui/loading-button.tsx
 * Kept: useAsyncAction state machine, CELL/CROSSFADE/INSTANT springs, Spinner/CheckMark/AlertMark SVGs,
 * 4 stacked col-start-1/row-start-1 faces reserving button footprint, whileTap y:1, reduced motion.
 * Deltas: canonical Apple DS tokens (solid tint fill, no in-flow shadow, rounded-lg, min-h hit target),
 * optional button ref, data-loading-state hook, components/vendor/ddoemonn__loading-button/DELTA-P10W.md.
 */
import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';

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

export type AsyncActionStatus = 'idle' | 'pending' | 'success' | 'error';

export type UseAsyncActionOptions = {
  action: () => unknown;
  resetAfter?: number;
  onError?: (error: unknown) => void;
};

export function useAsyncAction({
  action,
  resetAfter = 1400,
  onError,
}: UseAsyncActionOptions) {
  const [status, setStatus] = useState<AsyncActionStatus>('idle');

  const phase = useRef<AsyncActionStatus>('idle');
  const runId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  const act = useRef(action);
  const fail = useRef(onError);

  useEffect(() => {
    act.current = action;
    fail.current = onError;
  });

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    runId.current += 1;
    clear();
    phase.current = 'idle';
    setStatus('idle');
  }, [clear]);

  const run = useCallback(() => {
    if (phase.current === 'pending') return;

    clear();
    const id = ++runId.current;
    phase.current = 'pending';
    setStatus('pending');

    const settle = (next: 'success' | 'error') => {
      if (!alive.current || id !== runId.current) return;
      clear();
      phase.current = next;
      setStatus(next);
      if (resetAfter > 0) {
        timer.current = setTimeout(() => {
          if (!alive.current || id !== runId.current) return;
          phase.current = 'idle';
          setStatus('idle');
        }, resetAfter);
      }
    };

    Promise.resolve()
      .then(() => act.current())
      .then(
        (result) => {
          if (result === 'idle') {
            if (!alive.current || id !== runId.current) return;
            clear();
            phase.current = 'idle';
            setStatus('idle');
            return;
          }
          settle('success');
        },
        (error: unknown) => {
          fail.current?.(error);
          settle('error');
        },
      );
  }, [clear, resetAfter]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clear();
    };
  }, [clear]);

  return {
    status,
    run,
    reset,
    pending: status === 'pending',
  };
}

function Spinner({ still }: { still: boolean }) {
  return (
    <motion.svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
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
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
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
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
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

export type LoadingButtonProps = {
  onAction: () => unknown;
  children: string;
  pendingLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  resetAfter?: number;
  disabled?: boolean;
  onError?: (error: unknown) => void;
  className?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  /** Optional controlled status for multi-step flows (e.g. C34 confirm -> C41 pending/settled). */
  externalStatus?: AsyncActionStatus;
  /** Visual variant for idle state ('filled' primary tint or 'gray' secondary). */
  variant?: 'filled' | 'gray';
  /** Suppress the internal sr-only live region when the parent provides one consolidated announcer. */
  announce?: boolean;
};

export function LoadingButton({
  onAction,
  children,
  pendingLabel = children,
  successLabel = 'Done',
  errorLabel = 'Try again',
  resetAfter = 1400,
  disabled = false,
  onError,
  className,
  buttonRef,
  externalStatus,
  variant = 'filled',
  announce = true,
}: LoadingButtonProps) {
  const reduced = useReducedMotion();

  const internal = useAsyncAction({
    action: onAction,
    resetAfter,
    onError,
  });

  const status = externalStatus ?? internal.status;
  const pending = status === 'pending';
  const run = internal.run;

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
    {
      key: 'idle',
      text: children,
      icon: null,
    },
    {
      key: 'pending',
      text: pendingLabel,
      icon: <Spinner still={reduced === true || status !== 'pending'} />,
    },
    {
      key: 'success',
      text: successLabel,
      icon: <CheckMark />,
    },
    {
      key: 'error',
      text: errorLabel,
      icon: <AlertMark />,
    },
  ];

  return (
    <>
      <motion.button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-busy={pending || undefined}
        aria-disabled={pending || undefined}
        data-loading-state={status}
        whileTap={disabled || pending || reduced ? undefined : { y: 1 }}
        transition={CELL}
        onClick={(event) => {
          if (pending) {
            event.preventDefault();
            return;
          }
          if (externalStatus !== undefined) {
            onAction();
            return;
          }
          run();
        }}
        className={cn(
          'relative inline-flex min-h-[var(--hit-min)] max-w-full select-none items-center justify-center rounded-lg continuous border-0 px-4 text-body font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55',
          status === 'error'
            ? 'bg-[var(--destructive-fill)] text-on-color'
            : status === 'success'
              ? 'bg-green-tinted text-green-text'
              : variant === 'gray'
                ? 'bg-fill-tertiary text-label hover:bg-fill-secondary'
                : 'bg-tint-fill text-on-tint hover:bg-[var(--tint-fill-hover)]',
          className,
        )}
        style={{ touchAction: 'manipulation' }}
      >
        <span aria-hidden="true" className="relative grid place-items-center">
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
              className={cn(
                'col-start-1 row-start-1 flex items-center justify-center gap-1.5 whitespace-nowrap',
                face.key !== status && 'invisible pointer-events-none',
              )}
            >
              {face.icon}
              {face.text}
            </motion.span>
          ))}
        </span>
      </motion.button>

      {announce ? (
        <span role="status" aria-live="polite" className="sr-only">
          {status === 'success'
            ? successLabel
            : status === 'error'
              ? errorLabel
              : ''}
        </span>
      ) : null}
    </>
  );
}

export default LoadingButton;
