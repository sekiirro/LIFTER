'use client';

/**
 * The workspace's mark at its own shape and in its own colours. A mark that would vanish on the paper, white on white or
 * black on black, stands on a small plate instead.
 */
import { useEffect, useRef, useState } from 'react';
import type { DocumentBrandInfo } from '../../../lib/documents/types';

/** How light the drawn part of a picture is, 0 to 1. null when it cannot be read. */
function lightness(img: HTMLImageElement): number | null {
  try {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]! / 255;
      sum +=
        ((0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255) * a;
      n += a;
    }
    return n > 4 ? sum / n : null;
  } catch {
    return null;
  }
}

export function Mark({
  brand,
  paper = 'light',
}: {
  brand: DocumentBrandInfo;
  paper?: 'light' | 'dark';
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<'waiting' | 'plain' | 'plate' | 'none'>(
    'waiting',
  );
  const src = brand.logoUrl;
  useEffect(() => {
    if (!src) return;
    let on = true;
    const el = ref.current!;
    el.decode().then(
      () => {
        if (!on) return;
        const l = lightness(el);
        setState(
          l !== null && (paper === 'light' ? l > 0.86 : l < 0.2)
            ? 'plate'
            : 'plain',
        );
      },
      () => on && setState('none'),
    );
    return () => {
      on = false;
    };
  }, [src, paper]);
  return src && state !== 'none' ? (
    <span
      className="bx-logo"
      data-art={state === 'waiting' ? 'waiting' : 'ready'}
      data-plate={state === 'plate' || undefined}
      data-paper={paper}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- printed as it is, at its own shape */}
      <img ref={ref} src={src} alt={brand.workspaceName} />
    </span>
  ) : (
    <span className="bx-mono" aria-hidden="true">
      <span>{brand.monogram}</span>
    </span>
  );
}
