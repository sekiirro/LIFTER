import { easeOutCubic } from 'easing-utils';

export const RUBBER_MAX = 56;

export function rubber(overshoot: number, max = RUBBER_MAX): number {
  const sign = Math.sign(overshoot);
  const over = Math.abs(overshoot);
  return (sign * (over * max)) / (over + max);
}

export function clampWithRubber(
  value: number,
  min: number,
  max: number,
): number {
  if (value < min) return min + rubber(value - min);
  if (value > max) return max + rubber(value - max);
  return value;
}

export interface DragSample {
  x: number;
  y: number;
  t: number;
}

export function velocityFrom(
  samples: DragSample[],
  axis: 'x' | 'y',
  windowMs = 100,
): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1]!;
  let first = samples[0]!;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (last.t - samples[i]!.t > windowMs) break;
    first = samples[i]!;
  }
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return (last[axis] - first[axis]) / dt;
}

export function projectFlick(velocity: number, decay = 0.0006): number {
  return (velocity * Math.abs(velocity)) / (2 * decay) / 1000;
}

export interface DragOptions {
  axis?: 'x' | 'y' | 'both';
  threshold?: number;
  onStart?: () => void;
  onMove: (state: { dx: number; dy: number; event: PointerEvent }) => void;
  onEnd: (state: { dx: number; dy: number; vx: number; vy: number }) => void;
}

export function draggable(el: HTMLElement, options: DragOptions): () => void {
  const { axis = 'both', threshold = 4, onStart, onMove, onEnd } = options;
  let active = false;
  let locked: 'x' | 'y' | null = axis === 'both' ? null : axis;
  let startX = 0;
  let startY = 0;
  let samples: DragSample[] = [];

  const down = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest('button, a, input, select, textarea, [role="menuitem"]')
    )
      return;
    const scrollArea = target?.closest<HTMLElement>(
      '[data-slot="scroll-area"]',
    );
    if (scrollArea && scrollArea.scrollTop > 0) return;

    active = true;
    locked = axis === 'both' ? null : axis;
    startX = event.clientX;
    startY = event.clientY;
    samples = [{ x: event.clientX, y: event.clientY, t: event.timeStamp }];
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events may not have an active pointerId.
    }
    onStart?.();
  };

  const move = (event: PointerEvent) => {
    if (!active) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
    if (samples.length > 12) samples.shift();

    if (locked === null) {
      if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
      locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }

    onMove({ dx: locked === 'y' ? 0 : dx, dy: locked === 'x' ? 0 : dy, event });
  };

  const up = (event: PointerEvent) => {
    if (!active) return;
    active = false;
    try {
      if (el.hasPointerCapture(event.pointerId))
        el.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic pointer release errors.
    }
    onEnd({
      dx: event.clientX - startX,
      dy: event.clientY - startY,
      vx: velocityFrom(samples, 'x'),
      vy: velocityFrom(samples, 'y'),
    });
    samples = [];
  };

  el.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);

  return () => {
    el.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
}

export const scrub = (progress: number) =>
  easeOutCubic(Math.min(1, Math.max(0, progress)));
