import { describe, expect, it } from 'vitest';
import {
  availableSteps,
  placeCard,
  readTourMemory,
  EDGE,
} from '../../lib/client-portal/tour';

describe('tour model', () => {
  it('skips plan steps while restricted and steps without a visible anchor', () => {
    const all = availableSteps(true, () => true).map((s) => s.id);
    expect(all).toEqual([
      'intro',
      'today',
      'workout',
      'nutrition',
      'progress',
      'bell',
      'account',
      'done',
    ]);
    expect(availableSteps(false, () => true).map((s) => s.id)).not.toContain(
      'workout',
    );
    expect(
      availableSteps(true, (a) => a !== 'bell').map((s) => s.id),
    ).not.toContain('bell');
  });

  it('reads persisted memory; unknown values end the tour', () => {
    expect(readTourMemory(null)).toEqual({ kind: 'new' });
    expect(readTourMemory('done')).toEqual({ kind: 'done' });
    expect(readTourMemory('nutrition')).toEqual({
      kind: 'paused',
      step: 'nutrition',
    });
    expect(readTourMemory('garbage')).toEqual({ kind: 'done' });
  });

  it('places the card below, flips above near the bottom, and clamps inside the viewport', () => {
    const vp = { width: 390, height: 844 };
    const card = { width: 340, height: 200 };
    expect(
      placeCard({ x: 300, y: 20, width: 44, height: 44 }, card, vp),
    ).toMatchObject({ side: 'below', x: vp.width - card.width - EDGE });
    const bottom = placeCard(
      { x: 10, y: 780, width: 60, height: 44 },
      card,
      vp,
    );
    expect(bottom.side).toBe('above');
    expect(bottom.x).toBe(EDGE);
    expect(bottom.y + card.height).toBeLessThanOrEqual(780);
    expect(placeCard(null, card, vp).side).toBe('center');
  });
});
