/**
 * The lit body. The outlines and what each one stands for come from the product's own anatomy model
 * (lib/anatomy), untouched. The relief is that model lit once, ahead of time; a muscle is lit here, in the brand's colour.
 */
import geometry from '../../../lib/anatomy/geometry.generated';
import { regionOf, type View } from '../../../lib/anatomy/regions';
import type { Muscle } from '../../../lib/exercise-catalog/types';

export const W = 727;
export const H = 1280;
/** The back stands beside the front in one world, so moving between them is a move, not a cut. */
export const BACK_AT = 560;
/** Muscles LIFTER does not list yet, but the drawing has. */
export type Extra = 'neck' | 'tibialis' | 'serratus' | 'obliques';
export type Code = Muscle | Extra;
export type Shape = {
  id: string;
  view: View;
  code: Code;
  also?: Code;
  d: string;
  box: readonly [number, number, number, number];
};

/** Boxes measured from the outlines themselves (design/assets.cjs). */
const BOX: Record<
  View,
  Partial<Record<Code, readonly [number, number, number, number]>>
> = {
  front: {
    chest: [255, 222, 218, 118],
    abs: [306, 333, 117, 287],
    biceps: [182, 311, 365, 87],
    triceps: [201, 290, 327, 129],
    front_delts: [195, 208, 339, 94],
    obliques: [256, 322, 217, 241],
    quads: [241, 572, 246, 281],
    calves: [251, 913, 226, 224],
    adductors: [274, 552, 180, 251],
    traps: [284, 185, 160, 32],
    neck: [328, 145, 73, 76],
    forearms: [126, 403, 477, 188],
    tibialis: [260, 878, 209, 229],
    serratus: [256, 349, 212, 59],
  },
  back: {
    neck: [304, 124, 123, 73],
    traps: [285, 202, 162, 176],
    rear_delts: [196, 216, 339, 87],
    upper_back: [238, 228, 255, 89],
    lats: [248, 306, 235, 184],
    triceps: [181, 287, 370, 153],
    spinal_erectors: [266, 392, 199, 152],
    forearms: [121, 423, 490, 170],
    abductors: [261, 524, 208, 50],
    glutes: [258, 541, 214, 142],
    adductors: [321, 689, 88, 79],
    hamstrings: [244, 646, 243, 266],
    calves: [252, 877, 227, 318],
  },
};
const EXTRA = new Set(['neck', 'tibialis', 'serratus', 'obliques']);

export const SHAPES: readonly Shape[] = (['front', 'back'] as const).flatMap(
  (view) => {
    const by = new Map<Code, { also?: Code; d: string[] }>();
    for (const [part, paths] of Object.entries(geometry.male[view].p))
      paths.forEach((d, i) => {
        const region = regionOf('male', view, part, i);
        const code = (region?.muscle ??
          (EXTRA.has(part) ? part : null)) as Code | null;
        if (!code) return;
        const own = by.get(code) ?? {
          also: region?.also as Code | undefined,
          d: [],
        };
        own.d.push(d);
        by.set(code, own);
      });
    return [...by].flatMap(([code, s]) =>
      BOX[view][code]
        ? [
            {
              id: `${view}-${code}`,
              view,
              code,
              also: s.also,
              d: s.d.join(' '),
              box: BOX[view][code]!,
            },
          ]
        : [],
    );
  },
);
/** The outlines are drawn in their own coordinates; this is where a figure's corner is. */
export const ORIGIN: Record<View, readonly [number, number]> = {
  front: [0, 95],
  back: [718, 95],
};

export const lights = (s: Shape, code: Code) =>
  s.code === code || s.also === code;
/** The side where a muscle is seen best. */
const BEST: Partial<Record<Code, View>> = {
  chest: 'front',
  front_delts: 'front',
  side_delts: 'front',
  biceps: 'front',
  forearms: 'front',
  abs: 'front',
  adductors: 'front',
  quads: 'front',
  serratus: 'front',
  obliques: 'front',
  tibialis: 'front',
  neck: 'front',
};
export const viewOf = (code: Code): View => BEST[code] ?? 'back';

/** Muscles come in pairs: how far each one's middle is from the middle of the body. */
export const sideOf = (width: number) => width / 2 - Math.min(width / 4, 44);

export type Camera = { x: number; y: number; k: number; view: View | null };
export type Focus = {
  main: readonly Code[];
  help?: readonly Code[];
  close?: boolean;
} | null;

