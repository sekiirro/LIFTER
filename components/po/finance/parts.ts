import { useMemo } from 'react';
import { pointsMonthOf } from './model';
import { useFin } from './store';

export const latin = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/[^\d.]/g, '')
    .replace(/(\..*)\./g, '$1');
export const toMinor = (s: string) => {
  const n = Number(s);
  return s && Number.isFinite(n) && n > 0 && n < 10_000_000
    ? Math.round(n * 100)
    : null;
};
/** 11, 8.5, −1.5 */
export const pts = (c: number) => {
  const a = Math.abs(c) / 100;
  return `${c < 0 ? '−' : ''}${Number.isInteger(a) ? a : a.toFixed((a * 10) % 1 ? 2 : 1)}`;
};

/** Who is waiting for a workspace to close the points month before this one, and what turns into money when it does. */
export function useClosing() {
  const { book, now } = useFin();
  return useMemo(() => {
    const month = pointsMonthOf(now.month),
      rows = now.salaries.rows.filter((r) => r.part?.open.length),
      ws = [...new Set(rows.flatMap((r) => r.part!.open))];
    return {
      month,
      rows,
      ws,
      lacks: rows.filter((r) => r.staff.role === 'coach' && !r.part!.results),
      review: ws.reduce((n, w) => n + (book.reviews[w] ?? 0), 0),
    };
  }, [book, now]);
}
