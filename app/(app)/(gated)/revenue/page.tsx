import { redirect } from 'next/navigation';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../../lib/owner-operations/read';

const MONTH = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;

/** Revenue became part of Money. Old links keep their gym and month; its report of LIFTER's share is the month by package. */
export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<OwnerSearch>;
}) {
  const query = await searchParams;
  const { workspace, actor } = await ownerContext(query.workspace);
  const kept = new URLSearchParams();
  if (workspace) kept.set('workspace', workspace);
  if (typeof query.month === 'string' && MONTH.test(query.month))
    kept.set('month', query.month);
  if (query.tab === 'reports' && actor.role === 'workspace_owner')
    kept.set('cut', 'packs');
  redirect(kept.size ? `/reports?${kept}` : '/reports');
}