/** Where the camera stands. `null` is the whole body. The outlines are never mirrored, only the place they stand. */
export function cameraFor(
  focus: Focus,
  w: number,
  h: number,
  rtl = false,
  single: View | null = null,
  /** Words lie over one side of it: the head of a phone page. */ under = false,
): Camera {
  const back = single ? 0 : BACK_AT;
  const main = focus?.main[0];
  if (!main && single) {
    // Beside the page it starts under the page's head; in a panel of its own it fills it.
    const top = h > 520 ? 140 : 8;
    const k = Math.min(w / 470, (h - top - 8) / 1010);
    return {
      k,
      x: w / 2 - (W / 2) * k,
      y: Math.max(top, (h - 1010 * k) * 0.3) - 118 * k,
      view: null,
    };
  }
  if (!main) {
    // Below the page's head and its button.
    const k = Math.min(w / 1110, (h - 128) / 1010, 0.86);
    return {
      k,
      x: w / 2 - ((W + BACK_AT) / 2) * k,
      y: Math.max(112, (h - 1010 * k) * 0.4) - 118 * k,
      view: null,
    };
  }
  const view = viewOf(main);
  const shape = SHAPES.find((s) => s.view === view && lights(s, main));
  const [bx, by, bw, bh] = shape?.box ?? [255, 222, 218, 118];
  if (!under) {
    // It has a place of its own: the pair stands in the middle, whole, close enough to feel the form.
    const near =
      Math.min(Math.max(220 / bh, 1.02), 1.9) *
      (focus?.close ? 1 : 0.8) *
      Math.min(1, Math.max(0.72, w / 620));
    const fit = Math.min(near, ((bw <= 260 ? 0.56 : 0.82) * w) / bw);
    return {
      k: fit,
      x: w / 2 - (bx + bw / 2 + (view === 'back' ? back : 0)) * fit,
      y: h * 0.4 - (by + bh / 2) * fit,
      view,
    };
  }
  // It stands at one side of the body, the one away from the words, close enough to feel the form. The other side
  // dissolves with the page instead of being lit at half strength.
  const near = bw <= 260;
  const reach =
    Math.min(Math.max(220 / bh, 1.02), 1.9) *
    (focus?.close ? 1 : 0.8) *
    Math.min(1, Math.max(0.72, w / 620));
  // A pair that sits close together stays whole, clear of the dissolve.
  const k = near ? Math.min(reach, (0.54 * w) / bw) : reach;
  const side = near ? 0 : sideOf(bw);
  const at = near ? 0.63 : 0.6;
  const cx = bx + bw / 2 + (rtl ? -side : side) + (view === 'back' ? back : 0);
  return {
    k,
    x: w * (rtl ? 1 - at : at) - cx * k,
    y: h * 0.4 - (by + bh / 2) * k,
    view,
  };
}

/* ----------------------------------------------------------------- light */
type Rgb = readonly [number, number, number];
let probe: CanvasRenderingContext2D | null = null;
/** Any CSS colour, as the browser draws it. */
export function rgb(css: string): Rgb {
  probe ??= Object.assign(document.createElement('canvas'), {
    width: 1,
    height: 1,
  }).getContext('2d', { willReadFrequently: true })!;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = '#000';
  probe.fillStyle = css;
  probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!];
}
const greys = new Map<View, Promise<HTMLImageElement>>();
export function grey(view: View) {
  let it = greys.get(view);
  if (!it) {
    const img = new Image();
    img.src = `/exercise-library/${view}-grey.webp`;
    it = img.decode().then(() => img);
    it.catch(() => greys.delete(view));
    greys.set(view, it);
  }
  return it;
}
export type Tone = 'main' | 'help';

/** Draws one muscle: solid light for the one that leads, a pale fill with a fine contour for one that helps. */
export async function light(
  canvas: HTMLCanvasElement,
  shape: Shape,
  tone: Tone,
  tint: string,
  dark: boolean,
) {
  const img = await grey(shape.view);
  const pad = 4;
  const [x, y, w, h] = shape.box;
  const S = 2;
  canvas.width = (w + pad * 2) * S;
  canvas.height = (h + pad * 2) * S;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(
    img,
    (x - pad) * S,
    (y - pad) * S,
    canvas.width,
    canvas.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const mix = (other: string, part: number) =>
    rgb(`color-mix(in oklab, ${tint} ${part}%, ${other})`);
  const ramp: Rgb[] =
    tone === 'main'
      ? dark
        ? [mix('#000', 62), mix('#000', 92), mix('#fff', 84), mix('#fff', 58)]
        : [mix('#000', 66), mix('#000', 94), mix('#fff', 88), mix('#fff', 62)]
      : dark
        ? [
            mix('#0b0c0f', 22),
            mix('#1f2227', 34),
            mix('#2c3037', 42),
            mix('#59616e', 52),
          ]
        : [
            mix('#b4b6be', 34),
            mix('#d6d7dc', 30),
            mix('#e9e9ed', 26),
            mix('#ffffff', 24),
          ];
  const at = [0, 0.3, 0.72, 1];
  const map = new Uint8ClampedArray(256 * 3);
  for (let g = 0; g < 256; g++) {
    const v = g / 255;
    const i = v < at[1]! ? 0 : v < at[2]! ? 1 : 2;
    const f = (v - at[i]!) / (at[i + 1]! - at[i]!);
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
  const path = new Path2D(shape.d);
  const [ox, oy] = ORIGIN[shape.view];
  const place = () =>
    c.setTransform(S, 0, 0, S, (pad - x - ox) * S, (pad - y - oy) * S);
  if (tone === 'help') {
    place();
    c.save();
    c.clip(path);
    c.lineWidth = 3.2;
    c.strokeStyle = `color-mix(in oklab, ${tint} ${dark ? 88 : 76}%, transparent)`;
    c.stroke(path);
    c.restore();
  }
  c.globalCompositeOperation = 'destination-in';
  place();
  c.fill(path);
}
