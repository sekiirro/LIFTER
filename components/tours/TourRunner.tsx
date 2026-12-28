'use client';

/*
 * The product tour people take (P10-2), one engine for every portal and for the studio's preview.
 *
 * The page fades into its own background and one place keeps its colour: the light. The card sits beside it. Between
 * steps nothing is taken down: the light walks to the next place, the card rides along, and only the words change.
 *
 * Safety: the runner never clicks, submits or changes anything for the person. A step may wait for the person's own
 * press only on places that are on the allow-list (lib/tours/places.ts); anywhere else it shows Next, whatever the
 * tour says. Presses pass through the light only while a step waits for one.
 */
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { ChevronLeft, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { Tour, TourStep } from '../../lib/platform-owner/releases';
import {
  needsScroll,
  placeTooltip,
  resolveStep,
  samePath,
  spotlight,
  veilPath,
  visiblePart,
  type Rect,
  type Size,
} from '../../lib/tours/engine';
import {
  canPress,
  placeName,
  pressLeadsTo,
  upToDate,
} from '../../lib/tours/places';
import { Drain } from './Drain';
import { bringIn, clippers, findPlace, rectOf, uncover } from './dom';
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
  /** "Press {place} to go on". Without {place} it is shown as it is. */
  clickHint: string;
  close: string;
  /** Shown when none of the steps could be shown, so the person is never left with nothing. */
  gone?: string;
};

export type TourEnd = 'finished' | 'skipped';

/** The longest a step waits for a slow page. A page that opened and went still is decided sooner (STILL_MS). */
const WAIT_MS = 10_000;
const POLL_MS = 80;
/** How long a finished page may stay unchanged before a place counts as missing. */
const STILL_MS = 2000;
/** The light moves on a spring without bounce, and keeps its speed when it is sent somewhere else on the way. */
const WALK = { type: 'spring', visualDuration: 0.46, bounce: 0 } as const;
const RADIUS = 16;

type Light = Record<
  'x' | 'y' | 'width' | 'height' | 'radius',
  MotionValue<number>
>;

