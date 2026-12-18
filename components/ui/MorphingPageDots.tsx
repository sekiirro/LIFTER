'use client';

/**
 * C42 Morphing Page Dots (ruixen.ui, 21st id 7865).
 * Upstream source: components/vendor/s87__morphing-page-dots/commit-a/upstream/component.tsx.
 * Delta table: components/vendor/s87__morphing-page-dots/DELTA-P04.md & docs/p14w/DELTA-P14W.md.
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type Props = {
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  label: string;
  previousLabel: string;
  nextLabel: string;
  pageLabel: (pageNumber: number, totalPages: number) => string;
  dir?: 'ltr' | 'rtl';
  disabled?: boolean;
};

const subscribeHydrated = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;

export default function MorphingPageDots({
  total,
  page,
  onPageChange,
  label,
  previousLabel,
  nextLabel,
  pageLabel,
  dir = 'ltr',
  disabled = false,
}: Props) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(
    subscribeHydrated,
    getClientHydrated,
    getServerHydrated,
  );
  const reduce = mounted && Boolean(prefersReduced);
  // SOL-09: adapt dot window to 3 on narrow viewports (<= 380px) so 44px targets never overflow 320px.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 380px)');
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const dotRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const pendingFocusPage = useRef<number | null>(null);

  useEffect(() => {
    if (pendingFocusPage.current === null) return;
    const target = pendingFocusPage.current;
    pendingFocusPage.current = null;
    dotRefs.current[target]?.focus();
  }, [page]);

  if (total < 2) return null;

  const maxDots = compact ? 3 : 5;
  const half = Math.floor(maxDots / 2);
  const start = Math.max(0, Math.min(page - half, total - maxDots));
  const pages = Array.from(
    { length: Math.min(total, maxDots) },
    (_, index) => start + index,
  );

  const goTo = (nextPage: number, focusDot = false) => {
    if (disabled) return;
    const clamped = Math.max(0, Math.min(total - 1, nextPage));
    if (clamped === page) return;
    if (focusDot) pendingFocusPage.current = clamped;
    onPageChange(clamped);
  };

  const onDotKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const prevKey = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const nextKey = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key === prevKey) {
      event.preventDefault();
      goTo(index - 1, true);
    } else if (event.key === nextKey) {
      event.preventDefault();
      goTo(index + 1, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      goTo(0, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      goTo(total - 1, true);
    }
  };

  const arrowClass =
    'grid size-[var(--hit-min)] shrink-0 place-items-center rounded-[var(--radius-capsule)] border-0 bg-transparent text-[var(--label-2-solid)] transition-colors hover:text-[var(--label)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tint)] disabled:pointer-events-none disabled:opacity-30 cursor-pointer';

  return (
    <nav
      aria-label={label}
      dir={dir}
      data-testid="morphing-page-dots"
      className="flex max-w-full flex-wrap items-center justify-center gap-1 sm:gap-2"
    >
      <button
        type="button"
        aria-label={previousLabel}
        disabled={disabled || page <= 0}
        onClick={() => goTo(page - 1)}
        className={arrowClass}
      >
        <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
      </button>

      <div className="flex items-center gap-0.5">
        {pages.map((pageIdx) => {
          const isActive = pageIdx === page;
          return (
            <button
              key={pageIdx}
              ref={(el) => {
                if (el) dotRefs.current[pageIdx] = el;
                else delete dotRefs.current[pageIdx];
              }}
              type="button"
              disabled={disabled}
              aria-label={pageLabel(pageIdx + 1, total)}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => goTo(pageIdx)}
              onKeyDown={(event) => onDotKeyDown(event, pageIdx)}
              className="grid size-[var(--hit-min)] shrink-0 cursor-pointer place-items-center rounded-[var(--radius-capsule)] border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tint)] disabled:cursor-default disabled:opacity-50"
            >
              <motion.span
                aria-hidden="true"
                className={`relative block ${
                  isActive ? 'bg-[var(--tint)]' : 'bg-[var(--label-3)]'
                }`}
                initial={false}
                animate={{
                  width: isActive ? 28 : 10,
                  height: 10,
                  borderRadius: 9999,
                }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 300, damping: 24 }
                }
              >
                {isActive && !reduce ? (
                  <AnimatePresence>
                    <motion.span
                      key={`ripple-${pageIdx}`}
                      className="pointer-events-none absolute inset-0 rounded-[var(--radius-capsule)] bg-[var(--tint)]/30 motion-reduce:hidden"
                      initial={{ scale: 0.8, opacity: 0.6 }}
                      animate={{ scale: 1.6, opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.6 }}
                    />
                  </AnimatePresence>
                ) : null}
              </motion.span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        aria-label={nextLabel}
        disabled={disabled || page >= total - 1}
        onClick={() => goTo(page + 1)}
        className={arrowClass}
      >
        <ChevronRight className="size-5 rtl:rotate-180" aria-hidden="true" />
      </button>
    </nav>
  );
}
