'use client';

/** The small parts this page is built from. */
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import { Dialog, Popover, Tooltip } from 'radix-ui';
import {
  forwardRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { Keys, usePhone } from './shared/kit';
import { useStudio, useWords } from './shared/studio';
import { OUT, settle, unfold } from './move';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: 'main' | 'soft' | 'quiet';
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
      className={`fr-btn fr-${look} ${className}`}
      {...rest}
    >
      {icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
});

export function Tip({
  label,
  keys,
  side = 'top',
  children,
}: {
  label: ReactNode;
  keys?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}) {
  const { dir } = useWords();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          className="fr-tip fr-studio"
          side={side}
          sideOffset={7}
          collisionPadding={10}
          dir={dir}
        >
          {label}
          {keys ? <Keys of={keys} /> : null}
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
    side?: 'top' | 'bottom';
  }
>(function Icon(
  { label, keys, side = 'top', className = '', children, ...rest },
  ref,
) {
  return (
    <Tip label={label} keys={keys} side={side}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        className={`fr-icon ${className}`}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  );
});

/** Opens out of what was pressed. On a phone it is a sheet that can be thrown away. */
export function Pop({
  open,
  onOpenChange,
  trigger,
  title,
  children,
  width = 340,
  align = 'start',
  side = 'bottom',
  className = '',
  quietFocus = false,
  gather = false,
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
  quietFocus?: boolean;
  /** Leaves by shrinking into what opened it. */ gather?: boolean;
}) {
  const phone = usePhone();
  const { dir } = useWords();
  const reduced = useReducedMotion();
  if (phone)
    return (
      <>
        <span
          style={{ display: 'contents' }}
          onClickCapture={() => onOpenChange(true)}
        >
          {trigger}
        </span>
        <Sheet
          open={open}
          onOpenChange={onOpenChange}
          title={title}
          className={className}
        >
          {children}
        </Sheet>
      </>
    );
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <AnimatePresence>
        {open ? (
          <Popover.Portal forceMount>
            <Popover.Content
              asChild
              forceMount
              align={align}
              side={side}
              sideOffset={8}
              collisionPadding={14}
              aria-label={title}
              onOpenAutoFocus={
                quietFocus ? (e) => e.preventDefault() : undefined
              }
              onCloseAutoFocus={(e) => {
                const at = document.activeElement;
                if (
                  at instanceof HTMLElement &&
                  at.matches('input, textarea') &&
                  !at.closest('.fr-pop')
                )
                  e.preventDefault();
              }}
            >
              <motion.div
                className={`fr-studio fr-pop ${className}`}
                dir={dir}
                data-fs-layer
                style={{
                  inlineSize: `min(${width}px, calc(100vw - 28px))`,
                  transformOrigin:
                    'var(--radix-popover-content-transform-origin)',
                }}
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{
                  opacity: 0,
                  scale: reduced ? 1 : gather ? 0.12 : 0.97,
                  transition: gather
                    ? {
                        duration: 0.28,
                        ease: [0.5, 0, 0.2, 1],
                        opacity: { duration: 0.12, delay: 0.16 },
                      }
                    : { duration: 0.11, ease: OUT },
                }}
                transition={{ scale: settle, opacity: { duration: 0.12 } }}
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

export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  className = '',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const { dir } = useWords();
  const reduced = useReducedMotion();
  const drag = useDragControls();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fr-scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.18 } }}
                transition={{ duration: 0.2 }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              aria-describedby={undefined}
              onOpenAutoFocus={(e) => e.preventDefault()}
            >
              <motion.div
                className={`fr-studio fr-sheet ${className}`}
                dir={dir}
                data-fs-layer
                initial={reduced ? { opacity: 0 } : { y: '100%' }}
                animate={reduced ? { opacity: 1 } : { y: 0 }}
                exit={
                  reduced
                    ? { opacity: 0 }
                    : {
                        y: '100%',
                        transition: {
                          duration: 0.22,
                          ease: [0.32, 0.72, 0, 1],
                        },
                      }
                }
                transition={{ type: 'spring', visualDuration: 0.36, bounce: 0 }}
                drag="y"
                dragControls={drag}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.03, bottom: 1 }}
                onDragEnd={(_e, i) => {
                  if (i.offset.y > 110 || i.velocity.y > 520)
                    onOpenChange(false);
                }}
              >
                <div
                  className="fr-sheet-grab"
                  onPointerDown={(e) => drag.start(e)}
                >
                  <i aria-hidden />
                  <Dialog.Title>{title}</Dialog.Title>
                </div>
                <div className="fr-sheet-in">{children}</div>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        ) : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Opens by its real height. Reversible at any moment, and never clips a focus ring once it is open. */
