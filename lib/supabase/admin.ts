import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { readServerEnv } from './env';
import { omitApiKeyBearer } from './api-key-fetch';

export function createAdminClient() {
  const env = readServerEnv();
  if (!env) return null;
  return createClient(env.url, env.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: omitApiKeyBearer(env.serviceRoleKey, (input, init) =>
        fetch(input, { ...init, redirect: 'manual' }),
      ),
    },
  });
}
