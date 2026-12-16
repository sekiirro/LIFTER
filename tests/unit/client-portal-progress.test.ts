import { describe, expect, it } from 'vitest';
import { measurementTrends } from '../../lib/client-portal/progress';
import type {
  MeasurementEntryType,
  ProgressMeasurement,
} from '../../lib/progress-coaching/types';

const weight: MeasurementEntryType = {
  id: 'bodyWeight',
  label: { en: 'Body weight', ar: 'الوزن' },
  unitEn: 'kg',
  unitAr: 'كجم',
  min: null,
  max: null,
  step: null,
};
const row = (
  id: string,
  type: string,
  value: number,
  recordedOn: string,
): ProgressMeasurement => ({
  id,
  measurementType: type,
  value,
  unitEn: 'kg',
  unitAr: 'كجم',
  recordedOn,
  sourceKind: 'manual',
  updatedAt: `${recordedOn}T09:00:00Z`,
  label: null,
});

describe('P7-5 measurementTrends', () => {
  it('groups by type, orders points oldest first and rows newest first', () => {
    const [t] = measurementTrends(
      [
        row('b', 'bodyWeight', 91.8, '2026-12-01'),
        row('a', 'bodyWeight', 92.5, '2026-11-01'),
        row('c', 'bodyWeight', 90.6, '2026-12-10'),
      ],
      [weight],
    );
    expect(t!.points.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(t!.rows.map((r) => r.id)).toEqual(['c', 'b', 'a']);
    expect(t!.latest?.value).toBe(90.6);
    expect(t!.change).toBe(-1.9);
    expect(t!.entryType?.id).toBe('bodyWeight');
    expect(t!.label).toEqual(weight.label);
  });

  it('keeps entry types without data and types without an entry option', () => {
    const trends = measurementTrends(
      [row('x', 'waist', 95, '2026-12-01')],
      [weight],
    );
    expect(trends.map((t) => t.type)).toEqual(['bodyWeight', 'waist']);
    expect(trends[0]!.latest).toBeNull();
    expect(trends[0]!.change).toBeNull();
    expect(trends[1]!.entryType).toBeNull();
    expect(trends[1]!.change).toBeNull();
  });
});
