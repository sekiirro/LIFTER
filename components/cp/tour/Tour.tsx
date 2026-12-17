'use client';

import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { X } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { markMilestoneSeen } from '../../../lib/client-portal/milestones';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  availableSteps,
  placeCard,
  readTourMemory,
  SPOT_PAD,
  TOUR_EVENT,
  TOUR_KEY,
  type Rect,
  type TourStep,
} from '../../../lib/client-portal/tour';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import styles from './Tour.module.css';

function visibleAnchor(anchor: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(
    `[data-tour="${anchor}"]`,
  )) {
    const r = el.getBoundingClientRect();
    if (
      r.width > 0 &&
      r.height > 0 &&
      getComputedStyle(el).visibility !== 'hidden'
    )
      return el;
  }
  return null;
}

/** Device-local cache: the paused step, and an optimistic "done" until the server confirms (CP-BG-05). */
function remember(value: string) {
  try {
    window.localStorage.setItem(TOUR_KEY, value);
  } catch {
    /* storage unavailable: the paused step is simply not remembered */
  }
}

function recall(): string | null {
  try {
    return window.localStorage.getItem(TOUR_KEY);
  } catch {
    return 'done';
  }
}

/**
 * P8-1 — mascot-guided tour over the real client shell (spotlight cutout +
 * anchored card, structure from 21st Product Tour 26918). The mascot rides
 * on the card and glides between the real tabs, bell and account button.
 * Modal while open: the shell behind is inert, focus stays in the card and
 * returns to where it was. Reduced motion: no glide, no hop.
 * Starts on the `cp:tour` event, on `?tour=1`, or once automatically on
 * Today (`auto`), resuming a paused tour at its step.
 */
