/** Which page of the list to open for somebody who comes back from a client. */
import type { ListAddress } from '../../../lib/client-directory/list-address';
import { CLIENTS_PAGE_SIZE } from '../../../lib/client-directory/table-columns';
import type { PlaceInList } from '../../../lib/platform-owner/clients.server';

/** The page they stand on today. When the list got shorter since the address was written: its last page. */
export const pageFor = (a: ListAddress, place: PlaceInList, pages: number) =>
  Math.min(
    a.at && place.position
      ? Math.floor((place.position - 1) / CLIENTS_PAGE_SIZE)
      : a.page,
    pages - 1,
  );
export type Gone = { id: string; name: string; ws: string | null };
/** Who the list no longer holds: a review, a renewal or somebody else changed them while the file was open. */
export const goneFrom = (
  a: ListAddress,
  place: PlaceInList,
  ws: string | null,
): Gone | null =>
  a.at && !place.position && place.me
    ? { id: a.at, name: place.me.name, ws }
    : null;
