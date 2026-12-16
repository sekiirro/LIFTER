export const EXPIRING_WINDOW_MS = 72 * 60 * 60 * 1000;

export type ExpiryCandidate<T> = {
  effectiveExpiry: number;
  currentStatus: string;
  value: T;
};

/** F28: expired follows current F13 status; upcoming is an instant window [now, now + 72h). */
export function classifyExpiry<T>(
  rows: readonly ExpiryCandidate<T>[],
  now: number,
): { expiring: ExpiryCandidate<T>[]; expired: ExpiryCandidate<T>[] } {
  const expiring: ExpiryCandidate<T>[] = [];
  const expired: ExpiryCandidate<T>[] = [];
  for (const row of rows) {
    if (row.currentStatus === 'expired') expired.push(row);
    else if (
      Number.isFinite(row.effectiveExpiry) &&
      row.effectiveExpiry >= now &&
      row.effectiveExpiry < now + EXPIRING_WINDOW_MS
    ) {
      expiring.push(row);
    }
  }
  return { expiring, expired };
}
