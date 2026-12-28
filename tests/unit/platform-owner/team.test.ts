import { describe, expect, it } from 'vitest';
import { initials, isUuid, toMinor } from '../../../lib/platform-owner/team';

describe('small things the platform pages share', () => {
  it('converts major to minor units exactly', () => {
    expect(toMinor('12000')).toBe('1200000');
    expect(toMinor('0.1')).toBe('10');
    expect(toMinor('19.99')).toBe('1999');
  });

  it('knows an id from anything else', () => {
    expect(isUuid('8c7b63e6-5cba-4948-b55e-cb76174b2f27')).toBe(true);
    for (const x of ['x;drop', '', null, ['8c7b63e6']])
      expect(isUuid(x)).toBe(false);
  });

  it('takes the initials of a name, also an Arabic one', () => {
    expect(initials('mona adel hassan')).toBe('MA');
    expect(initials('كريم محمود')).toBe('كم');
    expect(initials('  ')).toBe('—');
  });
});
