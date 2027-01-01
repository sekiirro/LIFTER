/** What both live queues share: asking, telling "not yours" from "did not come", reading a list as far as it is shown. */
import { get } from '../today/live-port';
import { Denied } from './port';

export type Raw = Record<string, unknown>;
export const obj = (x: unknown): Raw | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Raw) : null;
export const str = (x: unknown): x is string =>
  typeof x === 'string' && x !== '';
export const num = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x);
/** An answer that is not what was agreed is no answer. */
export function need<T>(x: T | null | undefined | false): T {
  if (x === null || x === undefined || x === false)
    throw new Error('unreadable');
  return x;
}

/** The server's clock as this device knows it, corrected by every answer. */
let skew = 0;
export const serverNow = () => Date.now() + skew;
export const seenAt = (asOf: unknown) => {
  const at = Date.parse(need(str(asOf) && asOf));
  need(!Number.isNaN(at));
  skew = at - Date.now();
  return at;
};
export const minutes = (iso: unknown, from: number) => {
  const at = Date.parse(need(str(iso) && iso));
  return (need(!Number.isNaN(at) && { at }).at - from) / 60_000;
};

export async function askFor(
  path: string,
  q: Record<string, string | null | undefined>,
  method?: 'POST',
): Promise<Raw> {
  const args = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) args.set(k, v);
  const got = await get(path, args, method);
  if (got === 'denied') throw new Denied();
  return need(obj(got));
}

/** Pages one after another until enough stands there. Asked for more of the same, it goes on from where it was. */
export function reader(
  ask: (
    q: { mine: boolean; find: string },
    after: string | null,
    limit: number,
  ) => Promise<Raw>,
) {
  let last: { key: string; take: number; pages: Raw[] } | null = null;
  return async (q: {
    mine: boolean;
    find: string;
    take: number;
  }): Promise<Raw[]> => {
    const key = `${q.mine}|${q.find}`,
      pages = last?.key === key && last.take < q.take ? [...last.pages] : [];
    const rowsOf = (p: Raw) => need(Array.isArray(p.rows) && p.rows).length;
    let have = pages.reduce((n, p) => n + rowsOf(p), 0),
      after = (pages.at(-1)?.next as string | null | undefined) ?? null;
    while (!pages.length || (have < q.take && after)) {
      const page = await ask(
        q,
        after,
        Math.min(30, Math.max(1, q.take - have)),
      );
      pages.push(page);
      have += rowsOf(page);
      after = str(page.next) ? page.next : null;
    }
    last = { key, take: q.take, pages };
    return pages;
  };
}
/** A page handed over by the server itself takes part in this too: the reader starts knowing nothing. */
export const once = <T extends { id: string }>(rows: T[]): T[] => [
  ...new Map(rows.map((r) => [r.id, r])).values(),
];
