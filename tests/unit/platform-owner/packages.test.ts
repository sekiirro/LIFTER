import { describe, expect, it } from 'vitest';
import {
  bpToPercentInput,
  buildMatrix,
  percentToBp,
  toMajorInput,
  validateVersion,
  type PackageStudioData,
} from '../../../lib/platform-owner/packages';

const data: PackageStudioData = {
  workspaceId: 'w',
  workspaceName: 'W',
  categories: [{ id: 'c1', market: 'Egypt', type: 'Year-round' }],
  offers: [
    {
      id: 'o1',
      packageId: 'c1',
      tier: 1,
      durationDays: 60,
      durationMonths: null,
      available: true,
      currentVersionId: 'v1',
    },
    {
      id: 'o2',
      packageId: 'c1',
      tier: 2,
      durationDays: 90,
      durationMonths: 3,
      available: false,
      currentVersionId: 'v3',
    },
  ],
  versions: [
    {
      id: 'v1',
      offerId: 'o1',
      version: 1,
      nameAr: 'A',
      nameEn: 'A',
      priceMinor: '100',
      currency: 'EGP',
      durationDays: 60,
      durationMonths: null,
      publishedAt: '2026-01-01',
      commissionBp: 500,
    },
    {
      id: 'v2',
      offerId: 'o2',
      version: 1,
      nameAr: 'B',
      nameEn: 'B',
      priceMinor: '200',
      currency: 'EGP',
      durationDays: 90,
      durationMonths: 3,
      publishedAt: '2026-01-01',
      commissionBp: 500,
    },
    {
      id: 'v3',
      offerId: 'o2',
      version: 2,
      nameAr: 'B',
      nameEn: 'B',
      priceMinor: '250',
      currency: 'EGP',
      durationDays: 90,
      durationMonths: 3,
      publishedAt: '2026-02-01',
      commissionBp: 500,
    },
  ],
  tierNames: {
    1: { ar: 'S', en: 'S' },
    2: { ar: 'G', en: 'G' },
    3: { ar: 'P', en: 'P' },
  },
};

describe('package studio model', () => {
  it('builds preset + custom columns in length order with current version and history', () => {
    const m = buildMatrix(data, data.categories[0]!);
    expect(m.columns.map((c) => c.key)).toEqual([
      'm1',
      'd60',
      'm3',
      'm6',
      'm8',
      'm12',
    ]);
    const cell = m.cells.get('2:m3')!;
    expect(cell.current?.id).toBe('v3');
    expect(cell.history.map((v) => v.version)).toEqual([2, 1]);
    expect(m.cells.get('1:d60')?.current?.id).toBe('v1');
    expect(buildMatrix(data, null).offerCount).toBe(0);
  });

  it('converts money and commission exactly', () => {
    expect(toMajorInput('150000')).toBe('1500');
    expect(toMajorInput('1999')).toBe('19.99');
    expect(toMajorInput('1905')).toBe('19.05');
    expect(percentToBp('12.5')).toBe(1250);
    expect(percentToBp('100')).toBe(10000);
    expect(percentToBp('100.01')).toBeNull();
    expect(percentToBp('-1')).toBeNull();
    expect(bpToPercentInput(1250)).toBe('12.5');
    expect(bpToPercentInput(1000)).toBe('10');
  });

  it('validates a version draft against market currencies', () => {
    const ok = {
      nameAr: 'X',
      nameEn: 'X',
      price: '10',
      currency: 'EGP',
      commission: '5',
      tier: 1 as const,
      months: 1,
      days: '30',
    };
    expect(validateVersion(ok, 'Egypt')).toEqual({});
    expect(validateVersion({ ...ok, currency: 'USD' }, 'Egypt')).toEqual({
      currency: true,
    });
    expect(
      validateVersion({ ...ok, currency: 'USD' }, 'International'),
    ).toEqual({});
    expect(
      validateVersion(
        { ...ok, price: '0', commission: '101', nameEn: ' ' },
        'Egypt',
      ),
    ).toEqual({ price: true, commission: true, nameEn: true });
    expect(
      validateVersion({ ...ok, months: null, days: '0' }, 'Egypt'),
    ).toEqual({ days: true });
  });
});
