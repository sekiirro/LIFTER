'use client';

/* The approved body (Exercise Library), lit by numbers. The relief, the outlines and what they stand for are its own;
   only the strength of the light is new: more sets a week, more light. */
import { memo, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { type View } from '../../../lib/anatomy/regions';
import { Water } from './water';
import {
  H,
  ORIGIN,
  SHAPES,
  W,
  grey,
  rgb,
  type Shape,
} from '../../exercise-library/xlb/body';

export { BACK_AT, H, SHAPES, W, sideOf } from '../../exercise-library/xlb/body';
const EXTRA = ['neck', 'tibialis', 'serratus', 'obliques'];
const LIT = SHAPES.filter((s) => !EXTRA.includes(s.code));
/** Two paints for each meaning, one over the other: some, and much. On porcelain more is deeper; in the dark more is brighter. */
const PAINT = {
  light: {
    low: ['#5b9ccd', '#9fcfee', '#cbe8f8', '#f6fdff'],
    high: ['#0f437f', '#1f66b8', '#3f93dc', '#b4e0f8'],
    pickLow: ['#cf8074', '#f5b9ac', '#fcd9d0', '#fff9f7'],
    pickHigh: ['#c4543f', '#f37f6b', '#ffa494', '#ffe9e3'],
    lessLow: ['#c79a4e', '#f1cf92', '#f9e4bd', '#fffaf0'],
    lessHigh: ['#965a0c', '#dd9126', '#f3b551', '#ffecc9'],
    halo: '#ff8a76',
  },
  dark: {
    low: ['#0d2f5e', '#1a5cac', '#2475c4', '#6fb7ea'],
    high: ['#1a5cac', '#3ea3e1', '#a5e0f4', '#f1fffd'],
    pickLow: ['#4d211d', '#a4493d', '#cb6757', '#f2b0a2'],
    pickHigh: ['#a2402f', '#f5806b', '#ffb3a3', '#fff1ec'],
    lessLow: ['#38240a', '#7d521a', '#a97428', '#d9ab66'],
    lessHigh: ['#7a4a10', '#d88f2c', '#f6b95c', '#ffe8bd'],
    halo: '#ff6f59',
  },
} as const;
type Look = keyof typeof PAINT;
type Tone = Exclude<keyof (typeof PAINT)['light'], 'halo'>;
const S = 1.25,
  PAD = 4,
  GLOW = 34;
type Paint = {
  at: readonly [number, number, number, number];
  img: HTMLCanvasElement;
};
const drawn = new Map<string, Paint | Promise<Paint>>();
let turn: Promise<unknown> = Promise.resolve();
const outline = (shape: Shape, c: CanvasRenderingContext2D, pad: number) => {
  const [x, y] = shape.box,
    [ox, oy] = ORIGIN[shape.view];
  c.setTransform(S, 0, 0, S, (pad - x - ox) * S, (pad - y - oy) * S);
  c.fill(new Path2D(shape.d));
};
/** Every paint is made once for the page, one at a time and between frames, so that nothing waits for it. */
function paint(shape: Shape, look: Look, tone: Tone | 'halo'): Promise<Paint> {
  const key = `${shape.id}.${look}.${tone}`;
  const have = drawn.get(key);
  if (have) return Promise.resolve(have);
  const it = turn.then(async () => {
    const img = await grey(shape.view);
    await new Promise((r) => setTimeout(r));
    const [x, y, w, h] = shape.box;
    const pad = tone === 'halo' ? GLOW : PAD;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((w + pad * 2) * S);
    canvas.height = Math.round((h + pad * 2) * S);
    const at = [x - pad, y - pad, w + pad * 2, h + pad * 2] as const;
    const c = canvas.getContext('2d', {
      willReadFrequently: tone !== 'halo',
    })!;
    if (tone === 'halo') {
      c.filter = `blur(${(GLOW / 3.2) * S}px)`;
      c.fillStyle = PAINT[look].halo;
      outline(shape, c, pad);
    } else {
      const own = img.naturalWidth / W;
      c.drawImage(
        img,
        at[0] * own,
        at[1] * own,
        at[2] * own,
        at[3] * own,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const ramp = PAINT[look][tone].map(rgb);
      const stop = [0, 0.32, 0.7, 1];
      const map = new Uint8ClampedArray(768);
      for (let g = 0; g < 256; g++) {
        const v = g / 255,
          i = v < stop[1]! ? 0 : v < stop[2]! ? 1 : 2,
          f = (v - stop[i]!) / (stop[i + 1]! - stop[i]!);
        for (let n = 0; n < 3; n++)
          map[g * 3 + n] = ramp[i]![n]! + (ramp[i + 1]![n]! - ramp[i]![n]!) * f;
      }
      const data = c.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.data.length; i += 4) {
        const g = data.data[i]! * 3;
        data.data[i] = map[g]!;
        data.data[i + 1] = map[g + 1]!;
        data.data[i + 2] = map[g + 2]!;
      }
      c.putImageData(data, 0, 0);
      c.globalCompositeOperation = 'destination-in';
      outline(shape, c, pad);
    }
    const made = { at, img: canvas };
    drawn.set(key, made);
    return made;
  });
  turn = it.catch(() => undefined);
  it.catch(() => drawn.delete(key));
  drawn.set(key, it);
  return it;
}
const ready = (shape: Shape, look: Look, tone: Tone | 'halo') => {
  const have = drawn.get(`${shape.id}.${look}.${tone}`);
  return have && 'img' in have ? have : null;
};
const every = new Map<string, Promise<unknown>>();
/** The blue of every muscle first; then, when nobody is waiting, what a choice and a comparison need. */
const all = (look: Look) => {
  let it = every.get(look);
  if (!it) {
    it = Promise.allSettled(
      LIT.flatMap((s) => [paint(s, look, 'low'), paint(s, look, 'high')]),
    );
    every.set(look, it);
    void it.then(() => {
      for (const tone of [
        'pickHigh',
        'pickLow',
        'halo',
        'lessHigh',
        'lessLow',
      ] as const)
        for (const s of LIT) void paint(s, look, tone);
    });
  }
  return it;
};

/** What a muscle shows: how much, how much less, whether it was chosen. Each is a spring, so it can turn round at any moment. */
type Aim = { more: number; less: number; pick: number };
const KEYS = ['more', 'less', 'pick'] as const;
const SPEED = { more: 13, less: 13, pick: 17 };
class Body {
  private now = new Map<string, { at: Aim; v: Aim; wait: number }>();
  private aim = new Map<string, Aim>();
  private raf = 0;
  private last = 0;
  private lit = false;
  private over = false;
  private missing = new Set<string>();
  look: Look = 'light';
  still = false;
  constructor(
    private canvas: HTMLCanvasElement,
    private shapes: readonly Shape[],
  ) {
    canvas.width = Math.round(W * S);
    canvas.height = Math.round(H * S);
  }
  dress(look: Look) {
    this.look = look;
    this.lit = false;
    void all(look).then(() => {
      if (this.over || this.look !== look) return;
      this.lit = true;
      this.canvas.dataset.on = '';
      this.wake();
    });
  }
  set(aim: ReadonlyMap<string, Aim>) {
    for (const s of this.shapes) {
      const to = aim.get(s.id)!;
      const was = this.aim.get(s.id);
      if (was && KEYS.every((k) => was[k] === to[k])) continue;
      this.aim.set(s.id, to);
      const own = this.now.get(s.id);
      /* The light runs down the body, from the shoulders to the calves. What was touched answers at once. */
      const wait =
        was && was.pick !== to.pick
          ? 0
          : ((s.box[1] + s.box[3] / 2) / H) * 0.09;
      if (own) own.wait = wait;
      else
        this.now.set(s.id, {
          at: { more: 0, less: 0, pick: 0 },
          v: { more: 0, less: 0, pick: 0 },
          wait,
        });
    }
    this.wake();
  }
  private wake() {
    if (!this.raf && this.lit && !this.over) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.frame);
    }
  }
  private frame = (ms: number) => {
    this.raf = 0;
    const dt = Math.min(0.05, (ms - (this.last || ms - 16)) / 1000);
    this.last = ms;
    let moving = false;
    for (const [id, s] of this.now) {
      const to = this.aim.get(id)!;
      if (this.still) {
        s.at = { ...to };
        continue;
      }
      if (s.wait > 0) {
        s.wait -= dt;
        moving = true;
        continue;
      }
      for (const k of KEYS) {
        const d = s.at[k] - to[k],
          w = SPEED[k],
          c = s.v[k] + w * d;
        if (Math.abs(d) < 0.002 && Math.abs(s.v[k]) < 0.02) {
          s.at[k] = to[k];
          s.v[k] = 0;
          continue;
        }
        moving = true;
        const e = Math.exp(-w * dt);
        s.at[k] = to[k] + (d + c * dt) * e;
        s.v[k] = (s.v[k] - c * w * dt) * e;
      }
    }
    this.draw();
    if (moving) this.raf = requestAnimationFrame(this.frame);
  };
  private draw() {
    const c = this.canvas.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(S, 0, 0, S, 0, 0);
    const put = (s: Shape, tone: Tone | 'halo', a: number) => {
      if (a < 0.004) return;
      const p = ready(s, this.look, tone);
      if (!p) {
        const key = `${s.id}.${this.look}.${tone}`;
        if (!this.missing.has(key)) {
          this.missing.add(key);
          void paint(s, this.look, tone).then(() => {
            this.missing.delete(key);
            this.wake();
          });
        }
        return;
      }
      c.globalAlpha = Math.min(1, a);
      c.drawImage(p.img, p.at[0], p.at[1], p.at[2], p.at[3]);
    };
    for (const s of this.shapes)
      put(s, 'halo', (this.now.get(s.id)?.at.pick ?? 0) * 0.22);
    for (const s of this.shapes) {
      const { more, less, pick } = this.now.get(s.id)!.at;
      const some = (n: number) =>
          n > 0.001 ? Math.min(1, 0.34 + n * 1.5) * Math.min(1, n * 14) : 0,
        much = (n: number) => (n > 0.24 ? ((n - 0.24) / 0.76) ** 1.35 : 0);
      put(s, 'low', some(more));
      put(s, 'high', much(more));
      put(s, 'lessLow', some(less));
      put(s, 'lessHigh', much(less));
      /* What was asked for keeps its measure: the same scale, in the colour of the choice. */
      const n = Math.max(more, 0.16);
      put(s, 'pickLow', pick * Math.max(0.7, some(n)));
      put(s, 'pickHigh', pick * Math.min(1, 0.18 + much(n) * 1.1));
    }
    c.globalAlpha = 1;
  }
  end() {
    this.over = true;
    cancelAnimationFrame(this.raf);
  }
}

