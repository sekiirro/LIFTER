'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createSessionClient } from '../../lib/supabase/server';
import { readServerEnv } from '../../lib/supabase/env';
import { normalizedEmail } from '../../lib/client-accounts/validation';
import {
  buildStaffResetRedirectTo,
  isLocalStaffResetEnvironment,
} from '../../lib/auth/staff-reset';
import { safeReturnTo } from '../../lib/auth/redirect';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import type { SignInResult } from '../../lib/auth/results';

export async function signIn(
  _previous: SignInResult | null,
  form: FormData,
): Promise<SignInResult> {
  try {
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const email = form.get('email');
    const password = form.get('password');
    if (typeof email !== 'string' || typeof password !== 'string')
      return { status: 'invalid_credentials' };
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error)
      return {
        status:
          error.name === 'AuthRetryableFetchError'
            ? 'unavailable'
            : 'invalid_credentials',
      };
    try {
      const store = await cookies();
      const rawLocale = store.get(LOCALE_COOKIE)?.value;
      if (rawLocale === 'en' || rawLocale === 'ar') {
        const locale = parseLocale(rawLocale);
        if (
          data?.user?.user_metadata?.locale !== locale &&
          typeof client.auth.updateUser === 'function'
        ) {
          await client.auth.updateUser({ data: { locale } });
        }
      }
    } catch {
      // Non-fatal: cookie locale sync must not block sign-in or unit tests outside request scope.
    }
    if (typeof client.rpc === 'function') {
      const { data: selfStatus } = await client.rpc('client_self_status');
      if (
        selfStatus &&
        typeof selfStatus === 'object' &&
        (selfStatus as { status?: unknown }).status === 'workspace_suspended'
      ) {
        await client.auth.signOut({ scope: 'local' });
        return { status: 'workspace_suspended' };
      }
    }
  } catch {
    return { status: 'unavailable' };
  }
  redirect(safeReturnTo(form.get('next')));
}

export type StaffResetRequestResult = { status: 'ok' | 'invalidEmail' };

const STAFF_RESET_RESPONSE_FLOOR_MS = 500;
const STAFF_RESET_TIMER_MARGIN_MS = 5;

async function enforceStaffResetResponseFloor(
  startedAt: number,
): Promise<void> {
  const remaining =
    STAFF_RESET_RESPONSE_FLOOR_MS +
    STAFF_RESET_TIMER_MARGIN_MS -
    (performance.now() - startedAt);
  if (remaining > 0)
    await new Promise<void>((resolve) => setTimeout(resolve, remaining));
}

export async function requestStaffReset(
  _previous: StaffResetRequestResult | null,
  form: FormData,
): Promise<StaffResetRequestResult> {
  const email = normalizedEmail(form.get('email'));
  if (!email) return { status: 'invalidEmail' };

  const startedAt = performance.now();
  try {
    const env = readServerEnv();
    const client = await createSessionClient();
    const locale = parseLocale(
      typeof form.get('locale') === 'string'
        ? (form.get('locale') as string)
        : undefined,
    );
    if (env && client && isLocalStaffResetEnvironment(env.url, env.appOrigin)) {
      await client.auth.resetPasswordForEmail(email, {
        redirectTo: buildStaffResetRedirectTo(env.appOrigin, locale),
      });
    }
  } catch {
    // Valid addresses always receive the same confirmation, including provider failures.
  }
  await enforceStaffResetResponseFloor(startedAt);
  return { status: 'ok' };
}
