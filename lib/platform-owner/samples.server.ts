import 'server-only';
import { isShowcaseEnabled } from '../design/showcase';
import { getCachedActor } from '../auth/actor';

/**
 * PO-BG-22: the client and trainer sample pages (synthetic fixtures, no server writes) back the
 * Platform Owner's tour builder. They stay 404 for everyone in production except a signed-in
 * Platform Owner; with LIFTER_SHOWCASE=1 (local preview) they stay open as before.
 */
export async function canViewSamplePages(): Promise<boolean> {
  if (isShowcaseEnabled(process.env)) return true;
  const actor = await getCachedActor();
  return actor?.role === 'platform_owner';
}
