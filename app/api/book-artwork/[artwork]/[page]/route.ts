import { NextResponse } from 'next/server';
import { getActor } from '../../../../../lib/auth/actor';
import {
  ARTWORK_BUCKET,
  readStoredArtwork,
} from '../../../../../lib/documents/artwork.server';
import { createSessionClient } from '../../../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
/** One answer for everything that is not to be had, whatever the reason. */
const missing = () =>
  new NextResponse(null, {
    status: 404,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

/**
 * One page of a workspace's own book design, or `original`: the PDF it was made from.
 *
 * Asked with the visitor's own session, twice: the database says whether this person may see this design (the Platform
 * Owner any, others only the published one of their workspace), and the storage policy asks the same again for the file.
 * The original is for the Platform Owner alone.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ artwork: string; page: string }> },
) {
  const { artwork, page } = await params;
  if (!UUID.test(artwork) || !/^(?:[1-4]|original)$/.test(page))
    return missing();
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || actor.deleted || !client) return missing();
  const original = page === 'original';
  if (original && actor.role !== 'platform_owner') return missing();
  const stored = await readStoredArtwork(client, artwork);
  if (!stored) return missing();
  const file = original
    ? {
        object: `${stored.workspaceId}/${stored.id}/original.pdf`,
        contentType: 'application/pdf',
        bytes: null,
      }
    : stored.pages[Number(page) - 1];
  if (!file) return missing();
  const { data, error } = await client.storage
    .from(ARTWORK_BUCKET)
    .download(file.object);
  if (error || !data || (file.bytes !== null && data.size !== file.bytes))
    return missing();
  return new NextResponse(data.stream(), {
    status: 200,
    headers: {
      'Content-Type': file.contentType,
      'Content-Length': String(data.size),
      /* A design never changes under its id, but who may see it does. */
      'Cache-Control': original ? 'private, no-store' : 'private, max-age=600',
      Vary: 'Cookie',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      ...(original
        ? { 'Content-Disposition': 'attachment; filename="design.pdf"' }
        : {}),
    },
  });
}
