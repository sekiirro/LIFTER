'use client';

import { Check } from 'lucide-react';
import styles from './PublishButton.module.css';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../../components/ui/Button';
import { cn } from '../../../../lib/utils';

type PublishState = 'idle' | 'holding' | 'publishing' | 'published' | 'failed';
export type PublishStatus = 'idle' | 'loading' | 'success' | 'failure';

export type PublishButtonCopy = {
  approveAll: string;
  confirm: string;
  publishing: string;
  published: string;
  failed: string;
  holdInstruction: string;
};

export function PublishButton({
  onPublish,
  holdDuration = 2000,
  disabled = false,
  className,
  copy,
  describedBy,
  status = 'idle',
}: {
  onPublish?: () => void | Promise<void>;
  holdDuration?: number;
  disabled?: boolean;
  className?: string;
  copy: PublishButtonCopy;
  describedBy: string;
  status?: PublishStatus;
}) {
  const [state, setState] = useState<PublishState>('idle');
  const [progress, setProgress] = useState(0);
  const [animKey, setAnimKey] = useState(0);
  const stateRef = useRef<PublishState>('idle');
  const actionLocked = useRef(false);
  const holdTimerRef = useRef<number | null>(null);
  const progressIntervalRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const isUnavailable = disabled || !onPublish;
  const interactionBlocked = isUnavailable || status !== 'idle';
  const holdInstructionId = `${describedBy}-hold-instruction`;

  function changeState(next: PublishState) {
    stateRef.current = next;
    setState(next);
  }

  function clearHoldTimers() {
    if (holdTimerRef.current !== null)
      window.clearTimeout(holdTimerRef.current);
    if (progressIntervalRef.current !== null)
      window.clearInterval(progressIntervalRef.current);
    holdTimerRef.current = null;
    progressIntervalRef.current = null;
  }

  function cancelHolding() {
    if (stateRef.current !== 'holding') return;
    clearHoldTimers();
    setProgress(0);
    changeState('idle');
    setAnimKey((key) => key + 1);
  }

  async function confirmPublish() {
    if (
      interactionBlocked ||
      !onPublish ||
      stateRef.current !== 'holding' ||
      actionLocked.current
    )
      return;
    actionLocked.current = true;
    clearHoldTimers();
    changeState('publishing');
    setAnimKey((key) => key + 1);
    setProgress(100);
    try {
      await onPublish();
      await new Promise<void>((resolve) => {
        resetTimerRef.current = window.setTimeout(resolve, 600);
      });
      changeState('published');
      setAnimKey((key) => key + 1);
      if ('vibrate' in navigator) navigator.vibrate?.(60);
      resetTimerRef.current = window.setTimeout(() => {
        actionLocked.current = false;
        setProgress(0);
        changeState('idle');
      }, 3000);
    } catch {
      changeState('failed');
      setAnimKey((key) => key + 1);
      resetTimerRef.current = window.setTimeout(() => {
        actionLocked.current = false;
        setProgress(0);
        changeState('idle');
      }, 3000);
    }
  }

  function startHolding() {
    if (
      interactionBlocked ||
      stateRef.current !== 'idle' ||
      actionLocked.current
    )
      return;
    changeState('holding');
    setProgress(0);
    setAnimKey((key) => key + 1);
    startTimeRef.current = Date.now();
    progressIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const next = Math.min((elapsed / holdDuration) * 100, 100);
      setProgress(next);
      if (next >= 100 && progressIntervalRef.current !== null) {
        window.clearInterval(progressIntervalRef.current);
        progressIntervalRef.current = null;
      }
    }, 30);
    holdTimerRef.current = window.setTimeout(() => {
      void confirmPublish();
    }, holdDuration);
  }

  useEffect(() => {
    if (!interactionBlocked || stateRef.current !== 'holding') return;
    if (holdTimerRef.current !== null)
      window.clearTimeout(holdTimerRef.current);
    if (progressIntervalRef.current !== null)
      window.clearInterval(progressIntervalRef.current);
    holdTimerRef.current = null;
    progressIntervalRef.current = null;
    stateRef.current = 'idle';
    setState('idle');
    setProgress(0);
  }, [interactionBlocked]);

  useEffect(
    () => () => {
      if (holdTimerRef.current !== null)
        window.clearTimeout(holdTimerRef.current);
      if (progressIntervalRef.current !== null)
        window.clearInterval(progressIntervalRef.current);
      if (resetTimerRef.current !== null)
        window.clearTimeout(resetTimerRef.current);
    },
    [],
  );

  const label =
    status === 'loading'
      ? copy.publishing
      : status === 'success'
        ? copy.published
        : status === 'failure'
          ? copy.failed
          : state === 'holding'
            ? copy.confirm
            : state === 'publishing'
              ? copy.publishing
              : state === 'published'
                ? copy.published
                : state === 'failed'
                  ? copy.failed
                  : copy.approveAll;

  return (
    <>
      <Button
        type="button"
        variant={state === 'published' ? 'secondary' : 'primary'}
        className={cn(
          'relative flex items-center justify-center gap-2 min-w-[140px] select-none transition-all duration-300 ease-in-out',
          state === 'holding' &&
            `cursor-grabbing scale-[0.98] ${styles.holding}`,
          state === 'published' && styles.published,
          'min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
          className,
        )}
        onPointerDown={startHolding}
        onPointerUp={cancelHolding}
        onPointerLeave={cancelHolding}
        onPointerCancel={cancelHolding}
        onKeyDown={(event) => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          startHolding();
        }}
        onKeyUp={(event) => {
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            cancelHolding();
          }
        }}
        onBlur={cancelHolding}
        disabled={interactionBlocked || state === 'publishing'}
        aria-describedby={
          interactionBlocked
            ? describedBy
            : `${describedBy} ${holdInstructionId}`
        }
        aria-busy={state === 'publishing' || status === 'loading'}
        aria-label={label}
      >
        {state === 'holding' && (
          <svg
            key={`progress-${animKey}`}
            className={`pointer-events-none absolute end-3 top-1/2 h-5 w-5 -translate-y-1/2 ${styles.progressEnter}`}
            viewBox="0 0 36 36"
            aria-hidden="true"
          >
            <path
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              style={{
                stroke: 'var(--color-muted-foreground)',
                opacity: 0.3,
                transition: 'stroke 0.2s ease',
              }}
            />
            <path
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              style={{
                stroke: 'var(--color-destructive)',
                strokeDasharray: `${progress}, 100`,
                transition: 'stroke-dasharray 0.08s linear, stroke 0.3s ease',
              }}
            />
          </svg>
        )}

        {state === 'published' && (
          <Check
            key={`check-${animKey}`}
            className={`h-4 w-4 ${styles.checkPop}`}
            style={{ color: 'var(--color-success-fg)' }}
            aria-hidden="true"
          />
        )}
        <span
          key={`label-${animKey}`}
          className={cn(
            `transition-all duration-300 ease-in-out ${styles.labelEnter}`,
            state === 'published' && 'font-semibold',
            'motion-reduce:transition-none',
          )}
        >
          {label}
        </span>
      </Button>
      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {state === 'holding'
          ? copy.confirm
          : state === 'publishing'
            ? copy.publishing
            : state === 'published'
              ? copy.published
              : state === 'failed'
                ? copy.failed
                : ''}
      </span>
      {!interactionBlocked && (
        <span id={holdInstructionId} className="sr-only">
          {copy.holdInstruction}
        </span>
      )}
    </>
  );
}
