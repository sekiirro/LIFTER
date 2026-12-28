/**
 * One picture holds every drawing: its grey is the light on it, its alpha the outline. It is loaded once and coloured
 * here, not with masks in the stylesheet: WebKit asks for a mask again for every element and leaves some of them empty.
 */
import type { DrawingId, Macro } from '../../../lib/food-library/drawing';
import { DRAWINGS } from '../../../lib/food-library/drawing';
import { alongOf, onTheme } from './grain';

const SOURCE = '/food-library/foods.webp';
const CELL = 112;
const ACROSS = 12;

let picture: HTMLImageElement | null = null;
let ready = false;
const waiting = new Set<() => void>();
function load() {
  if (picture || typeof Image === 'undefined') return;
  const image = new Image();
  picture = image;
  image.onload = () => {
    ready = true;
    waiting.forEach((paint) => paint());
    waiting.clear();
  };
  // Next time a drawing is needed it is asked for again.
  image.onerror = () => (picture = null);
  image.src = SOURCE;
}

type Tints = Record<Macro | 'clay', string>;
let tints: Tints | null = null;
let watching = false;
const done = new Map<string, HTMLCanvasElement>();
function colours(host: Element): Tints {
  if (tints) return tints;
  const style = getComputedStyle(host);
  const of = (name: string) => style.getPropertyValue(name).trim() || '#888';
  return (tints = {
    protein: of('--gm-protein'),
    carbs: of('--gm-carbs'),
    fat: of('--gm-fat'),
    clay: of('--gm-clay'),
  });
}

/** The drawing in its colour, made once for each colour and theme. */
function coloured(
  id: DrawingId,
  one: Macro | undefined,
  two: Macro | undefined,
  size: number,
  host: Element,
): HTMLCanvasElement | null {
  const key = `${id} ${one ?? ''} ${two ?? ''} ${size}`;
  const made = done.get(key);
  if (made) return made;
  const el = document.createElement('canvas');
  el.width = el.height = size;
  const ctx = el.getContext('2d');
  if (!ctx || !picture) return null;
  const tint = colours(host);
  const at = DRAWINGS.indexOf(id);
  const draw = () =>
    ctx.drawImage(
      picture!,
      (at % ACROSS) * CELL,
      Math.floor(at / ACROSS) * CELL,
      CELL,
      CELL,
      0,
      0,
      size,
      size,
    );
  ctx.imageSmoothingQuality = 'high';
  const first = tint[one ?? 'clay'];
  const last = tint[two ?? one ?? 'clay'];
  if (!one) ctx.fillStyle = first;
  else if (first === last) {
    // Its own gradient, from the light at the upper left down.
    const style = getComputedStyle(host);
    const own = ctx.createLinearGradient(
      size * 0.2,
      size * 0.08,
      size * 0.8,
      size * 0.94,
    );
    for (let k = 0; k <= 10; k++)
      own.addColorStop(
        k / 10,
        alongOf(
          (end) => style.getPropertyValue(`--gm-${one}${end}`),
          1 - k / 10,
        ),
      );
    ctx.fillStyle = own;
  } else {
    const blend = ctx.createLinearGradient(
      size * 0.16,
      size * 0.1,
      size * 0.84,
      size * 0.9,
    );
    for (let k = 0; k <= 8; k++)
      blend.addColorStop(
        0.28 + (0.46 * k) / 8,
        `color-mix(in oklab, ${first}, ${last} ${(k * 100) / 8}%)`,
      );
    ctx.fillStyle = blend;
  }
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'hard-light';
  draw();
  ctx.globalCompositeOperation = 'destination-in';
  draw();
  done.set(key, el);
  return el;
}

/** Paints one element, now or as soon as the picture is here, and again when the theme changes. */
export function paintDrawing(
  el: HTMLCanvasElement,
  id: DrawingId,
  one: Macro | undefined,
  two: Macro | undefined,
): () => void {
  if (!watching) {
    watching = true;
    onTheme(() => {
      tints = null;
      done.clear();
    });
  }
  const paint = () => {
    const size = (window.devicePixelRatio || 1) > 1.3 ? CELL : 64;
    const from = coloured(id, one, two, size, el);
    const ctx = el.getContext('2d');
    if (!from || !ctx) return;
    if (el.width !== size) el.width = el.height = size;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(from, 0, 0);
  };
  load();
  if (ready) paint();
  else waiting.add(paint);
  const off = onTheme(paint);
  return () => {
    waiting.delete(paint);
    off();
  };
}
