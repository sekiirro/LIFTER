/** A published month as a coach is sent it (20270331010200), in the shape the shared stage draws. Safe for the browser. */
import type { Ranking } from '../../../lib/trainer-portal/coach-reads';
import type { BoardRead } from '../../wo/coaches/board/pick';

/** `after`: how many places came before this page. Only places with a name are sent, so nothing here can tell that there are others. */
export function boardFrom(got: Ranking | null, after = 0): BoardRead | null {
  if (!got || got.status !== 'ok') return got;
  const { month, months, current, named, places } = got;
  return {
    status: 'ok',
    month: {
      month,
      months,
      current,
      named,
      /* For this reader the order is the names in it. */
      total: named,
      rows: places.map((p, i) => ({
        key: `${month}-${after + i}`,
        name: p.name,
        n: p.n,
        drawing: p.drawing,
        how: null,
      })),
    },
  };
}
