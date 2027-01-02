import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE, swatchVars } from '../../components/po/studio/palette';
import { contrastRatio, PAGES, type Hex } from '../../lib/design/color';

/* Eight steps of red, green and blue: 512 colours, the corners among them. */
const steps = Array.from({ length: 8 }, (_, i) =>
  Math.round((i * 255) / 7)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase(),
);
const range = steps.flatMap((r) =>
  steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}` as Hex)),
);
const rings = (hex: Hex) =>
  swatchVars(hex)['--ring-c'].match(/#[0-9A-F]{6}/g) as [Hex, Hex];

describe('the chosen colour in the look editor', () => {
  it('has a tick and a ring one can see, whatever the colour', () => {
    const faint = [
      ...PALETTE.map((p) => p.color),
      '#FFF2A6' as const,
      '#111114' as const,
      '#F97316' as const,
      ...range,
    ].filter((hex) => {
      const [light, dark] = rings(hex);
      return (
        contrastRatio(swatchVars(hex)['--on-c'], hex) < 3 ||
        PAGES.light.some((on) => contrastRatio(light, on) < 3) ||
        PAGES.dark.some((on) => contrastRatio(dark, on) < 3)
      );
    });
    expect(faint).toEqual([]);
  });

  it('keeps the colour itself for the ring where it can be seen', () => {
    expect(rings('#0071E3')).toEqual(['#0071E3', '#0071E3']);
  });

  it('says that it is chosen, one’s own as well', () => {
    const editor = readFileSync('components/po/studio/LookEditor.tsx', 'utf8');
    expect(editor).toContain('aria-pressed={ink === p.color}');
    const own = editor.slice(editor.indexOf('className="st-swatch-own"'));
    expect(own.slice(0, own.indexOf('onClick'))).toContain(
      'aria-pressed={own}',
    );
  });
});
