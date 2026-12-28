import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  workspaceExists: vi.fn(),
  clientContext: vi.fn(),
  resolveClient: vi.fn(),
  exerciseDetail: vi.fn(),
  approvalReview: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/route-gate/cached-reads', () => ({
  cachedWorkspaceExists: mocks.workspaceExists,
  cachedExerciseDetail: mocks.exerciseDetail,
  cachedRegistrationApprovalReview: mocks.approvalReview,
  readCachedStaffClientContext: mocks.clientContext,
}));
vi.mock('../../lib/client-notes/client-details-context', () => ({
  resolveStaffClientContext: mocks.resolveClient,
}));

import { resolveNeed } from '../../lib/route-gate';
import type { Actor } from '../../lib/auth/authorize';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const ID = '01e5aba6-c290-4258-a3cc-c91af0ef9667';
const wo: Actor = {
  userId: 'u-wo',
  role: 'workspace_owner',
  activeWorkspaceIds: [WS],
};
const po: Actor = {
  userId: 'u-po',
  role: 'platform_owner',
  activeWorkspaceIds: [],
};

describe('P20W route gate async need resolution + nested (gated) layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unknown registration approval clientIds (CRIT-03)', async () => {
    mocks.approvalReview.mockResolvedValue({ status: 'not_permitted' });
    await expect(
      resolveNeed({ kind: 'approval', workspaceId: WS, clientId: ID }, wo),
    ).resolves.toBe(false);

    mocks.approvalReview.mockResolvedValue({ status: 'ok', item: {} });
    await expect(
      resolveNeed({ kind: 'approval', workspaceId: WS, clientId: ID }, po),
    ).resolves.toBe(true);

    // Unavailable RPC stays with the page error boundary rather than 404.
    mocks.approvalReview.mockResolvedValue({ status: 'unavailable' });
    await expect(
      resolveNeed({ kind: 'approval', workspaceId: WS, clientId: ID }, wo),
    ).resolves.toBe(true);
  });

  it('rejects exercises whose payload fails normalizeExerciseInput (CRIT-03)', async () => {
    mocks.exerciseDetail.mockResolvedValue({
      status: 'ok',
      data: [
        {
          exercise_id: ID,
          version: 1,
          lifecycle_state: 'active',
          requested_id: ID,
          survivor_id: ID,
          name_ar: '',
          name_en: '',
          payload: {}, // missing required fields -> normalizeExerciseInput throws
        },
      ],
    });
    await expect(
      resolveNeed(
        {
          kind: 'exercise',
          exerciseId: ID,
          scope: 'global',
          workspaceId: WS,
          edit: false,
        },
        wo,
      ),
    ).resolves.toBe(false);
    await expect(
      resolveNeed(
        {
          kind: 'exercise',
          exerciseId: ID,
          scope: 'global',
          workspaceId: null,
          edit: true,
        },
        po,
      ),
    ).resolves.toBe(false);
  });

  it('S93-PO-20: enforceRouteGate runs in app/(app)/(gated)/layout.tsx outside loading.tsx and inside the frame', () => {
    const root = process.cwd();
    expect(existsSync(resolve(root, 'app/(app)/loading.tsx'))).toBe(false);
    expect(existsSync(resolve(root, 'app/(app)/(gated)/loading.tsx'))).toBe(
      true,
    );
    expect(existsSync(resolve(root, 'app/(app)/not-found.tsx'))).toBe(true);
    const appLayout = readFileSync(
      resolve(root, 'app/(app)/layout.tsx'),
      'utf8',
    );
    expect(appLayout).not.toContain('enforceRouteGate');
    const gatedLayout = readFileSync(
      resolve(root, 'app/(app)/(gated)/layout.tsx'),
      'utf8',
    );
    expect(gatedLayout).toContain('enforceRouteGate');
  });
});
