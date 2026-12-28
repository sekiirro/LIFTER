import { describe, expect, it } from 'vitest';
import { asLift, beam, rise } from '../../../components/releases/message/lift';

describe('the part that changed', () => {
  it('is read in any direction it is drawn, and stays inside the picture', () => {
    expect(asLift(0.6, 0.5, 0.2, 0.3)).toEqual({
      x: 0.2,
      y: 0.3,
      w: expect.closeTo(0.4, 5),
      h: expect.closeTo(0.2, 5),
    });
    expect(asLift(-0.2, 0.8, 0.5, 1.4)).toEqual({
      x: 0,
      y: 0.8,
      w: 0.5,
      h: expect.closeTo(0.2, 5),
    });
  });
  it('is not made by a press', () => {
    expect(asLift(0.4, 0.4, 0.402, 0.401)).toBeNull();
  });

  const boxes = [0.02, 0.2, 0.45, 0.7].flatMap((x) =>
    [0.02, 0.3, 0.6, 0.85].flatMap((y) =>
      [
        [0.08, 0.05],
        [0.3, 0.12],
        [0.28, 0.5],
        [0.9, 0.1],
      ].map(([w, h]) => ({
        x: Math.min(x, 1 - w!),
        y: Math.min(y, 1 - h!),
        w: w!,
        h: h!,
      })),
    ),
  );
  it.each([1.6, 1.33, 0.46])(
    'rises larger than it was and stays near the picture (ratio %f)',
    (ratio) => {
      for (const b of boxes) {
        const r = rise(b, ratio);
        expect(r.s).toBeGreaterThan(1);
        expect(r.w / r.h).toBeCloseTo(b.w / b.h, 4);
        expect(r.x).toBeGreaterThanOrEqual(-0.21);
        expect(r.x + r.w).toBeLessThanOrEqual(1.21);
        expect(r.y).toBeGreaterThanOrEqual(-0.11);
        // Words stand under the picture, so it never reaches over the lower edge.
        if (r.h < 1) expect(r.y + r.h).toBeLessThanOrEqual(1.001);
        expect(beam(b, r)).toHaveLength(4);
      }
    },
  );
});
