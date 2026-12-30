import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: Record<string, unknown>) =>
    createElement('a', { href, ...rest }, children as never),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('../../lib/auth/actor', () => ({ requireCachedActor: mocks.actor }));
vi.mock('../../lib/route-gate', () => ({ enforceRouteGate: async () => {} }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AddClientPage from '../../app/(app)/clients/add/page';

const ws = '00000000-0000-0000-0000-0000000000a1';

describe('P19W primitives.module.css password toggle target (CRIT-04)', () => {
  it('enforces 44px touch target on .passwordControl .iconButton below 1024px', () => {
    const css = readFileSync(
      join(__dirname, '../../components/ui/primitives.module.css'),
      'utf8',
    );
    expect(css).toMatch(/@media\s*\(max-width:\s*1023px\)/);
    expect(css).toMatch(
      /\.passwordControl\s+\.iconButton\s*\{[^}]*inline-size:\s*var\(--hit-min,\s*44px\)/s,
    );
  });
});

describe('P19W /clients/add page gate', () => {
  beforeEach(() => {
    mocks.actor.mockReset();
    mocks.cookies.mockResolvedValue({ get: () => undefined });
    mocks.session.mockReset();
    mocks.session.mockResolvedValue(null);
  });

  it('404s for a missing or malformed workspace id', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      AddClientPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: 'nope' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('404s for an unknown method and for a role without approve_registration', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      AddClientPage({
        searchParams: Promise.resolve({ workspace: ws, method: 'other' }),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    for (const role of ['trainer', 'sales']) {
      mocks.actor.mockResolvedValue({
        userId: ws,
        role,
        activeWorkspaceIds: [ws],
      });
      await expect(
        AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
    }
  });

  it('404s for a workspace outside the actor scope', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: ['00000000-0000-0000-0000-0000000000b2'],
    });
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('opens the window over the list, for this gym and nothing else', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) q[m] = vi.fn(() => q);
    q.maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: ws }, error: null })
      .mockResolvedValueOnce({ data: { id: ws }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    mocks.session.mockResolvedValue({ from: () => q });
    for (const method of [undefined, 'manual'])
      await expect(
        AddClientPage({
          searchParams: Promise.resolve({
            workspace: ws,
            method,
            next: 'https://elsewhere.example',
          } as never),
        }),
      ).rejects.toThrow(`NEXT_REDIRECT /clients?workspace=${ws}&add=client`);
    /* A gym that is not there is not found. */
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
