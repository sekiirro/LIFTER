import 'server-only';
/**
 * Signed-in staff password change (TP-PO-1 R6, Trainer Settings). The current password is
 * re-verified on a throwaway, non-persisting auth client (its session is revoked right after),
 * then the signed-in session's user is updated. Same password policy as F11/F4 recovery.
 * Never logs or returns passwords.
 */
import { validatePassword } from './password-policy';

export type ChangePasswordResult =
  | { status: 'ok' }
  | {
      status:
        | 'mismatch'
        | 'weak_password'
        | 'wrong_password'
        | 'same_password'
        | 'rate_limited'
        | 'unavailable';
    };

export type ChangePasswordDeps = {
  /** Email of the signed-in user, or null when there is no session. */
  currentEmail: () => Promise<string | null>;
  /** True when email+password authenticate (must not touch the caller's session). */
  verify: (
    email: string,
    password: string,
  ) => Promise<'ok' | 'invalid' | 'rate_limited' | 'error'>;
  /** Update the signed-in user's password. */
  update: (
    password: string,
  ) => Promise<
    'ok' | 'weak_password' | 'same_password' | 'rate_limited' | 'error'
  >;
};

const field = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
};

export async function changeOwnPassword(
  deps: ChangePasswordDeps,
  form: FormData,
): Promise<ChangePasswordResult> {
  const current = field(form, 'current');
  const next = field(form, 'password');
  const confirm = field(form, 'confirm');
  if (!current) return { status: 'wrong_password' };
  if (next !== confirm) return { status: 'mismatch' };
  if (!validatePassword(next).valid) return { status: 'weak_password' };
  if (next === current) return { status: 'same_password' };
  try {
    const email = await deps.currentEmail();
    if (!email) return { status: 'unavailable' };
    const verified = await deps.verify(email, current);
    if (verified === 'invalid') return { status: 'wrong_password' };
    if (verified === 'rate_limited') return { status: 'rate_limited' };
    if (verified !== 'ok') return { status: 'unavailable' };
    const updated = await deps.update(next);
    if (updated === 'ok') return { status: 'ok' };
    if (updated === 'error') return { status: 'unavailable' };
    return { status: updated };
  } catch {
    return { status: 'unavailable' };
  }
}
