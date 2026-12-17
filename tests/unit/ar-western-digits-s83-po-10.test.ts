import { describe, expect, it } from 'vitest';
import { formatUiNumber, localizeUiDigits } from '../../lib/i18n/format-digits';

// S83-PO-10: Arabic UI = Western digits (0-9) everywhere.
describe('S83-PO-10 Arabic UI uses Western digits', () => {
  it('formats numbers and localizes strings without Arabic-Indic digits', () => {
    expect(formatUiNumber(32, 'ar')).toBe('32');
    expect(localizeUiDigits('فاضل 32 يوم', 'ar')).toBe('فاضل 32 يوم');
    expect(localizeUiDigits('2026/11/14', 'ar')).not.toMatch(/[٠-٩]/);
  });

  it('keeps Arabic date formatters on the latn numbering system', () => {
    const date = new Date(Date.UTC(2026, 10, 14));
    const text = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).format(date);
    expect(text).toMatch(/2026/);
    expect(text).not.toMatch(/[٠-٩]/);
  });
});
