import { describe, expect, it, vi } from 'vitest';
import {
  createBrandingService,
  type BrandingRepository,
} from '../../lib/branding/service';
import type { NormalizedBrandingDraft } from '../../lib/branding/validation';

const actor = { id: 'actor-1', role: 'workspace_owner' as const };
const fields: NormalizedBrandingDraft = {
  names: { ar: 'النخبة', en: 'Elite' },
  color: '#059669',
};

function setup() {
  const draft = {
    workspaceId: 'workspace-a',
    revision: 3,
    fields,
  };
  const repository: BrandingRepository = {
    getDraft: vi.fn().mockResolvedValue(draft),
    compareAndSetDraft: vi.fn().mockResolvedValue({
      ...draft,
      revision: 4,
      fields,
    }),
  };
  const authorize = vi.fn().mockReturnValue(true);
  return {
    repository,
    authorize,
    service: createBrandingService({ repository, authorize }),
  };
}

describe('branding service pure repository contract', () => {
  it('authorizes explicit workspace scope before reading or mutating draft state', async () => {
    const { service, repository, authorize } = setup();
    await service.saveDraft({
      actor,
      workspaceId: 'workspace-a',
      expectedRevision: 3,
      fields,
    });

    expect(authorize).toHaveBeenCalledWith(actor, 'workspace-a');
    expect(repository.getDraft).toHaveBeenCalledWith('workspace-a');
    expect(repository.compareAndSetDraft).toHaveBeenCalledWith(
      'workspace-a',
      3,
      expect.objectContaining({ color: '#059669' }),
    );
  });

  it('denies a foreign or missing scope before repository access', async () => {
    const { service, repository, authorize } = setup();
    authorize.mockReturnValue(false);

    await expect(
      service.saveDraft({
        actor,
        workspaceId: 'workspace-foreign',
        expectedRevision: 3,
        fields,
      }),
    ).rejects.toThrow(/denied/i);
    await expect(
      service.saveDraft({
        actor,
        workspaceId: '',
        expectedRevision: 3,
        fields,
      }),
    ).rejects.toThrow(/scope/i);
    expect(repository.getDraft).not.toHaveBeenCalled();
  });

  it.each(['sales', 'trainer'] as const)(
    'never reaches the repository for a %s actor denied by the injected policy',
    async (role) => {
      const { service, repository, authorize } = setup();
      authorize.mockImplementation(
        (candidate) =>
          candidate.role === 'platform_owner' ||
          candidate.role === 'workspace_owner',
      );

      await expect(
        service.saveDraft({
          actor: { id: 'actor-denied', role },
          workspaceId: 'workspace-a',
          expectedRevision: 3,
          fields,
        }),
      ).rejects.toMatchObject({ code: 'denied' });
      expect(repository.getDraft).not.toHaveBeenCalled();
    },
  );

  it('passes platform-wide and own-workspace scope decisions through the injected policy', async () => {
    const { service, repository, authorize } = setup();
    authorize.mockImplementation(
      (candidate, workspaceId) =>
        candidate.role === 'platform_owner' ||
        (candidate.role === 'workspace_owner' && workspaceId === 'workspace-a'),
    );

    await expect(
      service.saveDraft({
        actor: { id: 'po-1', role: 'platform_owner' },
        workspaceId: 'workspace-foreign',
        expectedRevision: 3,
        fields,
      }),
    ).resolves.toBeDefined();
    await expect(
      service.saveDraft({
        actor,
        workspaceId: 'workspace-a',
        expectedRevision: 3,
        fields,
      }),
    ).resolves.toBeDefined();
    expect(repository.getDraft).toHaveBeenCalledTimes(2);
  });

  it('uses revision compare-and-set and reports a stale draft without retrying', async () => {
    const { service, repository } = setup();
    vi.mocked(repository.getDraft).mockResolvedValue({
      workspaceId: 'workspace-a',
      revision: 5,
      fields,
    });

    await expect(
      service.saveDraft({
        actor,
        workspaceId: 'workspace-a',
        expectedRevision: 4,
        fields,
      }),
    ).rejects.toMatchObject({ code: 'stale_revision' });
    expect(repository.compareAndSetDraft).not.toHaveBeenCalled();
  });

  it('returns a stale result when repository CAS loses a concurrent save race', async () => {
    const { service, repository } = setup();
    vi.mocked(repository.compareAndSetDraft).mockResolvedValue(null);

    await expect(
      service.saveDraft({
        actor,
        workspaceId: 'workspace-a',
        expectedRevision: 3,
        fields,
      }),
    ).rejects.toMatchObject({ code: 'stale_revision' });
  });

  it('only keeps drafts: publishing belongs to the look, for both owners', () => {
    const { service } = setup();
    expect(Object.keys(service)).toEqual(['saveDraft']);
  });
});
