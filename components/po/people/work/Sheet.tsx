'use client';

/** A sheet from the end of the page, or from below on a phone. The page behind it waits; Escape and the dark part close it. */
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTeam } from '../store';

export function Sheet({
  title,
  sub,
  wide,
  low,
  onClose,
  children,
  foot,
}: {
  title: string;
  sub?: ReactNode;
  wide?: boolean;
  /** It has little to say, and is only as tall as that. */ low?: boolean;
  onClose: () => void;
  children: ReactNode;
  foot?: ReactNode;
}) {
  const { t, locale } = useTeam(),
    box = useRef<HTMLDialogElement>(null),
    shut = useRef(false),
    opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = box.current!;
    opener.current ??= document.activeElement as HTMLElement | null;
    const from = opener.current;
    if (!el.open) el.showModal();
    (
      el.querySelector<HTMLElement>('[data-first]') ??
      el.querySelector<HTMLElement>('h2')
    )?.focus({ preventScroll: true });
    /* What opened it is in hand again afterwards. */
    return () => {
      if (from?.isConnected)
        window.setTimeout(
          () =>
            (document.activeElement === document.body ||
              !document.activeElement) &&
            from.focus({ preventScroll: true }),
          0,
        );
    };
  }, []);
  /* The sheet says something new, a month that was closed for example: that is where the focus goes. */
  const was = useRef(title);
  useEffect(() => {
    if (was.current === title) return;
    was.current = title;
    box.current
      ?.querySelector<HTMLElement>('h2')
      ?.focus({ preventScroll: true });
  }, [title]);
  /* Whatever had the focus was answered and is gone: it goes to the heading, never to nowhere. */
  useEffect(() => {
    if (document.activeElement === document.body)
      box.current
        ?.querySelector<HTMLElement>('h2')
        ?.focus({ preventScroll: true });
  });
  const close = () => {
    if (shut.current) return;
    shut.current = true;
    const el = box.current!;
    el.dataset.out = '';
    window.setTimeout(
      onClose,
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200,
    );
  };
  return (
    <dialog
      ref={box}
      className="wk-dialog"
      lang={locale}
      data-wide={wide || undefined}
      data-low={low || undefined}
      aria-labelledby="wk-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onMouseDown={(e) => e.target === box.current && close()}
    >
      <div className="wk-dialog-in">
        <header>
          <div>
            <h2 id="wk-sheet-title" tabIndex={-1}>
              {title}
            </h2>
            {sub ? <p>{sub}</p> : null}
          </div>
          <button
            type="button"
            className="ptr-tm-ico"
            aria-label={t.close}
            onClick={close}
          >
            <X size={19} aria-hidden />
          </button>
        </header>
        <div className="wk-dialog-body">{children}</div>
        {foot ? <footer>{foot}</footer> : null}
      </div>
    </dialog>
  );
}