export function Unfold({
  open,
  children,
  className = '',
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [still, setStill] = useState(open);
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="in"
          className={className}
          style={{
            overflow: still ? 'visible' : 'clip',
            overflowClipMargin: 8,
          }}
          initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduced ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0 } }
              : {
                  height: 0,
                  opacity: 0,
                  transition: {
                    height: { type: 'spring', visualDuration: 0.24, bounce: 0 },
                    opacity: { duration: 0.1 },
                  },
                }
          }
          transition={{
            height: unfold,
            opacity: { duration: 0.2, delay: 0.04 },
          }}
          onAnimationStart={() => setStill(false)}
          onAnimationComplete={() => setStill(true)}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** A choice between a few: the light slides to the chosen one. */
export function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
  id,
}: {
  value: T;
  options: readonly (readonly [T, ReactNode])[];
  onChange: (v: T) => void;
  label: string;
  id: string;
}) {
  return (
    <div
      className="fr-choice"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
          e.key
        ];
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        const flip =
          getComputedStyle(e.currentTarget).direction === 'rtl' &&
          /Left|Right/.test(e.key)
            ? -d
            : d;
        const at = options.findIndex(([v]) => v === value);
        const next = options[(at + flip + options.length) % options.length]!;
        onChange(next[0]);
        (
          e.currentTarget.querySelector(
            `[data-v="${next[0]}"]`,
          ) as HTMLElement | null
        )?.focus();
      }}
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          data-v={v}
          aria-checked={v === value}
          tabIndex={v === value ? 0 : -1}
          onClick={() => onChange(v)}
        >
          {v === value ? (
            <motion.i
              layoutId={`choice-${id}`}
              className="fr-choice-on"
              transition={settle}
              aria-hidden
            />
          ) : null}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}

export function Toasts() {
  const { toast, clearToast, ar } = useStudio();
  return (
    <div className="fr-toasts" role="status" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {toast ? (
          <motion.div
            key={toast.id}
            className="fr-toast"
            data-tone={toast.tone}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.13 } }}
            transition={settle}
          >
            <span>{toast.text}</span>
            {toast.undo ? (
              <button
                type="button"
                onClick={() => {
                  toast.undo?.();
                  clearToast();
                }}
              >
                {ar ? 'رجّعها' : 'Undo'}
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Initials on a quiet disc, tinted per person so a group reads as people. */
const HUES = ['feel', 'amount', 'time', 'choice', 'body'] as const;
/** One letter in Arabic, two in Latin. Emoji and signs around a name are not letters, and half an emoji is not a character. */
export function initialsOf(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .flatMap((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? []);
  if (!letters.length) return [...name.trim()][0] ?? '';
  return /[\u0600-\u06ff]/.test(name)
    ? letters[0]!
    : letters.slice(0, 2).join('');
}
export function Face({
  name,
  seed,
  size = 28,
}: {
  name: string;
  seed: string;
  size?: number;
}) {
  const n = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return (
    <span
      className="fr-face"
      data-f={HUES[n % 5]}
      style={{ inlineSize: size, blockSize: size, fontSize: size * 0.4 }}
      aria-hidden
    >
      {initialsOf(name)}
    </span>
  );
}
