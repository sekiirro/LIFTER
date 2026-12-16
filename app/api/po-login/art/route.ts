import { NextResponse } from 'next/server';
import { isSecureUrl } from '../../../../lib/supabase/env';
import { readPublishableKey } from '../../../../lib/supabase/public-key';
import { readBrandingCredential } from '../../../../lib/branding/credentials';
import { readLoginPublicProjection } from '../../../../lib/platform-owner/themes.server';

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
  const token = url.searchParams.get('entry') ?? '';
  if (!/^[A-Za-z0-9_-]{40,128}$/.test(token)) return missing();
  const projection = await readLoginPublicProjection(token);
  if (projection.style !== 'coach' || !projection.art) return missing();
  const jwt = readBrandingCredential('branding_proxy');
  const supabaseUrl = process.env.SUPABASE_URL;
  const apiKey = readPublishableKey();
  if (!jwt || !supabaseUrl || !apiKey || !isSecureUrl(supabaseUrl))
    return missing();
  const match =
    /^([0-9a-f-]{36})\/validated\/banner\/([0-9a-f]{64}-[0-9a-f-]{36})\.(png|webp)$/i.exec(
      projection.art,
    );
  if (!match) return missing();
  const objectPath = projection.art
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  const response = await fetch(
    `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/authenticated/branding-validated/${objectPath}`,
    {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${jwt}`,
        'x-lifter-po-login-token': token,
      },
    },
  ).catch(() => null);
  const contentType = match[3] === 'png' ? 'image/png' : 'image/webp';
  if (
    !response ||
    response.status !== 200 ||
    response.headers.get('content-type')?.split(';', 1)[0]?.trim() !==
      contentType
  ) {
    await response?.body?.cancel();
    return missing();
  }
  const length = Number(response.headers.get('content-length'));
  if (!Number.isSafeInteger(length) || length < 1 || length > 2 * 1024 * 1024) {
    await response.body?.cancel();
    return missing();
  }
  return new NextResponse(response.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(length),
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
