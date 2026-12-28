'use client';

/*
 * The page, asleep: a photograph gone grey that ends in the canvas, with one light on it. It stands exactly where the
 * live page will stand, so choosing it moves nothing: the light opens until all of the page is in colour, and the live
 * page takes over underneath.
 *
 * There is only ever one light. Looking at another page, it goes there; over the page it follows the pointer.
 */
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as Pointer,
} from 'react';
import type { Rect } from '../../../lib/tours/engine';
import type { Device } from '../../../lib/tours/health';
import { keyPart, partAt, type Dest } from '../../../lib/tours/find';
import {
  FRAME,
  heightOf,
  partName,
  partsOf,
  pictureOf,
  viewOf,
  type Look,
} from './known';
import { labelAt } from './Stage';
import { OUT, SETTLE, useSize, WALK } from './ui';

/** asleep: choosing · rising: chosen, the light opens · gone: chosen by one of its parts, another picture takes over */
export type Phase = 'asleep' | 'rising' | 'gone';

/* Held on to: a browser that tidies its memory would fetch the photograph again, and the page would be empty meanwhile. */
const seenBefore = new Map<string, HTMLImageElement>();
/** Asks for a photograph once, and says when it can be shown whole. */
export function fetchPicture(src: string): Promise<void> {
  if (seenBefore.has(src)) return Promise.resolve();
  const img = new Image();
  img.src = src;
  const keep = () => void seenBefore.set(src, img);
  return img.decode().then(keep, keep);
}

const LIGHT_ON = { duration: 0.42, ease: OUT } as const;
const OPEN_UP = { duration: 0.52, ease: [0.32, 0.72, 0, 1] } as const;

