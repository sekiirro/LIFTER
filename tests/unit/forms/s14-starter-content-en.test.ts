import { describe, expect, it } from 'vitest';
import starter from '../../../lib/forms/s14-starter-content.json';

type Copy = { path: string; en: unknown; ar: unknown };

function collect(value: unknown, path: string): Copy[] {
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  if ('en' in record || 'ar' in record) {
    return [{ path, en: record.en, ar: record.ar }];
  }
  return Object.entries(record).flatMap(([key, child]) =>
    collect(child, `${path}.${key}`),
  );
}

const placeholders = (value: unknown) =>
  (String(value).match(/\{[^}]*\}/g) ?? []).sort();

describe('S14 starter content bilingual copy', () => {
  const copy = collect(starter, 'starter');

  it('has non-empty English and Arabic for every text field', () => {
    expect(copy.length).toBeGreaterThan(0);
    const missing = copy.filter(({ en, ar }) =>
      [en, ar].some((text) => typeof text !== 'string' || !text.trim()),
    );
    expect(missing).toEqual([]);
  });

  it('keeps the same placeholders in English and Arabic', () => {
    for (const { path, en, ar } of copy) {
      expect(placeholders(en), path).toEqual(placeholders(ar));
    }
  });
});
