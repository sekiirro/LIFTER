import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, deriveBrand } from '../../lib/design/color';
import { modes } from '../../lib/design/tokens';

const rule = (file: string, selector: string) => {
  const css = readFileSync(file, 'utf8');
  const at = css.indexOf(`\n${selector} {`);
  expect(at, `${selector} in ${file}`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
};
const QUESTIONNAIRE = 'components/cp/questionnaire/CpQuestionnaire.module.css';
const PHONE = 'components/forms-studio/editor.css';

describe('the progress bar of a client’s form', () => {
  it.each([
    ['the questionnaire', QUESTIONNAIRE, '.progressTrack', '.progressFill'],
    [
      'the phone in Forms',
      PHONE,
      '.fr-ph-body header i',
      '.fr-ph-body header i::after',
    ],
  ])(
    '%s: the readable shade on the card’s solid colour',
    (_, file, track, bar) => {
      expect(rule(file, track)).toContain(
        'background: var(--bg-grouped-secondary);',
      );
      expect(rule(file, bar)).toContain(
        'background: var(--brand-ring, var(--tint));',
      );
    },
  );

  it.each([
    '#FFD60A',
    '#14142B',
    '#FFFFFF',
    '#7A3E9D',
    '#E4572E',
    '#2E7D4F',
    '#0071E3',
  ])('%s is at least 3:1 on it, light and dark', (colour) => {
    for (const mode of ['light', 'dark'] as const)
      expect(
        contrastRatio(deriveBrand(colour)[mode].ring, modes[mode].card),
      ).toBeGreaterThanOrEqual(3);
  });
});
