import { expect, it } from 'vitest';
import { normalizeHex } from '../../components/ui/ColorField';

it('normalises hex typing like the colour picker field', () => {
  expect(normalizeHex('3b82f6')).toBe('#3b82f6');
  expect(normalizeHex('#FFF')).toBe('#ffffff');
  expect(normalizeHex('#12')).toBeNull();
  expect(normalizeHex('#12345g')).toBeNull();
});
