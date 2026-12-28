'use client';

/**
 * The question before an answer that cannot be taken back. It opens beside what was pressed, never under the pointer, and takes the
 * focus itself, so a second click, a third one or a key that is held can raise it and nothing more.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useTeam } from '../store';
import { say } from './words';

export function Sure({
  says,
  go,
  busy,
  onGo,
  onCancel,
}: {
  says: ReactNode;
  go: ReactNode;
  busy?: boolean;
  onGo: () => void;
  onCancel: () => void;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    box = useRef<HTMLDivElement>(null),
    from = useRef<HTMLElement | null>(null);
  useEffect(() => {
    from.current ??= document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const cancel = () => {
    from.current?.focus({ preventScroll: true });
    onCancel();
  };
  const now = useRef(cancel);
  useEffect(() => {
    now.current = cancel;
  });
  /* Escape takes back the question, not the sheet it stands in, wherever the focus went. */
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      now.current();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);
  return (
    <div
      ref={box}
      className="wk-sure"
      role="alertdialog"
      aria-label={typeof says === 'string' ? says : undefined}
      tabIndex={-1}
    >
      <p>{says}</p>
      <div className="wk-row">
        <button
          type="button"
          className="ptr-tm-btn"
          data-main
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy) return;
            from.current?.focus({ preventScroll: true });
            onGo();
          }}
        >
          {go}
        </button>
        <button
          type="button"
          className="ptr-tm-btn"
          data-quiet
          onClick={cancel}
        >
          {w.cancel}
        </button>
      </div>
    </div>
  );
}
