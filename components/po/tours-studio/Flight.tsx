'use client';

/*
 * A tour's picture and its page are one thing. Opening a tour, its picture travels to where the page will be and the
 * live page wakes underneath it; going back, it returns to its place in the list. Both ways start from wherever the
 * picture is now, so a change of mind halfway is a turn, not a jump.
 */
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Tour } from '../../../lib/platform-owner/releases';
import { FRAME, heightOf, homeDevice, pictureOf, type Look } from './known';

type Box = { x: number; y: number; width: number; height: number };
type Cam = { s: number; x: number; y: number };
/** One picture seen through a window: where the window is on the screen, and what it looks at. */
type Sight = { box: Box; cam: Cam };
type Trip = {
  id: string;
  src: string;
  wide: number;
  tall: number;
  from: Sight;
  way: 'in' | 'out';
  key: number;
  /** A part that keeps its colour on the way, in the pixels of the photograph. */
  lit?: Box & { r: number };
};

/** What the stage shows of its page right now: the part of the page inside the stage, and how it is scaled. */
function sightOf(stage: HTMLElement, world: HTMLElement, wide: number): Sight {
  const a = stage.getBoundingClientRect();
  const b = world.getBoundingClientRect();
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    box: {
      x,
      y,
      width: Math.min(a.right, b.right) - x,
      height: Math.min(a.bottom, b.bottom) - y,
    },
    cam: { s: b.width / wide, x: b.x - x, y: b.y - y },
  };
}

