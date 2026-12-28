/**
 * One point is one gram. A food is drawn from its own record: from the centre out fat, protein, carbs, then everything
 * that is not counted. Points have fixed places on a golden-angle spiral, so nothing ever travels: an amount adds or
 * takes points at the edge, and another way of cooking moves the borders between the tones.
 *
 * Everything that changes is a spring that starts from where it is, so any change can be interrupted or turned back.
 */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const MOST = 3200;
const ux = new Float32Array(MOST);
const uy = new Float32Array(MOST);
for (let i = 0; i < MOST; i++) {
  const r = Math.sqrt(i + 0.5);
  ux[i] = r * Math.cos(i * GOLDEN);
  uy[i] = r * Math.sin(i * GOLDEN);
}

export type Grams = { fat: number; protein: number; carbs: number };
export type Zone = 'fat' | 'protein' | 'carbs';
export const ZONES: readonly Zone[] = ['fat', 'protein', 'carbs'];

/** Critically damped: no overshoot, and a new target never makes it jump. `response` is in seconds. */
export class Spring {
  velocity = 0;
  constructor(
    public now: number,
    public to = now,
    private response = 0.3,
  ) {}
  jump(value: number) {
    this.now = this.to = value;
    this.velocity = 0;
  }
  step(dt: number, still: number): boolean {
    const gap = this.now - this.to;
    if (Math.abs(gap) < still && Math.abs(this.velocity) < still * 20) {
      this.now = this.to;
      this.velocity = 0;
      return false;
    }
    const w = (2 * Math.PI) / this.response;
    const decay = Math.exp(-w * dt);
    const push = this.velocity + w * gap;
    this.now = this.to + (gap + push * dt) * decay;
    this.velocity = (this.velocity - w * push * dt) * decay;
    return true;
  }
}

/* ---- Tones ----------------------------------------------------------------------------------- */

const STEPS = 20;
export type Tones = {
  /** From fat (0) to the rest (3), `STEPS` colours between each two. */
  ramp: string[];
  rest: string;
  wrong: string;
  edge: string;
  bloom: number;
  /** A small ball in one colour, lit from the upper left like everything raised on this page. */
  ball: (slot: number) => HTMLCanvasElement | null;
  /** The same for a point at rest: `step` runs from the deep end of its macro's gradient (0) to the light one. */
  shaded: (zone: number, step: number) => HTMLCanvasElement | null;
};
let probe: CanvasRenderingContext2D | null = null;
function rgb(color: string): [number, number, number] {
  probe ??= Object.assign(document.createElement('canvas'), {
    width: 1,
    height: 1,
  }).getContext('2d', { willReadFrequently: true });
  if (!probe) return [128, 128, 128];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r!, g!, b!];
}
/** The page's own colours, read once per theme from the element the drawing stands in. */
export function readTones(host: Element): Tones {
  const style = getComputedStyle(host);
  const of = (name: string) => rgb(style.getPropertyValue(name).trim());
  const stops = [
    of('--gm-fat'),
    of('--gm-protein'),
    of('--gm-carbs'),
    of('--gm-rest'),
  ];
  const ramp: string[] = [];
  for (let s = 0; s < 3; s++)
    for (let k = 0; k < STEPS; k++) {
      const part = k / STEPS;
      const mix = [0, 1, 2].map((c) =>
        Math.round(stops[s]![c]! + (stops[s + 1]![c]! - stops[s]![c]!) * part),
      );
      ramp.push(`rgb(${mix.join(' ')})`);
    }
  const css = (c: number[]) => `rgb(${c.join(' ')})`;
  ramp.push(css(stops[3]!));
  const balls: (HTMLCanvasElement | null)[] = [];
  const shade = Number(style.getPropertyValue('--gm-shade')) || 30;
  const ball = (slot: number) => (balls[slot] ??= lit(ramp[slot]!, shade));
  const shadedBalls: (HTMLCanvasElement | null)[][] = ZONES.map(() => []);
  const shaded = (zone: number, step: number) =>
    (shadedBalls[zone]![step] ??= lit(
      alongOf(
        (end) => style.getPropertyValue(`--gm-${ZONES[zone]}${end}`),
        step / SHADES,
      ),
      shade,
    ));
  return {
    ramp,
    ball,
    shaded,
    rest: css(stops[3]!),
    wrong: css(of('--gm-wrong')),
    edge: css(of('--gm-edge')),
    bloom: Number(style.getPropertyValue('--gm-bloom')) || 0,
  };
}

