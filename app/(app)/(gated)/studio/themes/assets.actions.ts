'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '../../../../../lib/registration-links/validation';
import { getActor } from '../../../../../lib/auth/actor';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { uploadThemeAsset } from '../../../../../lib/platform-owner/assets.server';

export async function uploadThemeAssetAction(input: {
  workspaceId: string;
  slotId: string;
  file: File;
}) {
  const result = await uploadThemeAsset(input);
  if (result.ok) revalidatePath('/studio/themes');
  return result;
}

export async function publishThemeAssetsAction(workspaceId: string) {
  if (!isUuid(workspaceId))
    return { ok: false as const, code: 'invalid' as const };
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner' || actor.deleted)
    return { ok: false as const, code: 'not_permitted' as const };
  const client = await createSessionClient();
  if (!client) return { ok: false as const, code: 'unavailable' as const };
  const { data, error } = await client.rpc('po_theme_assets_publish', {
    workspace_id: workspaceId,
  });
  if (error)
    return {
      ok: false as const,
      code:
        error.code === '42501'
          ? ('not_permitted' as const)
          : ('unavailable' as const),
    };
  revalidatePath('/studio/themes');
  return { ok: true as const, count: Number(data) };
}

export async function resetThemeAssetsAction(workspaceId: string) {
  if (!isUuid(workspaceId))
    return { ok: false as const, code: 'invalid' as const };
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner' || actor.deleted)
    return { ok: false as const, code: 'not_permitted' as const };
  const client = await createSessionClient();
  if (!client) return { ok: false as const, code: 'unavailable' as const };
  const { data, error } = await client.rpc('po_theme_assets_reset', {
    workspace_id: workspaceId,
  });
  if (error)
    return {
      ok: false as const,
      code:
        error.code === '42501'
          ? ('not_permitted' as const)
          : ('unavailable' as const),
    };
  revalidatePath('/studio/themes');
  return { ok: true as const, count: Number(data) };
}
