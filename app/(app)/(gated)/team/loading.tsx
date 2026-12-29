import { getActor } from '../../../../lib/auth/actor';
import { Waiting } from '../../../../components/po/people/Waiting';
import { Opening } from '../../../../components/wo/coaches/Opening';

export default async function Loading() {
  // Each owner has their own page here, so each has its own way of opening.
  return (await getActor())?.role === 'platform_owner' ? (
    <Waiting />
  ) : (
    <Opening page="team" />
  );
}
