import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { authorize } from '../auth/authorize';
import { getActor } from '../auth/actor';
import { createSupabaseBrandingUploadRepository } from '../branding/repository';
import {
  BRANDING_IMAGE_LIMITS,
  validateBrandingImage,
  type BrandingImageResult,
} from '../branding/image-validation';
import { brandingValidatedObjectName } from '../branding/object-path';
import { createBrandingUploadService } from '../branding/upload-service';
import type { BrandingAssetRole } from '../branding/client-contract';
import { readBrandingCredential } from '../branding/credentials';
import { omitApiKeyBearer } from '../supabase/api-key-fetch';
import { readPublishableKey } from '../supabase/public-key';
import { isSecureUrl } from '../supabase/env';
import { createSessionClient } from '../supabase/server';
import { THEME_ASSET_SLOTS, ASSET_LIMITS, type AssetSlot } from './themes';

export type ThemeAssetDraft = {
  bucket: 'branding-validated';
  object: string;
  contentType: 'image/png' | 'image/webp';
  byteSize: number;
  width: number;
  height: number;
  revision: number;
};

export type ThemeAssetsResult =
  | { ok: true; assets: Record<string, ThemeAssetDraft> }
  | { ok: false; code: 'not_permitted' | 'unavailable' };

export async function readThemeAssetDrafts(
  workspaceId: string,
): Promise<ThemeAssetsResult> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner' || actor.deleted)
    return { ok: false, code: 'not_permitted' };
  try {
    const client = await createSessionClient();
    if (!client) return { ok: false, code: 'unavailable' };
    const { data, error } = await client.rpc('po_theme_asset_draft_read', {
      workspace_id: workspaceId,
    });
    if (error || !data || typeof data !== 'object')
      return { ok: false, code: 'unavailable' };
    const assets: Record<string, ThemeAssetDraft> = {};
    for (const [slot, value] of Object.entries(
      data as Record<string, unknown>,
    )) {
      if (
        !THEME_ASSET_SLOTS.some((item) => item.id === slot) ||
        !value ||
        typeof value !== 'object'
      )
        continue;
      const row = value as Record<string, unknown>;
      if (
        row.bucket !== 'branding-validated' ||
        typeof row.object !== 'string' ||
        (row.contentType !== 'image/png' && row.contentType !== 'image/webp') ||
        !Number.isSafeInteger(row.byteSize) ||
        !Number.isSafeInteger(row.width) ||
        !Number.isSafeInteger(row.height) ||
        !Number.isSafeInteger(row.revision)
      )
        continue;
      assets[slot] = row as ThemeAssetDraft;
    }
    return { ok: true, assets };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

function minDimensions(slot: AssetSlot) {
  return { width: slot.width, height: slot.height };
}

export async function uploadThemeAsset(input: {
  workspaceId: string;
  slotId: string;
  file: File;
}) {
  if (
    !input ||
    typeof input !== 'object' ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input.workspaceId) ||
    typeof File === 'undefined' ||
    !(input.file instanceof File)
  )
    return { ok: false as const, code: 'invalid' as const };
  const slot = THEME_ASSET_SLOTS.find((item) => item.id === input.slotId);
  if (
    !slot ||
    !ASSET_LIMITS.types.includes(input.file.type as 'image/png' | 'image/webp')
  )
    return { ok: false as const, code: 'invalid' as const };
  if (input.file.size > ASSET_LIMITS.maxBytes)
    return { ok: false as const, code: 'too_large' as const };

  const session = await createSessionClient();
  const { data: auth, error: authError } = session
    ? await session.auth.getUser()
    : { data: { user: null }, error: null };
  if (!session || authError || !auth.user)
    return { ok: false as const, code: 'not_permitted' as const };
  const actor = await getActor();
  if (
    !actor ||
    actor.role !== 'platform_owner' ||
    actor.deleted ||
    !authorize(actor, 'manage_branding', input.workspaceId)
  )
    return { ok: false as const, code: 'not_permitted' as const };
  const repository = createSupabaseBrandingUploadRepository(session);
  let brandingRevision = 0;
  try {
    const { data, error } = await session.rpc('branding_draft_read', {
      workspace_id: input.workspaceId,
    });
    if (error || !data || !Number.isSafeInteger(data.revision))
      return { ok: false as const, code: 'unavailable' as const };
    brandingRevision = data.revision;
  } catch {
    return { ok: false as const, code: 'unavailable' as const };
  }

  let validator: SupabaseClient | null = null;
  let processed: BrandingImageResult | null = null;
  let attachedObject: string | null = null;
  const requireValidator = () => {
    if (validator) return validator;
    const jwt = readBrandingCredential('branding_validator');
    const url = process.env.SUPABASE_URL;
    const anonKey = readPublishableKey();
    if (!jwt || !url || !anonKey || !isSecureUrl(url))
      throw Object.assign(new Error(), { code: 'server_error' });
    validator = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: { Authorization: `Bearer ${jwt}` },
        fetch: omitApiKeyBearer(anonKey),
      },
    });
    return validator;
  };
  const minimum = minDimensions(slot);
  const limits = {
    ...BRANDING_IMAGE_LIMITS.banner,
    maxIngressBytes: ASSET_LIMITS.maxBytes,
    maxOutputBytes: ASSET_LIMITS.maxBytes,
  };
  const service = createBrandingUploadService({
    authorize: async () => true,
    beginUpload: (workspaceId, role, revision) =>
      repository.beginUpload(workspaceId, role, revision),
    stage: async (workspaceId, uploadId, bytes, contentType) => {
      const { error } = await session.storage
        .from('branding-staging')
        .upload(`${workspaceId}/staging/${uploadId}`, bytes, {
          contentType,
          upsert: false,
        });
      if (error)
        throw Object.assign(new Error(), {
          code: error.statusCode === '403' ? 'forbidden' : 'interrupted',
        });
    },
    removeStagedObject: async (workspaceId, uploadId) => {
      const { error } = await session.storage
        .from('branding-staging')
        .remove([`${workspaceId}/staging/${uploadId}`]);
      if (error) throw Object.assign(new Error(), { code: 'interrupted' });
    },
    terminalizeUpload: (uploadId) => repository.terminalizeUpload(uploadId),
    inspectStaging: async (workspaceId, uploadId) => {
      const { data, error } = await session.storage
        .from('branding-staging')
        .download(`${workspaceId}/staging/${uploadId}`);
      return !error && data !== null;
    },
    retryStaging: async (workspaceId, uploadId, bytes, contentType) => {
      const { error } = await session.storage
        .from('branding-staging')
        .upload(`${workspaceId}/staging/${uploadId}`, bytes, {
          contentType,
          upsert: false,
        });
      return !error;
    },
    validate: (bytes, role) => {
      const result = validateBrandingImage(bytes, { role, limits });
      if (result.width < minimum.width || result.height < minimum.height)
        throw Object.assign(new Error(), { code: 'bad_dimensions' });
      processed = result;
      return result;
    },
    prepare: async (uploadId) => {
      const { error } = await requireValidator().rpc(
        'branding_validation_prepare',
        { upload_id: uploadId },
      );
      if (error)
        throw Object.assign(new Error(), { code: error.code ?? 'interrupted' });
    },
    promote: async (workspaceId, role, uploadId, image) => {
      const path = brandingValidatedObjectName(
        workspaceId,
        role,
        image.contentHash,
        uploadId,
        image.mediaType,
      );
      const { error } = await requireValidator()
        .storage.from('branding-validated')
        .upload(path, image.bytes, {
          contentType: image.mediaType,
          upsert: false,
        });
      if (error) throw Object.assign(new Error(), { code: 'interrupted' });
      return path;
    },
    complete: async (uploadId, stagingObject, validatedObject, image) => {
      const { error } = await requireValidator().rpc(
        'branding_validation_complete',
        {
          upload_id: uploadId,
          staging_object: stagingObject,
          validated_bucket: 'branding-validated',
          validated_object: validatedObject,
          output_sha256: image.contentHash,
          output_size: image.bytes.byteLength,
          content_type: image.mediaType,
        },
      );
      if (error)
        throw Object.assign(new Error(), { code: error.code ?? 'interrupted' });
      const marked = await requireValidator().rpc(
        'po_theme_asset_validation_mark',
        {
          upload_id: uploadId,
          slot: slot.id,
          width: image.width,
          height: image.height,
        },
      );
      if (marked.error)
        throw Object.assign(new Error(), {
          code: marked.error.code ?? 'interrupted',
        });
      attachedObject = validatedObject;
    },
    attach: async (uploadId, expectedRevision) => {
      if (!processed || !attachedObject)
        throw Object.assign(new Error(), { code: 'server_error' });
      const stagingPath = `${input.workspaceId}/staging/${uploadId}`;
      const staged = await session.storage
        .from('branding-staging')
        .remove([stagingPath]);
      if (staged.error)
        throw Object.assign(new Error(), { code: 'interrupted' });
      const { error } = await session.rpc('po_theme_asset_attach', {
        upload_id: uploadId,
        workspace_id: input.workspaceId,
        slot: slot.id,
        bucket: 'branding-validated',
        object_name: attachedObject,
        content_type: processed.mediaType,
        byte_size: processed.bytes.byteLength,
        width: processed.width,
        height: processed.height,
      });
      if (error)
        throw Object.assign(new Error(), {
          code: error.code ?? 'server_error',
        });
      return expectedRevision + 1;
    },
    readAfterAmbiguousAttach: async () => {
      const drafts = await readThemeAssetDrafts(input.workspaceId);
      const asset = drafts.ok ? drafts.assets[slot.id] : null;
      return asset && asset.object === attachedObject
        ? { revision: brandingRevision + 1, object: asset.object }
        : null;
    },
  });
  try {
    const result = await service.upload({
      workspaceId: input.workspaceId,
      expectedRevision: brandingRevision,
      assetRole: 'banner' as BrandingAssetRole,
      file: input.file,
      identityOnlyConfirmed: true,
    });
    if (!result.ok) return { ok: false as const, code: result.code };
    return {
      ok: true as const,
      asset: { slot: slot.id, object: attachedObject },
    };
  } catch {
    return { ok: false as const, code: 'unavailable' as const };
  }
}
