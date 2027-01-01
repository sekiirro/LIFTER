'use server';

/** What a coach keeps of their own Clients list: which columns stand there and how wide. Nothing about a client. */
import type {
  resetClientTablePreferences,
  saveClientTablePreferences,
} from '../../lib/client-directory/preferences';

export async function keepCoachLayoutAction(
  input: Parameters<typeof saveClientTablePreferences>[0],
) {
  const { saveClientTablePreferences: keep } =
    await import('../../lib/client-directory/preferences');
  return keep(input);
}
export async function resetCoachLayoutAction(
  input: Parameters<typeof resetClientTablePreferences>[0],
) {
  const { resetClientTablePreferences: reset } =
    await import('../../lib/client-directory/preferences');
  return reset(input);
}
