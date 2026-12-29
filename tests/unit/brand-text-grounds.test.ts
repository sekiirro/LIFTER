import { describe, expect, it } from 'vitest';
import {
  PAGES,
  brandTextGrounds,
  contrastRatio,
  deriveBrand,
  type Hex,
} from '../../lib/design/color';
import { SURFACE_TINT, THEME_PRESETS } from '../../lib/platform-owner/themes';

/* Fourteen steps of red, green and blue: 2,744 colours, the corners and the greys among them. */
const steps = Array.from({ length: 14 }, (_, i) =>
  Math.min(255, Math.round((i * 255) / 13))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase(),
);
const range = steps.flatMap((r) =>
  steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}` as Hex)),
);
const named = [
  '#F97316', // orange
  '#E4572E',
  '#FFFF00',
  '#FFE08A',
  '#FAFAFA', // near white
  '#14110F', // near black
  '#808080',
  '#777777',
  ...THEME_PRESETS.map((p) => p.color),
] as Hex[];

const weakest = (color: Hex) =>
  Math.min(
    ...(['light', 'dark'] as const).flatMap((mode) => {
      const v = deriveBrand(color)[mode];
      return brandTextGrounds(v.fill, mode).map((on) =>
        contrastRatio(v.text, on),
      );
    }),
  );

describe("words in a gym's own colour", () => {
  it.each(named)('%s reads on the page, a card and its own chip', (color) => {
    expect(weakest(color)).toBeGreaterThanOrEqual(4.5);
  });

  it('so does every colour a gym can choose', () => {
    expect(range.filter((color) => weakest(color) < 4.5)).toEqual([]);
  }, 60_000);

  it('knows every tone a page can have', () => {
    const { warm, cool } = SURFACE_TINT;
    expect(PAGES.light.slice(1)).toEqual([warm.light, cool.light]);
    expect(PAGES.dark.slice(1)).toEqual([warm.dark, cool.dark]);
  });

  it('moves only as far as it has to', () => {
    // Yellow is already easy to read at night, near-black by day.
    expect(deriveBrand('#FFE08A').dark.text).toBe('#FFE08A');
    expect(deriveBrand('#14110F').light.text).toBe('#14110F');
    // Judged on the page and on the tinted chip, never on white alone.
    expect(deriveBrand('#F97316').light.text).toBe('#B93600');
  });

  it("leaves LIFTER's blue, the fills and the lines as they were", () => {
    const blue = deriveBrand('#0071E3');
    expect([blue.light.fill, blue.light.text, blue.dark.text]).toEqual([
      '#0071E3',
      '#0058C8',
      '#409CFF',
    ]);
    expect(deriveBrand(null)).toEqual(blue);
    const { light, dark } = deriveBrand('#F97316');
    expect(
      [light, dark].map(({ fill, fillHover, onFill, ring }) => ({
        fill,
        fillHover,
        onFill,
        ring,
      })),
    ).toMatchInlineSnapshot(`
      [
        {
          "fill": "#F97316",
          "fillHover": "#FF8734",
          "onFill": "#0B0C0E",
          "ring": "#F26D05",
        },
        {
          "fill": "#F97316",
          "fillHover": "#FF8734",
          "onFill": "#0B0C0E",
          "ring": "#F97316",
        },
      ]
    `);
  });
});
