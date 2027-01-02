import {
  normalizeBrandDraft,
  type NormalizedBrandingDraft,
} from './validation';

export type BrandingActor = {
  id: string;
  role?: string;
};

export type BrandingDraft = {
  workspaceId: string;
  revision: number;
  fields: NormalizedBrandingDraft;
  assets?: Partial<Record<'logo' | 'banner', BrandingDraftAsset>>;
  /** The parts this person changed and has not published. */
  touched?: string[];
};

export type BrandingDraftAsset = {
  thumbnailUrl: string;
  bucket: 'branding-validated';
  object: string;
  contentType: 'image/png' | 'image/webp';
  byteSize: number;
};

/** A person's own draft of the brand. Publishing is lib/platform-owner/look.server.ts, for both owners. */
export interface BrandingRepository {
  getDraft(workspaceId: string): Promise<BrandingDraft | null>;
  compareAndSetDraft(
    workspaceId: string,
    expectedRevision: number,
    fields: NormalizedBrandingDraft,
  ): Promise<BrandingDraft | null>;
}

export type BrandingServiceDependencies = {
  repository: BrandingRepository;
  /** Real manage_branding policy is wired by the later authorization unit. */
  authorize: (
    actor: BrandingActor,
    workspaceId: string,
  ) => boolean | Promise<boolean>;
};

export class BrandingServiceError extends Error {
  constructor(
    message: string,
    readonly code: 'denied' | 'invalid_scope' | 'stale_revision' | 'not_found',
  ) {
    super(message);
    this.name = 'BrandingServiceError';
  }
}

export function createBrandingService({
  repository,
  authorize,
}: BrandingServiceDependencies) {
  async function assertAuthorized(
    actor: BrandingActor,
    workspaceId: string,
  ): Promise<void> {
    if (!workspaceId.trim()) {
      throw new BrandingServiceError(
        'Explicit workspace scope required',
        'invalid_scope',
      );
    }
    if (!actor?.id || !(await authorize(actor, workspaceId))) {
      throw new BrandingServiceError('Branding access denied', 'denied');
    }
  }

  function validateRevision(expectedRevision: number): void {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw new BrandingServiceError(
        'Invalid draft revision',
        'stale_revision',
      );
    }
  }

  async function saveDraft(input: {
    actor: BrandingActor;
    workspaceId: string;
    expectedRevision: number;
    fields: unknown;
  }): Promise<BrandingDraft> {
    await assertAuthorized(input.actor, input.workspaceId);
    validateRevision(input.expectedRevision);
    const fields = normalizeBrandDraft(input.fields);
    const current = await repository.getDraft(input.workspaceId);
    if ((current?.revision ?? 0) !== input.expectedRevision) {
      throw new BrandingServiceError(
        'Draft revision is stale',
        'stale_revision',
      );
    }
    const saved = await repository.compareAndSetDraft(
      input.workspaceId,
      input.expectedRevision,
      fields,
    );
    if (!saved) {
      throw new BrandingServiceError(
        'Draft revision is stale',
        'stale_revision',
      );
    }
    return saved;
  }

  return { saveDraft };
}