export function useFlight() {
  const [trip, setTrip] = useState<Trip | null>(null);
  /** The stage stays unseen until its picture has arrived. */
  const [quiet, setQuiet] = useState(false);
  const n = useRef(0);
  const opened = useRef<{
    id: string;
    src: string;
    wide: number;
    tall: number;
  } | null>(null);
  const leave = useCallback((tour: Tour, look: Look) => {
    const face = document.querySelector<HTMLElement>(
      `[data-face="${tour.id}"] .tg-pic`,
    );
    const win = face?.querySelector<HTMLElement>('.tg-win');
    const img = face?.querySelector('img');
    if (!face || !win || !img) return;
    const device = homeDevice(tour.portal);
    const m = new DOMMatrix(getComputedStyle(win).transform);
    const r = face.getBoundingClientRect();
    const src = img.getAttribute('src') ?? '';
    const step = tour.steps.find(
      (s) => src === pictureOf(tour.portal, s.path, device, look),
    );
    const pic = {
      id: tour.id,
      src,
      wide: FRAME[device].width,
      tall: step
        ? heightOf(tour.portal, step.path, device, look.locale)
        : img.height,
    };
    opened.current = pic;
    n.current += 1;
    setQuiet(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setTrip({
      ...pic,
      from: {
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
        cam: { s: m.a, x: m.e, y: m.f },
      },
      way: 'in',
      key: n.current,
    });
  }, []);
  /** The page asleep, where it stands now: its photograph goes on to the part that was pressed. */
  const wake = useCallback((id: string) => {
    const ghost = document.querySelector<HTMLElement>('.tg-dusk-ghost');
    const img = ghost?.querySelector('img');
    if (!ghost || !img) return;
    const box = ghost.getBoundingClientRect();
    const pic = img.getBoundingClientRect();
    const wide = img.dataset.wide ? Number(img.dataset.wide) : pic.width;
    const by = wide / pic.width;
    const light = document
      .querySelector('.tg-dusk-light')
      ?.getBoundingClientRect();
    n.current += 1;
    opened.current = null;
    setQuiet(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setTrip({
      id,
      src: img.getAttribute('src') ?? '',
      wide,
      tall: (pic.height * wide) / pic.width,
      from: {
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        cam: { s: pic.width / wide, x: pic.x - box.x, y: pic.y - box.y },
      },
      way: 'in',
      key: n.current,
      ...(light
        ? {
            lit: {
              x: (light.x - pic.x) * by,
              y: (light.y - pic.y) * by,
              width: light.width * by,
              height: light.height * by,
              r: 16 * by,
            },
          }
        : {}),
    });
  }, []);
  const home = useCallback((id: string) => {
    const stage = document.querySelector<HTMLElement>('.tg-stage');
    const world = stage?.querySelector<HTMLElement>('.tg-world');
    const poster = stage?.querySelector<HTMLImageElement>('.tg-poster');
    if (!stage || !world || !poster) return;
    n.current += 1;
    const wide = poster.offsetWidth;
    setTrip({
      id,
      src: poster.getAttribute('src') ?? '',
      wide,
      tall: poster.offsetHeight,
      from: sightOf(stage, world, wide),
      way: 'out',
      key: n.current,
    });
  }, []);
  const land = useCallback(() => setTrip(null), []);
  const arrive = useCallback(() => setQuiet(false), []);
  return useMemo(
    () => ({ trip, quiet, leave, wake, home, arrive, land }),
    [trip, quiet, leave, wake, home, arrive, land],
  );
}

export function Flight({
  flight,
  inTour,
}: {
  flight: ReturnType<typeof useFlight>;
  /** Is the tour on the page yet, or still, or not any more? */
  inTour: boolean;
}) {
  const { trip, arrive, land } = flight;
  const reduced = useReducedMotion();
  if (!trip || reduced) return null;
  return (
    <Travel
      key={trip.key}
      trip={trip}
      inTour={inTour}
      arrive={arrive}
      land={land}
    />
  );
}

const GO = { type: 'spring', visualDuration: 0.44, bounce: 0 } as const;

function Travel({
  trip,
  inTour,
  arrive,
  land,
}: {
  trip: Trip;
  inTour: boolean;
  arrive: () => void;
  land: () => void;
}) {
  const { from } = trip;
  // Back before the picture arrived: it turns round where it is.
  const [reached, setReached] = useState(false);
  if (inTour && !reached) setReached(true);
  const way = trip.way === 'in' && reached && !inTour ? 'out' : trip.way;
  const x = useMotionValue(from.box.x);
  const y = useMotionValue(from.box.y);
  const width = useMotionValue(from.box.width);
  const height = useMotionValue(from.box.height);
  const s = useMotionValue(from.cam.s);
  const cx = useMotionValue(from.cam.x);
  const cy = useMotionValue(from.cam.y);
  const opacity = useMotionValue(1);
  const inner = useTransform(
    [cx, cy, s],
    (v: number[]) => `matrix(${v[2]},0,0,${v[2]},${v[0]},${v[1]})`,
  );
  const hidden = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    opacity.set(1);
    let raf = 0;
    let tries = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      hidden.current?.style.removeProperty('opacity');
      arrive();
      animate(opacity, 0, { duration: 0.18 }).then(land, land);
    };
    const aim = (): Sight | null => {
      if (way === 'in') {
        const stage = document.querySelector<HTMLElement>('.tg-stage');
        const world = stage?.querySelector<HTMLElement>('.tg-world');
        if (!stage || !world || !stage.clientWidth) return null;
        return sightOf(stage, world, trip.wide);
      }
      const face = document.querySelector<HTMLElement>(
        `[data-face="${trip.id}"] .tg-pic`,
      );
      const win = face?.querySelector<HTMLElement>('.tg-win');
      if (!face || !win) return null;
      const m = new DOMMatrix(getComputedStyle(win).transform);
      const r = face.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return null;
      hidden.current = face;
      face.style.opacity = '0';
      return {
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
        cam: { s: m.a, x: m.e, y: m.f },
      };
    };
    // The page may still be finding its place while the picture is on its way, so it is asked again every frame.
    let goal = '';
    const from = performance.now();
    const step = () => {
      const to = aim();
      if (!to) {
        tries += 1;
        if (tries > 40) return finish();
        raf = requestAnimationFrame(step);
        return;
      }
      const pairs = [
        [x, to.box.x, 3],
        [y, to.box.y, 3],
        [width, to.box.width, 4],
        [height, to.box.height, 4],
        [s, to.cam.s, 0.006],
        [cx, to.cam.x, 4],
        [cy, to.cam.y, 4],
      ] as const;
      const next = pairs.map((p) => p[1].toFixed(2)).join();
      if (next !== goal) {
        goal = next;
        for (const [value, v] of pairs) animate(value, v, GO);
      }
      // The last pixels of a spring are not worth waiting for: the page takes over while the picture settles.
      if (
        pairs.every(([value, v, near]) => Math.abs(value.get() - v) < near) ||
        performance.now() - from > 1200
      )
        return finish();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      hidden.current?.style.removeProperty('opacity');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run each way
  }, [way]);
  useEffect(
    () => () => void hidden.current?.style.removeProperty('opacity'),
    [],
  );

  return (
    <motion.div
      className="tg-flight"
      aria-hidden
      style={{ x, y, width, height, opacity }}
    >
      <motion.div className="tg-win tg-ghost" style={{ transform: inner }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the same photograph as in the list */}
        <img src={trip.src} width={trip.wide} height={trip.tall} alt="" />
      </motion.div>
      <div className="tg-fade" />
      {trip.lit ? (
        <motion.div className="tg-win" style={{ transform: inner }}>
          <div
            className="tg-lit"
            style={{
              left: trip.lit.x,
              top: trip.lit.y,
              width: trip.lit.width,
              height: trip.lit.height,
              borderRadius: trip.lit.r,
              backgroundImage: `url(${trip.src})`,
              backgroundPosition: `${-trip.lit.x}px ${-trip.lit.y}px`,
              backgroundSize: `${trip.wide}px ${trip.tall}px`,
            }}
          />
        </motion.div>
      ) : null}
    </motion.div>
  );
}
