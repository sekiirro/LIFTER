/** Who comes back from a client to a list that no longer holds them. */
import type { ListAddress } from '../../../lib/client-directory/list-address';
import type { PlaceInList } from '../../../lib/client-directory/owner-list.server';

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
