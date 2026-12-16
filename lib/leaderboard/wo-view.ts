import type { LeaderboardEntryView } from './projection';

/** WO review pages the full ranking (up to 5000 rows) so it is never rendered at once. */
export const REVIEW_PAGE_SIZE = 25;

export function reviewPageCount(total: number): number {
  return Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE));
}

/** 1-based page, clamped into range. */
export function reviewPageSlice(
  entries: readonly LeaderboardEntryView[],
  page: number,
): { page: number; rows: LeaderboardEntryView[] } {
  const safe = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    reviewPageCount(entries.length),
  );
  const start = (safe - 1) * REVIEW_PAGE_SIZE;
  return { page: safe, rows: entries.slice(start, start + REVIEW_PAGE_SIZE) };
}

export type RankTone = 'yellow' | 'gray' | 'orange' | null;

/** Podium emphasis for ranks 1-3. The rank number is always printed: colour never carries meaning alone. */
export function rankTone(rank: number): RankTone {
  return rank === 1
    ? 'yellow'
    : rank === 2
      ? 'gray'
      : rank === 3
        ? 'orange'
        : null;
}

export function fillTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(
    /\{(\w+)\}/gu,
    (match, key: string) => values[key] ?? match,
  );
}