const watchLook = (on: () => void) => {
  const w = new MutationObserver(on);
  w.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => w.disconnect();
};
/** Which of the two the page wears now. */
export const useLook = () =>
  useSyncExternalStore<Look>(
    watchLook,
    () =>
      document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    () => 'light',
  );
const QUIET = '(prefers-reduced-motion: reduce)';
export const calm = () => matchMedia(QUIET).matches;
const watchCalm = (on: () => void) => {
  const m = matchMedia(QUIET);
  m.addEventListener('change', on);
  return () => m.removeEventListener('change', on);
};
/** The same, for what goes on moving: it follows when the person changes their mind. */
const useCalm = () => useSyncExternalStore(watchCalm, calm, () => false);

export type Values = ReadonlyMap<string, number>;
/** A shoulder is drawn once and stands for two heads: the stronger one is seen. */
export const shareOf = (s: Shape, v: Values, full: number) =>
  Math.min(
    1,
    Math.max(v.get(s.code) ?? 0, s.also ? (v.get(s.also) ?? 0) : 0) / full,
  );
const NOBODY: ReadonlySet<string> = new Set();

export const Figure = memo(function Figure({
  view,
  values,
  less,
  full,
  asked = NOBODY,
  out = NOBODY,
  point,
  onPoint,
  onPick,
}: {
  view: View;
  values: Values;
  /** Beside another program: how much less of each. The colours then tell the difference, and a choice is only outlined. */ less?: Values;
  /** As many sets as shine brightest. */ full: number;
  asked?: ReadonlySet<string>;
  out?: ReadonlySet<string>;
  point?: string | null;
  onPoint?: (code: string | null) => void;
  onPick?: (code: string, x: number, y: number) => void;
}) {
  const look = useLook();
  const shapes = useMemo(() => LIT.filter((s) => s.view === view), [view]);
  const ref = useRef<HTMLCanvasElement>(null);
  const body = useRef<Body | null>(null);
  useEffect(() => {
    const b = (body.current = new Body(ref.current!, shapes));
    return () => b.end();
  }, [shapes]);
  const quiet = useCalm();
  useEffect(() => void (body.current!.still = quiet), [quiet, shapes]);
  useEffect(() => body.current!.dress(look), [look, shapes]);
  const has = (set: ReadonlySet<string>, s: Shape) =>
    set.has(s.code) || (!!s.also && set.has(s.also));
  useEffect(() => {
    body.current!.set(
      new Map(
        shapes.map((s) => {
          const more = shareOf(s, values, full),
            fewer = less ? shareOf(s, less, full) : 0;
          return [
            s.id,
            {
              more: fewer > more ? 0 : more,
              less: fewer > more ? fewer : 0,
              pick: !less && has(asked, s) ? 1 : 0,
            },
          ];
        }),
      ),
    );
  }, [shapes, values, less, full, asked]);
  return (
    <div className="wd-figure" data-view={view} style={{ width: W, height: H }}>
      <span className="wd-relief" />
      <canvas ref={ref} className="wd-light" aria-hidden />
      <svg
        className="wd-touch"
        viewBox={`${ORIGIN[view][0]} ${ORIGIN[view][1]} ${W} ${H}`}
        aria-hidden="true"
        focusable="false"
        onPointerLeave={() => onPoint?.(null)}
      >
        {shapes.map((s) => (
          <path
            key={s.id}
            d={s.d}
            data-asked={has(asked, s) || undefined}
            data-out={has(out, s) || undefined}
            data-point={
              (point && (point === s.code || point === s.also)) || undefined
            }
            data-press={onPick ? '' : undefined}
            onPointerEnter={(e) =>
              e.pointerType !== 'touch' && onPoint?.(s.code)
            }
            onClick={(e) => onPick?.(s.code, e.clientX, e.clientY)}
          />
        ))}
      </svg>
    </div>
  );
});

