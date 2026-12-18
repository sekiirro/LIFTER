import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { readServerEnv } from './env';
import { omitApiKeyBearer } from './api-key-fetch';
import { SESSION_COOKIE_OPTIONS } from './cookie-options';

export async function createSessionClient() {
  const env = readServerEnv();
  if (!env) return null;
  const store = await cookies();
  return createServerClient(env.url, env.anonKey, {
    global: { fetch: omitApiKeyBearer(env.anonKey) },
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => (typeof store.getAll === 'function' ? store.getAll() : []),
      setAll(values) {
        try {
          for (const { name, value, options } of values)
            store.set(name, value, options);
        } catch {
          // Server Components cannot write cookies; middleware refreshes them.
        }
      },
    },
  });
}
