import type { Actor } from '../../lib/auth/authorize';
import { readHomeDay } from '../../lib/owner-operations/home-day.server';
import {
  ownerContext,
  type OwnerSearch,
} from '../../lib/owner-operations/read';
import { LiveDay } from './LiveDay';
import { OwnerHomeEmpty } from './OwnerHomeEmpty';

/** The Workspace Owner's Home. The gym is the one in the address, or the first of their own. */
export async function OwnerDay({
  actor,
  query,
}: {
  actor: Actor;
  query: OwnerSearch;
}) {
  const { workspace } = await ownerContext(query.workspace, actor);
  if (!workspace) return <OwnerHomeEmpty />;
  /* Another gym is another page: no list, chart or open decision of the last one stays. */
  return (
    <LiveDay
      key={workspace}
      who={actor.userId}
      first={await readHomeDay(workspace)}
    />
  );
}
