'use client';

/* The lab's own controls: digits that turn, numbers that can be pulled, and notes that open on demand. */
import { Info as InfoIcon, RotateCcw } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLabStore } from './store';
import { isTogether, travelNumber } from './together';
import { cx } from './ui';

/* ---- Digits, and numbers that can be pulled --------------------------------------------------------- */

export { Roll, Scrub } from './numbers';

/**
 * A plain number that travels to its new value when many change for one reason, and simply changes otherwise. React
 * draws only the first and the last; the steps between are written straight to the text.
 */
export function Count({
  value,
  show,
  order = 0,
}: {
  value: number;
  show: (value: number) => string;
  /** Its place among those that change together: the first ones lead by a breath. */
  order?: number;
}) {
  const node = useRef<HTMLSpanElement>(null);
  const seen = useRef(value);
  const say = useRef(show);
  const turn = useRef(order);
  useLayoutEffect(() => {
    say.current = show;
    turn.current = order;
  });
  useLayoutEffect(() => {
    const from = seen.current;
    const text = node.current?.firstChild;
    if (from === value) return;
    if (!text || !isTogether()) {
      /* It may have been stopped on its way. What it says is always the number itself. */
      seen.current = value;
      if (text) text.nodeValue = say.current(value);
      return;
    }
    text.nodeValue = say.current(from);
    return travelNumber(
      from,
      value,
      (now, done) => {
        seen.current = done ? value : now;
        text.nodeValue = say.current(seen.current);
      },
      { wait: 40 + Math.min(turn.current, 9) * 22 },
    );
    /* Its place in the row may change while it travels, and that is no reason to stop. */
  }, [value]);
  return <span ref={node}>{show(value)}</span>;
}

/* ---- Notes on demand ------------------------------------------------------------------------------- */

/**
 * The dark note: hover, keyboard focus or a tap opens it. Wraps any trigger; alone it is a small "i".
 * `figure` puts the number first, the way a coach reads it.
 */
export function Info({
  label,
  figure,
  title,
  children,
  side = 'top',
  align = 'center',
  trigger,
  className,
}: {
  /** What a screen reader hears for the button. */
  label: string;
  figure?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  trigger?: ReactNode;
  className?: string;
}) {
  const locale = useLabStore().get().init.locale;
  const [open, setOpen] = useState(false);
  const was = useRef(false);
  return (
    <Tooltip.Root open={open} onOpenChange={setOpen} delayDuration={220}>
      <Tooltip.Trigger
        type="button"
        className={cx('nx-info', className)}
        aria-label={label}
        data-bare={trigger ? '' : undefined}
        onPointerDown={() => {
          was.current = open;
        }}
        onClick={(event) => {
          // A finger has no hover, so a tap opens it and the next one closes it.
          event.preventDefault();
          event.stopPropagation();
          const { pointerType } = event.nativeEvent as PointerEvent;
          setOpen(pointerType === 'mouse' || !was.current);
        }}
      >
        {trigger ?? <InfoIcon size={14} strokeWidth={2} aria-hidden />}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          className="nx-tip"
          data-rich=""
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
        >
          {figure && <strong>{figure}</strong>}
          {title && <b>{title}</b>}
          {children && <span>{children}</span>}
          <Tooltip.Arrow width={12} height={6} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Puts a value back to what the client gave. Appears only when there is something to put back. */
export function Restore({
  show,
  label,
  onClick,
}: {
  show: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="nx-restore"
      data-show={show || undefined}
      inert={!show}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <RotateCcw size={13} strokeWidth={2.2} aria-hidden />
    </button>
  );
}

/* ---- Room that opens and closes -------------------------------------------------------------------- */

/** The size of a node, read when it changes and never while nothing does. */
export function useSize<T extends HTMLElement>() {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const watch = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: T | null) => {
    watch.current?.disconnect();
    if (!node) return;
    const read = () =>
      setSize((was) =>
        was?.width === node.offsetWidth && was.height === node.offsetHeight
          ? was
          : { width: node.offsetWidth, height: node.offsetHeight },
      );
    read();
    watch.current = new ResizeObserver(read);
    watch.current.observe(node);
  }, []);
  return [ref, size] as const;
}

/** Opens its own room downwards. What is inside is ready before the room is, so nothing pops in at the end. */
export function Fold({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx('nx-fold', className)}
      data-open={open || undefined}
      inert={!open}
    >
      <div>{children}</div>
    </div>
  );
}

/** The thumb behind the chosen one of several. It is placed at once on first sight and travels afterwards. */
export function useThumb<T extends HTMLElement>(key: unknown) {
  const box = useRef<T>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = (still?: boolean) => {
      const at = box.current?.querySelector<HTMLElement>('[data-on]');
      const node = thumb.current;
      if (!node) return;
      if (!at) {
        node.style.opacity = '0';
        return;
      }
      if (still || !node.style.width) node.style.transition = 'none';
      node.style.opacity = '1';
      node.style.width = `${at.offsetWidth}px`;
      node.style.height = `${at.offsetHeight}px`;
      node.style.transform = `translate(${at.offsetLeft}px, ${at.offsetTop}px)`;
      if (node.style.transition) {
        void node.offsetWidth;
        node.style.transition = '';
      }
    };
    place();
    let was = box.current?.offsetWidth;
    const watch = new ResizeObserver(() => {
      const now = box.current?.offsetWidth;
      if (now === was) return;
      was = now;
      place(true);
    });
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, [key]);
  return [box, thumb] as const;
}
