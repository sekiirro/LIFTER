import type { SupabaseClient, User } from '@supabase/supabase-js';

/** How long anybody waits to hear who they are, before the page says that it could not be asked. */
export const ASK_MS = 4000;

/**
 * Who is asking. `unknown` is not `out`: nobody answered, so nobody is let in and nobody is sent to sign in either.
 */
export type Session =
  { status: 'in'; user: User } | { status: 'out' } | { status: 'unknown' };

/** An answer in time, or null. Never rejects. */
export async function inTime<T>(
  asked: Promise<T>,
  ms = ASK_MS,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      asked,
      new Promise<null>((done) => {
        timer = setTimeout(done, ms, null);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Only these say nothing about the session: no way there, a server that failed, one that is too busy, one that was not understood. */
function nobodyAnswered(error: { name?: string; status?: number }): boolean {
  return (
    error.name === 'AuthRetryableFetchError' ||
    error.name === 'AuthUnknownError' ||
    error.status === 429 ||
    (error.status ?? 0) >= 500
  );
}

/** A missing, expired, forged or withdrawn session is `out`, also while nothing answers: that needs no question. */
export async function askSession(
  client: Pick<SupabaseClient, 'auth'>,
): Promise<Session> {
  const answer = await inTime(client.auth.getUser());
  if (!answer) return { status: 'unknown' };
  if (answer.error)
    return { status: nobodyAnswered(answer.error) ? 'unknown' : 'out' };
  return answer.data.user
    ? { status: 'in', user: answer.data.user }
    : { status: 'out' };
}

/** Set by the middleware alone, and always overwritten there: this address was asked for while nobody answered. */
export const UNAVAILABLE_HEADER = 'x-lifter-unavailable';
export const UNAVAILABLE_PATH = '/unavailable';