export function TourRunner({
  tour,
  locale,
  host,
  labels,
  onEnd,
  /** `fixed` covers the window; `contained` fills the nearest positioned parent (studio preview). */
  layer = 'fixed',
  waitMs = WAIT_MS,
  startAt = 0,
  onStep,
}: {
  tour: Tour;
  locale: 'en' | 'ar';
  host: TourHost;
  labels: TourLabels;
  onEnd: (end: TourEnd, stepIndex: number) => void;
  layer?: 'fixed' | 'contained';
  waitMs?: number;
  /** Step to open on. */
  startAt?: number;
  /** Told each time a step is on screen. Records nothing by itself. */
  onStep?: (stepIndex: number) => void;
}) {
  const id = useId();
  const rtl = locale === 'ar';
  const reduced = usePrefersReducedMotion();
  // A part that was renamed since the tour was made is looked for under its name of today.
  const steps = useMemo(() => upToDate(tour).steps, [tour]);
  const total = steps.length;
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(0, startAt), Math.max(0, total - 1)),
  );
  const [direction, setDirection] = useState<1 | -1>(1);
  /** The step on screen. It stays there while the next one is being found. */
  const [shown, setShown] = useState<{
    index: number;
    anchored: boolean;
    /** What is written on the place, for one that LIFTER has no name for. */
    words: string | null;
  } | null>(null);
  const [firstReachable, setFirstReachable] = useState(0);
  const [slow, setSlow] = useState(false);
  const [nothing, setNothing] = useState(total === 0);
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });
  const [cardSize, setCardSize] = useState<Size>({ width: 340, height: 180 });
  const [room, setRoom] = useState<number | null>(null);
  const [target, setTarget] = useState<Rect | null>(null);
  const moving = shown !== null && shown.index !== index;
  const card = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const element = useRef<HTMLElement | null>(null);
  const cuts = useRef<HTMLElement[]>([]);
  const ended = useRef(false);
  const placed = useRef(false);

  const end = useCallback(
    (how: TourEnd) => {
      if (ended.current) return;
      ended.current = true;
      onEnd(how, index);
      const back = returnFocus.current;
      requestAnimationFrame(() => {
        if (back?.isConnected) back.focus({ preventScroll: true });
      });
    },
    [index, onEnd],
  );

  useEffect(() => {
    const at = document.activeElement as HTMLElement | null;
    returnFocus.current = at && at !== document.body ? at : null;
  }, []);

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = index + dir;
      // While the next step is on its way, an impatient press must not jump over it. Going back always works.
      if (dir === 1 && moving) return;
      if (next < firstReachable) return;
      if (next >= total) return end('finished');
      setDirection(dir);
      setIndex(next);
    },
    [end, firstReachable, index, moving, total],
  );

  // Open the step's page, wait for its place, then show it, show it in the middle, or pass over it.
  useEffect(() => {
    const step = steps[index];
    if (!step || nothing) return;
    let cancelled = false;
    let timer: number | undefined;
    const late = window.setTimeout(() => setSlow(true), 500);
    const started = Date.now();
    // After "press this" the person's own press is already opening the page. Only help if it does not arrive.
    const from = shown ? steps[shown.index] : null;
    const pressed = pressLeadsTo(from?.waitForClick ? from.anchor : null);
    let ask = started + (pressed && samePath(pressed, step.path) ? 1500 : 0);
    let still = { bulk: -1, since: started };
    const attempt = () => {
      if (cancelled) return;
      if (Date.now() >= ask && !samePath(host.path(), step.path)) {
        ask = Infinity;
        host.navigate(step.path);
      }
      const doc = host.document();
      const onPage = samePath(host.path(), step.path);
      const el =
        doc && onPage && step.anchor ? findPlace(doc, step.anchor) : null;
      // A page that has finished and stopped changing will not bring the place any more.
      if (doc && onPage && doc.readyState === 'complete') {
        const bulk = doc.getElementsByTagName('*').length;
        if (bulk !== still.bulk || doc.querySelector('[aria-busy="true"]'))
          still = { bulk, since: Date.now() };
      } else still = { bulk: -1, since: Date.now() };
      const settled =
        step.anchor === null
          ? onPage
          : el !== null || Date.now() - still.since > STILL_MS;
      if (!settled && Date.now() - started < waitMs) {
        timer = window.setTimeout(attempt, POLL_MS);
        return;
      }
      window.clearTimeout(late);
      setSlow(false);
      const result = resolveStep(step, el !== null);
      if (result.kind === 'skip') {
        const next = index + direction;
        if (next >= total) {
          // Nothing of the tour could be shown at all: say so instead of closing without a word.
          if (!shown && direction === 1) return setNothing(true);
          return end('finished');
        }
        if (next < 0) {
          // Nothing to go back to. Stay where the person was, and take Back away.
          const here = shown?.index ?? 0;
          setFirstReachable(here);
          setDirection(1);
          setIndex(here);
          return;
        }
        setIndex(next);
        return;
      }
      element.current = result.anchored ? el : null;
      cuts.current = el ? clippers(el) : [];
      if (el) {
        const view = host.viewport();
        const r = rectOf(el);
        const cut = visiblePart(r, cuts.current.map(rectOf));
        if (
          needsScroll(r, view) ||
          !cut ||
          cut.height < Math.min(r.height, view.height) * 0.6
        )
          bringIn(el, { smooth: !reduced });
        timer = window.setTimeout(
          () => !cancelled && uncover(el, host.viewport().height),
          reduced ? 30 : 420,
        );
      }
      setShown({
        index,
        anchored: result.anchored,
        words: el?.getAttribute('aria-label') ?? el?.textContent ?? null,
      });
      onStep?.(index);
    };
    attempt();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(late);
    };
    // host is stable per mount; re-run only when the step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, nothing]);

  const step: TourStep | null = shown ? (steps[shown.index] ?? null) : null;

  /* The light ------------------------------------------------------------------------------- */

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const width = useMotionValue(0);
  const height = useMotionValue(0);
  const radius = useMotionValue(RADIUS);
  /* Each part fades by itself: a layer that fades as one would hide the page from the colour filter. */
  const arrive = useMotionValue(0);
  useEffect(() => {
    const run = animate(arrive, 1, { duration: reduced ? 0 : 0.3 });
    return () => run.stop();
  }, [arrive, reduced]);
  const light = useMemo<Light>(
    () => ({ x, y, width, height, radius }),
    [x, y, width, height, radius],
  );
  const size = useRef<Size>({ width: 0, height: 0 });
  const clip = useTransform([x, y, width, height, radius], (v: number[]) => {
    const [a, b, c, d, r] = v as [number, number, number, number, number];
    return `path(evenodd, "${veilPath(size.current, { x: a, y: b, width: c, height: d }, r)}")`;
  });
  const lit = useTransform([width, height], (v: number[]) =>
    v[0]! > 2 && v[1]! > 2 ? 1 : 0,
  );

  const shine = useCallback(
    (to: Rect, r: number, jump: boolean) => {
      const next = { ...to, radius: r };
      for (const key of Object.keys(light) as (keyof Light)[]) {
        const value = light[key];
        if (jump) {
          value.stop();
          value.set(next[key]);
        } else if (value.get() !== next[key]) animate(value, next[key], WALK);
      }
    },
    [light],
  );

  // Follow the place through scrolling, resizing, zoom, the on-screen keyboard and late rendering.
  useLayoutEffect(() => {
    if (!shown || shown.index !== index) return;
    const doc = host.document();
    const win = doc?.defaultView ?? window;
    const now = steps[shown.index];
    let last = '';
    const measure = () => {
      const view = host.viewport();
      size.current = view;
      let el = element.current;
      const page = host.document();
      if (
        now?.anchor &&
        shown.anchored &&
        (!el || !el.isConnected || el.ownerDocument !== page)
      ) {
        el = page ? findPlace(page, now.anchor) : null;
        element.current = el;
        cuts.current = el ? clippers(el) : [];
      }
      const seen = el?.isConnected
        ? visiblePart(rectOf(el), [
            { x: 0, y: 0, width: view.width, height: view.height },
            ...cuts.current.map(rectOf),
          ])
        : null;
      const zoom = layer === 'fixed' ? window.visualViewport : null;
      const key = JSON.stringify([
        view,
        seen,
        zoom ? [zoom.height, zoom.offsetTop] : null,
      ]);
      if (key === last) return;
      last = key;
      setViewport(view);
      setRoom(
        zoom && zoom.height < view.height - 1
          ? zoom.height + zoom.offsetTop
          : null,
      );
      setTarget(seen);
      if (seen && now?.spotlight !== false) {
        const hole = spotlight(seen, view);
        const corner = el
          ? parseFloat(getComputedStyle(el).borderRadius) || 0
          : 0;
        const r = Math.min(Math.max(corner + 6, 12), 28, hole.height / 2);
        if (!placed.current) {
          // The first light opens from the middle of its place.
          shine(
            {
              x: hole.x + hole.width / 2,
              y: hole.y + hole.height / 2,
              width: 0,
              height: 0,
            },
            r,
            true,
          );
        }
        shine(hole, r, reduced);
      } else {
        const cx = light.x.get() + light.width.get() / 2 || view.width / 2;
        const cy = light.y.get() + light.height.get() / 2 || view.height / 2;
        shine(
          { x: cx, y: cy, width: 0, height: 0 },
          RADIUS,
          reduced || !placed.current,
        );
      }
      placed.current = true;
    };
    measure();
    win.addEventListener('resize', measure);
    win.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    const poll = window.setInterval(measure, 300);
    return () => {
      win.removeEventListener('resize', measure);
      win.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, index, reduced]);

  // Going to another page: the light closes onto what was pressed and opens again on the new page.
  useEffect(() => {
    if (!moving || !shown) return;
    const from = steps[shown.index];
    const to = steps[index];
    if (!from || !to || samePath(from.path, to.path)) return;
    shine(
      {
        x: light.x.get() + light.width.get() / 2,
        y: light.y.get() + light.height.get() / 2,
        width: 0,
        height: 0,
      },
      RADIUS,
      reduced,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, index]);

  /* The card --------------------------------------------------------------------------------- */

  const anchored = Boolean(shown?.anchored && target);
  const waits = Boolean(
    step?.waitForClick && anchored && canPress(step.anchor),
  );
  // The on-screen keyboard or a zoomed page leaves less room than the window says.
  const space = room ? { ...viewport, height: room } : viewport;
  const at = placeTooltip(
    anchored ? target : null,
    cardSize,
    space,
    step?.placement ?? 'auto',
    rtl,
  );
  const cardX = useMotionValue(0);
  const cardY = useMotionValue(0);
  const cardPlaced = useRef(false);
  useLayoutEffect(() => {
    if (!shown || viewport.width === 0) return;
    const jump = reduced || !cardPlaced.current;
    cardPlaced.current = true;
    if (jump) {
      cardX.stop();
      cardY.stop();
      cardX.set(at.x);
      cardY.set(at.y);
      return;
    }
    animate(cardX, at.x, WALK);
    animate(cardY, at.y, WALK);
  }, [shown, at.x, at.y, viewport.width, reduced, cardX, cardY]);

  useLayoutEffect(() => {
    const el = card.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const read = () =>
      setCardSize({ width: el.offsetWidth, height: el.offsetHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [step !== null, nothing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each step hands the keyboard its main button, or the card itself when the person has to press the page.
  useEffect(() => {
    if (!shown || moving) return;
    (primary.current ?? card.current)?.focus({ preventScroll: true });
  }, [shown, moving, waits]);

  /* The person ------------------------------------------------------------------------------- */

  const goNext = useRef(go);
  useEffect(() => {
    goNext.current = go;
  }, [go]);

  // "Press this": only the person's own press on the lit place moves on. Tab reaches the place and comes back.
  useEffect(() => {
    const el = element.current;
    if (!waits || moving || !el) return;
    const press = () => goNext.current(1);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      e.preventDefault();
      window.focus();
      const buttons = card.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled])',
      );
      (e.shiftKey ? buttons?.[buttons.length - 1] : buttons?.[0])?.focus();
    };
    el.addEventListener('click', press);
    el.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('click', press);
      el.removeEventListener('keydown', key);
    };
  }, [waits, moving, shown]);

  // Escape works wherever the keyboard is, also inside the page.
  useEffect(() => {
    const docs = new Set(
      [document, host.document()].filter((d): d is Document => d !== null),
    );
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      end('skipped');
    };
    docs.forEach((d) => d.addEventListener('keydown', key, true));
    return () =>
      docs.forEach((d) => d.removeEventListener('keydown', key, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [end, shown]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab' && card.current) {
      const items = Array.from(
        card.current.querySelectorAll<HTMLElement>('button:not([disabled])'),
      );
      const first = items[0];
      const lastItem = items[items.length - 1];
      const atEnd =
        document.activeElement === (event.shiftKey ? first : lastItem) ||
        document.activeElement === card.current;
      if (!atEnd) return;
      event.preventDefault();
      if (waits && element.current && document.activeElement !== card.current) {
        element.current.ownerDocument.defaultView?.focus();
        element.current.focus({ preventScroll: true });
      } else (event.shiftKey ? lastItem : first)?.focus();
      return;
    }
    if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') && !waits) {
      event.preventDefault();
      go(1);
    } else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
      event.preventDefault();
      go(-1);
    }
  };

  const text = (b: { en: string; ar: string }) =>
    rtl ? b.ar || b.en : b.en || b.ar;
  const last = shown?.index === total - 1;
  const canGoBack = shown !== null && shown.index > firstReachable;
  const hint = labels.clickHint.split('{place}');
  const pressName = step?.anchor
    ? placeName(step.anchor, locale, shown?.words)
    : '';

  if (nothing)
    return (
      <div
        className="tr-root"
        data-layer={layer}
        dir={rtl ? 'rtl' : 'ltr'}
        lang={locale}
        data-tour-runner=""
      >
        <div className="tr-layer">
          <div className="tr-veil" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tour.name || labels.close}
            className="tr-card tr-middle"
          >
            <p className="tr-body">{labels.gone ?? labels.skip}</p>
            <div className="tr-foot">
              <button
                type="button"
                className="tr-primary"
                autoFocus
                onClick={() => end('skipped')}
              >
                {labels.close}
              </button>
            </div>
          </div>
        </div>
      </div>
    );

  return (
    <div
      className="tr-root"
      data-layer={layer}
      dir={rtl ? 'rtl' : 'ltr'}
      lang={locale}
      data-tour-runner=""
    >
      <div className="tr-layer">
        {waits && !moving ? null : <div className="tr-block" />}
        <Drain x={x} y={y} width={width} height={height} opacity={arrive} />
        <motion.div
          className="tr-veil"
          style={{ clipPath: clip, WebkitClipPath: clip, opacity: arrive }}
          aria-hidden
        />
        <motion.div
          className="tr-light"
          data-press={(waits && !moving) || undefined}
          aria-hidden
          style={{ x, y, width, height, borderRadius: radius, opacity: lit }}
        />
        {step ? (
          <motion.div
            ref={card}
            role="dialog"
            aria-modal={!waits}
            aria-labelledby={`${id}-t`}
            aria-describedby={`${id}-b`}
            tabIndex={-1}
            className="tr-card"
            data-side={at.side}
            data-busy={(moving && slow) || undefined}
            style={{ x: cardX, y: cardY }}
            initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={
              reduced
                ? { duration: 0 }
                : { ...WALK, opacity: { duration: 0.18 } }
            }
            onKeyDown={onKeyDown}
          >
            <div ref={words} className="tr-words" aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={step.id}
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: moving ? 0.35 : 1,
                    transition: {
                      duration: reduced ? 0 : 0.22,
                      delay: reduced || moving ? 0 : 0.14,
                    },
                  }}
                  exit={{
                    opacity: 0,
                    transition: { duration: reduced ? 0 : 0.09 },
                  }}
                >
                  <h2 id={`${id}-t`} className="tr-title">
                    <bdi>{text(step.title)}</bdi>
                  </h2>
                  {text(step.body) ? (
                    <p id={`${id}-b`} className="tr-body">
                      <bdi>{text(step.body)}</bdi>
                    </p>
                  ) : (
                    <span id={`${id}-b`} hidden />
                  )}
                  {waits ? (
                    <p className="tr-hint">
                      {hint[0]}
                      {hint.length > 1 ? <strong>{pressName}</strong> : null}
                      {hint[1]}
                    </p>
                  ) : null}
                </motion.div>
              </AnimatePresence>
            </div>
            <button
              type="button"
              className="tr-close"
              aria-label={labels.skip}
              title={labels.skip}
              onClick={() => end('skipped')}
            >
              <X size={17} strokeWidth={2.2} aria-hidden />
            </button>
            <div className="tr-foot">
              <span className="tr-progress">
                <span className="tr-only">
                  {labels.stepOf
                    .replace('{n}', String((shown?.index ?? 0) + 1))
                    .replace('{total}', String(total))}
                </span>
                {total <= 9 ? (
                  <span className="tr-ticks" aria-hidden>
                    {steps.map((s, i) => (
                      <i
                        key={s.id}
                        data-on={i === shown?.index || undefined}
                        data-past={(shown && i < shown.index) || undefined}
                      />
                    ))}
                  </span>
                ) : (
                  <span className="tr-count" aria-hidden dir="ltr">
                    {(shown?.index ?? 0) + 1} / {total}
                  </span>
                )}
              </span>
              {canGoBack ? (
                <button
                  type="button"
                  className="tr-back"
                  aria-label={labels.back}
                  title={labels.back}
                  onClick={() => go(-1)}
                >
                  <ChevronLeft
                    size={20}
                    strokeWidth={2.2}
                    className="rtl:rotate-180"
                    aria-hidden
                  />
                </button>
              ) : !last ? (
                <button
                  type="button"
                  className="tr-plain"
                  onClick={() => end('skipped')}
                >
                  {labels.skip}
                </button>
              ) : null}
              {waits ? null : (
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
          </motion.div>
        ) : null}
      </div>
    </div>
  );
}
