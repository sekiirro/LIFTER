import { describe, expect, it } from 'vitest';
import {
  brandTextGrounds,
  contrastRatio,
  deriveBrand,
  type Hex,
} from '../../lib/design/color';
import { deriveGymLight, gymPageCss } from '../../lib/design/gym-light';
import { modes } from '../../lib/design/tokens';
import { THEME_PRESETS } from '../../lib/platform-owner/themes';

const hues = Array.from({ length: 216 }, (_, i) => {
  const v = ['00', '33', '66', '99', 'CC', 'FF'];
  return `#${v[Math.floor(i / 36)]}${v[Math.floor(i / 6) % 6]}${v[i % 6]}` as Hex;
});
const named = [
  '#E4572E',
  '#0071E3',
  '#1F7A4D',
  '#D70015',
  '#FFE08A',
  '#14110F',
  ...THEME_PRESETS.map((p) => p.color),
] as Hex[];

describe('one colour, seen as light', () => {
  it.each([...named, ...hues])('%s keeps every pair readable', (color) => {
    const g = deriveGymLight(color);
    const { ink, mid, deep } = g.material;
    expect(contrastRatio(ink, mid)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(ink, deep)).toBeGreaterThanOrEqual(4.5);
    for (const mode of ['light', 'dark'] as const) {
      const v = g[mode];
      const { bg, card, text } = modes[mode];
      for (const on of [bg, card, v.wash, v.washStrong] as Hex[]) {
        expect(contrastRatio(v.text, on)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(text as Hex, on)).toBeGreaterThanOrEqual(7);
      }
      for (const on of brandTextGrounds(deriveBrand(color)[mode].fill, mode))
        expect(contrastRatio(v.text, on)).toBeGreaterThanOrEqual(4.5);
      for (const mark of [v.data, ...v.ramp.slice(2)])
        for (const on of [bg, card] as Hex[])
          expect(contrastRatio(mark, on)).toBeGreaterThanOrEqual(3);
      const away = v.ramp.map((x) => contrastRatio(x, card as Hex));
      expect([...away].sort((a, b) => a - b)).toEqual(away);
      for (let i = 1; i < 5; i++)
        expect(contrastRatio(v.ramp[i]!, v.ramp[i - 1]!)).toBeGreaterThan(1.2);
    }
  });
  it('falls back to LIFTER blue and never prints an empty value', () => {
    expect(deriveGymLight(undefined)).toEqual(deriveGymLight('#0071E3'));
    expect(deriveGymLight('nonsense')).toEqual(deriveGymLight(null));
    expect(gymPageCss(deriveGymLight('#E4572E'))).not.toMatch(/undefined|NaN/);
  });
});
