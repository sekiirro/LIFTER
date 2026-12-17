'use client';

/*
 * C41 ddoemonn loading-button, Commit B (action variant). Upstream: components/vendor/ddoemonn__loading-button/commit-a/upstream/src/components/ui/loading-button.tsx
 * Kept: spring-sized cell, four stacked faces (idle / pending / success / error) cross-fading with opacity, y and blur,
 * spinner / check / alert marks, sr-only status region. Status is driven by the caller (server action result) instead of an onAction promise.
 * Deltas: components/vendor/ddoemonn__loading-button/DELTA-P05.md. Same visual logic as components/auth/LoadingSubmitButton (P02).
 */
import { motion, useReducedMotion } from 'motion/react';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import styles from './action-button.module.css';

export type ActionStatus = 'idle' | 'pending' | 'success' | 'error';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  status?: ActionStatus;
  children: string;
  pendingLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  tone?: 'filled' | 'gray' | 'destructive';
  icon?: ReactNode;
};

const CROSSFADE = {
  type: 'spring',
  stiffness: 260,
  damping: 34,
  mass: 0.8,
} as const;

export const ActionButton = forwardRef<HTMLButtonElement, Props>(
  function ActionButton(
    {
      status = 'idle',
      children,
      pendingLabel = children,
      successLabel = children,
      errorLabel = children,
      tone = 'filled',
      disabled,
      type = 'button',
      className,
      onClick,
      icon,
      ...rest
    },
    ref,
  ) {
    const reduced = useReducedMotion();
    const pending = status === 'pending';
    const fade = reduced ? { duration: 0 } : CROSSFADE;
    const text =
      status === 'pending'
        ? pendingLabel
        : status === 'success'
          ? successLabel
          : status === 'error'
            ? errorLabel
            : children;
    const faces = [
      { key: 'idle', text: children, mark: icon ?? null },
      {
        key: 'pending',
        text: pendingLabel,
        mark: <LoaderCircle size={14} className={styles.spin} aria-hidden />,
      },
      {
        key: 'success',
        text: successLabel,
        mark: <Check size={14} aria-hidden />,
      },
      {
        key: 'error',
        text: errorLabel,
        mark: <CircleAlert size={14} aria-hidden />,
      },
    ] as const;
    return (
      <motion.button
        {...(rest as object)}
        ref={ref}
        type={type}
        disabled={disabled}
        aria-label={text}
        aria-busy={pending || undefined}
        aria-disabled={pending || disabled || undefined}
        layout={reduced ? false : 'size'}
        transition={
          reduced
            ? { duration: 0 }
            : { type: 'spring', stiffness: 520, damping: 34, mass: 0.45 }
        }
        className={[styles.button, className].filter(Boolean).join(' ')}
        data-status={status}
        data-tone={tone}
        onClick={(event) => {
          if (pending) {
            event.preventDefault();
            return;
          }
          onClick?.(event);
        }}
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
              {face.key !== 'idle' && face.mark}
              {face.key === status ? (
                face.text
              ) : (
                <span data-t={face.text} className={styles.ghost} />
              )}
              {face.key === 'idle' && face.mark}
            </motion.span>
          ))}
        </span>
        <span role="status" aria-live="polite" className="sr-only">
          {status === 'success'
            ? successLabel
            : status === 'error'
              ? errorLabel
              : pending
                ? pendingLabel
                : ''}
        </span>
      </motion.button>
    );
  },
);
