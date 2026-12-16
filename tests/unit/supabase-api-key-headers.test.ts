import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';

describe('Supabase API key request headers', () => {
  it('scans browser bundles for the new secret key format', () => {
    const scanner = readFileSync('scripts/check-client-secrets.mjs', 'utf8');
    expect(scanner).toContain('sb_secret_[A-Za-z0-9_-]+');
  });

  it('removes the sb_secret key bearer fallback on PostgREST and Auth Admin calls', async () => {
    const key = 'sb_secret_unit-fixture';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    const guardedFetch = omitApiKeyBearer(key, fetcher);

    for (const path of ['/rest/v1/items', '/auth/v1/admin/users/user-id']) {
      await guardedFetch(`https://supabase.example${path}`, {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
      });

      const headers = new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers);
      expect(headers.get('apikey')).toBe(key);
      expect(headers.has('Authorization')).toBe(false);
    }
  });

  it('retains a legacy JWT service-role bearer for PostgREST and Auth Admin requests', async () => {
    const key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy-service-key';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    const guardedFetch = omitApiKeyBearer(key, fetcher);

    for (const path of ['/rest/v1/items', '/auth/v1/admin/users/user-id']) {
      await guardedFetch(`https://supabase.example${path}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });

      const headers = new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers);
      expect(headers.get('apikey')).toBe(key);
      expect(headers.get('Authorization')).toBe(`Bearer ${key}`);
    }
  });

  it('preserves a distinct bearer token on GoTrue Auth Admin requests', async () => {
    const key = 'sb_secret_unit-fixture';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    const guardedFetch = omitApiKeyBearer(key, fetcher);

    await guardedFetch('https://supabase.example/auth/v1/admin/users/user-id', {
      headers: {
        apikey: key,
        Authorization: 'Bearer user-session-jwt-fixture',
      },
    });

    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get('apikey')).toBe(key);
    expect(headers.get('Authorization')).toBe(
      'Bearer user-session-jwt-fixture',
    );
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
