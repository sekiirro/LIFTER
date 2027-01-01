/** T02-B's answers for the list, as the shared list reads them. For the page on the server and for its own requests. */
import type { ClientDirectoryRow } from '../../../lib/client-directory/directory-v2';
import type { CoachListPlace } from '../../../lib/client-file/coach-read.server';
import type { CoachRowFacts } from '../../../lib/client-file/coach';

/** A row as a coach gets it: the client's phone comes with it, and the months of a package that was sold in months. */
export type CoachRow = ClientDirectoryRow & {
  phone?: string | null;
  purchasedMonths?: number | null;
};
export const withPhones = ({
  rows,
  phones,
  months,
}: Pick<
  NonNullable<CoachListPlace['opened']>,
  'rows' | 'phones' | 'months'
>): CoachRow[] =>
  rows.map((row) => ({
    ...row,
    phone: phones?.[row.clientId] ?? null,
    purchasedMonths: months?.[row.clientId] ?? null,
  }));

/** The drawing of each row. Whose client it is stands in the row itself. */
export const factsFor = ({ today, now, rows }: CoachRowFacts) => ({
  today,
  now,
  rows: Object.fromEntries(
    Object.entries(rows).map(([id, { picture }]) => [
      id,
      { picture, coach: null },
    ]),
  ),
});

/** A handle or a link that has only just begun: the database takes it for no word at all. */
export const nothingAsked = (text: string) =>
  /^(https?:\/\/)?(@?|(www\.)?(t|telegram)\.me\/@?\/*([?#].*)?)$/i.test(
    /* Marks that only turn the direction of a pasted text are nobody's name. */
    text
      .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
      .trim(),
  );
