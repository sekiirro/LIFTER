import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { policySections } from '../../lib/forms/policy-sections';

const threeLineReport = [
  '## Approved English',
  '',
  '### Account use',
  '',
  'Line one of the section.',
  'Line two of the section.',
  'Line three of the section.',
  '',
  '### Health and personal information',
  '',
  'Single line body.',
  '',
].join('\n');

describe('policySections (S54-58-CR-006)', () => {
  it('extracts the full multiline section up to the next heading', () => {
    const sections = policySections(threeLineReport, 'en');
    expect(sections).toHaveLength(2);
    expect(sections[0]).toEqual({
      title: 'Account use',
      body: [
        'Line one of the section.',
        'Line two of the section.',
        'Line three of the section.',
      ].join('\n'),
    });
    expect(sections[1]).toEqual({
      title: 'Health and personal information',
      body: 'Single line body.',
    });
  });

  it('extracts every section of the real S14 terms draft in full', () => {
    const report = readFileSync(
      resolve(
        process.cwd(),
        'specs/015-forms-intake/reports/S14-terms-draft.md',
      ),
      'utf8',
    );
    const en = policySections(report, 'en');
    expect(en.map((section) => section.title)).toEqual([
      'Account use',
      'Health and personal information',
      'Data retention',
      'Freeze and refund',
      'Account details and consent',
    ]);
    for (const section of en) expect(section.body.length).toBeGreaterThan(100);
    expect(en[3]?.body).toContain('After account deactivation');
    const ar = policySections(report, 'ar');
    expect(ar.map((section) => section.title)).toEqual([
      'استخدام الحساب',
      'البيانات الصحية والشخصية',
      'الاحتفاظ بالبيانات',
      'التجميد والاسترداد',
      'بيانات الحساب والموافقة',
    ]);
    expect(ar[3]?.body).toContain('بعد تعطيل الحساب');
  });
});
