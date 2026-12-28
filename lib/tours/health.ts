/*
 * Is a tour still true? Pure checks over a tour and what is known about its pages.
 *
 * `known` is what each page was seen to hold when it was last captured (public/platform-owner/tours/<portal>.json).
 * `seen` is what the open sample page holds right now, and wins for that page.
 */
import type { Portal, Tour, TourStep } from '../platform-owner/releases';
import { pageFor } from '../platform-owner/tour-pages';
import { samePath } from './engine';
import { canPress, MOVED, nameNow, PLACES } from './places';

export type Device = 'desktop' | 'phone';
/** Name to how many visible elements carry it; 0 = on the page but not visible on this screen size. */
export type Census = Readonly<Record<string, number>>;
export type Known = (
  portal: Portal,
  path: string,
  device: Device,
) => Census | null;

export type StepProblem =
  /** The place is gone. People skip this step. */
  | 'gone_skipped'
  /** The place is gone. People see the card in the middle of the page. */
  | 'gone_middle'
  /** Two visible elements carry the name; the first one is lit. */
  | 'twice'
  /** Set to wait for a press on something that may change data. The runner shows Next instead. */
  | 'unsafe_press'
  /** The page itself is no longer part of this portal's tours. */
  | 'page_gone';

export type StepHealth = {
  id: string;
  problem: StepProblem | null;
  /** Sizes on which the place exists but cannot be seen. */
  hiddenOn: Device[];
};

export function stepHealth(
  step: TourStep,
  portal: Portal,
  known: Known,
  seen?: { path: string; device: Device; census: Census } | null,
): StepHealth {
  const base = { id: step.id, hiddenOn: [] as Device[] };
  if (!pageFor(portal, step.path)?.preview)
    return { ...base, problem: 'page_gone' };
  if (step.anchor === null) return { ...base, problem: null };
  const anchor = nameNow(step.anchor);
  const at = (device: Device) =>
    seen && seen.device === device && samePath(seen.path, step.path)
      ? seen.census
      : known(portal, step.path, device);
  const both = (['desktop', 'phone'] as const).map((device) => ({
    device,
    census: at(device),
  }));
  const looked = both.filter((b) => b.census !== null);
  const present = looked.some((b) => b.census![anchor] !== undefined);
  // The open page is the truth: gone there means gone, whatever the last photograph said.
  const goneNow =
    seen && samePath(seen.path, step.path) && seen.census[anchor] === undefined;
  if (looked.length > 0 && (!present || goneNow))
    return { ...base, problem: step.optional ? 'gone_skipped' : 'gone_middle' };
  const hiddenOn = looked
    .filter((b) => !b.census![anchor])
    .map((b) => b.device);
  if (looked.some((b) => (b.census![anchor] ?? 0) > 1))
    return { ...base, hiddenOn, problem: 'twice' };
  if (step.waitForClick && !canPress(anchor))
    return { ...base, hiddenOn, problem: 'unsafe_press' };
  return { ...base, hiddenOn, problem: null };
}

export type TourHealth = {
  steps: StepHealth[];
  /** Steps that lost their place or page, in order. */
  lost: number[];
  ok: boolean;
};

export function tourHealth(
  tour: Tour,
  known: Known,
  seen?: Parameters<typeof stepHealth>[3],
): TourHealth {
  const steps = tour.steps.map((s) => stepHealth(s, tour.portal, known, seen));
  const lost = steps.flatMap((s, i) =>
    s.problem === 'gone_skipped' ||
    s.problem === 'gone_middle' ||
    s.problem === 'page_gone'
      ? [i]
      : [],
  );
  return { steps, lost, ok: steps.every((s) => s.problem === null) };
}

/**
 * The most likely new name for a place that went missing, for the owner to confirm. A rename we know about wins;
 * otherwise the closest name on the page that shares most of its words. Never applied by itself.
 */
export function likelyMatch(
  lost: string,
  census: Census,
  used: readonly string[] = [],
): string | null {
  const moved = MOVED[lost];
  if (moved && census[moved]) return moved;
  const was = lost.split('-');
  const words = new Set(was);
  let best: { name: string; score: number; alone: boolean } | null = null;
  for (const [name, count] of Object.entries(census)) {
    if (!count || name === lost || used.includes(name)) continue;
    const parts = name.split('-');
    const shared = parts.filter((w) => words.has(w)).length;
    // Being on the same page is not enough: one name has to be the other with something added or dropped.
    if (shared < Math.min(parts.length, words.size)) continue;
    // Names go from the area to the part, so the ones that begin the same way are nearer.
    const lead = was.findIndex((w, i) => w !== parts[i]);
    const score =
      (2 * shared) / (parts.length + words.size) + Math.max(0, lead) * 0.05;
    if (score > (best?.score ?? 0.65)) best = { name, score, alone: true };
    else if (best && score === best.score) best.alone = false;
  }
  // Two that are just as likely is a guess, and a wrong hint costs more than none.
  return best?.alone ? best.name : null;
}

/** What is still missing before people can take this tour. */
export type Todo = {
  step: number | null;
  what: 'name' | 'steps' | 'title_en' | 'title_ar';
};

export function todo(tour: Tour): Todo[] {
  if (tour.steps.length === 0) return [{ step: null, what: 'steps' }];
  return tour.steps.flatMap((s, i) => {
    const list: Todo[] = [];
    if (!s.title.ar.trim()) list.push({ step: i, what: 'title_ar' });
    if (!s.title.en.trim()) list.push({ step: i, what: 'title_en' });
    return list;
  });
}

export type Take =
  | { ok: true }
  | {
      ok: false;
      reason:
        'missing' | 'empty' | 'wrong_portal' | 'no_sample_page' | 'broken';
    };

/** Can this audience take this tour? `broken` still plays: a lost step is skipped or shown in the middle. */
export function canTake(
  tour: Tour | null | undefined,
  portal: Portal,
  known?: Known,
): Take {
  if (!tour) return { ok: false, reason: 'missing' };
  if (tour.portal !== portal) return { ok: false, reason: 'wrong_portal' };
  if (tour.steps.length === 0) return { ok: false, reason: 'empty' };
  if (!tour.steps.some((s) => pageFor(portal, s.path)?.preview))
    return { ok: false, reason: 'no_sample_page' };
  if (known && tourHealth(tour, known).lost.length > 0)
    return { ok: false, reason: 'broken' };
  return { ok: true };
}

/** Everything a tour may point at that LIFTER can name. */
export const isNamed = (anchor: string) => PLACES[anchor] !== undefined;
