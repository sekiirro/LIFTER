'use client';

/*
 * Config-driven tour runner (P10-2), one engine for every portal. Adapted from the Client
 * Portal mascot tour (components/cp/tour/Tour.tsx): same spotlight cut-out, animated card and
 * keyboard model, generalised to tour definitions from the Changelog Studio, cross-page steps,
 * waiting for late anchors, safe skips, click-to-continue steps and a host abstraction so the
 * studio can run the exact same tour over a preview frame.
 *
 * Safety: the runner never clicks, submits or changes anything for the person. "Wait for a
 * click" only listens for the person's own click on the highlighted element.
 */
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { Tour } from '../../lib/platform-owner/releases';
import {
  needsScroll,
  placeTooltip,
  resolveStep,
  samePath,
  spotlight,
  type Rect,
  type Size,
} from '../../lib/tours/engine';
import { spring } from '../cp/core/motion';
import { usePrefersReducedMotion } from '../cp/core/usePrefersReducedMotion';
import './tour-runner.css';

/** Where the tour runs: the live app, or a same-origin preview frame. */
export type TourHost = {
  document: () => Document | null;
  viewport: () => Size;
  path: () => string;
  navigate: (path: string) => void;
};

export const windowHost = (navigate: (path: string) => void): TourHost => ({
  document: () => (typeof document === 'undefined' ? null : document),
  viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
  path: () => window.location.pathname,
  navigate,
});

export type TourLabels = {
  next: string;
  back: string;
  skip: string;
  finish: string;
  /** "{n} of {total}" */
  stepOf: string;
  clickHint: string;
  close: string;
};

export type TourEnd = 'finished' | 'skipped';

/** How long a step waits for its page and anchor before it is skipped or centred. */
const WAIT_MS = 2500;
const POLL_MS = 100;

function findAnchor(doc: Document, anchor: string): HTMLElement | null {
  for (const el of doc.querySelectorAll<HTMLElement>(
    `[data-tour="${CSS.escape(anchor)}"]`,
  )) {
    const r = el.getBoundingClientRect();
    if (
      r.width > 0 &&
      r.height > 0 &&
      doc.defaultView?.getComputedStyle(el).visibility !== 'hidden'
    )
      return el;
  }
  return null;
}

