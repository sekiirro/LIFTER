import { describe, expect, it, vi } from 'vitest';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const ID = '01e5aba6-c290-4258-a3cc-c91af0ef9667';
const order: string[] = [];
let releaseActor!: () => void;

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({
      'x-lifter-pathname': `/clients/${ID}`,
      'x-lifter-search': `workspace=${WS}`,
    }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: () => {
    throw new Error('REDIRECT');
  },
}));
vi.mock('../../lib/auth/actor', () => ({
  requireCachedActor: () =>
    new Promise((resolve) => {
      order.push('actor:start');
      releaseActor = () => {
        order.push('actor:done');
        resolve({
          role: 'workspace_owner',
          activeWorkspaceIds: [WS],
          userId: 'u',
        });
      };
    }),
}));
vi.mock('../../lib/route-gate/cached-reads', () => ({
  readCachedStaffClientContext: vi.fn(async () => {
    order.push('read:client-context');
    return { data: null, error: new Error('skip') };
  }),
  cachedRegistrationApprovalReview: vi.fn(),
  cachedWorkspaceExists: vi.fn(),
  cachedExerciseDetail: vi.fn(),
}));
vi.mock('../../lib/route-gate/cached-catalog', () => ({
  cachedExerciseDetail: vi.fn(),
}));

describe('D03-001 gated layout', () => {
  it('starts gate reads while the actor is still resolving, then gates', async () => {
    const { default: GatedLayout } =
      await import('../../app/(app)/(gated)/layout');
    const pending = GatedLayout({ children: 'child' });
    await vi.waitFor(() => expect(order).toContain('read:client-context'));
    expect(order.indexOf('read:client-context')).toBeLessThan(
      order.indexOf('actor:done') === -1
        ? Infinity
        : order.indexOf('actor:done'),
    );
    expect(order).not.toContain('actor:done');
    releaseActor();
    await expect(pending).resolves.toBe('child');
  });
});
