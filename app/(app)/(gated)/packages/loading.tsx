import { OpeningOffers } from '../../../../components/packages/offers/LiveOffers';
import { LoadingPackages } from '../../../../components/po/packages/range/Live';
import { getCachedActor } from '../../../../lib/auth/actor';

export default async function Loading() {
  // Each owner has their own page here, so each has its own way of opening.
  return (await getCachedActor())?.role === 'workspace_owner' ? (
    <OpeningOffers />
  ) : (
    <LoadingPackages />
  );
}
