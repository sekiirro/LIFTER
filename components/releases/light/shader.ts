/*
 * The light of an update: one sheet of Riptide light with soft folds. Where the light is, the update is.
 * A small fragment shader drawn at part of the size, and only while something moves; it never runs by itself.
 */
import { paintOn } from './draw';
import type { Order } from './light.worker';

export type SceneName =
  'shot' | 'tall' | 'film' | 'words' | 'points' | 'notice' | 'tour' | 'stage';
export type Values = {
  t: number;
  /** 0 on a dark ground, 1 on a light one. */
  light: number;
  amp: number;
  tilt: number;
  bend: number;
  seed: number;
  core: [number, number];
  wide: number;
  /** 1 when it fills its ground to the edges, 0 when the ground shows around it. */
  full: number;
  /** How much of it reaches four places along the way, or none of that when the first is below zero. */
  on: [number, number, number, number];
  at: [number, number, number, number];
  /** How wide each of the four places is. */
  reach: [number, number, number, number];
  /** Where words stand: from left to right and from bottom to top. The light steps back there before it takes colour. */
  quiet: [number, number, number, number];
};
/** The two forms of an update: words beside the picture, or under it. */
export const QUIET = {
  wide: [-0.2, 0.44, 0.24, 1.2],
  tall: [-0.3, 1.3, 0.13, 0.5],
  long: [-0.3, 1.3, 0.1, 0.84],
  none: [2, 3, 2, 3],
} satisfies Record<string, Values['quiet']>;
const base: Values = {
  t: 3,
  light: 0,
  amp: 1,
  tilt: -0.42,
  bend: 0,
  seed: 0,
  core: [0.5, 0.5],
  wide: 1,
  full: 0,
  on: [-1, 0, 0, 0],
  at: [0, 0, 0, 0],
  reach: [0.2, 0.1, 0.1, 0.1],
  quiet: [2, 3, 2, 3],
};
/** Each kind of update has its own fold, so two of them never look the same. */
export const SCENE: Record<SceneName, Partial<Values>> = {
  shot: { seed: 0.4, tilt: -0.5, core: [0.7, 0.5], wide: 1.45, amp: 1.2 },
  tall: { seed: 2.2, tilt: -0.95, core: [0.68, 0.5], wide: 1.3, amp: 1.2 },
  film: { seed: 4.4, tilt: 0.3, core: [0.66, 0.46], wide: 1.7, amp: 1.15 },
  words: {
    seed: 1.3,
    tilt: -0.1,
    core: [0.62, 0.1],
    wide: 2.6,
    full: 0.7,
    amp: 1.5,
  },
  points: { seed: 3.1, tilt: -0.72, core: [0.7, 0.5], wide: 1.7, amp: 1.05 },
  notice: {
    seed: 6.1,
    tilt: 0.08,
    core: [0.56, 0.08],
    wide: 2.9,
    full: 0.7,
    amp: 1.55,
  },
  tour: { seed: 2.8, tilt: 0.62, core: [0.66, 0.5], wide: 1.75, amp: 1.15 },
  stage: {
    seed: 0.4,
    tilt: -0.14,
    core: [0.4, 0.5],
    wide: 2.6,
    amp: 1.75,
    on: [1, 1, 1, 1],
    at: [0.3, 0.6, 0.76, 0.9],
  },
};

export type Light = {
  v: Values;
  draw: () => void;
  /** Its size is known, or has changed. Asked when the page has just been laid out, so measuring here costs nothing. */
  onSize: (() => void) | null;
  /** Draws it as it is now, and tells when that can be seen, or that it never will be. */
  ready: (then: () => void, never: () => void) => () => void;
};
type Hand = {
  show: (
    v: Values,
    w: number,
    h: number,
    then?: () => void,
    never?: () => void,
  ) => () => void;
  end: () => void;
};
type Kept = Light &
  Hand & {
    canvas: HTMLCanvasElement;
    scale: number;
    /** It could not be drawn, so it is not handed on. */
    dead?: boolean;
    /** Ask for its size again. */
    look: () => void;
  };

