import { NextResponse } from 'next/server';
import { isUuid } from '../../../lib/registration-links/validation';
import { SORTS, VIEWS } from '../../../lib/trainer-portal/review-board';
import {
  loadCheckin,
  loadCheckinPage,
} from '../../../lib/trainer-portal/review-load';

export const dynamic = 'force-dynamic';

const say = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });

/**
 * What the coach's Check-ins page asks for while it is open. Not server actions: those wait for each other, and a review may be
 * on its way. The database decides who may read which gym.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const mine = q.get('mine') === '1';
  const search = q.get('search')?.trim().slice(0, 80) ?? '';
  if (!isUuid(ws)) return say(null, 400);
  let got: unknown;
  if (q.get('read') === 'one') {
    const id = q.get('id');
    if (!isUuid(id)) return say(null, 400);
    got = await loadCheckin(ws, id, { mine, search });
  } else {
    const view = VIEWS.find((v) => v === q.get('view'));
    const sort = SORTS.find((v) => v === q.get('sort'));
    const page = Number(q.get('page') ?? 1);
    if (!view || !sort || !Number.isSafeInteger(page) || page < 1 || page > 1e5)
      return say(null, 400);
    got = await loadCheckinPage(ws, { mine, search, view, sort, page });
  }
  if (got === 'denied') return say(null, 403);
  if (got === 'gone') return say(null, 404);
  return got ? say(got) : say(null, 503);
}
