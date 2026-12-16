'use client';

/*
 * C39 rafa-porto publish-button, Commit B. Upstream: components/vendor/rafa-porto__publish-button/commit-a/upstream/component.tsx
 * Kept: idle -> holding -> publishing -> published state machine, press-and-hold completes at holdDuration, 30 ms progress tick,
 * circular stroke-dasharray progress ring at the inline end while holding, "Sure?" label while holding, scale 0.98 while held,
 * check mark with pop-in on published, label cross-fade (fade + 4px slide), 3 s return to idle, navigator.vibrate(60).
 * Deltas: components/vendor/rafa-porto__publish-button/DELTA-P06.md.
 */
import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { buttonVariants } from '../ds/Button';
import { cn } from '../../lib/utils';
import './publish-hold.css';

type State = 'idle' | 'holding' | 'publishing' | 'published';

export type PublishHoldLabels = {
  idle: string;
  holding: string;
  publishing: string;
  published: string;
  help: string;
};

export function PublishHold({
  onPublish,
  holdDuration = 2000,
  labels,
  disabled = false,
  disabledReason,
  className,
}: {
  /** Resolves true once the server confirms; false returns to idle. */
  onPublish: () => Promise<boolean>;
  holdDuration?: number;
  labels: PublishHoldLabels;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
}) {
  const [state, setState] = useState<State>('idle');
  const [progress, setProgress] = useState(0);
  const [animKey, setAnimKey] = useState(0);
  const stateRef = useRef<State>('idle');
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const back = useRef<ReturnType<typeof setTimeout> | null>(null);
  const started = useRef(0);
  const mounted = useRef(true);
  const helpId = useId();

  const go = (next: State) => {
    stateRef.current = next;
    setState(next);
    setAnimKey((k) => k + 1);
  };
  const clear = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (tick.current) clearInterval(tick.current);
    holdTimer.current = null;
    tick.current = null;
  };

  const confirm = async () => {
    clear();
    setProgress(100);
    go('publishing');
    const floor = new Promise((resolve) => setTimeout(resolve, 600));
    let ok = false;
    try {
      [ok] = await Promise.all([onPublish(), floor]);
    } catch {
      ok = false;
    }
    if (!mounted.current) return;
    if (!ok) {
      setProgress(0);
      go('idle');
      return;
    }
    go('published');
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator)
      navigator.vibrate?.(60);
    back.current = setTimeout(() => {
      setProgress(0);
      go('idle');
    }, 3000);
  };

  const start = () => {
    if (stateRef.current !== 'idle' || disabled) return;
    go('holding');
    setProgress(0);
    started.current = Date.now();
    tick.current = setInterval(() => {
      const pct = Math.min(
        ((Date.now() - started.current) / holdDuration) * 100,
        100,
      );
      setProgress(pct);
      if (pct >= 100 && tick.current) clearInterval(tick.current);
    }, 30);
    holdTimer.current = setTimeout(() => void confirm(), holdDuration);
  };
  const cancel = () => {
    if (stateRef.current !== 'holding') return;
    clear();
    setProgress(0);
    go('idle');
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clear();
      if (back.current) clearTimeout(back.current);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      start();
    }
  };
  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      cancel();
    }
  };

  const label =
    state === 'holding'
      ? labels.holding
      : state === 'publishing'
        ? labels.publishing
        : state === 'published'
          ? labels.published
          : labels.idle;

  return (
    <>
      <button
        type="button"
        data-testid="publish-hold"
        data-publish-state={state}
        disabled={disabled || state === 'publishing'}
        aria-describedby={helpId}
        aria-keyshortcuts="Space"
        className={cn(
          buttonVariants({ variant: 'filled', size: 'md' }),
          'pub-hold relative min-w-[150px] touch-none',
          className,
        )}
        onPointerDown={(e) => {
          if (e.button === 0) start();
        }}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={cancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        {state === 'holding' && (
          <svg
            key={`ring-${animKey}`}
            className="pub-ring"
            viewBox="0 0 36 36"
            aria-hidden
          >
            <path
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              className="pub-ring-track"
            />
            <path
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              className="pub-ring-bar"
              style={{ strokeDasharray: `${progress}, 100` }}
            />
          </svg>
        )}
        {state === 'published' && (
          <Check
            key={`check-${animKey}`}
            size={16}
            className="pub-check"
            aria-hidden
          />
        )}
        <span key={`label-${animKey}`} className="pub-label" aria-live="polite">
          {label}
        </span>
        {state === 'holding' && (
          <span
            className="sr-only"
            role="progressbar"
            aria-label={labels.holding}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
          />
        )}
      </button>
      <span id={helpId} className="sr-only">
        {disabled && disabledReason ? disabledReason : labels.help}
      </span>
    </>
  );
}
