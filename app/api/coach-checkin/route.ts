import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { fromThisApp } from '../../../lib/releases/http';
import { openCoachCheckin } from '../../../lib/trainer-portal/coach-checkin.server';

export const dynamic = 'force-dynamic';

/** Opens one check-in. A POST: that somebody opened it is written down, so no prefetch and no reload of an address does it. */
export async function POST(request: Request) {
  /* It writes, so a page of another site is not listened to. */
  if (!fromThisApp(request)) return coachAnswer('denied');
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const ref = q.get('ref');
  if (!isUuid(ws) || !isUuid(ref)) return badQuestion();
  return coachAnswer(await openCoachCheckin(ws, ref));
}
