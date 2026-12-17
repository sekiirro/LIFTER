'use server';

import { createClient } from '@supabase/supabase-js';
import { getActor } from '../../../lib/auth/actor';
import {
  changeOwnPassword,
  type ChangePasswordResult,
} from '../../../lib/auth/change-password';
import { omitApiKeyBearer } from '../../../lib/supabase/api-key-fetch';
import { readServerEnv } from '../../../lib/supabase/env';
import { createSessionClient } from '../../../lib/supabase/server';

const STAFF = new Set([
  'trainer',
  'workspace_owner',
  'platform_owner',
  'sales',
]);

/** TP-PO-1 R6: staff change their own password from Settings (current password required). */
export async function changePasswordAction(
  _previous: ChangePasswordResult | null,
  form: FormData,
): Promise<ChangePasswordResult> {
  const actor = await getActor();
  if (!actor?.role || !STAFF.has(actor.role)) return { status: 'unavailable' };
  const env = readServerEnv();
  const session = await createSessionClient();
  if (!env || !session) return { status: 'unavailable' };
  return changeOwnPassword(
    {
      currentEmail: async () => {
        const { data, error } = await session.auth.getUser();
        if (error || data.user?.id !== actor.userId) return null;
        return data.user.email ?? null;
      },
      verify: async (email, password) => {
        const probe = createClient(env.url, env.anonKey, {
          global: { fetch: omitApiKeyBearer(env.anonKey) },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });
        const { data, error } = await probe.auth.signInWithPassword({
          email,
          password,
        });
        if (error) {
          if (error.status === 429) return 'rate_limited';
          return error.status === 400 ? 'invalid' : 'error';
        }
        if (data.user?.id !== actor.userId) return 'error';
        await probe.auth.signOut({ scope: 'local' });
        return 'ok';
      },
      update: async (password) => {
        const { error } = await session.auth.updateUser({ password });
        if (!error) return 'ok';
        if (error.code === 'weak_password') return 'weak_password';
        if (error.code === 'same_password') return 'same_password';
        if (error.status === 429) return 'rate_limited';
        return 'error';
      },
    },
    form,
  );
}
