import { describe, expect, it } from 'vitest';
import {
  between,
  cut,
  lineUp,
  type Size,
} from '../../../components/po/releases-desk/line-up';

const wide: Size = { w: 837, h: 470 };
const looks = [
  {
    name: 'desktop',
    width: 1496,
    sizes: [wide, wide, wide, { w: 235, h: 470 }],
    o: { margin: 0, gap: 26, peek: false },
    all: true,
  },
  {
    name: 'narrow desktop',
    width: 1180,
    sizes: [wide, wide, wide, { w: 235, h: 470 }].map((s) => ({
      ...s,
      w: Math.min(s.w, 700),
    })),
    o: { margin: 0, gap: 26, peek: false },
    all: true,
  },
  {
    name: 'close up',
    width: 1496,
    sizes: [1120, 1120, 1120, 320].map((w) => ({ w, h: 640 })),
    o: { margin: 0, gap: 20, peek: true },
    all: true,
  },
  {
    name: 'phone',
    width: 358,
    sizes: [240, 240, 240, 240].map((w) => ({ w, h: 480 })),
    o: { margin: 8, gap: 14, peek: false, middle: true },
    all: false,
  },
];

describe.each(looks)(
  'four apps in one line: $name',
  ({ width, sizes, o, all }) => {
    const lines = sizes.map((_, i) => lineUp(sizes, i, width, o));

    it.each([0, 1, 2, 3])(
      'app %i faces the reader whole when it is open, and the others turn away from it',
      (i) => {
        const places = between(lines, sizes, i, width);
        expect(Math.abs(places[i]!.turn)).toBeLessThan(0.001);
        expect(places[i]!.w).toBeCloseTo(sizes[i]!.w, 3);
        places.forEach((p, n) => {
          if (n > i) expect(p.turn).toBeGreaterThan(10);
          if (n < i) expect(p.turn).toBeLessThan(-10);
        });
      },
    );

    it('a turned app is shown in part, never squeezed', () => {
      for (const i of [0, 1, 2, 3])
        between(lines, sizes, i, width).forEach((p, n) => {
          if (n !== i) expect((p.to - p.from) / p.w).toBeGreaterThan(0.72);
        });
    });

    it('keeps them in order and apart, and on the page', () => {
      for (const i of [0, 1, 2, 3]) {
        const places = between(lines, sizes, i, width);
        places.forEach((p, n) => {
          if (n) expect(p.from).toBeGreaterThanOrEqual(places[n - 1]!.to - 1);
          if (all || n === i) {
            expect(p.from).toBeGreaterThanOrEqual(-1);
            expect(p.to).toBeLessThanOrEqual(width + 1);
          }
        });
      }
    });

    it('moves without a jump, and stays at its ends', () => {
      let last = between(lines, sizes, 0, width);
      for (let at = 0.01; at <= 3; at += 0.01) {
        const now = between(lines, sizes, at, width);
        now.forEach((p, i) =>
          expect(Math.abs(p.from - last[i]!.from)).toBeLessThan(width * 0.05),
        );
        last = now;
      }
      expect(between(lines, sizes, -0.4, width)).toEqual(
        between(lines, sizes, 0, width),
      );
      expect(between(lines, sizes, 3.4, width)).toEqual(
        between(lines, sizes, 3, width),
      );
    });
  },
);

describe('the part of an app that is shown', () => {
  it('begins where it is told to, and never reaches over the end', () => {
    expect(cut(800, 200, 0.25)).toEqual({ from: 200, to: 400 });
    expect(cut(800, 200, 0.9)).toEqual({ from: 600, to: 0 });
    expect(cut(800, 800, 0.4)).toEqual({ from: 0, to: 0 });
  });
});