export function TourRunner({
  tour,
  locale,
  host,
  labels,
  onEnd,
  /** `fixed` covers the window; `contained` fills the nearest positioned parent (studio preview). */
  layer = 'fixed',
  waitMs = WAIT_MS,
}: {
  tour: Tour;
  locale: 'en' | 'ar';
  host: TourHost;
  labels: TourLabels;
  onEnd: (end: TourEnd, stepIndex: number) => void;
  layer?: 'fixed' | 'contained';
  waitMs?: number;
}) {
  const id = useId();
  const rtl = locale === 'ar';
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [ready, setReady] = useState<{
    index: number;
    anchored: boolean;
  } | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });
  const [cardSize, setCardSize] = useState<Size>({ width: 340, height: 200 });
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const target = useRef<HTMLElement | null>(null);
  const ended = useRef(false);

  const steps = tour.steps;
  const step = steps[index] ?? null;
  const total = steps.length;
  const last = index === total - 1;

  const end = useCallback(
    (how: TourEnd) => {
      if (ended.current) return;
      ended.current = true;
      onEnd(how, index);
      const back = returnFocus.current;
      requestAnimationFrame(() => back?.focus?.({ preventScroll: true }));
    },
    [index, onEnd],
  );

  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
  }, []);

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = index + dir;
      if (next < 0) return;
      if (next >= total) return end('finished');
      setDirection(dir);
      setReady(null);
      setIndex(next);
    },
    [end, index, total],
  );

  // Bring the step's page up, wait for its anchor, then show, centre or skip.
  useEffect(() => {
    if (!step) return;
    let cancelled = false;
    let timer: number | undefined;
    if (!samePath(host.path(), step.path)) host.navigate(step.path);
    const started = Date.now();
    const attempt = () => {
      if (cancelled) return;
      const doc = host.document();
      const onPage = samePath(host.path(), step.path);
      const el =
        doc && onPage && step.anchor ? findAnchor(doc, step.anchor) : null;
      const settled = step.anchor === null ? onPage : el !== null;
      if (!settled && Date.now() - started < waitMs) {
        timer = window.setTimeout(attempt, POLL_MS);
        return;
      }
      const result = resolveStep(step, el !== null);
      if (result.kind === 'skip') {
        const next = index + direction;
        if (next < 0 || next >= total)
          return end(direction === 1 ? 'finished' : 'skipped');
        setIndex(next);
        return;
      }
      target.current = result.anchored ? el : null;
      if (el && needsScroll(el.getBoundingClientRect(), host.viewport()))
        el.scrollIntoView({
          block: 'center',
          inline: 'nearest',
          behavior: reduced ? 'auto' : 'smooth',
        });
      setReady({ index, anchored: result.anchored });
    };
    attempt();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // host is stable per mount; re-run only when the step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Measure the target and follow resize/scroll in the host.
  useLayoutEffect(() => {
    if (!ready || ready.index !== index) return;
    const doc = host.document();
    const win = doc?.defaultView ?? window;
    const measure = () => {
      setViewport(host.viewport());
      const el = target.current;
      if (!el || !el.isConnected) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ x: r.x, y: r.y, width: r.width, height: r.height });
    };
    measure();
    win.addEventListener('resize', measure);
    win.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    const poll = window.setInterval(measure, 400);
    return () => {
      win.removeEventListener('resize', measure);
      win.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      window.clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, index]);

  // "Wait for a click": the person's own click on the highlighted element moves on.
  useEffect(() => {
    if (!ready || !step?.waitForClick || !target.current) return;
    const el = target.current;
    const onClick = () => go(1);
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [ready, step, go]);

  useLayoutEffect(() => {
    if (!ready || !card.current) return;
    const el = card.current;
    const ro = new ResizeObserver(() =>
      setCardSize({ width: el.offsetWidth, height: el.offsetHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  useEffect(() => {
    if (ready) primary.current?.focus({ preventScroll: true });
  }, [ready]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      end('skipped');
      return;
    }
    if (event.key === 'Tab' && card.current) {
      const items = Array.from(
        card.current.querySelectorAll<HTMLElement>('button:not([disabled])'),
      );
      const first = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        lastItem?.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    if (
      event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') &&
      !step?.waitForClick
    ) {
      event.preventDefault();
      go(1);
    } else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
      event.preventDefault();
      go(-1);
    }
  };

  const shown = ready && ready.index === index && step;
  const anchored = Boolean(shown && ready.anchored && rect);
  const hole = spotlight(
    anchored && step?.spotlight !== false ? rect : null,
    viewport,
  );
  const pos = placeTooltip(
    anchored ? rect : null,
    cardSize,
    viewport,
    step?.placement ?? 'auto',
    rtl,
  );
  const move = reduced ? { duration: 0 } : spring.calm;
  const clickThrough = Boolean(shown && step?.waitForClick && anchored);
  const text = (b: { en: string; ar: string }) =>
    locale === 'ar' ? b.ar || b.en : b.en || b.ar;

  return (
    <div
      className="tr-root"
      data-layer={layer}
      dir={rtl ? 'rtl' : 'ltr'}
      lang={locale}
      data-tour-runner=""
    >
      <AnimatePresence>
        {shown ? (
          <motion.div
            key="tour"
            className="tr-layer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.2 }}
          >
            <svg className="tr-scrim" aria-hidden width="100%" height="100%">
              <defs>
                <mask id={`${id}-mask`}>
                  <rect width="100%" height="100%" fill="white" />
                  <motion.rect
                    rx={14}
                    fill="black"
                    initial={false}
                    animate={hole}
                    transition={move}
                  />
                </mask>
              </defs>
              <rect
                width="100%"
                height="100%"
                className="tr-dim"
                mask={`url(#${id}-mask)`}
              />
              <motion.rect
                rx={14}
                className="tr-ring"
                initial={false}
                animate={{
                  ...hole,
                  opacity: anchored && step.spotlight ? 1 : 0,
                }}
                transition={move}
              />
            </svg>
            {/* Blocks the page except the highlighted element when the step waits for a click. */}
            {clickThrough ? (
              <>
                <div
                  className="tr-block"
                  style={{
                    left: 0,
                    top: 0,
                    width: '100%',
                    height: Math.max(0, hole.y),
                  }}
                />
                <div
                  className="tr-block"
                  style={{
                    left: 0,
                    top: hole.y + hole.height,
                    width: '100%',
                    bottom: 0,
                  }}
                />
                <div
                  className="tr-block"
                  style={{
                    left: 0,
                    top: hole.y,
                    width: Math.max(0, hole.x),
                    height: hole.height,
                  }}
                />
                <div
                  className="tr-block"
                  style={{
                    left: hole.x + hole.width,
                    top: hole.y,
                    right: 0,
                    height: hole.height,
                  }}
                />
              </>
            ) : (
              <div className="tr-block" style={{ inset: 0 }} />
            )}
            <motion.div
              ref={card}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${id}-t`}
              aria-describedby={`${id}-b`}
              className="tr-card"
              data-side={pos.side}
              initial={false}
              animate={{ x: pos.x, y: pos.y }}
              transition={move}
              onKeyDown={onKeyDown}
            >
              <div className="tr-head">
                <span className="tr-count">
                  {labels.stepOf
                    .replace('{n}', String(index + 1))
                    .replace('{total}', String(total))}
                </span>
                <button
                  type="button"
                  className="tr-close"
                  aria-label={labels.close}
                  onClick={() => end('skipped')}
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
              <div aria-live="polite">
                <h2 id={`${id}-t`} className="tr-title">
                  {text(step.title)}
                </h2>
                {text(step.body) ? (
                  <p id={`${id}-b`} className="tr-body">
                    {text(step.body)}
                  </p>
                ) : (
                  <span id={`${id}-b`} hidden />
                )}
                {clickThrough ? (
                  <p className="tr-hint">{labels.clickHint}</p>
                ) : null}
              </div>
              <div className="tr-foot">
                <div className="tr-dots" aria-hidden>
                  {steps.map((s, i) => (
                    <span
                      key={s.id}
                      className="tr-dot"
                      data-on={i === index ? '' : undefined}
                    />
                  ))}
                </div>
                <div className="tr-actions">
                  {!last ? (
                    <button
                      type="button"
                      className="tr-plain"
                      onClick={() => end('skipped')}
                    >
                      {labels.skip}
                    </button>
                  ) : null}
                  {index > 0 ? (
                    <button
                      type="button"
                      className="tr-secondary"
                      onClick={() => go(-1)}
                    >
                      {labels.back}
                    </button>
                  ) : null}
                  {clickThrough ? null : (
                    <button
                      ref={primary}
                      type="button"
                      className="tr-primary"
                      onClick={() => go(1)}
                    >
                      {last ? labels.finish : labels.next}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
