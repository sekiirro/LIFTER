import { RouteLoading } from '../../../../components/shell/wo/RouteLoading';
import { Opening } from '../../../../components/wo/coaches/Opening';
import { getCachedActor } from '../../../../lib/auth/actor';

export default async function Loading() {
  return (await getCachedActor())?.role === 'workspace_owner' ? (
    <Opening page="follow" />
  ) : (
    <RouteLoading variant="table" />
  );
}
