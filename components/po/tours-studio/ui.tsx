'use client';

/** The small parts Product Tours is built from. */
import { X } from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import { Dialog, DropdownMenu, Popover, Tooltip } from 'radix-ui';
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { toursCopy, type ToursCopy } from './copy';

export const OUT = [0.23, 1, 0.32, 1] as const;
/** What travels: a place, a card, a picture. No bounce, and it keeps its speed when sent somewhere else. */
export const WALK = {
  type: 'spring',
  visualDuration: 0.46,
  bounce: 0,
} as const;
export const SETTLE = {
  type: 'spring',
  visualDuration: 0.3,
  bounce: 0.1,
} as const;

export type Words = { locale: 'en' | 'ar'; dir: 'ltr' | 'rtl'; c: ToursCopy };
const WordsCtx = createContext<Words | null>(null);
export function WordsScope({
  locale,
  children,
}: {
  locale: 'en' | 'ar';
  children: ReactNode;
}) {
  const value = useMemo<Words>(
    () => ({
      locale,
      dir: locale === 'ar' ? 'rtl' : 'ltr',
      c: toursCopy(locale),
    }),
    [locale],
  );
  return <WordsCtx.Provider value={value}>{children}</WordsCtx.Provider>;
}
export function useWords(): Words {
  const value = useContext(WordsCtx);
  if (!value) throw new Error('useWords needs WordsScope');
  return value;
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
export const usePhone = () => useMedia('(max-width: 767px)');
/** The shell keeps a bar along the bottom up to here, over whatever fills the window. */
export const useNarrow = () => useMedia('(max-width: 1023px)');
export const useTouch = () => useMedia('(hover: none)');

export function useSize<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Before the first paint, so nothing is ever drawn at a size it does not have.
  useLayoutEffect(() => {
    if (!node) return;
    const read = () =>
      setSize({ width: node.clientWidth, height: node.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);
  return [setNode, size, node] as const;
}

/** Layers open inside the top layer when the studio is there, so nothing opens underneath it. */
const LayerCtx = createContext<HTMLElement | null>(null);
export const LayerScope = LayerCtx.Provider;
export const useLayer = () => useContext(LayerCtx) ?? undefined;

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: 'main' | 'soft' | 'quiet' | 'danger';
  icon?: ReactNode;
};
export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { look = 'soft', icon, className = '', children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`tg-btn tg-${look} ${className}`}
      {...rest}
    >
      {icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
});

export function Tip({
  label,
  side = 'top',
  children,
}: {
  label: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}) {
  const { dir, locale } = useWords();
  const layer = useLayer();
  // A finger cannot rest on a button, and the button already carries its name.
  if (useTouch()) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal container={layer}>
        <Tooltip.Content
          className="tg tg-tip"
          side={side}
          sideOffset={7}
          collisionPadding={10}
          dir={dir}
          lang={locale}
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export const Icon = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    label: string;
    keys?: string;
    side?: 'top' | 'bottom' | 'left' | 'right';
    small?: boolean;
  }
>(function Icon(
  { label, keys, side = 'top', small, className = '', children, ...rest },
  ref,
) {
  return (
    <Tip
      side={side}
      label={
        <>
          {label}
          {keys ? <kbd dir="ltr">{keys}</kbd> : null}
        </>
      }
    >
      <button
        ref={ref}
        type="button"
        aria-label={label}
        data-small={small || undefined}
        className={`tg-icon ${className}`}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  );
});

/** One of a few. The chosen ground slides under the choice. */
export function Tray<T extends string>({
  label,
  value,
  options,
  onChange,
  strong,
  small,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; name?: string }[];
  onChange: (next: T) => void;
  strong?: boolean;
  small?: boolean;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  return (
    <div
      role="group"
      aria-label={label}
      className="tg-tray"
      data-strong={strong || undefined}
      data-small={small || undefined}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.name}
          onClick={() => onChange(o.value)}
        >
          {o.value === value ? (
            <motion.i
              layoutId={`${id}-on`}
              transition={reduced ? { duration: 0 } : SETTLE}
              aria-hidden
            />
          ) : null}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Opens out of what was pressed; a sheet from the bottom on a phone. */
export function Pop({
  open,
  onOpenChange,
  trigger,
  title,
  children,
  width = 320,
  align = 'end',
  side = 'bottom',
  className = '',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  title: string;
  children: ReactNode;
  width?: number;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}) {
  const phone = usePhone();
  const { dir, locale } = useWords();
  const layer = useLayer();
  const reduced = useReducedMotion();
  if (phone)
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
        <SheetBody
          open={open}
          onClose={() => onOpenChange(false)}
          title={title}
          className={className}
        >
          {children}
        </SheetBody>
      </Dialog.Root>
    );
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <AnimatePresence>
        {open ? (
          <Popover.Portal forceMount container={layer}>
            <Popover.Content
              asChild
              forceMount
              align={align}
              side={side}
              sideOffset={8}
              collisionPadding={14}
              aria-label={title}
            >
              <motion.div
                className={`tg tg-pop ${className}`}
                dir={dir}
                lang={locale}
                data-tg-layer=""
                style={{
                  inlineSize: `min(${width}px, calc(100vw - 28px))`,
                  transformOrigin:
                    'var(--radix-popover-content-transform-origin)',
                }}
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{
                  opacity: 0,
                  scale: reduced ? 1 : 0.98,
                  transition: { duration: 0.11, ease: OUT },
                }}
                transition={{ scale: SETTLE, opacity: { duration: 0.12 } }}
              >
                {children}
              </motion.div>
            </Popover.Content>
          </Popover.Portal>
        ) : null}
      </AnimatePresence>
    </Popover.Root>
  );
}

