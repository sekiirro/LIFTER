import type { CpKey } from './copy';

/**
 * P8-1 — mascot tour model. Steps anchor to `data-tour` attributes in the
 * client shell; a step whose anchor is missing or hidden is skipped, so the
 * tour never points at something the client cannot use. Persistence is
 * device-local (CP-BG-05): `lifter.cp.tour.v1` holds "done" or the step id
 * the client stopped at.
 */

export const TOUR_KEY = 'lifter.cp.tour.v1';
export const TOUR_EVENT = 'cp:tour';

export type TourStepId =
  | 'intro'
  | 'today'
  | 'workout'
  | 'nutrition'
  | 'progress'
  | 'bell'
  | 'account'
  | 'done';

export type TourStep = {
  id: TourStepId;
  /** `data-tour` anchor value; null = centred step (intro / done). */
  anchor: string | null;
  /** Needs plan content (hidden while plans are restricted). */
  plans?: boolean;
  title: CpKey;
  body: CpKey;
};

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'intro',
    anchor: null,
    title: 'tour.intro.title',
    body: 'tour.intro.body',
  },
  {
    id: 'today',
    anchor: 'tab-today',
    title: 'tour.today.title',
    body: 'tour.today.body',
  },
  {
    id: 'workout',
    anchor: 'tab-workout',
    plans: true,
    title: 'tour.workout.title',
    body: 'tour.workout.body',
  },
  {
    id: 'nutrition',
    anchor: 'tab-nutrition',
    plans: true,
    title: 'tour.nutrition.title',
    body: 'tour.nutrition.body',
  },
  {
    id: 'progress',
    anchor: 'tab-progress',
    title: 'tour.progress.title',
    body: 'tour.progress.body',
  },
  {
    id: 'bell',
    anchor: 'bell',
    title: 'tour.bell.title',
    body: 'tour.bell.body',
  },
  {
    id: 'account',
    anchor: 'account',
    title: 'tour.account.title',
    body: 'tour.account.body',
  },
  {
    id: 'done',
    anchor: null,
    title: 'tour.done.title',
    body: 'tour.done.body',
  },
];

/** Steps the client can actually use right now. */
export function availableSteps(
  plansAvailable: boolean,
  hasAnchor: (anchor: string) => boolean,
): TourStep[] {
  return TOUR_STEPS.filter(
    (step) =>
      (plansAvailable || !step.plans) &&
      (step.anchor === null || hasAnchor(step.anchor)),
  );
}

export type TourMemory =
  { kind: 'new' } | { kind: 'done' } | { kind: 'paused'; step: TourStepId };

export function readTourMemory(value: string | null): TourMemory {
  if (value === null) return { kind: 'new' };
  if (value === 'done') return { kind: 'done' };
  const step = TOUR_STEPS.find((s) => s.id === value);
  return step && step.id !== 'intro' && step.id !== 'done'
    ? { kind: 'paused', step: step.id }
    : { kind: 'done' };
}

export type Rect = { x: number; y: number; width: number; height: number };
export type Viewport = { width: number; height: number };

export const SPOT_PAD = 6;
export const EDGE = 12;
export const GAP = 14;
/** Below an anchor the mascot pokes ~40px above the card: leave it room so it never covers the anchor row. */
export const GAP_BELOW = 44;

/**
 * Card position next to an anchor: below when it fits, else above; centred
 * on the anchor along the inline axis and clamped inside the viewport.
 * Without an anchor the card is centred.
 */
export function placeCard(
  anchor: Rect | null,
  card: { width: number; height: number },
  viewport: Viewport,
): { x: number; y: number; side: 'below' | 'above' | 'center' } {
  const clampX = (x: number) =>
    Math.min(Math.max(x, EDGE), viewport.width - card.width - EDGE);
  if (!anchor)
    return {
      x: clampX((viewport.width - card.width) / 2),
      y: Math.max(EDGE, (viewport.height - card.height) / 2),
      side: 'center',
    };
  const x = clampX(anchor.x + anchor.width / 2 - card.width / 2);
  const below = anchor.y + anchor.height + SPOT_PAD + GAP_BELOW;
  if (below + card.height <= viewport.height - EDGE)
    return { x, y: below, side: 'below' };
  const above = anchor.y - SPOT_PAD - GAP - card.height;
  return { x, y: Math.max(EDGE, above), side: 'above' };
}
