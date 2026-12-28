import { NextResponse } from 'next/server';
import {
  linksOwner,
  readLinksPage,
} from '../../../lib/platform-owner/registration-links.server';

export const dynamic = 'force-dynamic';

const say = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });

/**
 * The list, narrowed. Only reads. A server action would do the same, but those wait for each other: a filter must not
 * wait behind another one, and never in front of a link that is being made. A body, because a search may be a name and
 * addresses end up in logs.
 */
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 4096)
    return say(null, 413);
  const body = (await request.json().catch(() => null)) as {
    workspaceId?: unknown;
    query?: unknown;
  } | null;
  const page = await readLinksPage(
    await linksOwner().catch(() => null),
    body?.workspaceId,
    body?.query,
  );
  if (page === 'denied') return say(null, 403);
  if (page === 'invalid') return say(null, 400);
  return page ? say(page) : say(null, 503);
}