/** How many shades the points of one macro have between its two ends. */
const SHADES = 8;
/** A place on a macro's gradient: 0 its deep end, 1 its light end, its own colour in the middle. */
export function alongOf(end: (name: string) => string, at: number): string {
  const base = end('').trim();
  const other = end(at < 0.5 ? '-deep' : '-soft').trim() || base;
  return `color-mix(in oklab, ${base}, ${other} ${Math.round(Math.abs(at - 0.5) * 200)}%)`;
}

const BALL = 48;
function lit(color: string, dark: number): HTMLCanvasElement | null {
  const el = document.createElement('canvas');
  el.width = el.height = BALL;
  const ctx = el.getContext('2d');
  if (!ctx) return null;
  const mix = (other: string, part: number) =>
    `color-mix(in oklab, ${color}, ${other} ${part}%)`;
  const half = BALL / 2;
  const shade = ctx.createRadialGradient(
    half * 0.66,
    half * 0.56,
    0,
    half * 0.94,
    half * 0.92,
    half * 1.12,
  );
  shade.addColorStop(0, mix('white', 40));
  shade.addColorStop(0.42, color);
  shade.addColorStop(1, mix('black', dark));
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(half, half, half - 0.75, 0, 7);
  ctx.fill();
  return el;
}

/** A gram of fat carries nine calories and the others four, so its point is that much larger in area. */
const FAT = 1.5;

/* ---- One food -------------------------------------------------------------------------------- */

const between = (low: number, value: number, high: number) =>
  Math.min(high, Math.max(low, value));

export type Look = {
  /** Distance constant: a point stands `pitch * sqrt(place)` from the centre. */
  pitch: number;
  /** Diameters. */
  counted: number;
  rest: number;
  /** Draw what is not counted. The mark in a list leaves it out. */
  water: boolean;
  /** Empty places of a food that is still being written. */
  places?: boolean;
};

export class Body {
  /** On its way out: it is drawn until its last point is gone. */
  leaving = false;
  /** Still being written (see `Drawn`). */
  writing = false;
  leave() {
    this.leaving = true;
    this.aim(0, { fat: 0, protein: 0, carbs: 0 });
  }
  /** How many points are out. */
  readonly front = new Spring(0, 0, 0.26);
  /** Outer borders of fat, protein and carbs, in points. */
  readonly border = [
    new Spring(0, 0, 0.3),
    new Spring(0, 0, 0.3),
    new Spring(0, 0, 0.3),
  ] as const;
  readonly hollow = new Spring(0, 0, 0.3);
  readonly light = [
    new Spring(1, 1, 0.22),
    new Spring(1, 1, 0.22),
    new Spring(1, 1, 0.22),
    new Spring(1, 1, 0.22),
  ] as const;
  readonly x = new Spring(0, 0, 0.42);
  readonly y = new Spring(0, 0, 0.42);
  private size = new Float32Array(64);
  private tone = new Float32Array(64).fill(3);
  private reach = 0;

  private room(n: number) {
    if (n <= this.size.length) return;
    const length = Math.min(MOST, Math.max(n, this.size.length * 2));
    const size = new Float32Array(length);
    const tone = new Float32Array(length).fill(3);
    size.set(this.size);
    tone.set(this.tone);
    this.size = size;
    this.tone = tone;
  }

  /** `count` points, of which so many are fat, protein and carbs. */
  aim(
    count: number,
    grams: Grams,
    at: { still?: boolean; direct?: boolean } = {},
  ) {
    const n = between(0, count, MOST);
    const borders = [
      grams.fat,
      grams.fat + grams.protein,
      grams.fat + grams.protein + grams.carbs,
    ];
    // Something is always drawn as what it is: 0.2 g of fat in rice is not shown as a whole gram.
    this.front.to = n;
    this.border.forEach(
      (spring, i) => (spring.to = between(0, borders[i]!, MOST)),
    );
    if (at.direct || at.still) {
      this.front.jump(n);
      this.border.forEach((spring) => spring.jump(spring.to));
    }
    if (at.still) this.settle();
  }

  private toneOf(i: number) {
    const place = i + 0.5;
    return place < this.border[0].now
      ? 0
      : place < this.border[1].now
        ? 1
        : place < this.border[2].now
          ? 2
          : 3;
  }

