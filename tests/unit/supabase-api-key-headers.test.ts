import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';

describe('Supabase API key request headers', () => {
  it('scans browser bundles for the new secret key format', () => {
    const scanner = readFileSync('scripts/check-client-secrets.mjs', 'utf8');
    expect(scanner).toContain('sb_secret_[A-Za-z0-9_-]+');
  });

  it('removes the sb_secret key bearer fallback and keeps apikey', async () => {
    const key = 'sb_secret_unit-fixture';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    const guardedFetch = omitApiKeyBearer(key, fetcher);

    await guardedFetch('https://supabase.example/rest/v1/items', {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });

    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get('apikey')).toBe(key);
    expect(headers.has('Authorization')).toBe(false);
  });

  it('preserves an Authorization bearer that is a real user JWT', async () => {
    const key = 'sb_publishable_unit-fixture';
    const jwt = 'user-session-jwt-fixture';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    const guardedFetch = omitApiKeyBearer(key, fetcher);

    await guardedFetch('https://supabase.example/rest/v1/items', {
      headers: { apikey: key, Authorization: `Bearer ${jwt}` },
    });

    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get('apikey')).toBe(key);
    expect(headers.get('Authorization')).toBe(`Bearer ${jwt}`);
  });
});
