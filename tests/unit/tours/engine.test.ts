import { describe, expect, it } from 'vitest';
import {
  EDGE,
  GAP,
  SPOT_PAD,
  needsScroll,
  placeTooltip,
  resolveStep,
  samePath,
  spotlight,
  stepAfter,
} from '../../../lib/tours/engine';
import { newTourStep } from '../../../lib/platform-owner/releases';

const VIEW = { width: 1000, height: 800 };
const CARD = { width: 300, height: 160 };
const PAD = SPOT_PAD + GAP;

describe('tour engine', () => {
  it('centres the card when there is no target', () => {
    expect(placeTooltip(null, CARD, VIEW, 'auto', false)).toEqual({
      x: 350,
      y: 320,
      side: 'center',
    });
  });

  it('prefers below, flips above near the bottom edge', () => {
    const top = { x: 400, y: 100, width: 200, height: 40 };
    expect(placeTooltip(top, CARD, VIEW, 'auto', false)).toMatchObject({
      side: 'bottom',
      y: 140 + PAD,
    });
    const low = { x: 400, y: 700, width: 200, height: 40 };
    expect(placeTooltip(low, CARD, VIEW, 'auto', false)).toMatchObject({
      side: 'top',
      y: 700 - PAD - 160,
    });
  });

  it('mirrors start/end in right-to-left layouts', () => {
    const mid = { x: 400, y: 300, width: 200, height: 40 };
    expect(placeTooltip(mid, CARD, VIEW, 'start', false).side).toBe('left');
    expect(placeTooltip(mid, CARD, VIEW, 'start', true).side).toBe('right');
    expect(placeTooltip(mid, CARD, VIEW, 'end', true).side).toBe('left');
  });

  it('keeps the card on screen when nothing fits', () => {
    const huge = { x: 0, y: 0, width: 1000, height: 800 };
    const p = placeTooltip(huge, CARD, VIEW, 'top', false);
    expect(p.x).toBeGreaterThanOrEqual(EDGE);
    expect(p.y + CARD.height).toBeLessThanOrEqual(VIEW.height - EDGE);
  });

  it('pads the spotlight and asks to scroll off-screen targets', () => {
    expect(spotlight({ x: 10, y: 20, width: 30, height: 40 }, VIEW)).toEqual({
      x: 10 - SPOT_PAD,
      y: 20 - SPOT_PAD,
      width: 30 + SPOT_PAD * 2,
      height: 40 + SPOT_PAD * 2,
    });
    expect(needsScroll({ x: 0, y: 900, width: 10, height: 10 }, VIEW)).toBe(
      true,
    );
    expect(needsScroll({ x: 0, y: 300, width: 10, height: 10 }, VIEW)).toBe(
      false,
    );
  });

  it('never strands the person when an element is missing', () => {
    const anchored = newTourStep('/home', 'tab-workout');
    expect(resolveStep(anchored, true)).toEqual({
      kind: 'show',
      anchored: true,
    });
    expect(resolveStep({ ...anchored, optional: true }, false)).toEqual({
      kind: 'skip',
    });
    expect(resolveStep({ ...anchored, optional: false }, false)).toEqual({
      kind: 'show',
      anchored: false,
    });
    expect(resolveStep(newTourStep('/home', null), false)).toEqual({
      kind: 'show',
      anchored: false,
    });
  });

  it('steps and paths', () => {
    expect(stepAfter(3, 2, 1)).toBeNull();
    expect(stepAfter(3, 0, -1)).toBeNull();
    expect(stepAfter(3, 1, 1)).toBe(2);
    expect(samePath('/home/', '/home?tab=1')).toBe(true);
    expect(samePath('/', '')).toBe(true);
    expect(samePath('/home', '/progress')).toBe(false);
  });
});
