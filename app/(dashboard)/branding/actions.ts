'use server';

import { revalidatePath } from 'next/cache';
import { authorize } from '../../../lib/auth/authorize';
import { requireActor } from '../../../lib/auth/actor';
import {
  createBrandingService,
  BrandingServiceError,
} from '../../../lib/branding/service';
import { BrandingValidationError } from '../../../lib/branding/validation';
import { createSupabaseBrandingRepository } from '../../../lib/branding/repository';
import { createSessionClient } from '../../../lib/supabase/server';

/*
 * Keeps a person's own draft of the brand and answers instead of redirecting. Publishing has its own places: the
 * workspace owner's Settings (app/(app)/settings/look-actions.ts) and Studio Appearance (app/(app)/po-look.ts).
 */
export type BrandingDraftActionResult =
  | { ok: true; status: 'saved'; revision: number }
  | {
      ok: false;
      code: 'stale' | 'invalid' | 'unavailable';
    };

async function authorizedResult(workspaceId: string) {
  if (typeof workspaceId !== 'string' || workspaceId.trim().length === 0)
    return null;
  const actor = await requireActor();
  if (!actor.role || !authorize(actor, 'manage_branding', workspaceId))
    return null;
  const client = await createSessionClient();
  if (!client) return null;
  return {
    actor,
    service: createBrandingService({
      repository: createSupabaseBrandingRepository(client),
      authorize: (_actor, scope) => authorize(actor, 'manage_branding', scope),
    }),
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export async function saveBrandingDraftAction(input: {
  workspaceId: string;
  expectedRevision: number;
  nameAr: string;
  nameEn: string;
  color: string;
  bannerAltAr: string;
  bannerAltEn: string;
}): Promise<BrandingDraftActionResult> {
  if (!input || typeof input !== 'object')
    return { ok: false, code: 'unavailable' };
  const ctx = await authorizedResult(input.workspaceId);
  if (!ctx || !Number.isSafeInteger(input.expectedRevision))
    return { ok: false, code: 'unavailable' };
  try {
    const saved = await ctx.service.saveDraft({
      actor: { id: ctx.actor.userId, role: ctx.actor.role ?? undefined },
      workspaceId: input.workspaceId,
      expectedRevision: input.expectedRevision,
      fields: {
        names: { ar: text(input.nameAr), en: text(input.nameEn) },
        color: text(input.color),
        bannerAltText: {
          ar: text(input.bannerAltAr).trim(),
          en: text(input.bannerAltEn).trim(),
        },
      },
    });
    revalidatePath('/settings');
    return { ok: true, status: 'saved', revision: saved.revision };
  } catch (error) {
    return {
      ok: false,
      code:
        error instanceof BrandingServiceError && error.code === 'stale_revision'
          ? 'stale'
          : error instanceof BrandingValidationError
            ? 'invalid'
            : 'unavailable',
    };
  }
}
