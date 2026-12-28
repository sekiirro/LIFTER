import { NextResponse } from 'next/server';
import { MEDIA_BUCKET, mediaName } from '../../../../lib/releases/media';
import { createSessionClient } from '../../../../lib/supabase/server';

export const dynamic = 'force-dynamic';
const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

/**
 * One picture of an update, asked for with the visitor's own session. The rule on the private place answers whether this
 * person gets an update that shows it; a draft's picture is the platform owner's alone. One answer for everything that is
 * not to be had, whatever the reason.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Cookie',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  };
  const missing = () =>
    new NextResponse(null, {
      status: 404,
      headers: { ...headers, 'Cache-Control': 'private, no-store' },
    });
  const name = mediaName((await params).name);
  const client = name ? await createSessionClient() : null;
  if (!name || !client) return missing();
  const { data, error } = await client.storage
    .from(MEDIA_BUCKET)
    .download(name);
  if (error || !data) return missing();
  return new NextResponse(data.stream(), {
    headers: {
      ...headers,
      'Content-Type': TYPES[name.split('.').pop()!]!,
      'Content-Length': String(data.size),
      // A picture never changes under its name, but who may see it does.
      'Cache-Control': 'private, max-age=300',
    },
  });
}
