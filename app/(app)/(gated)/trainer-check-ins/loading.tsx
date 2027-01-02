import { RouteLoading } from '../../../../components/shell/wo/RouteLoading';
import { Waiting } from '../../../../components/tp/desk/Waiting';
import { Opening } from '../../../../components/wo/coaches/Opening';
import { getCachedActor } from '../../../../lib/auth/actor';
import '../../../../components/tp/desk/desk.css';

export default async function Loading() {
  const role = (await getCachedActor())?.role;
  return role === 'workspace_owner' ? (
    <Opening page="follow" />
  ) : role === 'trainer' ? (
    <Waiting of="checkins" />
  ) : (
    <RouteLoading variant="table" />
  );
}
