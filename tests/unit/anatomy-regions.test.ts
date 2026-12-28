import { describe, expect, it } from 'vitest';
import { regionOf, toneOf } from '../../lib/anatomy/regions';

describe('anatomy regions', () => {
  it('splits lats from the upper back', () => {
    expect(regionOf('male', 'back', 'upper-back', 1)?.muscle).toBe('lats');
    expect(regionOf('male', 'back', 'upper-back', 0)?.muscle).toBe(
      'upper_back',
    );
  });

  it('lights glute medius for glutes and abductors', () => {
    const region = regionOf('male', 'back', 'gluteal', 0)!;
    expect(region.muscle).toBe('abductors');
    expect(toneOf(region, { primary: ['glutes'] })).toBe('primary');
  });

  it('leaves unsupported outlines inert', () => {
    expect(regionOf('male', 'front', 'obliques', 0)).toBeNull();
    expect(regionOf('male', 'front', 'head', 0)).toBeNull();
  });

  it('prefers selected over primary over secondary', () => {
    const region = { muscle: 'chest' as const };
    expect(toneOf(region, { primary: ['chest'], selected: ['chest'] })).toBe(
      'selected',
    );
    expect(toneOf(region, { secondary: ['chest'] })).toBe('secondary');
  });
});
