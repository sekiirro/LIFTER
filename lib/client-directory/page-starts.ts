/** Where the pages of a list begin. Only the ones somebody stood on or beside are known; any other is asked for by its number. */
import { CLIENTS_PAGE_SIZE } from './table-columns';

/** undefined: not known yet. null: the first page, which begins at the beginning. */
export type PageStarts = (string | null | undefined)[];
export type OpenedPage = {
  total: number;
  page: number;
  /** Where this page begins, and the one after it. null: the first page; there is none. */
  start: string | null;
  after: string | null;
};

export const startsFrom = (
  o: OpenedPage,
  known: PageStarts = [],
): PageStarts => {
  const starts = Array.from(
    { length: Math.max(1, Math.ceil(o.total / CLIENTS_PAGE_SIZE)) },
    (_, i) => (i === 0 ? null : known[i]),
  );
  if (o.page) starts[o.page] = o.start ?? undefined;
  if (o.after && o.page + 1 < starts.length) starts[o.page + 1] = o.after;
  return starts;
};
/** How many stand on each page. */
export const countsFrom = (total: number) =>
  Array.from(
    { length: Math.max(1, Math.ceil(total / CLIENTS_PAGE_SIZE)) },
    (_, i) =>
      Math.min(CLIENTS_PAGE_SIZE, Math.max(0, total - i * CLIENTS_PAGE_SIZE)),
  );