function SheetBody({
  open,
  onClose,
  title,
  className = '',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const { c, dir, locale } = useWords();
  const layer = useLayer();
  const reduced = useReducedMotion();
  const home = useHome(open);
  const drag = useDragControls();
  return (
    <AnimatePresence>
      {open ? (
        <Dialog.Portal forceMount container={layer}>
          <Dialog.Overlay asChild forceMount>
            <motion.div
              className="tg-shade"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
          </Dialog.Overlay>
          <Dialog.Content
            asChild
            forceMount
            aria-describedby={undefined}
            {...home}
          >
            <motion.div
              className={`tg tg-sheet ${className}`}
              dir={dir}
              lang={locale}
              data-tg-layer=""
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={
                reduced
                  ? { opacity: 0 }
                  : { y: '100%', transition: { duration: 0.22, ease: OUT } }
              }
              transition={{ type: 'spring', visualDuration: 0.34, bounce: 0 }}
              drag="y"
              dragControls={drag}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.03, bottom: 1 }}
              onDragEnd={(_, at) => {
                // Far enough, or thrown.
                if (at.offset.y > 120 || at.velocity.y > 520) onClose();
              }}
            >
              <header
                className="tg-sheet-head"
                onPointerDown={(e) => {
                  if (!(e.target as Element).closest('button')) drag.start(e);
                }}
              >
                <span className="tg-grab" aria-hidden />
                <Dialog.Title>{title}</Dialog.Title>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="tg-icon"
                    aria-label={c.close}
                  >
                    <X size={19} strokeWidth={2.2} aria-hidden />
                  </button>
                </Dialog.Close>
              </header>
              {children}
            </motion.div>
          </Dialog.Content>
        </Dialog.Portal>
      ) : null}
    </AnimatePresence>
  );
}

/*
 * Where focus was before a layer opened by itself. A menu or sheet is gone by the time the question it led to closes,
 * so its own opener is remembered instead.
 */
const homes = new WeakMap<Element, HTMLElement>();
let lastHome: HTMLElement | null = null;
const homeOf = (el: Element | null): HTMLElement | null => {
  if (!(el instanceof HTMLElement) || el === document.body) return null;
  const layer = el.closest('[data-tg-layer]');
  if (!layer) return el;
  const id = layer.getAttribute('aria-labelledby');
  const opener =
    layer.getAttribute('role') === 'menu' && id
      ? document.getElementById(id)
      : null;
  return opener ?? homes.get(layer) ?? null;
};
export function useFocusHomes() {
  useEffect(() => {
    const on = (e: FocusEvent) => {
      const home = homeOf(e.target as Element);
      if (home) lastHome = home;
    };
    document.addEventListener('focusin', on);
    return () => {
      document.removeEventListener('focusin', on);
      lastHome = null;
    };
  }, []);
}
function useHome(open: boolean) {
  const home = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) home.current = homeOf(document.activeElement) ?? lastHome;
  }, [open]);
  return {
    onOpenAutoFocus: (e: Event) => {
      if (e.currentTarget instanceof Element && home.current)
        homes.set(e.currentTarget, home.current);
    },
    onCloseAutoFocus: (e: Event) => {
      const to = home.current;
      if (!to?.isConnected) return;
      e.preventDefault();
      to.focus({ preventScroll: true });
    },
  };
}

