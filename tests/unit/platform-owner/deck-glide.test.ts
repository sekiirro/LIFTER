import { describe, expect, it } from 'vitest';
import { GLIDE_MS, glideTo, speedOf } from '../../../components/po/deck/glide';

describe('the way a pulled card takes', () => {
  it('starts where the finger left it, never passes its place, and arrives', () => {
    const g = glideTo(-0.6, -1, -40, 1000);
    expect(g.at(900)).toBeCloseTo(-0.6);
    let last = -0.6;
    for (let t = 1000; t <= 1000 + GLIDE_MS; t += 10) {
      const v = g.at(t);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      expect(v).toBeGreaterThanOrEqual(-1);
      last = v;
    }
    expect(g.at(1000 + GLIDE_MS)).toBe(-1);
  });

  it('goes on without a jump when the next page takes over half way', () => {
    const before = glideTo(-0.5, -1, -2, 0);
    const after = glideTo(before.at(120) + 1, 0, speedOf(before, 120), 120);
    for (const t of [120, 160, 240, 400])
      expect(after.at(t)).toBeCloseTo(before.at(t) + 1, 2);
  });
});
