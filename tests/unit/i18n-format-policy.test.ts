import { describe, expect, it } from 'vitest';
import { formatNumber, numberingLocale } from '../../lib/i18n/format';

describe('locale number policy', () => {
  it('uses Western digits for Arabic formatting', () => {
    expect(numberingLocale('ar')).toBe('ar-u-nu-latn');
    expect(formatNumber(1, 'ar')).toBe('1');
  });
});
