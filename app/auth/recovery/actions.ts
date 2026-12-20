'use server';

import { redirect } from 'next/navigation';
import { createSessionClient } from '../../../lib/supabase/server';
import type { RecoveryResult } from '../../../lib/auth/results';
import { parseRecoveryOtpType } from '../../../lib/auth/recovery-callback';
import { isRecoverySession } from '../../../lib/auth/recovery-session';
import { validatePassword } from '../../../lib/auth/password-policy';

export async function verifyRecovery(
  _previous: RecoveryResult | null,
  form: FormData,
): Promise<RecoveryResult> {
  try {
    const hash = form.get('token_hash');
    const code = form.get('code');
    const rawType = form.get('type');
    const otpType =
      rawType === null || rawType === ''
        ? 'recovery'
        : parseRecoveryOtpType(rawType);
    if (!otpType) return { status: 'invalid_link' };

    const client = await createSessionClient();
    if (!client) return { status: 'invalid_link' };

    if (typeof hash === 'string' && hash) {
      const { error } = await client.auth.verifyOtp({
        type: otpType,
        token_hash: hash,
      });
      return { status: error ? 'invalid_link' : 'ok' };
    }

    if (typeof code === 'string' && code) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) return { status: 'invalid_link' };
      const claims = await client.auth.getClaims();
      if (
        claims.error ||
        !isRecoverySession(
          claims.data?.claims.amr,
          Math.floor(Date.now() / 1000),
        )
      ) {
        await client.auth.signOut({ scope: 'local' });
        return { status: 'invalid_link' };
      }
      return { status: 'ok' };
    }

    return { status: 'invalid_link' };
  } catch {
    return { status: 'invalid_link' };
  }
}

export async function establishRecoverySession(
  accessToken: string,
  refreshToken: string,
): Promise<RecoveryResult> {
  if (
    typeof accessToken !== 'string' ||
    !accessToken ||
    typeof refreshToken !== 'string' ||
    !refreshToken
  ) {
    return { status: 'invalid_link' };
  }
  try {
    const client = await createSessionClient();
    if (!client) return { status: 'invalid_link' };
    const { error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) return { status: 'invalid_link' };
    const claims = await client.auth.getClaims();
    if (
      claims.error ||
      !isRecoverySession(
        claims.data?.claims.amr,
        Math.floor(Date.now() / 1000),
      )
    ) {
      await client.auth.signOut({ scope: 'local' });
      return { status: 'invalid_link' };
    }
    return { status: 'ok' };
  } catch {
    return { status: 'invalid_link' };
  }
}

export async function setNewPassword(
  _previous: RecoveryResult | null,
  form: FormData,
): Promise<RecoveryResult> {
  const password = form.get('password');
  const confirm = form.get('confirm');
  if (
    typeof password !== 'string' ||
    typeof confirm !== 'string' ||
    password !== confirm
  )
    return { status: 'mismatch' };
  if (!validatePassword(password).valid) return { status: 'weak_password' };

  try {
    const client = await createSessionClient();
    if (!client) return { status: 'invalid_link' };
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return { status: 'invalid_link' };
    const claims = await client.auth.getClaims();
    if (
      claims.error ||
      !isRecoverySession(claims.data?.claims.amr, Math.floor(Date.now() / 1000))
    )
      return { status: 'invalid_link' };
    const updated = await client.auth.updateUser({ password });
    if (updated.error)
      return {
        status:
          updated.error.code === 'weak_password'
            ? 'weak_password'
            : 'invalid_link',
      };
  } catch {
    return { status: 'invalid_link' };
  }
  redirect('/');
}