/** The water behind it. Without WebGL the colours under it are the picture. */
export function Air({
  body,
  drop,
}: {
  /** Middle and half the size of the lit body, in pixels of the stage. */ body:
    readonly [number, number, number, number] | null;
  /** The last thing chosen on the body. */ drop?: {
    x: number;
    y: number;
  } | null;
}) {
  const look = useLook();
  const ref = useRef<HTMLCanvasElement>(null);
  const water = useRef<Water | null>(null);
  useEffect(() => {
    const w = (water.current = new Water(ref.current!));
    return () => w.end();
  }, []);
  const quiet = useCalm();
  useEffect(() => water.current!.look(look === 'dark', quiet), [look, quiet]);
  const key = body?.map(Math.round).join();
  useEffect(() => {
    if (body) water.current!.stand(...body);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the four numbers are what counts
  }, [key]);
  useEffect(() => {
    if (drop) water.current!.touch(drop.x, drop.y);
  }, [drop]);
  return (
    <span className="wd-air" aria-hidden>
      <canvas ref={ref} />
    </span>
  );
}

/* ---------------------------------------------- the small one, in the list */
const OUT = (['front', 'back'] as const).map((view) =>
  SHAPES.filter((s) => s.view === view),
);
let paths: Map<string, Path2D> | null = null;
/** The same body as a sign: what a program trains, to be recognised at a glance. */
export const Print = memo(function Print({
  values,
  full,
  asked = NOBODY,
}: {
  values: Values;
  full: number;
  asked?: ReadonlySet<string>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const draw = () => {
      const c = canvas.getContext('2d')!;
      paths ??= new Map(SHAPES.map((s) => [s.id, new Path2D(s.d)]));
      const css = getComputedStyle(canvas);
      const none = css.getPropertyValue('--none'),
        low = rgb(css.getPropertyValue('--low')),
        high = rgb(css.getPropertyValue('--high')),
        warmLow = rgb(css.getPropertyValue('--warm-low')),
        warmHigh = rgb(css.getPropertyValue('--warm-high'));
      const R = 2.5,
        k = 0.0485 * R;
      canvas.width = 62 * R;
      canvas.height = 54 * R;
      OUT.forEach((shapes, i) => {
        const [ox, oy] = ORIGIN[i ? 'back' : 'front'];
        c.setTransform(
          k,
          0,
          0,
          k,
          (i * 30 - 1.6 - ox * 0.0485) * R,
          (-5.4 - oy * 0.0485) * R,
        );
        for (const s of shapes) {
          const n = shareOf(s, values, full);
          const warm = asked.has(s.code) || (!!s.also && asked.has(s.also)),
            from = warm ? warmLow : low,
            to = warm ? warmHigh : high;
          c.fillStyle = n
            ? `rgb(${from.map((v, j) => Math.round(v + (to[j]! - v) * Math.min(1, n * 1.25))).join()})`
            : none;
          c.fill(paths!.get(s.id)!);
        }
      });
    };
    draw();
    const watch = new MutationObserver(draw);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => watch.disconnect();
  }, [values, full, asked]);
  return <canvas ref={ref} className="wd-print" aria-hidden />;
});
