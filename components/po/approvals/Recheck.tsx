'use client';

/**
 * A decision was sent and no answer came. The button that asked stays where it was and asks again: the same request, so
 * the server says what is on record and never records it twice. One press is enough, because nothing new can happen.
 */
import { AlertTriangle, RotateCw } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { inkOf, Stamp } from './Hold';
import { useWords } from './parts';
import type { Review } from './store';

const NOTE = 'ap-unheard';

export function Recheck({
  review,
  className = '',
}: {
  review: Review;
  className?: string;
}) {
  const { t } = useWords();
  const { unsure, checking, won, check } = review;
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    button.current!.dataset.ink = inkOf(button.current!);
  }, []);
  useEffect(() => {
    /* Whoever held the button that stood here stands on this one now. Nobody else is called away. */
    if (document.activeElement === document.body)
      button.current?.focus({ preventScroll: true });
  }, []);
  const no = unsure === 'reject';
  const text = won
    ? no
      ? t.turned
      : t.pastDone
    : checking
      ? t.checking
      : no
        ? t.checkNo
        : t.checkYes;
  return (
    <button
      ref={button}
      type="button"
      className={`ap-go hd hd-again ${className}`}
      data-won={won || undefined}
      aria-disabled={checking || undefined}
      aria-describedby={NOTE}
      aria-keyshortcuts="Control+Enter"
      onClick={() => {
        if (!checking) void check();
      }}
    >
      <span key={text} className="hd-text">
        {won ? (
          <Stamp no={no} />
        ) : (
          <RotateCw
            size={17}
            aria-hidden
            data-turning={checking || undefined}
          />
        )}
        {text}
      </span>
    </button>
  );
}

/** What nobody knows, said beside the button that finds out. */
export function Unheard({ review }: { review: Review }) {
  const { t } = useWords();
  const [title, body] =
    t.problems[
      review.unsure === 'reject' ? 'rejectUnavailable' : 'unavailable'
    ]!;
  return (
    <p id={NOTE} className="hd-unheard">
      <AlertTriangle size={18} aria-hidden />
      <span>
        <b>{title}</b> <span>{body}</span>
      </span>
    </p>
  );
}
