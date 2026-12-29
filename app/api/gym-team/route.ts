import { NextResponse } from 'next/server';
import { isMonth } from '../../../lib/leaderboard/month';
import { isUuid } from '../../../lib/registration-links/validation';
import { KINDS, NONE } from '../../../lib/team/work';
import {
  readMonth,
  readReviewed,
  readWork,
  readWorkRows,
} from '../../../lib/team/work.server';

export const dynamic = 'force-dynamic';

const say = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });
const STAMP = /^\d{4}-\d\d-\d\dT[\d:.]{8,15}(Z|[+-]\d\d:\d\d)$/;

/**
 * What a gym's Team, Follow-ups and Leaderboard ask for while they are open. Not server actions: those wait for each other,
 * and a review may be on its way.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  if (!isUuid(ws)) return say(null, 400);
  const kind = KINDS.find((k) => k === q.get('kind'));
  const search = q.get('search')?.trim().slice(0, 80) || undefined;
  const id = q.get('id');
  const stamp = q.get('at');
  const client = q.get('client');
  const coach = q.get('coach') ?? '';
  const known = coach === NONE || isUuid(coach);
  const from = stamp && STAMP.test(stamp) ? stamp : null;
  let got: unknown;
  switch (q.get('read')) {
    case 'work':
      got = await readWork(ws, {
        kind,
        search,
        ...(isUuid(id) ? { item: id } : {}),
      });
      break;
    case 'rows': {
      const of = KINDS.find((k) => k === q.get('of'));
      if (!known || !from || !isUuid(client) || !of) return say(null, 400);
      got = await readWorkRows(ws, coach, {
        kind,
        search,
        after: { stamp: from, client, kind: of },
      });
      break;
    }
    case 'reviewed':
      if (!known) return say(null, 400);
      got = await readReviewed(
        ws,
        coach,
        from && isUuid(id) ? { stamp: from, id } : undefined,
      );
      break;
    case 'month': {
      const month = q.get('month');
      const after = Number(q.get('after') ?? 0);
      if (
        (month && !isMonth(month)) ||
        !Number.isSafeInteger(after) ||
        after < 0
      )
        return say(null, 400);
      got = await readMonth(ws, month ?? undefined, after);
      break;
    }
    default:
      return say(null, 400);
  }
  if (got === 'denied') return say(null, 403);
  return got ? say(got) : say(null, 503);
}
