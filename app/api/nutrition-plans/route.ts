import { NextResponse } from 'next/server';
import { readPlans } from '../../../lib/plan-discovery/library.server';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };

/**
 * Searching and opening nutrition plans. Only reads. Server actions wait for each other, and a search must never wait
 * behind a save. A body, because a search may be a client's name and addresses end up in logs.
 */
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 8192)
    return NextResponse.json(null, { status: 413, headers });
  const asked = await request.json().catch(() => null);
  const found = await readPlans(
    asked && typeof asked === 'object' ? asked : null,
  ).catch(() => ({ status: 503 as const }));
  return NextResponse.json(found.status === 200 ? found.body : null, {
    status: found.status,
    headers,
  });
}
