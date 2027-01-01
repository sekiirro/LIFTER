import { useMemo } from 'react';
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

/**
 * Who is waiting for a workspace to close a points month, and what turns into money when it does. Coaches and sales may
 * wait for two different months: one group each, never one sum over both. A coach's running month is not in it: it closes
 * by itself.
 */
export function useClosing() {
  const { book, now } = useFin();
  return useMemo(() => {
    const open = now.salaries.rows.filter(
        (r) => r.part?.open.length && !r.pay.running,
      ),
      groups = [...new Set(open.map((r) => r.part!.month))]
        .sort()
        .map((month) => {
          const rows = open.filter((r) => r.part!.month === month),
            coach = rows.some((r) => r.staff.role === 'coach'),
            sales = rows.some((r) => r.staff.role !== 'coach');
          return {
            month,
            rows,
            ws: [...new Set(rows.flatMap((r) => r.part!.open))],
            who:
              coach && sales
                ? ('both' as const)
                : coach
                  ? ('coach' as const)
                  : ('sales' as const),
          };
        }),
      ws = [...new Set(groups.flatMap((g) => g.ws))];
    return {
      groups,
      rows: open,
      ws,
      lacks: open.filter((r) => r.staff.role === 'coach' && !r.part!.results),
      review: ws.reduce((n, w) => n + (book.reviews[w] ?? 0), 0),
    };
  }, [book, now]);
}
