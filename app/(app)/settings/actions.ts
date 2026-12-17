'use server';

import { revalidatePath } from 'next/cache';
import { authorize } from '../../../lib/auth/authorize';
import { requireActor } from '../../../lib/auth/actor';
import {
  BrandingServiceError,
  createBrandingService,
} from '../../../lib/branding/service';
import { BrandingValidationError } from '../../../lib/branding/validation';
import { createSupabaseBrandingRepository } from '../../../lib/branding/repository';
import { createSessionClient } from '../../../lib/supabase/server';

export type SettingsBrandingActionResult =
  | { ok: true; status: 'saved' | 'published'; revision: number }
  | {
      ok: false;
      code: 'stale' | 'invalid' | 'invalid_branding' | 'unavailable';
    };

async function getAuthorizedService(workspaceId: string) {
  const actor = await requireActor();
  if (
    actor.role !== 'workspace_owner' ||
    !authorize(actor, 'manage_branding', workspaceId)
  ) {
    return null;
  }
  const client = await createSessionClient();
  if (!client) return null;
  return {
    actor,
    repository: createSupabaseBrandingRepository(client),
    service: createBrandingService({
      repository: createSupabaseBrandingRepository(client),
      authorize: (_actor, scope) => authorize(actor, 'manage_branding', scope),
    }),
  };
}

export async function saveSettingsBrandingAction(input: {
  workspaceId: string;
  expectedRevision: number;
  nameAr: string;
  nameEn: string;
  color: string;
  bannerAltAr: string;
  bannerAltEn: string;
}): Promise<SettingsBrandingActionResult> {
  const ctx = await getAuthorizedService(input.workspaceId);
  if (!ctx) return { ok: false, code: 'unavailable' };

  try {
    const saved = await ctx.service.saveDraft({
      actor: { id: ctx.actor.userId, role: ctx.actor.role ?? undefined },
      workspaceId: input.workspaceId,
      expectedRevision: input.expectedRevision,
      fields: {
        names: { ar: input.nameAr, en: input.nameEn },
        color: input.color,
        bannerAltText: {
          ar: input.bannerAltAr.trim(),
          en: input.bannerAltEn.trim(),
        },
      },
    });
    revalidatePath('/settings');
    revalidatePath('/branding');
    return { ok: true, status: 'saved', revision: saved.revision };
  } catch (error) {
    const code =
      error instanceof BrandingServiceError && error.code === 'stale_revision'
        ? 'stale'
        : error instanceof BrandingValidationError
          ? 'invalid'
          : 'unavailable';
    return { ok: false, code };
  }
}

export async function publishSettingsBrandingAction(input: {
  workspaceId: string;
  expectedRevision: number;
}): Promise<SettingsBrandingActionResult> {
  const ctx = await getAuthorizedService(input.workspaceId);
  if (!ctx) return { ok: false, code: 'unavailable' };

  try {
    const published = await ctx.service.publishDraft({
      actor: { id: ctx.actor.userId, role: ctx.actor.role ?? undefined },
      workspaceId: input.workspaceId,
      expectedRevision: input.expectedRevision,
    });
    revalidatePath('/settings');
    revalidatePath('/branding');
    return {
      ok: true,
      status: 'published',
      revision: published.version.sequence,
    };
  } catch (error) {
    const code =
      error instanceof BrandingServiceError && error.code === 'stale_revision'
        ? 'stale'
        : error instanceof BrandingValidationError
          ? 'invalid_branding'
          : 'unavailable';
    return { ok: false, code };
  }
}