/** A sheet the page opens by itself, not from a button of its own. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetBody open={open} onClose={onClose} title={title}>
        {children}
      </SheetBody>
    </Dialog.Root>
  );
}

/** A question the page asks. */
export function Ask({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const { dir, locale } = useWords();
  const layer = useLayer();
  const reduced = useReducedMotion();
  const home = useHome(open);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {open ? (
          <Dialog.Portal forceMount container={layer}>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="tg-shade"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              aria-describedby={undefined}
              {...home}
            >
              <motion.div
                className="tg tg-dialog"
                dir={dir}
                lang={locale}
                data-tg-layer=""
                style={{ x: '-50%', y: '-50%' }}
                initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{
                  opacity: 0,
                  scale: reduced ? 1 : 0.98,
                  transition: { duration: 0.12 },
                }}
                transition={{ scale: SETTLE, opacity: { duration: 0.14 } }}
              >
                <Dialog.Title>{title}</Dialog.Title>
                {children}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        ) : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}

export function Menu({
  trigger,
  label,
  children,
  align = 'end',
}: {
  trigger: ReactNode;
  label: string;
  children: ReactNode;
  align?: 'start' | 'end';
}) {
  const { dir, locale } = useWords();
  const layer = useLayer();
  return (
    <DropdownMenu.Root dir={dir} modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal container={layer}>
        <DropdownMenu.Content
          className="tg tg-pop tg-menu"
          align={align}
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          lang={locale}
          data-tg-layer=""
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function Item({
  icon,
  children,
  bad,
  disabled,
  onSelect,
}: {
  icon?: ReactNode;
  children: ReactNode;
  bad?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenu.Item
      className="tg-item"
      data-tone={bad ? 'bad' : undefined}
      disabled={disabled}
      onSelect={onSelect}
    >
      {icon}
      <span>{children}</span>
    </DropdownMenu.Item>
  );
}

/* ---- one short line at a time, with one way back */
export type Toast = {
  id: number;
  text: string;
  act?: { label: string; run: () => void };
};
type Say = (text: string, act?: Toast['act']) => void;
const ToastCtx = createContext<Say>(() => {});
export const useSay = () => useContext(ToastCtx);
export function useToasts() {
  const [toast, setToast] = useState<Toast | null>(null);
  const n = useRef(0);
  const say = useCallback<Say>((text, act) => {
    n.current += 1;
    setToast({ id: n.current, text, act });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(
      () => setToast((now) => (now?.id === toast.id ? null : now)),
      toast.act ? 10_000 : 3400,
    );
    return () => window.clearTimeout(t);
  }, [toast]);
  return { toast, say, clear: useCallback(() => setToast(null), []) };
}
export const ToastScope = ToastCtx.Provider;
export function ToastLine({
  toast,
  clear,
  full,
  docked,
}: {
  toast: Toast | null;
  clear: () => void;
  /** The studio fills the window. */
  full?: boolean;
  /** A panel stands along the bottom. */
  docked?: boolean;
}) {
  const reduced = useReducedMotion();
  const line = useRef<HTMLDivElement>(null);
  // Over a studio that fills the window as well: the last one shown is the one on top.
  useEffect(() => {
    const el = line.current;
    if (!el || !full || !toast || typeof el.showPopover !== 'function') return;
    el.setAttribute('popover', 'manual');
    el.showPopover();
    return () => {
      if (el.matches(':popover-open')) el.hidePopover();
      el.removeAttribute('popover');
    };
  }, [toast, full]);
  return (
    <div ref={line} className="tg-line" role="status" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {toast ? (
          <motion.div
            key={toast.id}
            className="tg-toast"
            data-full={docked || undefined}
            initial={{ opacity: 0, y: reduced ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{
              opacity: 0,
              y: reduced ? 0 : 8,
              transition: { duration: 0.14 },
            }}
            transition={SETTLE}
          >
            <span>{toast.text}</span>
            {toast.act ? (
              <button
                type="button"
                onClick={() => {
                  toast.act?.run();
                  clear();
                }}
              >
                {toast.act.label}
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export const typingIn = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
export const layerOpen = () =>
  document.querySelector('[data-tg-layer]') !== null;
