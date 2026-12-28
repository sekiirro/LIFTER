'use client';

/**
 * A photograph printed in one ink. The picture is grey; its shadows become the coach's ink and its lights the paper.
 * It is mixed once into an ordinary picture, because blending inside a PDF is read differently by every phone.
 */
import { useEffect, useRef, type CSSProperties } from 'react';

const made = new Map<string, Promise<HTMLCanvasElement>>();
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `fade`: how much of the foot of the picture melts into `dark`, 0 to 1. */
function print(src: string, dark: string, light: string, fade: number) {
  const key = `${src}${dark}${light}${fade}`;
  const known = made.get(key);
  if (known) return known;
  const job = (async () => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    const a = rgb(dark);
    const b = rgb(light);
    /* The picture holds no pure black or white, so its own range is stretched over the ink's. */
    const table = Array.from({ length: 256 }, (_, v) => {
      const t = Math.min(1, Math.max(0, (v - 34) / (232 - 34)));
      return [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * t);
    });
    const from = c.height * (1 - fade);
    for (let y = 0, i = 0; y < c.height; y++) {
      const f = y > from ? (y - from) / (c.height - from) : 0;
      const keep = 1 - f * f * (3 - 2 * f);
      for (let x = 0; x < c.width; x++, i += 4) {
        const t = table[d.data[i]!]!;
        for (let k = 0; k < 3; k++)
          d.data[i + k] = a[k]! + (t[k]! - a[k]!) * keep;
      }
    }
    g.putImageData(d, 0, 0);
    return c;
  })();
  made.set(key, job);
  if (made.size > 40) made.delete(made.keys().next().value!);
  return job;
}

export function Plate({
  src,
  dark,
  light,
  fade = 0,
  className,
  style,
}: {
  src: string;
  dark: string;
  light: string;
  fade?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let on = true;
    const el = ref.current;
    if (!el) return;
    el.dataset.art = 'waiting';
    print(src, dark, light, fade)
      .then((c) => {
        if (!on) return;
        el.width = c.width;
        el.height = c.height;
        el.getContext('2d')!.drawImage(c, 0, 0);
        el.dataset.art = 'ready';
      })
      /* Without the picture the plate stays a plain field of ink, which is still a page. */
      .catch(() => on && (el.dataset.art = 'none'));
    return () => {
      on = false;
    };
  }, [src, dark, light, fade]);
  return (
    <canvas
      ref={ref}
      className={className}
      width={11}
      height={8}
      style={{ background: dark, ...style }}
      aria-hidden="true"
    />
  );
}
