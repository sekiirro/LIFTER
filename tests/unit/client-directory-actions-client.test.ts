import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  EMPTY_SUMMARY,
  EXPORT_CHUNK,
  chunkIds,
  isSafePrintUrl,
  mergeExportResult,
  rowActionHref,
} from '../../lib/client-directory/export-client';
import {
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
  precheckCsv,
  summarizeCommit,
} from '../../lib/client-directory/csv-import-client';
import { clientsActionsCopy } from '../../lib/client-directory/table-actions-copy';

const header = 'packageVersionId,name,dateOfBirth\n';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('P04c export helpers', () => {
  it('chunks selections at the server limit of 50 clients', () => {
    const ids = Array.from({ length: 120 }, (_, i) => id(i));
    const chunks = chunkIds(ids);
    expect(EXPORT_CHUNK).toBe(50);
    expect(chunks.map((c) => c.length)).toEqual([50, 50, 20]);
    expect(chunks.flat()).toEqual(ids);
  });

  it('merges print tabs, downloads and skipped clients across chunks', () => {
    let summary = mergeExportResult(EMPTY_SUMMARY, {
      status: 'ok',
      results: [
        {
          clientId: id(1),
          kind: 'workout',
          outcome: 'success',
          printTabUrl: '/workouts/print?revision=r1&locale=en',
          excelDownloadHandle: {
            fileName: 'a.xlsx',
            contentType: 'x',
            contentBase64: 'AA==',
          },
        },
        {
          clientId: id(2),
          kind: 'nutrition',
          outcome: 'no_published_revision',
        },
        { clientId: id(3), kind: 'workout', outcome: 'denied' },
      ],
    });
    summary = mergeExportResult(summary, { status: 'unavailable' });
    expect(summary.pdfTabs).toHaveLength(1);
    expect(summary.downloads).toHaveLength(1);
    expect(summary.noPublishedRevision).toBe(1);
    expect(summary.denied).toBe(1);
    expect(summary.failedChunks).toBe(1);
    expect(EMPTY_SUMMARY.pdfTabs).toHaveLength(0);
  });

  it('opens only server-issued print paths', () => {
    expect(isSafePrintUrl('/workouts/print?revision=a&locale=ar')).toBe(true);
    expect(isSafePrintUrl('/nutrition/print?plan=a&revision=b')).toBe(true);
    expect(isSafePrintUrl('https://evil.example/workouts/print?x=1')).toBe(
      false,
    );
    expect(isSafePrintUrl('//evil.example/workouts/print?x=1')).toBe(false);
    expect(isSafePrintUrl('/clients/x')).toBe(false);
  });

  it('builds the row Actions links (Check-ins targets ?tab=checkins)', () => {
    expect(rowActionHref(id(1), 'overview')).toBe(`/clients/${id(1)}`);
    expect(rowActionHref(id(1), 'nutrition')).toBe(
      `/clients/${id(1)}?tab=nutrition`,
    );
    expect(rowActionHref(id(1), 'workout')).toBe(
      `/clients/${id(1)}?tab=workout`,
    );
    expect(rowActionHref(id(1), 'notes')).toBe(`/clients/${id(1)}?tab=notes`);
    expect(rowActionHref(id(1), 'checkins')).toBe(
      `/clients/${id(1)}?tab=checkins`,
    );
  });
});

describe('P04c CSV import guards', () => {
  it('accepts a normal file and counts data rows', () => {
    expect(precheckCsv('c.csv', 100, `${header}a,b,c\nd,e,f\n`)).toEqual({
      ok: true,
      rows: 2,
    });
  });

  it('rejects over-limit files before upload (500 rows / 1 MB)', () => {
    const rows = Array.from({ length: CSV_MAX_ROWS + 1 }, () => 'a,b,c').join(
      '\n',
    );
    expect(precheckCsv('c.csv', 9_000, `${header}${rows}`)).toEqual({
      ok: false,
      reason: 'too_many_rows',
    });
    const atLimit = Array.from({ length: CSV_MAX_ROWS }, () => 'a,b,c').join(
      '\n',
    );
    expect(precheckCsv('c.csv', 9_000, `${header}${atLimit}`).ok).toBe(true);
    expect(precheckCsv('c.csv', CSV_MAX_BYTES + 1, '')).toEqual({
      ok: false,
      reason: 'too_big',
    });
  });

  it('rejects empty and non-csv content', () => {
    expect(precheckCsv('c.csv', 10, header)).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(precheckCsv('photo.png', 10, 'not a table')).toEqual({
      ok: false,
      reason: 'not_csv',
    });
  });

  it('summarises per-row commit results', () => {
    const summary = summarizeCommit([
      { rowNumber: 2, status: 'created', clientId: id(1) },
      { rowNumber: 3, status: 'invalid', errors: ['email:duplicate'] },
      { rowNumber: 4, status: 'unavailable' },
    ]);
    expect(summary.created).toBe(1);
    expect(summary.rejected.map((r) => r.rowNumber)).toEqual([3, 4]);
  });
});

describe('P04c copy parity', () => {
  it('has the same keys in EN and AR and keeps Western digits', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v
          ? keys(v, `${prefix}${k}.`)
          : [`${prefix}${k}`],
      );
    expect(keys(clientsActionsCopy('ar')).sort()).toEqual(
      keys(clientsActionsCopy('en')).sort(),
    );
    expect(JSON.stringify(clientsActionsCopy('ar'))).not.toMatch(/[٠-٩]/);
  });
});