export function Tour({
  locale,
  auto = false,
  plansAvailable = true,
  serverDone,
}: {
  locale: Locale;
  auto?: boolean;
  plansAvailable?: boolean;
  /** Server-recorded completion: authoritative over the device cache. */
  serverDone?: boolean;
}) {
  const t = cpCopy(locale);
  const id = useId();
  const reduced = usePrefersReducedMotion();
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [cardSize, setCardSize] = useState({ width: 340, height: 220 });
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const start = useCallback(
    (from?: string) => {
      const list = availableSteps(
        plansAvailable,
        (a) => visibleAnchor(a) !== null,
      );
      const at = from
        ? Math.max(
            0,
            list.findIndex((s) => s.id === from),
          )
        : 0;
      returnFocus.current = document.activeElement as HTMLElement | null;
      setSteps(list);
      setIndex(at);
    },
    [plansAvailable],
  );

  const close = useCallback(() => {
    remember('done');
    void markMilestoneSeen('tour_v1', 'done').catch(() => undefined);
    setSteps(null);
    const back = returnFocus.current;
    requestAnimationFrame(() => back?.focus?.());
  }, []);

  // Triggers: event, ?tour=1, first visit on Today, paused tour.
  useEffect(() => {
    const onEvent = () => start();
    window.addEventListener(TOUR_EVENT, onEvent);
    const url = new URL(window.location.href);
    let timer: number | undefined;
    if (url.searchParams.get('tour') === '1') {
      // Strip the flag only when the tour actually starts (effects may re-run).
      timer = window.setTimeout(() => {
        url.searchParams.delete('tour');
        window.history.replaceState(window.history.state, '', url);
        start();
      }, 400);
    } else if (auto && !serverDone) {
      const memory = readTourMemory(recall());
      // Never stack on another modal (e.g. the Plans Ready moment): wait it out.
      const attempt = (from?: string) => {
        if (document.querySelector('[aria-modal="true"]'))
          timer = window.setTimeout(() => attempt(from), 1000);
        else start(from);
      };
      // A local "done" the server never recorded (RPC failed / pre-migration device): sync it up, no replay.
      if (memory.kind === 'done' && serverDone === false)
        void markMilestoneSeen('tour_v1', 'done').catch(() => undefined);
      if (memory.kind === 'new')
        timer = window.setTimeout(() => attempt(), 1200);
      else if (memory.kind === 'paused')
        timer = window.setTimeout(() => attempt(memory.step), 1200);
    }
    return () => {
      window.removeEventListener(TOUR_EVENT, onEvent);
      window.clearTimeout(timer);
    };
  }, [auto, serverDone, start]);

  const step = steps?.[index] ?? null;

  // Remember progress so a reload resumes (intro/done are not resumable).
  useEffect(() => {
    if (step && step.id !== 'done')
      remember(step.id === 'intro' ? 'today' : step.id);
  }, [step]);

  // Measure the anchor and viewport; follow resize and scroll.
  useLayoutEffect(() => {
    if (!step) return;
    const measure = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      const el = step.anchor ? visibleAnchor(step.anchor) : null;
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ x: r.x, y: r.y, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  useLayoutEffect(() => {
    if (!step || !card.current) return;
    const el = card.current;
    const ro = new ResizeObserver(() =>
      setCardSize({ width: el.offsetWidth, height: el.offsetHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [step]);

  // Modal: shell behind is inert; focus the primary action on every step.
  useEffect(() => {
    if (!steps) return;
    const shell = root.current?.closest('[data-cp-shell]');
    const behind = shell
      ? Array.from(shell.children).filter((c) => c !== root.current)
      : [];
    behind.forEach((el) => el.setAttribute('inert', ''));
    return () => behind.forEach((el) => el.removeAttribute('inert'));
  }, [steps]);
  useEffect(() => {
    if (step) primary.current?.focus({ preventScroll: true });
  }, [step]);

  const total = steps?.length ?? 0;
  const last = index === total - 1;
  const next = () => (last ? close() : setIndex((i) => i + 1));
  const prev = () => setIndex((i) => Math.max(0, i - 1));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab' && card.current) {
      const items = Array.from(
        card.current.querySelectorAll<HTMLElement>('button:not([disabled])'),
      );
      const first = items[0];
      const end = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        end?.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    const rtl = locale === 'ar';
    if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) {
      event.preventDefault();
      next();
    } else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
      event.preventDefault();
      prev();
    }
  };

  const pos = placeCard(rect, cardSize, viewport);
  const spot = rect
    ? {
        x: rect.x - SPOT_PAD,
        y: rect.y - SPOT_PAD,
        width: rect.width + SPOT_PAD * 2,
        height: rect.height + SPOT_PAD * 2,
      }
    : { x: viewport.width / 2, y: viewport.height / 2, width: 0, height: 0 };
  const move = reduced ? { duration: 0 } : spring.calm;
  const L = (s: string) => localizeUiDigits(s, locale);

  return (
    <div ref={root} data-cp-tour="">
      <AnimatePresence>
        {step ? (
          <motion.div
            key="tour"
            className={styles.layer}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.2 }}
          >
            <svg
              className={styles.scrim}
              aria-hidden
              width="100%"
              height="100%"
            >
              <defs>
                <mask id={`${id}-mask`}>
                  <rect width="100%" height="100%" fill="white" />
                  <motion.rect
                    rx={18}
                    fill="black"
                    initial={false}
                    animate={spot}
                    transition={move}
                  />
                </mask>
              </defs>
              <rect
                width="100%"
                height="100%"
                className={styles.dim}
                mask={`url(#${id}-mask)`}
              />
              <motion.rect
                rx={18}
                className={styles.ring}
                initial={false}
                animate={{ ...spot, opacity: rect ? 1 : 0 }}
                transition={move}
              />
            </svg>
            <motion.div
              ref={card}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${id}-t`}
              aria-describedby={`${id}-b`}
              className={styles.card}
              data-side={pos.side}
              initial={false}
              animate={{ x: pos.x, y: pos.y }}
              transition={move}
              onKeyDown={onKeyDown}
            >
              <motion.img
                key={step.id}
                src="/client-portal/mascot-320.webp"
                width={64}
                height={79}
                alt=""
                className={styles.mascot}
                initial={reduced ? false : { y: 10, rotate: -6, opacity: 0.6 }}
                animate={{ y: 0, rotate: 0, opacity: 1 }}
                transition={reduced ? { duration: 0 } : spring.character}
                draggable={false}
              />
              <div className={styles.head}>
                <span className={styles.count}>
                  {L(
                    t('tour.step', {
                      n: formatUiNumber(index + 1, locale),
                      total: formatUiNumber(total, locale),
                    }),
                  )}
                </span>
                {!last ? (
                  <button
                    type="button"
                    className={`${styles.skip} cp-press`}
                    onClick={close}
                  >
                    <X size={14} aria-hidden />
                    {t('tour.skip')}
                  </button>
                ) : null}
              </div>
              <div aria-live="polite">
                <h2 id={`${id}-t`} className={styles.title}>
                  {t(step.title)}
                </h2>
                <p id={`${id}-b`} className={styles.body}>
                  {t(step.body)}
                </p>
              </div>
              <div className={styles.foot}>
                <div className={styles.dots} aria-hidden>
                  {steps!.map((s, i) => (
                    <span
                      key={s.id}
                      className={styles.dot}
                      data-on={i === index ? '' : undefined}
                    />
                  ))}
                </div>
                <div className={styles.actions}>
                  {index > 0 && !last ? (
                    <button
                      type="button"
                      className={`${styles.secondary} cp-press`}
                      onClick={prev}
                    >
                      {t('tour.prev')}
                    </button>
                  ) : null}
                  <button
                    ref={primary}
                    type="button"
                    className={`${styles.primary} cp-press`}
                    onClick={next}
                  >
                    {index === 0
                      ? t('tour.start')
                      : last
                        ? t('tour.finish')
                        : t('tour.next')}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
