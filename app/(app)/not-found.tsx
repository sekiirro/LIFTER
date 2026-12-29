import { headers } from 'next/headers';
import { stoppedAt } from '../../components/system-states/gyms.server';
import { LostPage } from '../../components/system-states/live';
import { GATE_SEARCH_HEADER } from '../../lib/route-gate';

/** A stopped gym of the reader's own says so. Any other gym, client or address is the same plain "no such page". */
export default async function AppNotFound() {
  const asked = new URLSearchParams(
    (await headers()).get(GATE_SEARCH_HEADER) ?? '',
  ).get('workspace');
  return <LostPage at={await stoppedAt(asked).catch(() => null)} />;
}
