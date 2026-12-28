/*
 * Tour engine geometry and sequencing (P10-2). Pure, shared by the in-app runner and the
 * studio preview. Generalises the Client Portal tour's card placement (lib/client-portal/tour.ts)
 * to four sides with RTL-aware start/end.
 */
import type { Placement, TourStep } from '../platform-owner/releases';

export type Rect = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };

export const SPOT_PAD = 6;
export const EDGE = 12;
export const GAP = 14;

export type Side = 'top' | 'bottom' | 'left' | 'right' | 'center';

/** Card position for a target; tries the asked side, then the opposite, then the rest. */
export function placeTooltip(
  target: Rect | null,
  card: Size,
  viewport: Size,
  placement: Placement,
  rtl: boolean,
): { x: number; y: number; side: Side } {
  const clampX = (x: number) =>
    Math.min(
      Math.max(x, EDGE),
      Math.max(EDGE, viewport.width - card.width - EDGE),
    );
  const clampY = (y: number) =>
    Math.min(
      Math.max(y, EDGE),
      Math.max(EDGE, viewport.height - card.height - EDGE),
    );
  if (!target)
    return {
      x: clampX((viewport.width - card.width) / 2),
      y: clampY((viewport.height - card.height) / 2),
      side: 'center',
    };
  const pad = SPOT_PAD + GAP;
  const fits: Record<Exclude<Side, 'center'>, boolean> = {
    bottom:
      target.y + target.height + pad + card.height <= viewport.height - EDGE,
    top: target.y - pad - card.height >= EDGE,
    right: target.x + target.width + pad + card.width <= viewport.width - EDGE,
    left: target.x - pad - card.width >= EDGE,
  };
  const physical = (p: Placement): Exclude<Side, 'center'> | null =>
    p === 'top' || p === 'bottom'
      ? p
      : p === 'start'
        ? rtl
          ? 'right'
          : 'left'
        : p === 'end'
          ? rtl
            ? 'left'
            : 'right'
          : null;
  const opposite = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left',
  } as const;
  const asked = physical(placement);
  const order: Exclude<Side, 'center'>[] = asked
    ? [
        asked,
        opposite[asked],
        'bottom',
        'top',
        rtl ? 'left' : 'right',
        rtl ? 'right' : 'left',
      ]
    : ['bottom', 'top', rtl ? 'left' : 'right', rtl ? 'right' : 'left'];
  const side = order.find((s) => fits[s]);
  const cx = target.x + target.width / 2 - card.width / 2;
  const cy = target.y + target.height / 2 - card.height / 2;
  switch (side) {
    case 'bottom':
      return { x: clampX(cx), y: target.y + target.height + pad, side };
    case 'top':
      return { x: clampX(cx), y: target.y - pad - card.height, side };
    case 'right':
      return { x: target.x + target.width + pad, y: clampY(cy), side };
    case 'left':
      return { x: target.x - pad - card.width, y: clampY(cy), side };
    default: {
      // Nothing fits beside it (small screens, tall targets): the corner or edge that covers least of the target.
      const docks = [
        {
          x: clampX(cx),
          y: clampY(viewport.height - card.height - EDGE),
          side: 'bottom' as const,
        },
        { x: clampX(cx), y: clampY(EDGE), side: 'top' as const },
        {
          x: clampX(rtl ? EDGE : viewport.width),
          y: clampY(viewport.height - card.height - EDGE),
          side: 'bottom' as const,
        },
        {
          x: clampX(rtl ? viewport.width : EDGE),
          y: clampY(viewport.height - card.height - EDGE),
          side: 'bottom' as const,
        },
      ];
      // Something nearly as tall as the screen keeps its beginning: that is where its name is.
      if (target.height > viewport.height * 0.6) return docks[0]!;
      return docks.reduce((best, dock) =>
        covered(target, dock, card) < covered(target, best, card) - 1
          ? dock
          : best,
      );
    }
  }
}

/** How much of the target a card at this place would hide, in square pixels. */
export function covered(
  target: Rect,
  at: { x: number; y: number },
  card: Size,
): number {
  const w =
    Math.min(target.x + target.width, at.x + card.width) -
    Math.max(target.x, at.x);
  const h =
    Math.min(target.y + target.height, at.y + card.height) -
    Math.max(target.y, at.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** A rounded rectangle as a path, its corners never larger than its half. */
export function roundRect(
  { x, y, width, height }: Rect,
  radius: number,
): string {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const f = (v: number) => Math.round(v * 100) / 100;
  return `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`;
}

/** Everything except the lit place, for an evenodd clip: presses pass through the opening and nowhere else. */
export function veilPath(size: Size, hole: Rect, radius: number): string {
  return `M0 0H${size.width}V${size.height}H0Z${roundRect(hole, radius)}`;
}

/** The part of a target that can be seen, given everything that clips it. Null when none of it can. */
export function visiblePart(target: Rect, clips: readonly Rect[]): Rect | null {
  let left = target.x;
  let top = target.y;
  let right = target.x + target.width;
  let bottom = target.y + target.height;
  for (const c of clips) {
    left = Math.max(left, c.x);
    top = Math.max(top, c.y);
    right = Math.min(right, c.x + c.width);
    bottom = Math.min(bottom, c.y + c.height);
  }
  return right - left > 1 && bottom - top > 1
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : null;
}

/** The spotlight hole around a target (or a zero hole in the middle when there is none). */
export function spotlight(target: Rect | null, viewport: Size): Rect {
  return target
    ? {
        x: target.x - SPOT_PAD,
        y: target.y - SPOT_PAD,
        width: target.width + SPOT_PAD * 2,
        height: target.height + SPOT_PAD * 2,
      }
    : { x: viewport.width / 2, y: viewport.height / 2, width: 0, height: 0 };
}

/** Is the target outside the comfortable viewport band, so it should be scrolled into view? */
export function needsScroll(target: Rect, viewport: Size): boolean {
  return target.y < EDGE || target.y + target.height > viewport.height - EDGE;
}

export type Resolution = { kind: 'show'; anchored: boolean } | { kind: 'skip' };

/** What to do with a step once its page has been given time to render its anchor. */
export function resolveStep(step: TourStep, found: boolean): Resolution {
  if (step.anchor === null) return { kind: 'show', anchored: false };
  if (found) return { kind: 'show', anchored: true };
  // A missing element never strands the person: optional steps are skipped, required ones centre.
  return step.optional ? { kind: 'skip' } : { kind: 'show', anchored: false };
}

/** Next index to show from `from` in `direction`, or null at either end. */
export function stepAfter(
  total: number,
  from: number,
  direction: 1 | -1,
): number | null {
  const next = from + direction;
  return next >= 0 && next < total ? next : null;
}

/** Path match ignoring query and trailing slash. */
export function samePath(a: string, b: string): boolean {
  const clean = (p: string) =>
    (p.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || '/';
  return clean(a) === clean(b);
}
