import type { CSSProperties } from 'react';
import { deriveGymLight } from '../../../lib/design/gym-light';
import type { DeckWorkspace } from './core';

/**
 * How a workspace's mark and card are coloured. On the platform it is one of LIFTER's eight finishes. Where the
 * workspace shows its own look, the card is cut from its published colour: `material` in lib/design/gym-light.ts, one object in
 * both themes, with a name that is always readable. Without a colour of its own it is LIFTER's blue, like its page.
 */
export function skin(w: DeckWorkspace): {
  'data-scope-theme': 'light';
  'data-finish': number | 'own';
  style?: CSSProperties;
} {
  if (!w.look) return { 'data-scope-theme': 'light', 'data-finish': w.finish };
  const { lit, mid, deep, ink } = deriveGymLight(w.look.color).material;
  return {
    'data-scope-theme': 'light',
    'data-finish': 'own',
    style: {
      '--own': mid,
      '--own-lit': lit,
      '--own-deep': deep,
      '--own-ink': ink,
    } as CSSProperties,
  };
}