/* Beside the page where the browser can, or in it. */
let worker: Worker | null | undefined;
let last = 0;
const asked = new Map<number, { then: () => void; never: () => void }>();
function beside(): Worker | null {
  if (worker !== undefined) return worker;
  worker = null;
  if (
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    !('transferControlToOffscreen' in HTMLCanvasElement.prototype)
  )
    return null;
  try {
    worker = new Worker(new URL('./light.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = ({
      data,
    }: MessageEvent<{ ask: number; no?: boolean }>) => {
      const one = asked.get(data.ask);
      asked.delete(data.ask);
      if (data.no) one?.never();
      else one?.then();
    };
    // It did not load: what waits shows its still picture, and the next one is drawn in the page.
    worker.onerror = () => {
      worker = null;
      const all = [...asked.values()];
      asked.clear();
      for (const one of all) one.never();
    };
  } catch {
    worker = null;
  }
  return worker;
}
const none = () => {};
function handOver(canvas: HTMLCanvasElement, to: Worker): Hand {
  const id = ++last;
  const off = canvas.transferControlToOffscreen();
  to.postMessage({ id, canvas: off } satisfies Order, [off]);
  return {
    show: (v, w, h, then, never = none) => {
      const ask = then ? ++last : undefined;
      if (ask && then) asked.set(ask, { then, never });
      to.postMessage({ id, v, w, h, ask } satisfies Order);
      return ask ? () => void asked.delete(ask) : none;
    },
    end: () => to.postMessage({ id, end: true } satisfies Order),
  };
}
function inPage(canvas: HTMLCanvasElement): Hand | null {
  const painter = paintOn(canvas);
  if (!painter) return null;
  return {
    show: (v, w, h, then, never) => {
      let frame = 0;
      const look = () => {
        const up = painter.up();
        if (up === null && then) frame = requestAnimationFrame(look);
        if (up === false) never?.();
        if (!up) return;
        painter.draw(v, w, h);
        then?.();
      };
      look();
      return () => cancelAnimationFrame(frame);
    },
    end: painter.end,
  };
}
function make(): Kept | null {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const to = beside();
  const hand = to ? handOver(canvas, to) : inPage(canvas);
  if (!hand) return null;
  let w = 0;
  let h = 0;
  const at = (n: number) => Math.max(2, Math.round(n * light.scale));
  const light: Kept = {
    canvas,
    scale: 0.5,
    show: hand.show,
    v: structuredClone(base),
    onSize: null,
    draw: () => void (w && hand.show(light.v, at(w), at(h))),
    ready: (then, never) => {
      canvas.style.visibility = 'hidden';
      return hand.show(
        light.v,
        at(w),
        at(h),
        () => {
          canvas.style.visibility = '';
          then();
        },
        () => {
          light.dead = true;
          never();
        },
      );
    },
    look: () => {
      ro.disconnect();
      ro.observe(canvas);
    },
    end: () => {
      ro.disconnect();
      hand.end();
    },
  };
  const ro = new ResizeObserver(([e]) => {
    if (!e!.contentRect.width) return;
    w = e!.contentRect.width;
    h = e!.contentRect.height;
    light.onSize?.();
  });
  return light;
}

/* Making a light takes a moment; handing one on takes none. The last ones that went out are kept, canvas and all. */
const spare: Kept[] = [];
export function borrowLight(
  start: Partial<Values>,
  into: HTMLElement,
  scale = 0.5,
): Kept | null {
  const kept = spare.pop() ?? make();
  if (!kept) return null;
  Object.assign(kept.v, structuredClone({ ...base, ...start }));
  kept.scale = scale;
  // It shows again when it has been drawn for the place it is in now.
  kept.canvas.style.visibility = 'hidden';
  into.prepend(kept.canvas);
  kept.look();
  return kept;
}
export function giveBack(kept: Kept) {
  kept.onSize = null;
  kept.canvas.remove();
  if (spare.length < 2 && !kept.dead) spare.push(kept);
  else kept.end();
}
/** Made while nothing moves, for the messages that open next. The card only finishes one when it is drawn, so it is drawn
    once, too small to matter. */
export function warmLight(many = 1) {
  if (spare.length >= many) return;
  const kept = make();
  if (!kept) return;
  kept.show(base, 2, 2, () => {
    spare.push(kept);
    if (spare.length < many) window.setTimeout(() => warmLight(many), 300);
  });
}
