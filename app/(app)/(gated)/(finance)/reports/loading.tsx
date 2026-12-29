import { MoneyWaiting } from '../../../../../components/money/draw/States';
import { RouteLoading } from '../../../../../components/shell/wo/RouteLoading';
import { requireCachedActor } from '../../../../../lib/auth/actor';

export default async function Loading() {
  const actor = await requireCachedActor();
  return actor.role === 'workspace_owner' ? (
    <MoneyWaiting page="money" />
  ) : (
    <RouteLoading variant="table" />
  );
}
