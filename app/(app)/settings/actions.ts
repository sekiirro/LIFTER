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
import type {
  BrandingClash,
  BrandingTakeResult,
} from '../../../lib/branding/wo-editor';
import { DEFAULT_BRAND } from '../../../lib/design/color';
import { readStaffDisplayNames } from '../../../lib/staff/display-names';
import { createSessionClient } from '../../../lib/supabase/server';

export type SettingsBrandingActionResult =
  | { ok: true; status: 'saved' | 'published'; revision: number }
  | {
      ok: false;
      code: 'stale' | 'invalid' | 'invalid_branding' | 'unavailable';
    }
  | BrandingClash;

const PART = /^(colour|nameEn|nameAr|altEn|altAr|img:logo|img:banner)$/;
const isParts = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length < 10 &&
  v.every((p) => typeof p === 'string' && PART.test(p));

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
    client,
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
  over?: string[];
}): Promise<SettingsBrandingActionResult> {
  if (input.over !== undefined && !isParts(input.over))
    return { ok: false, code: 'unavailable' };
  const ctx = await getAuthorizedService(input.workspaceId);
  if (!ctx) return { ok: false, code: 'unavailable' };

  try {
    const published = await ctx.service.publishDraft({
      actor: { id: ctx.actor.userId, role: ctx.actor.role ?? undefined },
      workspaceId: input.workspaceId,
      expectedRevision: input.expectedRevision,
      over: input.over,
    });
    if (published.status === 'clash') {
      const [names, live] = await Promise.all([
        readStaffDisplayNames(
          ctx.client,
          published.parts.flatMap((p) => (p.by ? [p.by] : [])),
        ).catch(() => ({}) as Record<string, string>),
        ctx.repository.getCurrentPublication(input.workspaceId),
      ]);
      const now: Record<string, string | undefined> = {
        colour: live?.fields.color,
        nameAr: live?.fields.names.ar,
        nameEn: live?.fields.names.en,
        altAr: live?.fields.bannerAltText?.ar,
        altEn: live?.fields.bannerAltText?.en,
      };
      return {
        ok: false,
        code: 'clash',
        parts: published.parts.map((p) => ({
          part: p.part,
          at: p.at,
          live: now[p.part] ?? null,
          /* The platform's own people are not in a workspace's list of names. */
          name: (p.by && names[p.by]?.trim()) || 'LIFTER',
        })),
      };
    }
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

export async function takePublishedBrandingAction(input: {
  workspaceId: string;
  expectedRevision: number;
  parts: string[];
}): Promise<BrandingTakeResult> {
  if (!isParts(input?.parts)) return { ok: false, code: 'unavailable' };
  const ctx = await getAuthorizedService(input.workspaceId);
  if (!ctx) return { ok: false, code: 'unavailable' };
  try {
    const { fields, revision, assets, touched } =
      await ctx.service.takePublished({
        actor: { id: ctx.actor.userId, role: ctx.actor.role ?? undefined },
        workspaceId: input.workspaceId,
        expectedRevision: input.expectedRevision,
        parts: input.parts,
      });
    return {
      ok: true,
      left: touched?.length ?? 0,
      values: {
        revision,
        nameAr: fields.names.ar,
        nameEn: fields.names.en,
        color: fields.color ?? DEFAULT_BRAND,
        bannerAltAr: fields.bannerAltText?.ar ?? '',
        bannerAltEn: fields.bannerAltText?.en ?? '',
      },
      thumbnails: {
        logo: assets?.logo?.thumbnailUrl ?? null,
        banner: assets?.banner?.thumbnailUrl ?? null,
      },
    };
  } catch (error) {
    return {
      ok: false,
      code:
        error instanceof BrandingServiceError && error.code === 'stale_revision'
          ? 'stale'
          : 'unavailable',
    };
  }
}
