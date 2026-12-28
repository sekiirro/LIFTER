import { expect, it } from 'vitest';
import { initialsOf } from '../../../components/forms-studio/ui';

it.each([
  ['ليلى إبراهيم', 'ل'],
  ['Laila Ibrahim', 'LI'],
  ['X', 'X'],
  ['👩‍🏋️ Nour Adel', 'NA'],
  ['👩‍🏋️', '👩'],
  ['<b>Omar</b> & "Co"', 'bC'],
  ['محمد Ali', 'م'],
  ['', ''],
])('shows whole letters for %s', (name, letters) => {
  expect(initialsOf(name)).toBe(letters);
});
