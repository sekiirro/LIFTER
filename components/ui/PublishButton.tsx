'use client';

import { Check, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import styles from './primitives.module.css';

type PublishState = 'idle' | 'holding' | 'publishing' | 'published';

export function PublishButton({
  onPublish,
  holdDuration = 1200,
  labels = {
    idle: 'Hold to publish',
    holding: 'Keep holding…',
    publishing: 'Publishing…',
    published: 'Published',
  },
}: {
  onPublish?: () => void;
  holdDuration?: number;
  labels?: Record<PublishState, string>;
}) {
  const [state, setState] = useState<PublishState>('idle');
  const [progress, setProgress] = useState(0);
  const timer = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const start = useRef(0);
  const stateRef = useRef<PublishState>('idle');
  const changeState = (next: PublishState) => {
    stateRef.current = next;
    setState(next);
  };
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    timer.current = null;
    frame.current = null;
    if (stateRef.current === 'holding') {
      changeState('idle');
      setProgress(0);
    }
  };
  const complete = () => {
    if (stateRef.current !== 'holding') return;
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    setProgress(100);
    changeState('publishing');
    onPublish?.();
    timer.current = window.setTimeout(() => {
      changeState('published');
      timer.current = window.setTimeout(() => changeState('idle'), 3000);
    }, 450);
  };
  const begin = () => {
    if (stateRef.current !== 'idle') return;
    changeState('holding');
    setProgress(0);
    start.current = performance.now();
    const tick = (time: number) => {
      const ratio = Math.min(
        1,
        (time - start.current) / Math.max(1, holdDuration),
      );
      setProgress(ratio * 100);
      if (ratio < 1) frame.current = window.requestAnimationFrame(tick);
    };
    frame.current = window.requestAnimationFrame(tick);
    timer.current = window.setTimeout(complete, Math.max(1, holdDuration));
  };
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    },
    [],
  );
  return (
    <button
      type="button"
      className={styles.publishButton}
      data-publish-state={state}
      aria-label={labels[state]}
      aria-describedby="publish-help"
      aria-keyshortcuts="Space"
      onPointerDown={(event) => {
        if (event.button === 0) begin();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onKeyDown={(event) => {
        if (event.key === ' ' && !event.repeat) {
          event.preventDefault();
          begin();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === ' ') {
          event.preventDefault();
          cancel();
        }
      }}
      onBlur={cancel}
      disabled={state === 'publishing'}
    >
      <span
        className={styles.publishProgress}
        aria-hidden="true"
        style={{ transform: `scaleX(${progress / 100})` }}
      />
      {state === 'holding' && (
        <span
          className={styles.srOnly}
          role="progressbar"
          aria-label={labels.holding}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        />
      )}
      <span className={styles.publishLabel}>
        {state === 'publishing' ? (
          <LoaderCircle className={styles.spin} aria-hidden="true" />
        ) : state === 'published' ? (
          <Check aria-hidden="true" />
        ) : null}
        {labels[state]}
      </span>
      <span id="publish-help" className={styles.srOnly}>
        Press and hold Space or pointer to publish.
      </span>
    </button>
  );
}
