import { expect, it } from 'vitest';
import { deriveGymLight, gymPageCss } from '../../lib/design/gym-light';

/* Pages are drawn against these. A change here is a new version of CONTRACT.md, never a side effect. */
it.each(['#E4572E', '#0071E3', '#1F7A4D', '#D70015', '#FFE08A', '#14110F'])(
  '%s keeps the values of F2.0',
  (color) => {
    expect(deriveGymLight(color)).toMatchSnapshot();
  },
);
it('gives every page light and movement, turned for Arabic and still when asked', () => {
  const css = gymPageCss(deriveGymLight('#E4572E'));
  for (const name of ['surface', 'lift', 'halo', 'shine', 'move', 'settle'])
    expect(css).toContain(`--gym-${name}:`);
  expect(css).toMatch(/\[dir='rtl'\]\{--gym-surface:linear-gradient\(242deg/);
  expect(css).toMatch(/reduce\)\{html:root\{--gym-quick:0ms;--gym-move:0ms/);
});
