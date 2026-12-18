import { describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config';
import { SESSION_COOKIE_OPTIONS } from '../../lib/supabase/cookie-options';

// Audit 2026-12: APP-01 (global hardening headers) and APP-02 (HttpOnly session cookies).
type Rule = { source: string; headers: { key: string; value: string }[] };

async function rules(): Promise<Rule[]> {
  return (await nextConfig.headers!()) as Rule[];
}

function effective(all: Rule[], source: string) {
  // Next applies every matching rule in order; a later key overrides an earlier one.
  const map = new Map<string, string>();
  for (const rule of all)
    if (rule.source === '/:path*' || rule.source === source)
      for (const h of rule.headers) map.set(h.key, h.value);
  return map;
}

describe('global security headers', () => {
  it('applies anti-framing, nosniff and HSTS to every path', async () => {
    const all = await rules();
    expect(all[0]?.source).toBe('/:path*');
    const headers = effective(all, '/dashboard');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(headers.get('Content-Security-Policy')).toContain(
      "frame-ancestors 'self'",
    );
    expect(headers.get('Strict-Transport-Security')).toMatch(/max-age=\d+/);
  });

  it('keeps the stricter route-level privacy headers on sensitive routes', async () => {
    const all = await rules();
    for (const source of ['/auth/recovery', '/register/:token']) {
      const headers = effective(all, source);
      expect(headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(headers.get('Cache-Control')).toBe('private, no-store');
      expect(headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    }
  });
});

describe('Supabase session cookies', () => {
  it('are HttpOnly', () => {
    expect(SESSION_COOKIE_OPTIONS.httpOnly).toBe(true);
  });

  it('are passed to every server Supabase client', async () => {
    const create = vi.fn(() => ({
      auth: { getUser: async () => ({ data: { user: null }, error: null }) },
    }));
    vi.doMock('@supabase/ssr', () => ({ createServerClient: create }));
    vi.stubEnv('SUPABASE_URL', 'http://localhost:54321');
    vi.stubEnv('SUPABASE_ANON_KEY', 'fixture-anon');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-service');
    vi.stubEnv('APP_ORIGIN', 'http://localhost:3000');
    const { middleware } = await import('../../middleware');
    const { NextRequest } = await import('next/server');
    await middleware(new NextRequest('http://localhost:3000/login'));
    expect(create).toHaveBeenCalled();
    for (const call of create.mock.calls as unknown as [
      string,
      string,
      { cookieOptions?: { httpOnly?: boolean } },
    ][])
      expect(call[2].cookieOptions?.httpOnly).toBe(true);
    vi.doUnmock('@supabase/ssr');
    vi.unstubAllEnvs();
  });
});
