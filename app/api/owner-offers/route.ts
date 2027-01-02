import { NextResponse } from 'next/server';
import {
  linksOwner,
  readOwnerOffers,
} from '../../../lib/platform-owner/registration-links.server';
import { isUuid } from '../../../lib/registration-links/validation';

export const dynamic = 'force-dynamic';

const say = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });

/** What a gym sells now, asked again while its page is open. Not a server action: those wait for each other, and a link may be on its way. */
export async function GET(request: Request) {
  const ws = new URL(request.url).searchParams.get('workspace');
  if (!isUuid(ws)) return say(null, 400);
  const all = await readOwnerOffers(await linksOwner().catch(() => null), ws);
  if (all === 'denied') return say(null, 403);
  return all ? say(all) : say(null, 503);
}
