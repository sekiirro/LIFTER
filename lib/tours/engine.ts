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
    default:
      // Nothing fits (small screens, huge targets): dock the card at the bottom edge.
      return {
        x: clampX(cx),
        y: clampY(viewport.height - card.height - EDGE),
        side: 'bottom',
      };
  }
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
