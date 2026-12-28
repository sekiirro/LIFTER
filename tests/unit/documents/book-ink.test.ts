import { describe, expect, it } from 'vitest';
import { contrastRatio, type Hex } from '../../../lib/design/color';
import { bookInk, ramp, steps } from '../../../lib/documents/book-ink';

/** Every hue at its darkest, palest and loudest, and the greys. */
const BRANDS: Hex[] = [
  '#000000',
  '#111111',
  '#FFFFFF',
  '#F7F7F5',
  '#808080',
  '#00FF7F',
  '#FFFF00',
  '#F5C518',
  '#FF0000',
  '#0000FF',
  '#00FFFF',
  '#FF00FF',
  '#2E6BE6',
  '#0071E3',
  '#B4532A',
  '#5B21B6',
  '#0F766E',
  '#FFD1DC',
  '#1B2A41',
  '#7A1F3D',
];
const ratio = (a: string, b: string) => contrastRatio(a as Hex, b as Hex);

describe('book colours', () => {
  it.each(BRANDS)('%s: all words can be read in the three designs', (brand) => {
    const p = bookInk(brand, 'pulse');
    expect(ratio(p.ink!, p.paper!)).toBeGreaterThan(12);
    expect(ratio(p.soft!, p.paper!)).toBeGreaterThan(4.5);
    expect(ratio(p.beat!, p.paper!)).toBeGreaterThan(4.5);
    expect(ratio(p.onMark!, p.mark!)).toBeGreaterThan(4.5);
    const s = bookInk(brand, 'spectrum');
    for (const n of [1, 3, 7, 12])
      for (const step of steps(brand, n)) {
        expect(ratio(s.ink!, step.band!)).toBeGreaterThan(7);
        expect(ratio(step.soft!, step.band!)).toBeGreaterThan(4.5);
        expect(ratio(step.strong!, step.band!)).toBeGreaterThan(4.5);
        expect(ratio(step.strong!, step.lift!)).toBeGreaterThan(4.5);
      }
    for (const n of [1, 2, 4, 7, 14])
      for (const t of ramp(brand, n))
        expect(ratio(t.ink, t.field)).toBeGreaterThan(4.5);
    const e = bookInk(brand, 'elite');
    expect(ratio(e.ink!, e.paper!)).toBeGreaterThan(10);
    expect(ratio(e.soft!, e.paper!)).toBeGreaterThan(4.5);
    expect(ratio(e.onPlate!, e.plate!)).toBeGreaterThan(7);
  });
  it('invents no hue for a grey brand', () => {
    for (const x of Object.values(bookInk('#111111', 'elite'))) {
      const [r, g, b] = [1, 3, 5].map((i) =>
        parseInt(x.slice(i, i + 2), 16),
      ) as [number, number, number];
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(4);
    }
  });
  it('gives every step its own tone', () => {
    expect(new Set(ramp('#2E6BE6', 7).map((t) => t.field)).size).toBe(7);
    expect(new Set(steps('#2E6BE6', 8).map((t) => t.band)).size).toBe(8);
  });
});
