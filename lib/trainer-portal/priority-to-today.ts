/**
 * Where a coach's old `/priority` address leads once Priorities lives in Today (COORDINATION 1). The same gym; `kind`,
 * `item` and `scope` go along one to one and Today reads them; `view=notices` opens the bell; `at=back` returns to the
 * same item and place. Anything unknown is dropped, never an error.
 */
const KINDS = new Set(['all', 'plan', 'followup', 'food', 'awaiting']);
const ID = /^[\w-]{1,100}$/;
/** An item as Today names it (components/tp/today/spot.ts): `followup:<id>`, `plan:<id>`, `food:<id>`,
 *  `awaiting:<id>`, `checkin:<id>`, and `followup:dir:<client>` / `awaiting:dir:<client>` (COORDINATION 23). */
const ITEM =
  /^(?:(?:followup|awaiting):dir:|(?:followup|plan|food|awaiting|checkin):)[\w-]{1,100}$/;

export function priorityToToday(
  query: Record<string, string | string[] | undefined>,
) {
  const one = (k: string) => {
    const v = query[k];
    return typeof v === 'string' ? v : undefined;
  };
  const out = new URLSearchParams();
  const keep = (k: string, ok: (v: string) => boolean) => {
    const v = one(k);
    if (v !== undefined && ok(v)) out.set(k, v);
  };
  keep('workspace', (v) => ID.test(v));
  keep('kind', (v) => KINDS.has(v));
  keep('item', (v) => ITEM.test(v));
  keep('scope', (v) => v === 'mine' || v === 'all');
  keep('view', (v) => v === 'notices');
  keep('at', (v) => v === 'back');
  const q = out.toString();
  return q ? `/?${q}` : '/';
}
