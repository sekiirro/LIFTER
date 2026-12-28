'use server';

import type {
  WoHomePaymentsPageInput,
  WoHomePaymentsPageResult,
} from '../../lib/owner-operations/home-summary';

export async function readHomePaymentsPageAction(
  input: WoHomePaymentsPageInput,
): Promise<WoHomePaymentsPageResult | null> {
  const [
    { requireActor },
    { loadWoHomePaymentsPage },
    { createSessionClient },
  ] = await Promise.all([
    import('../../lib/auth/actor'),
    import('../../lib/owner-operations/home-summary'),
    import('../../lib/supabase/server'),
  ]);
  try {
    const actor = await requireActor();
    const client = await createSessionClient();
    if (!client) return null;
    return loadWoHomePaymentsPage(client, actor, input);
  } catch {
    return null;
  }
}