  settle() {
    for (const spring of [
      this.front,
      ...this.border,
      this.hollow,
      ...this.light,
      this.x,
      this.y,
    ])
      spring.jump(spring.to);
    const n = Math.ceil(this.front.now);
    this.room(n);
    for (let i = 0; i < this.size.length; i++) {
      this.size[i] = i < n ? 1 : 0;
      this.tone[i] = this.toneOf(i);
    }
    this.reach = n;
  }

  step(dt: number): boolean {
    let busy = false;
    for (const spring of [this.front, ...this.border])
      busy = spring.step(dt, 0.02) || busy;
    for (const spring of [this.hollow, ...this.light])
      busy = spring.step(dt, 0.004) || busy;
    busy = this.x.step(dt, 0.05) || busy;
    busy = this.y.step(dt, 0.05) || busy;
    const n = Math.ceil(this.front.now - 1e-6);
    this.room(Math.max(n, 1));
    const grow = 1 - Math.exp(-dt / 0.055);
    const turn = 1 - Math.exp(-dt / 0.07);
    let last = 0;
    for (let i = 0; i < Math.max(n, this.reach); i++) {
      const want = i < n ? 1 : 0;
      const size = this.size[i]!;
      if (size !== want) {
        const next = size + (want - size) * grow;
        this.size[i] = Math.abs(want - next) < 0.01 ? want : next;
        busy = true;
      }
      const tone = this.toneOf(i);
      const now = this.tone[i]!;
      if (now !== tone) {
        // A point that is only arriving arrives in its own tone.
        const next = size < 0.05 ? tone : now + (tone - now) * turn;
        this.tone[i] = Math.abs(tone - next) < 0.02 ? tone : next;
        busy = true;
      }
      if (this.size[i]! > 0) last = i + 1;
    }
    this.reach = last;
    return busy;
  }

  radius(pitch: number) {
    return pitch * Math.sqrt(Math.max(this.front.now, 0.5));
  }

