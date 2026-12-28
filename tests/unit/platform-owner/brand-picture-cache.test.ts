import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '11111111-1111-4111-8111-111111111111';
const object = `${ID}/validated/logo/${'a'.repeat(64)}.webp`;
const stamp = createHash('md5').update(object).digest('hex').slice(0, 12);
const actor = vi.hoisted(() => ({ role: 'platform_owner', deleted: false }));
vi.mock('../../../lib/auth/actor', () => ({ getActor: async () => actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({
    rpc: async () => ({
      error: null,
      data: {
        images: { logo: { object, content_type: 'image/webp', byte_size: 3 } },
      },
    }),
    storage: {
      from: () => ({
        download: async () => ({ error: null, data: new Blob(['abc']) }),
      }),
    },
  }),
}));
const ask = async (v?: string) => {
  const { GET } = await import('../../../app/api/workspace-theme/asset/route');
  return GET(
    new Request(
      `http://x/api/workspace-theme/asset?workspace=${ID}&slot=logo${v === undefined ? '' : `&v=${v}`}`,
    ),
  );
};

describe('a published logo', () => {
  beforeEach(() => {
    actor.role = 'platform_owner';
  });
  it('is kept when it is the very picture the address names', async () => {
    const r = await ask(stamp);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('immutable');
  });
  it('is not kept under the name of another picture, or without a name', async () => {
    for (const v of ['0'.repeat(12), undefined])
      expect((await ask(v)).headers.get('cache-control')).toBe(
        'private, no-store',
      );
  });
  it('is nobody else’s', async () => {
    actor.role = 'trainer';
    expect((await ask(stamp)).status).toBe(404);
  });
});