export function Dusk({
  dest,
  look,
  device,
  part,
  pointed,
  phase,
  opens,
  under,
  onPoint,
  onStart,
  onStep,
  onRisen,
}: {
  dest: Dest;
  look: Look;
  device: Device;
  /** The part that was asked for, by its name or by the pointer. Without one the light is on the page's key part. */
  part: string | null;
  /** The pointer or a finger is on it, so it says its name. */
  pointed: boolean;
  phase: Phase;
  /** Coming back from the open page: the light closes from all of it. */
  opens: 'from-part' | 'from-page';
  /** Pixels at the bottom that something else covers. */
  under: number;
  onPoint: (anchor: string | null) => void;
  onStart: (anchor: string | null) => void;
  /** A finger pushed the page aside. */
  onStep: (by: 1 | -1) => void;
  onRisen: () => void;
}) {
  const reduced = useReducedMotion();
  const [box, size] = useSize<HTMLDivElement>();
  const wanted = pictureOf(dest.portal, dest.path, device, look);

  /* The page before stays until the next photograph can be shown whole: never an empty frame. */
  const [shown, setShown] = useState<{
    dest: Dest;
    look: Look;
    device: Device;
    src: string | null;
  } | null>(() =>
    wanted && seenBefore.has(wanted)
      ? { dest, look, device, src: wanted }
      : null,
  );
  useEffect(() => {
    let live = true;
    const next = { dest, look, device, src: wanted };
    const further = pictureOf(dest.portal, dest.path, device, look, true);
    if (
      !wanted ||
      !further ||
      (seenBefore.has(wanted) && seenBefore.has(further))
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the photograph is already here
      setShown(next);
      return;
    }
    void Promise.all([fetchPicture(wanted), fetchPicture(further)]).then(
      () => live && setShown(next),
    );
    return () => {
      live = false;
    };
  }, [dest, look, device, wanted]);

  const now = shown;
  const view = useMemo(
    () => viewOf(size, now?.device ?? device, 'awake'),
    [size, now, device],
  );
  const parts = useMemo(
    () =>
      now
        ? partsOf(now.dest.portal, now.dest.path, now.device, now.look.locale)
        : [],
    [now],
  );
  /** Photograph pixels to stage pixels. */
  const k = now ? (view.W * view.whole) / FRAME[now.device].width : 1;
  const page: Rect = useMemo(
    () => ({
      x: view.x,
      y: view.y,
      width: view.W * view.whole,
      height: Math.min(view.H * view.whole, size.height - view.y),
    }),
    [view, size.height],
  );
  const tall = now
    ? heightOf(now.dest.portal, now.dest.path, now.device, now.look.locale) * k
    : 0;
  /** What of the page can be seen. */
  const open = Math.max(
    120,
    Math.min(page.height, size.height - under - page.y),
  );

  /* Chosen on the page as it is photographed, so every window lights the same part. */
  const lit = useMemo(
    () =>
      parts.find((p) => p.anchor === part) ??
      keyPart(parts, FRAME[now?.device ?? device]),
    [parts, part, now, device],
  );

  /** How far the page has to come up for the lit part to be seen. */
  const rise = useMemo(() => {
    if (!lit) return 0;
    const height = Math.min(lit.rect.height * k, open - 8);
    if (lit.rect.y * k + height <= open - 24) return 0;
    return Math.min(
      Math.max(0, tall - open),
      Math.max(0, lit.rect.y * k - Math.max(24, (open - height) / 2)),
    );
  }, [lit, k, open, tall]);

  /** The light, in stage pixels. */
  const to = useMemo(() => {
    const all = {
      x: page.x,
      y: page.y,
      width: page.width,
      height: page.height,
      // The same corners as the page has awake.
      r:
        size.width <= 520
          ? 0
          : (now?.device ?? device) === 'phone'
            ? 38 * view.whole
            : 16,
      pan: 0,
    };
    if (phase === 'rising' || !lit) return all;
    const { rect } = lit;
    // In a hand a part often reaches both edges, and the light must not.
    const PAD = under ? 2 : 5;
    const height = Math.min(rect.height * k, open - 8);
    const edge = under ? 6 : 0;
    const x = Math.max(page.x + edge, page.x + rect.x * k - PAD);
    const y = page.y + rect.y * k - rise - PAD;
    const top = Math.max(page.y, y);
    return {
      x,
      y: top,
      width: Math.min(rect.width * k + PAD * 2, page.x + page.width - edge - x),
      height: Math.min(height + PAD * 2, page.y + open - top),
      r: Math.min(16, (height + PAD * 2) / 2),
      pan: rise,
    };
  }, [
    page,
    lit,
    k,
    open,
    rise,
    phase,
    now,
    device,
    under,
    view.whole,
    size.width,
  ]);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const w = useMotionValue(0);
  const h = useMotionValue(0);
  const r = useMotionValue(16);
  const pan = useMotionValue(0);
  const on = useMotionValue(0);
  /** How much of the page is still asleep. */
  const night = useMotionValue(opens === 'from-page' ? 0 : 1);
  const pull = useMotionValue(0);
  const begun = useRef(false);
  const sized = useRef(size);
  const risen = useRef(onRisen);
  useEffect(() => {
    risen.current = onRisen;
  }, [onRisen]);

  useLayoutEffect(() => {
    if (!now || !size.width) return;
    const first = !begun.current;
    const resized =
      sized.current.width !== size.width ||
      sized.current.height !== size.height;
    sized.current = size;
    begun.current = true;
    const all = [
      [x, to.x],
      [y, to.y],
      [w, to.width],
      [h, to.height],
      [r, to.r],
      [pan, to.pan],
    ] as const;
    if (reduced || (resized && !first)) {
      for (const [value, v] of all) value.jump(v);
      on.jump(1);
      night.jump(phase === 'rising' ? 0 : 1);
      if (phase === 'rising') risen.current();
      return;
    }
    if (phase === 'rising') {
      // On a phone the page has less room awake: what is written stands below it.
      const awake = document.querySelector('.tg-stage')?.clientHeight;
      const last = all.map(([value, v]) =>
        animate(
          value,
          value === h && awake ? Math.min(v, awake - page.y) : v,
          OPEN_UP,
        ),
      );
      animate(night, 0, { ...OPEN_UP, duration: 0.4 });
      void Promise.all(last).then(() => risen.current());
      return;
    }
    if (first) {
      if (opens === 'from-page') {
        // From the open page: the colour draws back to the part.
        x.jump(page.x);
        y.jump(page.y);
        w.jump(page.width);
        h.jump(page.height);
        on.jump(1);
      } else {
        // The light comes on: it opens from the middle of the part.
        x.jump(to.x + to.width / 2);
        y.jump(to.y + to.height / 2);
        w.jump(0);
        h.jump(0);
        pan.jump(to.pan);
        animate(on, 1, { duration: 0.2, delay: 0.12 });
      }
      const how = opens === 'from-page' ? WALK : { ...LIGHT_ON, delay: 0.12 };
      for (const [value, v] of all) animate(value, v, how);
      animate(night, 1, { duration: 0.3, ease: OUT });
      return;
    }
    if (night.get() < 1) animate(night, 1, { duration: 0.3, ease: OUT });
    // Sent somewhere else on its way, it turns from where it is.
    for (const [value, v] of all)
      if (value.get() !== v || value.isAnimating()) animate(value, v, WALK);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- moves only when its goal does
  }, [now, size, to, phase, reduced]);

  /*
   * Further down the page, the bar at the bottom of the window is left out of the picture. It stays the same picture
   * on the way up: another one would draw that bar across the page while it moves.
   */
  const src = now
    ? pictureOf(now.dest.portal, now.dest.path, now.device, now.look, rise > 8)
    : null;
  const up = useTransform(pan, (v) => -v);
  const mist = useTransform(night, (v) => v);

  /* Pointing at the page itself */
  const at = (e: Pointer): string | null => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - b.left - page.x;
    const py = e.clientY - b.top - page.y;
    if (px < 0 || py < 0 || px > page.width || py > open) return null;
    return partAt(parts, px / k, (py + pan.get()) / k)?.anchor ?? null;
  };
  const over = (e: Pointer) => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - b.left;
    return px >= page.x && px <= page.x + page.width;
  };
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    far: boolean;
  } | null>(null);
  const leaving = useRef(0);
  const point = (anchor: string | null) => {
    window.clearTimeout(leaving.current);
    if (anchor) onPoint(anchor);
    // Between two parts the light waits a moment before it goes home.
    else leaving.current = window.setTimeout(() => onPoint(null), 180);
  };
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  const asleep = phase === 'asleep';

  /* The name of the part under the pointer. A part that fills the page says it at its foot, never over its own title. */
  const says = (() => {
    if (!pointed || !lit || lit.anchor !== part || !asleep) return null;
    const words = partName(dest.portal, dest.path, lit.anchor, look.locale);
    const label = { width: Math.min(290, 30 + words.length * 9), height: 38 };
    const foot = to.y + to.height;
    if (to.height > open * 0.6)
      return {
        words,
        side: 'inside',
        style: {
          left: to.x + to.width / 2,
          top: foot - 14,
          translate: '-50% -100%',
        },
      };
    return {
      words,
      ...labelAt(
        {
          ...lit.rect,
          y: lit.rect.y - to.pan / k,
          height: Math.min(lit.rect.height, to.height / k),
        },
        [],
        { whole: k, x: page.x, y: page.y },
        { width: size.width, height: size.height - under },
        label,
      ),
    };
  })();

  return (
    <div
      ref={box}
      className="tg-dusk"
      data-device={now?.device ?? device}
      data-phase={phase}
      data-point={part && pointed ? '' : undefined}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d && e.pointerId === d.id) {
          const dx = e.clientX - d.x;
          if (
            !d.far &&
            Math.abs(dx) > 10 &&
            Math.abs(dx) > Math.abs(e.clientY - d.y)
          ) {
            d.far = true;
            e.currentTarget.setPointerCapture(d.id);
          }
          if (d.far) pull.set(dx * 0.42);
          return;
        }
        if (asleep && e.pointerType !== 'touch') point(at(e));
      }}
      onPointerLeave={(e) => asleep && e.pointerType !== 'touch' && point(null)}
      onPointerDown={(e) => {
        if (asleep && e.pointerType === 'touch')
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            far: false,
          };
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!asleep) return;
        if (d?.far) {
          const dx = e.clientX - d.x;
          animate(pull, 0, SETTLE);
          if (Math.abs(dx) > 44)
            onStep(dx < 0 === (look.locale === 'en') ? 1 : -1);
          return;
        }
        const anchor = at(e);
        if (d) {
          if (anchor && anchor !== part) onPoint(anchor);
          else if (anchor) onStart(anchor);
          else if (part) onPoint(null);
        } else if (e.button === 0 && over(e)) onStart(anchor);
      }}
      onPointerCancel={() => {
        drag.current = null;
        animate(pull, 0, SETTLE);
      }}
      aria-hidden
    >
      <motion.div className="tg-dusk-in" style={{ x: pull }}>
        <motion.div className="tg-dusk-page" style={{ opacity: night }}>
          <AnimatePresence initial={!reduced}>
            {now && src && size.width ? (
              <motion.div
                key={src}
                className="tg-dusk-ghost"
                style={{
                  left: page.x,
                  top: page.y,
                  width: page.width,
                  height: page.height,
                }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.18, ease: 'linear' }}
              >
                <motion.img
                  src={src}
                  alt=""
                  draggable={false}
                  data-wide={FRAME[now.device].width}
                  style={{ y: up, width: page.width, height: tall }}
                />
              </motion.div>
            ) : null}
          </AnimatePresence>
          <motion.div
            className="tg-dusk-mist"
            style={{
              opacity: mist,
              left: page.x - 1,
              top: page.y - 1,
              width: page.width + 2,
              height: page.height + 2,
            }}
          />
        </motion.div>
        {now && src && size.width ? (
          <motion.div
            className="tg-dusk-light"
            data-risen={phase === 'rising' ? '' : undefined}
            style={{ x, y, width: w, height: h, borderRadius: r, opacity: on }}
          >
            <AnimatePresence initial={false}>
              <Inside
                key={src}
                src={src}
                page={page}
                tall={tall}
                x={x}
                y={y}
                pan={pan}
                reduced={Boolean(reduced)}
              />
            </AnimatePresence>
          </motion.div>
        ) : null}
        <AnimatePresence>
          {says && lit ? (
            <motion.span
              key={lit.anchor}
              className="tg-says"
              dir={look.locale === 'ar' ? 'rtl' : 'ltr'}
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                transition: { duration: 0.14, delay: 0.1 },
              }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              style={says.style}
              data-side={says.side}
            >
              <span className="tg-says-name">{says.words}</span>
            </motion.span>
          ) : null}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

/** The page in colour, held still while the light moves over it. */
function Inside({
  src,
  page,
  tall,
  x,
  y,
  pan,
  reduced,
}: {
  src: string;
  page: Rect;
  tall: number;
  x: ReturnType<typeof useMotionValue<number>>;
  y: ReturnType<typeof useMotionValue<number>>;
  pan: ReturnType<typeof useMotionValue<number>>;
  reduced: boolean;
}) {
  const dx = useTransform(x, (v) => page.x - v);
  const dy = useTransform([y, pan], (v: number[]) => page.y - v[0]! - v[1]!);
  return (
    <motion.img
      src={src}
      alt=""
      draggable={false}
      decoding="sync"
      style={{ x: dx, y: dy, width: page.width, height: tall }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      // Under the next one until that one stands: the light never goes out on the way.
      exit={{ opacity: 0, transition: { duration: 0, delay: 0.18 } }}
      transition={{ duration: reduced ? 0 : 0.18, ease: 'linear' }}
    />
  );
}