  draw(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    look: Look,
    tones: Tones,
    bloom?: { ctx: CanvasRenderingContext2D; scale: number },
  ) {
    const { pitch } = look;
    const outer = Math.sqrt(Math.max(this.front.now, 1));
    const bodies: (Path2D | undefined)[] = [];
    const glow: (Path2D | undefined)[] = [];
    const veil: (Path2D | undefined)[] = [];
    const hollow = this.hollow.now;
    const rests: Path2D[] = [];
    const over = look.places ? 100 : Infinity;
    const wrong = new Path2D();
    let hasWrong = false;
    const strength = (slot: number) => {
      const at = slot / STEPS;
      const low = Math.min(3, Math.floor(at));
      const high = Math.min(3, low + 1);
      return (
        this.light[low]!.now +
        (this.light[high]!.now - this.light[low]!.now) * (at - low)
      );
    };
    for (let i = 0; i < this.reach; i++) {
      const size = this.size[i]!;
      if (size <= 0) continue;
      const tone = this.tone[i]!;
      const x = cx + ux[i]! * pitch;
      const y = cy + uy[i]! * pitch;
      if (i >= over) {
        const r = (look.counted / 2) * size;
        wrong.moveTo(x + r, y);
        wrong.arc(x, y, r, 0, 7);
        hasWrong = true;
        continue;
      }
      if (tone > 2.98) {
        if (!look.water) continue;
        // The edge dies away over its last fifth, so the drawing has no outline.
        const far = Math.sqrt(i + 0.5) / outer;
        const step =
          far < 0.78 ? 0 : Math.min(4, 1 + Math.floor((far - 0.78) / 0.055));
        const path = (rests[step] ??= new Path2D());
        const r = (look.rest / 2) * size;
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, 7);
        continue;
      }
      const part = Math.max(0, tone - 2);
      const own = look.counted * (tone < 1 ? FAT + (1 - FAT) * tone : 1);
      const full = own + ((look.water ? look.rest : 0) - own) * part;
      const r = (full / 2) * (0.6 + 0.4 * size) * Math.min(1, size * 1.6);
      if (r <= 0.05) continue;
      const slot = Math.round(tone * STEPS);
      const zone = Math.round(tone);
      let round: HTMLCanvasElement | null = null;
      if (r > 1.4 && hollow <= 0.02) {
        // At rest a macro runs along its own gradient, from the inside out.
        if (zone < 3 && Math.abs(tone - zone) < 0.03) {
          const from = zone ? this.border[zone - 1]!.now : 0;
          const span = Math.max(1, this.border[zone]!.now - from);
          const at = between(0, (i + 0.5 - from) / span, 1);
          round = tones.shaded(zone, 1 + Math.round(at * (SHADES - 2)));
        } else round = tones.ball(slot);
      }
      if (round) {
        ctx.globalAlpha = strength(slot);
        ctx.drawImage(round, x - r, y - r, r * 2, r * 2);
      } else {
        const path = (bodies[slot] ??= new Path2D());
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, 7);
        if (hollow > 0.02) {
          // Estimated: a ring, and only a breath of colour inside it.
          const inner = Math.max(0, r - 1.4) * hollow;
          const fill = (veil[slot] ??= new Path2D());
          fill.moveTo(x + inner, y);
          fill.arc(x, y, inner, 0, 7);
          path.moveTo(x + inner, y);
          path.arc(x, y, inner, 0, 7, true);
        }
      }
      if (bloom) {
        const s = bloom.scale;
        const shine = (glow[slot] ??= new Path2D());
        shine.moveTo((x + look.counted) * s, y * s);
        shine.arc(x * s, y * s, look.counted * s, 0, 7);
      }
    }
    rests.forEach((path, step) => {
      ctx.globalAlpha =
        [0.62, 0.5, 0.36, 0.24, 0.13][step]! * this.light[3].now;
      ctx.fillStyle = tones.rest;
      ctx.fill(path);
    });
    bodies.forEach((path, slot) => {
      if (!path) return;
      ctx.globalAlpha = strength(slot);
      ctx.fillStyle = tones.ramp[slot]!;
      ctx.fill(path, 'evenodd');
    });
    veil.forEach((path, slot) => {
      if (!path) return;
      ctx.globalAlpha = 0.34 * strength(slot);
      ctx.fillStyle = tones.ramp[slot]!;
      ctx.fill(path);
    });
    if (hasWrong) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tones.wrong;
      ctx.lineWidth = 1.5;
      ctx.stroke(wrong);
    }
    if (bloom)
      glow.forEach((path, slot) => {
        if (!path) return;
        bloom.ctx.globalAlpha = Math.min(1, 3 - slot / STEPS) * strength(slot);
        bloom.ctx.fillStyle = tones.ramp[slot]!;
        bloom.ctx.fill(path);
      });
    ctx.globalAlpha = 1;
  }
}

/** Places nobody has filled yet: a hundred of them, for a food that is still being written. */
export function drawPlaces(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  pitch: number,
  from: number,
  tones: Tones,
  alpha: number,
) {
  const path = new Path2D();
  for (let i = Math.max(0, Math.floor(from)); i < 100; i++) {
    const x = cx + ux[i]! * pitch;
    const y = cy + uy[i]! * pitch;
    path.moveTo(x + 1.6, y);
    path.arc(x, y, 1.6, 0, 7);
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = tones.rest;
  ctx.fill(path);
  ctx.globalAlpha = 1;
}

/* ---- One clock ------------------------------------------------------------------------------- */

type Tick = (dt: number) => boolean;
const ticks = new Set<Tick>();
let frame = 0;
let before = 0;
function run(now: number) {
  // A frame that took long is counted as a normal one, so nothing leaps after a pause.
  const dt = Math.min(0.034, before ? (now - before) / 1000 : 0.016);
  before = now;
  for (const tick of ticks) if (!tick(dt)) ticks.delete(tick);
  if (ticks.size) frame = requestAnimationFrame(run);
  else {
    frame = 0;
    before = 0;
  }
}
/** Runs until it says there is nothing left to move. Asking twice is the same as asking once. */
export function keep(tick: Tick) {
  ticks.add(tick);
  if (!frame) frame = requestAnimationFrame(run);
}
export const drop = (tick: Tick) => void ticks.delete(tick);

export const calm = () =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tells every drawing that the colours changed. */
const themed = new Set<() => void>();
let watching: MutationObserver | null = null;
export function onTheme(fn: () => void) {
  themed.add(fn);
  if (!watching) {
    watching = new MutationObserver(() => {
      requestAnimationFrame(() => themed.forEach((one) => one()));
    });
    watching.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'style'],
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () =>
      themed.forEach((one) => one()),
    );
  }
  return () => void themed.delete(fn);
}
