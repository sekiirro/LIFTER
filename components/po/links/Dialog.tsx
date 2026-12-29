'use client';

/** Two surfaces over the page: a dialog in the middle for making a link, and the Dashboard's side panel for reading one. */
import { X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useWords } from './logic';

/** Opens and closes the browser's own dialog, and keeps what it holds until it has left the screen. */
function useDialog(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
  onGone?: () => void,
  onOpen?: () => void,
) {
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);
  const cb = useRef({ onGone, onOpen });
  useEffect(() => {
    cb.current = { onGone, onOpen };
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.removeAttribute('data-pull');
      el.showModal();
      /* Left alone, a browser starts on the first button it finds, which is the one that closes. */
      (el.querySelector<HTMLElement>('[data-first]') ?? el).focus({
        preventScroll: true,
      });
      cb.current.onOpen?.();
    }
    if (open || !kept) return;
    if (el.open) el.close();
    let live = true;
    void Promise.allSettled(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ).then(() => {
      if (!live) return;
      setKept(false);
      cb.current.onGone?.();
    });
    return () => {
      live = false;
    };
  }, [open, kept, ref]);
  /* The keyboard of a phone takes half of the room: the field that is being filled in stays in sight. */
  useEffect(() => {
    if (!open) return;
    const stay = () => {
      const at = document.activeElement;
      if (at instanceof HTMLInputElement && ref.current?.contains(at))
        at.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('resize', stay);
    return () => window.removeEventListener('resize', stay);
  }, [open, ref]);
  return open || kept;
}

/** On a phone the surface follows the finger from its top edge and leaves with its speed. */
function usePull(
  dialog: RefObject<HTMLDialogElement | null>,
  panel: RefObject<HTMLElement | null>,
  onAsk: () => void,
) {
  const pull = useRef<{ y: number; at: number } | null>(null);
  const drop = (e: PointerEvent) => {
    const from = pull.current;
    pull.current = null;
    if (!from || !dialog.current || !panel.current) return;
    const by = e.clientY - from.y;
    const speed = by / Math.max(1, e.timeStamp - from.at);
    panel.current.style.removeProperty('translate');
    dialog.current.removeAttribute('data-pull');
    if (by > 120 || (by > 24 && speed > 0.5)) onAsk();
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      if ((e.target as Element).closest('button, input, a')) return;
      pull.current = { y: e.clientY, at: e.timeStamp };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      if (!pull.current || !dialog.current || !panel.current) return;
      const by = e.clientY - pull.current.y;
      dialog.current.setAttribute('data-pull', '');
      /* Pulling up resists instead of stopping dead. */
      panel.current.style.setProperty(
        'translate',
        `0 ${by > 0 ? by : by / 6}px`,
      );
    },
    onPointerUp: drop,
    onPointerCancel: drop,
  };
}
const outside = (e: PointerEvent, el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  );
};

export function Dialog({
  open,
  label,
  box,
  wide,
  head,
  foot,
  onAsk,
  onGone,
  children,
}: {
  open: boolean;
  label: string;
  box: RefObject<HTMLDialogElement | null>;
  wide?: boolean;
  head: ReactNode;
  foot?: ReactNode;
  /** Escape, the backdrop, the close button and a swipe all ask; the page decides. */
  onAsk: () => void;
  onGone?: () => void;
  children: ReactNode;
}) {
  const { t } = useWords();
  const here = useDialog(box, open, onGone);
  const pull = usePull(box, box, onAsk);
  return (
    <dialog
      ref={box}
      aria-label={label}
      tabIndex={-1}
      className="rx-dialog lrs"
      data-wide={wide || undefined}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onAsk();
      }}
      /* A browser may close a dialog by itself on a second Escape. What is not copied yet comes back. */
      onClose={(e) => {
        if (e.target !== e.currentTarget || !open) return;
        e.currentTarget.showModal();
        onAsk();
      }}
      onPointerDown={(e) => {
        if (e.target === box.current && outside(e, box.current)) onAsk();
      }}
    >
      {here ? (
        <>
          <header className="rx-dhead" {...pull}>
            {head}
            <button
              type="button"
              className="rx-x"
              aria-label={t.close}
              onClick={onAsk}
            >
              <X size={18} aria-hidden />
            </button>
          </header>
          <div className="rx-body">
            <div className="rx-room">{children}</div>
          </div>
          {foot}
        </>
      ) : null}
    </dialog>
  );
}

/**
 * The Dashboard's focused view, with its own timing: two sheets of LIFTER's colour lead the panel in and end up behind
 * it, the title comes up from behind its line, then the rest in beats. Moves to one shared part when this page is
 * integrated.
 */
export function SidePanel({
  open,
  label,
  lead,
  title,
  sub,
  foot,
  step,
  onClose,
  onGone,
  onOpen,
  children,
}: {
  open: boolean;
  label: string;
  lead: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  foot?: ReactNode;
  /** Goes to the one above or below without closing. */
  step?: ReactNode;
  onClose: () => void;
  onGone?: () => void;
  /** With the panel and the place it will come to rest in. */
  onOpen?: (panel: HTMLElement, home: HTMLElement) => void;
  children: ReactNode;
}) {
  const { t } = useWords();
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const here = useDialog(ref, open, onGone, () => {
    if (panel.current && ref.current) onOpen?.(panel.current, ref.current);
  });
  const pull = usePull(ref, panel, onClose);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      tabIndex={-1}
      className="rx-side lrs"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => open && onClose()}
      onPointerDown={(e) => {
        if (e.target === ref.current && outside(e, ref.current)) onClose();
      }}
    >
      <i className="rx-side-layer" aria-hidden />
      <i className="rx-side-layer" aria-hidden />
      <div className="rx-side-in" ref={panel}>
        {here ? (
          <>
            <header {...pull}>
              {lead}
              <div className="rx-side-title">
                <h2>
                  <span>{title}</span>
                </h2>
                {sub ? <p>{sub}</p> : null}
              </div>
              {step}
              <button
                type="button"
                className="rx-x"
                aria-label={t.close}
                onClick={onClose}
              >
                <X size={18} aria-hidden />
              </button>
            </header>
            <div className="rx-side-body">{children}</div>
            {foot ? <footer>{foot}</footer> : null}
          </>
        ) : null}
      </div>
    </dialog>
  );
}
