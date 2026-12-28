'use client';

/* A window that is the thing that was pressed, grown. It can be sent back at any moment, from wherever it has got to. */
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { layerNode } from './kit';
import { calm, GLIDE } from './move';

const Closing = createContext<() => void>(() => undefined);
function Inside({ render }: { render: (close: () => void) => ReactNode }) {
  return render(useContext(Closing));
}
const OUT = { duration: 300, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
export function Window({
  from,
  label,
  close: closeWord,
  onClose,
  className,
  children,
}: {
  from: DOMRect | null;
  label: string;
  close: string;
  onClose: () => void;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const going = useRef(false);
  /** Where the focus was, and goes back to. */
  const before = useRef<Element | null>(null);
  /** The window as small as what was pressed, where it was pressed. Scaled as one picture, so nothing in it is ever missing or cut. */
  const small = useCallback(
    (end: DOMRect) => {
      if (!from) return { transform: 'scale(0.96)' };
      const size = Math.max(0.16, Math.min(0.92, from.width / end.width));
      return {
        transform: `translate(${from.left + from.width / 2 - (end.left + end.width / 2)}px, ${from.top + from.height / 2 - (end.top + end.height / 2)}px) scale(${size})`,
      };
    },
    [from],
  );
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || calm()) return;
    const grow = [
      node.animate(
        [small(node.getBoundingClientRect()), { transform: 'none' }],
        GLIDE,
      ),
      node.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 140,
        easing: 'ease-out',
      }),
    ];
    return () => grow.forEach((run) => run.cancel());
    // Only once, from where it was pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = useCallback(() => {
    if (going.current) return;
    going.current = true;
    const node = box.current;
    if (!node || calm()) return onClose();
    // From wherever it has got to.
    const now = getComputedStyle(node).transform;
    for (const run of node.getAnimations()) run.cancel();
    const end = node.getBoundingClientRect();
    veil.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 260,
      easing: 'ease-out',
      fill: 'forwards',
    });
    node.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }],
      { duration: 230, easing: 'ease-out', fill: 'forwards' },
    );
    const back = node.animate([{ transform: now }, small(end)], {
      ...OUT,
      fill: 'forwards',
    });
    back.onfinish = back.oncancel = onClose;
  }, [small, onClose]);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal
        container={typeof document === 'undefined' ? undefined : layerNode()}
      >
        <Dialog.Overlay ref={veil} className="nt-veil" />
        <Dialog.Content
          ref={box}
          className={`nt-window d3-window ${className ?? ''}`}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            before.current = document.activeElement;
            const at = e.currentTarget as HTMLElement;
            (at.querySelector<HTMLElement>('[data-first]') ?? at).focus({
              preventScroll: true,
            });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (before.current instanceof HTMLElement)
              before.current.focus({ preventScroll: true });
          }}
        >
          <div className="d3-window-in">
            <Dialog.Title className="sr-only">{label}</Dialog.Title>
            <Closing.Provider value={close}>
              <Inside render={children} />
            </Closing.Provider>
          </div>
          {/* Beside what scrolls, not in it: the way out is always there. */}
          <button
            type="button"
            className="d3-window-x"
            aria-label={closeWord}
            onClick={close}
          >
            <X size={18} aria-hidden />
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
