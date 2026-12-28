import { NextResponse } from 'next/server';
import { answerAsk } from '../../../lib/platform-owner/directory.server';

export const dynamic = 'force-dynamic';

const say = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });

/**
 * What the Workspaces page asks while it is open. Only reads. A server action would do the same, but those wait for each
 * other, and a search must never wait behind another one. A body, because a search may be a name and addresses end up in logs.
 */
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 4096)
    return say(null, 413);
  const body = (await request.json().catch(() => null)) as unknown;
  const got = await answerAsk(
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null,
  );
  return got.ok ? say(got.answer) : say(null, got.status);
}
