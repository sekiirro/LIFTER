import { headers } from 'next/headers';
import { stoppedAt } from '../../components/system-states/gyms.server';
import { LostPage } from '../../components/system-states/live';
import { getCachedActor } from '../../lib/auth/actor';
import { GATE_SEARCH_HEADER } from '../../lib/route-gate';

/** A stopped gym of the reader's own says so. Any other gym, client or address is the same plain "no such page". */
export default async function AppNotFound() {
  const asked = new URLSearchParams(
    (await headers()).get(GATE_SEARCH_HEADER) ?? '',
  ).get('workspace');
  const [at, actor] = await Promise.all([
    stoppedAt(asked).catch(() => null),
    getCachedActor(),
  ]);
  return <LostPage at={at} coach={actor?.role === 'trainer'} />;
}
