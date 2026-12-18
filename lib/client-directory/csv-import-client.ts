/**
 * S91 P04c client-side guards for CSV Import (S91-PO-4: 500 data rows / 1 MB, valid rows committed per row, invalid rows
 * listed). The server re-validates everything; these checks only give an immediate, specific answer before upload.
 */
export const CSV_MAX_ROWS = 500;
export const CSV_MAX_BYTES = 1_000_000;

export const CSV_TEMPLATE_HEADER = [
  'packageVersionId',
  'name',
  'dateOfBirth',
  'username',
  'telegramUsername',
  'email',
  'phone',
  'password',
  'installments',
].join(',');

export type CsvPrecheck =
  | { ok: true; rows: number }
  | { ok: false; reason: 'empty' | 'too_big' | 'too_many_rows' | 'not_csv' };

/** Counts data records (header excluded) without parsing quoted fields exactly: quoted newlines only over-count safely. */
export function precheckCsv(
  name: string,
  size: number,
  text: string,
): CsvPrecheck {
  if (size > CSV_MAX_BYTES) return { ok: false, reason: 'too_big' };
  if (!/\.csv$/i.test(name) && !/^[^\n]*,/.test(text))
    return { ok: false, reason: 'not_csv' };
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim().length > 0);
  const rows = Math.max(0, lines.length - 1);
  if (rows === 0) return { ok: false, reason: 'empty' };
  if (rows > CSV_MAX_ROWS) return { ok: false, reason: 'too_many_rows' };
  return { ok: true, rows };
}

export type CommitRow = {
  rowNumber: number;
  status: string;
  clientId?: string;
  errors?: string[];
};

export function summarizeCommit(rows: readonly CommitRow[]) {
  const created = rows.filter((row) => row.status === 'created').length;
  const rejected = rows.filter((row) => row.status !== 'created');
  return { created, rejected };
}
