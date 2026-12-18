'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { authorize } from '../../../lib/auth/authorize';
import { requireActor } from '../../../lib/auth/actor';
import {
  createBrandingService,
  BrandingServiceError,
} from '../../../lib/branding/service';
import { BrandingValidationError } from '../../../lib/branding/validation';
import { createSupabaseBrandingRepository } from '../../../lib/branding/repository';
import { createSessionClient } from '../../../lib/supabase/server';

async function authorized(workspaceId: string) {
  const actor = await requireActor();
  if (!actor.role || !authorize(actor, 'manage_branding', workspaceId)) {
    redirect('/branding?status=unavailable');
  }
  const client = await createSessionClient();
  if (!client) redirect('/branding?status=unavailable');
  return {
    actor,
    service: createBrandingService({
      repository: createSupabaseBrandingRepository(client),
      authorize: (_actor, scope) => authorize(actor, 'manage_branding', scope),
    }),
  };
}

function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
}

export async function saveBrandingAction(form: FormData): Promise<void> {
  const workspaceId = field(form, 'workspaceId');
  const { actor, service } = await authorized(workspaceId);
  const bannerAltText = {
    ar: field(form, 'bannerAltAr').trim(),
    en: field(form, 'bannerAltEn').trim(),
  };
  let status = 'saved';
  try {
    await service.saveDraft({
      actor: { id: actor.userId, role: actor.role ?? undefined },
      workspaceId,
      expectedRevision: Number(field(form, 'revision')),
      fields: {
        names: { ar: field(form, 'nameAr'), en: field(form, 'nameEn') },
        color: field(form, 'color'),
        bannerAltText,
      },
    });
  } catch (error) {
    status =
      error instanceof BrandingServiceError && error.code === 'stale_revision'
        ? 'stale'
        : error instanceof BrandingValidationError
          ? 'invalid'
          : 'unavailable';
  }
  revalidatePath('/branding');
  redirect(
    `/branding?workspace=${encodeURIComponent(workspaceId)}&status=${status}`,
  );
}

export async function publishBrandingAction(form: FormData): Promise<void> {
  const workspaceId = field(form, 'workspaceId');
  const { actor, service } = await authorized(workspaceId);
  let status = 'published';
  try {
    await service.publishDraft({
      actor: { id: actor.userId, role: actor.role ?? undefined },
      workspaceId,
      expectedRevision: Number(field(form, 'revision')),
    });
  } catch (error) {
    status =
      error instanceof BrandingServiceError && error.code === 'stale_revision'
        ? 'stale'
        : error instanceof BrandingValidationError
          ? 'invalid_branding'
          : 'unavailable';
  }
  revalidatePath('/branding');
  redirect(
    `/branding?workspace=${encodeURIComponent(workspaceId)}&status=${status}`,
  );
}

/*
 * P18W: result-returning variants used by the rebuilt /branding editor (no redirect, so the client keeps its
 * state, uploads and revision). Authorisation is identical to the form actions above: manage_branding on the
 * workspace (workspace owner in own workspace, platform owner globally). Service calls are unchanged.
 */
export type BrandingDraftActionResult =
  | { ok: true; status: 'saved' | 'published'; revision: number }
  | {
      ok: false;
      code: 'stale' | 'invalid' | 'invalid_branding' | 'unavailable';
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
    revalidatePath('/branding');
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

export async function publishBrandingDraftAction(input: {
  workspaceId: string;
  expectedRevision: number;
}): Promise<BrandingDraftActionResult> {
  if (!input || typeof input !== 'object')
    return { ok: false, code: 'unavailable' };
  const ctx = await authorizedResult(input.workspaceId);
  if (!ctx || !Number.isSafeInteger(input.expectedRevision))
    return { ok: false, code: 'unavailable' };
  try {
    const published = await ctx.service.publishDraft({
      actor: { id: ctx.actor.userId, role: ctx.actor.role ?? undefined },
      workspaceId: input.workspaceId,
      expectedRevision: input.expectedRevision,
    });
    revalidatePath('/branding');
    revalidatePath('/settings');
    return {
      ok: true,
      status: 'published',
      revision: published.version.sequence,
    };
  } catch (error) {
    return {
      ok: false,
      code:
        error instanceof BrandingServiceError && error.code === 'stale_revision'
          ? 'stale'
          : error instanceof BrandingValidationError
            ? 'invalid_branding'
            : 'unavailable',
    };
  }
}
