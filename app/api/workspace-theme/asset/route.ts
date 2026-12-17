import { NextResponse } from 'next/server';
import { getActor } from '../../../../lib/auth/actor';
import { THEME_ASSET_SLOTS } from '../../../../lib/platform-owner/themes';
import { createSessionClient } from '../../../../lib/supabase/server';
import { isUuid } from '../../../../lib/registration-links/validation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const missing = () =>
  new NextResponse(null, {
    status: 404,
    headers: {
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });

export async function GET(request: Request) {
  const url = new URL(request.url);
  const workspaceId = url.searchParams.get('workspace');
  const slot = url.searchParams.get('slot');
  const draft = url.searchParams.get('draft') === '1';
  if (
    !workspaceId ||
    !isUuid(workspaceId) ||
    !THEME_ASSET_SLOTS.some((item) => item.id === slot)
  )
    return missing();
  const actor = await getActor();
  const client = await createSessionClient();
  if (!actor || actor.deleted || !client) return missing();
  if (draft && actor.role !== 'platform_owner') return missing();
  try {
    const { data, error } = await client.rpc(
      draft ? 'po_theme_asset_draft_read' : 'workspace_theme_assets_read',
      { workspace_id: workspaceId },
    );
    if (error || !data || typeof data !== 'object') return missing();
    const asset = (data as Record<string, unknown>)[slot!];
    if (!asset || typeof asset !== 'object') return missing();
    const row = asset as Record<string, unknown>;
    const slotData = THEME_ASSET_SLOTS.find((item) => item.id === slot)!;
    if (
      row.bucket !== 'branding-validated' ||
      typeof row.object !== 'string' ||
      !new RegExp(
        `^${workspaceId}/validated/banner/[0-9a-f]{64}-[0-9a-f-]{36}\\.(png|webp)$`,
        'i',
      ).test(row.object) ||
      (row.contentType !== 'image/png' && row.contentType !== 'image/webp') ||
      !Number.isSafeInteger(row.byteSize) ||
      Number(row.byteSize) < 1 ||
      Number(row.byteSize) > 2 * 1024 * 1024 ||
      !Number.isSafeInteger(row.width) ||
      Number(row.width) < slotData.width ||
      !Number.isSafeInteger(row.height) ||
      Number(row.height) < slotData.height
    )
      return missing();
    const downloaded = await client.storage
      .from('branding-validated')
      .download(row.object);
    if (
      !downloaded.data ||
      downloaded.error ||
      downloaded.data.size !== row.byteSize
    )
      return missing();
    return new NextResponse(downloaded.data, {
      status: 200,
      headers: {
        'Content-Type': row.contentType,
        'Content-Length': String(row.byteSize),
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        Vary: 'Cookie',
      },
    });
  } catch {
    return missing();
  }
}
