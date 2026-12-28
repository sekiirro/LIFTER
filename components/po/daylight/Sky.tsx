'use client';

/** The canvas the light is drawn on. It fills the page behind everything and is never read, pressed or waited for. */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Light, springEase } from './light';

export type Sun = RefObject<Light | null>;
export const isDark = () => {
  const v = document.documentElement.dataset.theme;
  return v
    ? v === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
};
export function Sky({ sunRef }: { sunRef: Sun }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    /* The page's own element is attached after this one, so it is looked up. */
    const root = canvas.current!.closest<HTMLElement>('.dl')!;
    const light = new Light(canvas.current!, root);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const see = () => {
      light.look(
        isDark(),
        getComputedStyle(root).direction === 'rtl',
        calm.matches,
      );
    };
    see();
    canvas.current!.parentElement!.dataset.works = String(light.works);
    sunRef.current = light;
    const theme = new MutationObserver(see);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'dir', 'class'],
    });
    calm.addEventListener('change', see);
    scheme.addEventListener('change', see);
    return () => {
      theme.disconnect();
      calm.removeEventListener('change', see);
      scheme.removeEventListener('change', see);
      light.end();
      if (sunRef.current === light) sunRef.current = null;
    };
  }, [sunRef]);
  return (
    <div className="dl-sky" aria-hidden>
      <canvas ref={canvas} />
    </div>
  );
}
const calm = springEase('calm');
const open = springEase('open');
const quick = springEase('quick');
/** The light's own springs, for everything that travels with it. */
export const SPRINGS = {
  '--calm': calm.easing,
  '--calm-ms': `${calm.duration}ms`,
  '--rise': open.easing,
  '--rise-ms': `${open.duration}ms`,
  '--quick': quick.easing,
  '--quick-ms': `${quick.duration}ms`,
} as const;
export const RISE = open;
export const CALM = calm;
export const QUICK = quick;
