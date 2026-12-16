'use client';

/*
 * C26 moumensoliman Expanding Search Dock, S91 adaptation (global search trigger).
 * Structure/motion kept: icon button that scales out, the field springs 48 -> W width,
 * a close button with hover/tap scale. Deltas in DELTAS.md (C26).
 * Typing or Enter hands the text to the command palette; the dock never shows its own results.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { cn } from '../../../lib/utils';
import { useMediaQuery } from './useMediaQuery';
import { useReducedMotionPref, useShellCopy } from './hooks';

export function SearchDock({
  size,
  fieldWidth,
  initialExpanded = false,
  persistent = false,
  triggerRef,
  onOpen,
}: {
  size: number;
  fieldWidth?: number;
  initialExpanded?: boolean;
  /** Keep the expanded field visible in its resting sidebar layout. */
  persistent?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /** Opens the palette; `seed` is any text typed into the dock. */
  onOpen: (seed?: string) => void;
}) {
  const { s } = useShellCopy();
  const inline = useMediaQuery('(min-width: 768px)');
  const reduced = useReducedMotionPref();
  const [expanded, setExpanded] = useState(initialExpanded);
  const container = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const internalTrigger = useRef<HTMLButtonElement | null>(null);
  const trigger = triggerRef ?? internalTrigger;

  const collapse = () => {
    if (persistent) {
      requestAnimationFrame(() => input.current?.focus());
      return;
    }
    setExpanded(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const handoff = (seed: string) => {
    if (!persistent) setExpanded(false);
    onOpen(seed || undefined);
  };

  useEffect(() => {
    if (!expanded || persistent) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [expanded, persistent]);

  const isExpanded = persistent || expanded;

  return (
    <div ref={container} className="relative" data-shell-control="search">
      <AnimatePresence initial={false}>
        {!isExpanded ? (
          <motion.button
            key="icon"
            ref={trigger}
            type="button"
            aria-label={s.searchOpen}
            aria-keyshortcuts="Control+K Meta+K"
            initial={reduced ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
            onClick={() => {
              if (inline) {
                setExpanded(true);
                requestAnimationFrame(() => input.current?.focus());
              } else onOpen();
            }}
            style={{ width: size, height: size }}
            className="flex items-center justify-center rounded-full bg-fill-tertiary text-label transition-colors hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint"
          >
            <Search
              className="size-4 [@media(pointer:coarse)]:size-5"
              aria-hidden
            />
          </motion.button>
        ) : (
          <motion.form
            key="input"
            role="search"
            aria-label={s.searchTitle}
            initial={reduced ? false : { width: size, opacity: 0 }}
            animate={{ width: fieldWidth ?? 248, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { width: size, opacity: 0 }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 300, damping: 30 }
            }
            onSubmit={(event) => {
              event.preventDefault();
              handoff(input.current?.value ?? '');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                collapse();
              }
            }}
            className="relative"
          >
            <div
              style={{ height: size }}
              className="relative flex items-center gap-2 overflow-hidden rounded-full bg-fill-tertiary focus-within:outline-[length:var(--focus-width)] focus-within:outline-solid focus-within:outline-[var(--ring)]"
            >
              <Search
                className="ms-3 size-4 shrink-0 text-label-secondary"
                aria-hidden
              />
              <input
                ref={input}
                type="search"
                aria-label={s.searchOpen}
                placeholder={s.searchTitle}
                onChange={(event) => {
                  if (event.target.value) handoff(event.target.value);
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.value) setExpanded(false);
                }}
                className="min-w-0 flex-1 bg-transparent text-subheadline text-label placeholder:text-label-secondary"
                style={{ outline: 'none' }}
              />
              <kbd
                aria-hidden
                dir="ltr"
                className={cn(
                  'me-1 hidden h-6 min-w-11 shrink-0 items-center justify-center gap-1 rounded-md bg-fill-quaternary px-2 text-caption-1 leading-none text-label-secondary sm:inline-flex',
                )}
              >
                <span>⌘</span>
                <span>K</span>
              </kbd>
              {!persistent ? (
                <motion.button
                  type="button"
                  aria-label={s.searchClose}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={collapse}
                  initial={reduced ? false : { scale: 0 }}
                  animate={{ scale: 1 }}
                  whileHover={reduced ? undefined : { scale: 1.1 }}
                  whileTap={reduced ? undefined : { scale: 0.9 }}
                  className="me-1.5 flex size-6 shrink-0 items-center justify-center rounded-full text-label-secondary hover:bg-fill-tertiary"
                >
                  <X className="size-3.5" aria-hidden />
                </motion.button>
              ) : null}
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
