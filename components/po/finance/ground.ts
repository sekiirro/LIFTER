/**
 * What the steps are made of: the page's own grey, a little stronger at the edge and gone further down. One thin line where a step
 * begins. No light, no glow. The accent appears in one case only: `tone`, on a step that can be acted on or is being filled.
 */
import type { Air, Step } from './air';

type Rgb = readonly [number, number, number];
export type Dress = { dark: boolean; ink: Rgb; tint: Rgb };
/** How far the drawing runs past the page on both sides. It is gone before it gets there. */
const SIDE = 32;

export class Ground {
  private c: CanvasRenderingContext2D | null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private box = { x: 0, y: 0 };
  private last: Air | null = null;
  private look: Dress | null = null;
  constructor(private el: HTMLCanvasElement) {
    this.c = el.getContext('2d');
  }
  /** The canvas in page pixels; `x` and `y` are where its corner stands in the stage. */
  size(w: number, h: number, x: number, y: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (
      w === this.w &&
      h === this.h &&
      dpr === this.dpr &&
      x === this.box.x &&
      y === this.box.y
    )
      return;
    Object.assign(this, { w, h, dpr, box: { x, y } });
    this.el.width = Math.round(w * dpr);
    this.el.height = Math.round(h * dpr);
    this.again();
  }
  dress(d: Dress) {
    this.look = d;
    this.again();
  }
  move(s: Air) {
    this.last = s;
    this.draw(s);
  }
  again() {
    if (this.last) this.draw(this.last);
  }
  end() {
    this.last = null;
  }

  private draw(s: Air) {
    const c = this.c,
      k = this.look;
    if (!c || !k || !this.w) return;
    const { dpr, box, w, h } = this,
      dark = k.dark,
      px = (v: number) => Math.round(v * dpr) / dpr;
    const mix = (t: number) =>
        k.ink
          .map((v, i) => Math.round((v + (k.tint[i]! - v) * t) * 255))
          .join(' '),
      paint = (t: number, a: number) =>
        `rgb(${mix(t)} / ${Math.max(0, a).toFixed(4)})`;
    c.setTransform(dpr, 0, 0, dpr, -box.x * dpr, -box.y * dpr);
    c.clearRect(box.x, box.y, w, h);
    const kind = (q: Step) =>
      q.wide > 0.95 ? 'shelf' : q.wide > 0.5 ? 'post' : 'stair';
    for (const q of s.steps) {
      const what = kind(q),
        t = q.tone,
        y = px(q.y),
        x0 = px(q.x0),
        x1 = px(q.x1);
      if (x1 - x0 < 0.5) continue;
      /* Neutral is quiet; the accent may be a little stronger, because there is only ever one of it. */
      const top =
        (what === 'shelf'
          ? (dark ? 0.06 : 0.042) + t * (dark ? 0.12 : 0.06)
          : what === 'post'
            ? (dark ? 0.2 : 0.15) + t * 0.2
            : (dark ? 0.095 : 0.07) + t * (dark ? 0.24 : 0.16)) * q.a;
      const deep = what === 'stair' ? Math.min(q.melt, 250) : q.melt,
        foot = what === 'post' ? 1 : 0;
      const g = c.createLinearGradient(0, y, 0, y + deep);
      g.addColorStop(0, paint(t, top));
      if (foot < 1) {
        g.addColorStop(0.35, paint(t, top * (foot + (1 - foot) * 0.55)));
        g.addColorStop(0.7, paint(t, top * (foot + (1 - foot) * 0.17)));
      }
      g.addColorStop(1, paint(t, top * foot));
      c.fillStyle = g;
      if (what === 'post') {
        c.beginPath();
        c.roundRect(x0, y, x1 - x0, deep, Math.min(6, (x1 - x0) / 2, deep / 2));
        c.fill();
      } else c.fillRect(x0, y, x1 - x0, deep);
      if (what !== 'post') {
        const lit = what === 'shelf' ? Math.max(t, Math.min(1, q.r / 100)) : t;
        c.fillStyle = paint(lit, ((dark ? 0.24 : 0.2) + lit * 0.6) * q.a);
        c.fillRect(x0, y, x1 - x0, 1);
      }
    }
    /* Everybody touches what they stand on. On a dark page that cannot be seen, so it is not drawn. */
    if (!dark)
      for (const q of s.shades) {
        const r = q.w * 0.44,
          g = c.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, paint(0, 0.13 * q.a));
        g.addColorStop(1, paint(0, 0));
        c.save();
        c.translate(q.x, q.y + 3);
        c.scale(1, 0.09);
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    /* Whatever runs to the side of the page dissolves there. */
    c.globalCompositeOperation = 'destination-out';
    for (const [a, b] of [
      [box.x, box.x + SIDE],
      [box.x + w, box.x + w - SIDE],
    ] as const) {
      const g = c.createLinearGradient(a, 0, b, 0);
      g.addColorStop(0, 'rgb(0 0 0 / 1)');
      g.addColorStop(1, 'rgb(0 0 0 / 0)');
      c.fillStyle = g;
      c.fillRect(Math.min(a, b), box.y, SIDE, h);
    }
    c.globalCompositeOperation = 'source-over';
  }
}
