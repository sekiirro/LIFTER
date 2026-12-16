import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { omitApiKeyBearer } from '../supabase/api-key-fetch';
import { readPublishableKey } from '../supabase/public-key';
import { isSecureUrl } from '../supabase/env';

export type RegistrationPackageDescription = {
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
};

/** Fetch the package copy separately so the anonymous link-open contract stays stable. */
export async function readRegistrationLinkPackageDescription(
  token: unknown,
): Promise<RegistrationPackageDescription | undefined> {
  if (
    typeof token !== 'string' ||
    !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(token)
  )
    return undefined;
  try {
    const url = process.env.SUPABASE_URL;
    const key = readPublishableKey();
    if (!url || !key || !isSecureUrl(url)) return undefined;
    const client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: omitApiKeyBearer(key, (input, init) =>
          fetch(input, { ...init, cache: 'no-store' }),
        ),
      },
    });
    const { data, error } = await client.rpc(
      'registration_link_package_description',
      { token },
    );
    if (error || !data || typeof data !== 'object' || Array.isArray(data))
      return undefined;
    const row = data as Record<string, unknown>;
    if (
      row.status !== 'ok' ||
      typeof row.name_ar !== 'string' ||
      typeof row.name_en !== 'string' ||
      typeof row.description_ar !== 'string' ||
      typeof row.description_en !== 'string' ||
      row.description_ar.length > 1000 ||
      row.description_en.length > 1000
    )
      return undefined;
    return {
      name_ar: row.name_ar,
      name_en: row.name_en,
      description_ar: row.description_ar,
      description_en: row.description_en,
    };
  } catch {
    return undefined;
  }
}
