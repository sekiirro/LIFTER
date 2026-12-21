import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/preferences/locale/route';
import { syncLocaleMetadata } from '../../lib/i18n/client';

const mocks = vi.hoisted(() => ({
  createSessionClient: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));

describe('public logo asset', () => {
  it('exists at public/lifter-logo.png', () => {
    const logoPath = path.resolve(process.cwd(), 'public/lifter-logo.png');
    expect(fs.existsSync(logoPath)).toBe(true);
    expect(fs.statSync(logoPath).size).toBeGreaterThan(100);
  });
});

describe('POST /api/preferences/locale', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.createSessionClient.mockResolvedValue({
      auth: {
        getUser: mocks.getUser,
        updateUser: mocks.updateUser,
      },
    });
  });

  it('rejects invalid payloads with 400', async () => {
    const res = await POST(
      new Request('http://localhost/api/preferences/locale', {
        method: 'POST',
        body: JSON.stringify({ locale: 'fr' }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it('returns persisted=false when unauthenticated', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await POST(
      new Request('http://localhost/api/preferences/locale', {
        method: 'POST',
        body: JSON.stringify({ locale: 'ar' }),
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, persisted: false });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('persists locale in Supabase user_metadata when authenticated', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'u1' } },
      error: null,
    });
    mocks.updateUser.mockResolvedValue({
      data: { user: { id: 'u1' } },
      error: null,
    });

    const res = await POST(
      new Request('http://localhost/api/preferences/locale', {
        method: 'POST',
        body: JSON.stringify({ locale: 'ar' }),
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, persisted: true });
    expect(mocks.updateUser).toHaveBeenCalledWith({ data: { locale: 'ar' } });
  });
});

describe('syncLocaleMetadata', () => {
  it('posts selected locale to /api/preferences/locale', () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    syncLocaleMetadata('ar');
    expect(fetchSpy).toHaveBeenCalledWith('/api/preferences/locale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: 'ar' }),
      keepalive: true,
    });
    fetchSpy.mockRestore();
  });
});
